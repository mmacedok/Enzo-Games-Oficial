// ============================================================================
// Monitor: tudo o que as pessoas fazem no site, com ou sem login (docs/PAINEL-90.md, parte 2).
// js/rastro.js junta os eventos no navegador e manda em lotes. Visitante = id aleatório do aparelho: aqui não entra
// IP, e-mail nem texto digitado. O bruto (`eventos`) some depois de RETENCAO_DIAS; a contagem por dia
// (`eventos_dia`) fica para sempre.
//
//   POST /api/eventos                     lote de até 30 eventos (público)
//   GET  /api/admin/monitor/resumo        números do período e do anterior, série, mapa de horas, páginas, origens
//   GET  /api/admin/monitor/gibis         todos os capítulos
//   GET  /api/admin/monitor/capitulo      um capítulo: página a página e cliques nas áreas
//   GET  /api/admin/monitor/acoes         cliques, jogos, músicas, links, ações do servidor
//   GET  /api/admin/monitor/aovivo        o que está acontecendo agora (?depois=<id>)
//   GET  /api/admin/monitor/erros         erros de JavaScript agrupados
// Leitura: equipe. Parâmetros: ?dias=1|7|30|90 e ?semEquipe=1 (tira as contas da equipe).
// ============================================================================
const { HttpError } = require('./http.js');
const { soMeus } = require('./autores.js');
const { ID, UUID, CONTROLE } = require('./validacao.js');

const TIPOS = new Set(['pagina', 'tempo', 'capitulo', 'folha', 'fim', 'area', 'clique', 'jogo', 'musica', 'busca', 'compartilhar', 'saida', 'erro', 'outro']);
const RETENCAO_DIAS = 90;
const HORA = 3600000, DIA = 24 * HORA;
const FUSO = 3 * HORA;             // Fortaleza (UTC-3, sem horário de verão)
const MAX_LOTE = 30;
const MAX_DIA = 3000;              // por visitante
const ONLINE = 5 * 60000;

const diaDe = (ms) => new Date(ms - FUSO).toISOString().slice(0, 10);
const limpo = (v, max) => (typeof v === 'string' ? [...v.replace(CONTROLE, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('') || null : null);
const inteiro = (v, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null);
const N = (v) => Number(v) || 0;

// ------------------------------------------------------------ gravar
const porVisitante = new Map();   // visitante -> { dia, n }
let ultimaFaxina = 0;

/** Quantos eventos deste visitante ainda cabem hoje (em memória: freio, não contagem). */
function cabem(visitante, quantos, agora) {
    const dia = diaDe(agora);
    if (porVisitante.size > 20000) porVisitante.clear();
    const v = porVisitante.get(visitante);
    const n = v?.dia === dia ? v.n : 0;
    const aceitos = Math.max(0, Math.min(quantos, MAX_DIA - n));
    porVisitante.set(visitante, { dia, n: n + aceitos });
    return aceitos;
}

function limparEvento(e, agora) {
    if (!e || !TIPOS.has(e.tipo)) return null;
    const comicId = ID.test(String(e.comicId ?? '')) ? String(e.comicId) : null;
    const chapterId = comicId && ID.test(String(e.chapterId ?? '')) ? String(e.chapterId) : null;
    if (['capitulo', 'folha', 'fim', 'area'].includes(e.tipo) && !chapterId) return null;
    const pagina = limpo(e.pagina, 60);
    return {
        tipo: e.tipo, comicId, chapterId,
        pagina: pagina && /^\/[a-z0-9-]*(\.html)?$/i.test(pagina) ? pagina : null,
        n: inteiro(e.n, -1, 1000), alvo: limpo(e.alvo, 120),
        valor: inteiro(e.valor, 0, e.tipo === 'tempo' ? 120 : 1000000),
        em: agora - (inteiro(e.ha, 0, HORA) ?? 0),
    };
}

/** Detalhe que vira linha própria na contagem por dia (folha = número da página, clique = botão...). */
function chaveDe(e) {
    if (e.tipo === 'folha') return String(e.n ?? '');
    if (e.tipo === 'pagina') return e.pagina || '';
    return ['area', 'clique', 'jogo', 'musica', 'saida'].includes(e.tipo) ? e.alvo || '' : '';
}

/** "($1, $2::int, ...), (...)" para uma inserção de várias linhas. */
const valores = (linhas, tipos) => linhas.map((_, i) => `(${tipos.map((t, k) => `$${i * tipos.length + k + 1}::${t}`).join(', ')})`).join(', ');

async function gravarLote(ctx, base, eventos) {
    const linhas = eventos.map((e) => [e.tipo, base.visitante, base.sessao, base.userId, e.pagina, e.comicId, e.chapterId, e.n, e.alvo, e.valor, base.aparelho, base.origem, e.em]);
    await ctx.db.query(
        `INSERT INTO eventos (tipo, visitante, sessao, user_id, pagina, comic_id, chapter_id, n, alvo, valor, aparelho, origem, created_at)
         VALUES ${valores(linhas, ['text', 'text', 'text', 'text', 'text', 'text', 'text', 'int', 'text', 'int', 'text', 'text', 'bigint'])}`, linhas.flat());

    const contas = new Map();
    for (const e of eventos) {
        const chave = [diaDe(e.em), e.tipo, e.comicId || '', e.chapterId || '', chaveDe(e)];
        const k = JSON.stringify(chave);
        const c = contas.get(k) || [...chave, 0, 0];
        c[5]++; c[6] += e.valor || 0;
        contas.set(k, c);
    }
    const somas = [...contas.values()];
    await ctx.db.query(
        `INSERT INTO eventos_dia (dia, tipo, comic_id, chapter_id, chave, total, soma)
         VALUES ${valores(somas, ['text', 'text', 'text', 'text', 'text', 'bigint', 'bigint'])}
         ON CONFLICT (dia, tipo, comic_id, chapter_id, chave)
         DO UPDATE SET total = eventos_dia.total + EXCLUDED.total, soma = eventos_dia.soma + EXCLUDED.soma`, somas.flat());
}

// ------------------------------------------------------------ ler
/** Período pedido. "Hoje" e os outros começam à meia-noite de Fortaleza; `antes` = mesmo tamanho, logo antes. */
function periodo(ctx) {
    const q = ctx.url.searchParams;
    const dias = [1, 7, 30, 90].includes(Number(q.get('dias'))) ? Number(q.get('dias')) : 7;
    const fim = ctx.agora() + 1;
    const inicio = Math.floor((fim - FUSO) / DIA) * DIA + FUSO - (dias - 1) * DIA;
    const donos = q.get('semEquipe') === '1' ? [...ctx.config.admins].join(',') : null;
    return { dias, inicio, fim, antes: inicio - dias * DIA, antesFim: fim - dias * DIA, donos };
}

/** $1 = início, $2 = fim, $3 = e-mails dos donos, ou null para contar a equipe também. */
const FILTRO = `e.created_at >= $1::bigint AND e.created_at < $2::bigint AND ($3::text IS NULL OR e.user_id IS NULL OR e.user_id NOT IN (
    SELECT id FROM users WHERE cargo IS NOT NULL OR autor OR LOWER(email) = ANY(string_to_array($3::text, ','))))`;

const TOTAIS = `SELECT COUNT(DISTINCT e.visitante) AS visitantes, COUNT(DISTINCT e.sessao) AS sessoes, COUNT(DISTINCT e.user_id) AS contas,
        COUNT(*) FILTER (WHERE e.tipo = 'pagina') AS paginas, COUNT(*) FILTER (WHERE e.tipo = 'capitulo') AS capitulos,
        COUNT(*) FILTER (WHERE e.tipo = 'fim') AS fins, COUNT(*) FILTER (WHERE e.tipo = 'folha') AS folhas,
        COUNT(*) FILTER (WHERE e.tipo = 'area') AS areas, COUNT(*) FILTER (WHERE e.tipo = 'jogo') AS jogos,
        COALESCE(SUM(e.valor) FILTER (WHERE e.tipo = 'tempo'), 0) AS segundos
   FROM eventos e WHERE ${FILTRO}`;
const numeros = (l) => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, N(v)]));

const online = async (ctx) => N((await ctx.db.query('SELECT COUNT(DISTINCT visitante) AS n FROM eventos WHERE created_at > $1', [ctx.agora() - ONLINE]))[0].n);

const EVENTO_SERVIDOR = {
    login: 'Entrou na conta', logout: 'Saiu da conta', 'sessao-restaurada': 'Voltou já logado', partida: 'Terminou partida do arcade',
    carta: 'Escreveu carta', 'carta-apagar': 'Apagou carta', perfil: 'Mudou o perfil', compra: 'Comprou pacote', abrir: 'Abriu pacote',
    po: 'Trocou por pó', resgate: 'Resgatou presente', sala: 'Criou sala da Batalha', 'entrar-sala': 'Entrou em sala da Batalha',
    comentario: 'Comentou partida', npc: 'Batalhou contra o robô', visitante: 'Visita sem login', visita: 'Visita com login',
    'sessao-perdida': 'Perdeu a sessão',
};

const rotas = [
    {
        metodo: 'POST', caminho: '/api/eventos',
        async executar(ctx) {
            const corpo = await ctx.corpo();
            if (!UUID.test(String(corpo.visitante)) || !UUID.test(String(corpo.sessao)) || !Array.isArray(corpo.eventos)) throw new HttpError(400, 'lote inválido');
            const agora = ctx.agora();
            let eventos = corpo.eventos.slice(0, MAX_LOTE).map((e) => limparEvento(e, agora)).filter(Boolean);
            eventos = eventos.slice(0, cabem(corpo.visitante, eventos.length, agora));
            if (eventos.length) {
                await gravarLote(ctx, {
                    visitante: corpo.visitante, sessao: corpo.sessao, userId: ctx.usuario?.id ?? null,
                    aparelho: limpo(corpo.aparelho, 40), origem: limpo(corpo.origem, 60),
                }, eventos);
            }
            if (Math.abs(agora - ultimaFaxina) > HORA) {
                ultimaFaxina = agora;
                await ctx.db.query('DELETE FROM eventos WHERE created_at < $1', [agora - RETENCAO_DIAS * DIA]);
            }
            return { ok: true, gravados: eventos.length };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/monitor/resumo', moderador: true,
        async executar(ctx) {
            const p = periodo(ctx);
            const alvo = [p.inicio, p.fim, p.donos];
            const q = (sql, params = alvo) => ctx.db.query(sql, params);
            const passo = p.dias === 1 ? HORA : DIA;
            const [[atual], [antes], serie, horas, paginas, origens, aparelhos, agora] = await Promise.all([
                q(TOTAIS), q(TOTAIS, [p.antes, p.antesFim, p.donos]),
                q(`SELECT ((e.created_at - ${FUSO}) / ${passo}) AS t, COUNT(DISTINCT e.visitante) AS visitantes,
                          COUNT(*) FILTER (WHERE e.tipo = 'capitulo') AS capitulos, COUNT(*) FILTER (WHERE e.tipo = 'pagina') AS paginas
                     FROM eventos e WHERE ${FILTRO} GROUP BY 1`),
                // 01/01/1970 foi quinta-feira: +4 faz domingo = 0.
                q(`SELECT (((e.created_at - ${FUSO}) / ${DIA} + 4) % 7) AS semana, (((e.created_at - ${FUSO}) / ${HORA}) % 24) AS hora, COUNT(DISTINCT e.sessao) AS n
                     FROM eventos e WHERE ${FILTRO} GROUP BY 1, 2`),
                q(`SELECT e.pagina, COUNT(*) AS n, COUNT(DISTINCT e.visitante) AS visitantes FROM eventos e WHERE ${FILTRO} AND e.tipo = 'pagina' GROUP BY e.pagina ORDER BY n DESC LIMIT 12`),
                q(`SELECT COALESCE(e.origem, '') AS nome, COUNT(DISTINCT e.sessao) AS n FROM eventos e WHERE ${FILTRO} GROUP BY 1 ORDER BY n DESC LIMIT 10`),
                q(`SELECT COALESCE(e.aparelho, '?') AS nome, COUNT(DISTINCT e.visitante) AS n FROM eventos e WHERE ${FILTRO} GROUP BY 1 ORDER BY n DESC LIMIT 10`),
                online(ctx),
            ]);
            const achar = new Map(serie.map((l) => [N(l.t), l]));
            const t0 = Math.floor((p.inicio - FUSO) / passo);
            const pontos = Array.from({ length: p.dias === 1 ? 24 : p.dias }, (_, i) => {
                const l = achar.get(t0 + i) || {};
                return { em: (t0 + i) * passo + FUSO, visitantes: N(l.visitantes), capitulos: N(l.capitulos), paginas: N(l.paginas) };
            });
            return {
                agora: ctx.agora(), dias: p.dias, online: agora, atual: numeros(atual), antes: numeros(antes), serie: pontos,
                horas: horas.map((h) => ({ semana: N(h.semana), hora: N(h.hora), n: N(h.n) })),
                paginas: paginas.map((l) => ({ pagina: l.pagina || '?', n: N(l.n), visitantes: N(l.visitantes) })),
                origens: origens.map((l) => ({ nome: l.nome || 'Direto (digitou ou link sem origem)', n: N(l.n) })),
                aparelhos: aparelhos.map((l) => ({ nome: l.nome, n: N(l.n) })),
            };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/monitor/gibis', moderador: true, autor: true,
        async executar(ctx) {
            const meus = await soMeus(ctx, { moderador: true });   // o Autor só vê os números dos capítulos dele
            const p = periodo(ctx);
            const [linhas, sempre, comLogin, areas, agora] = await Promise.all([
                ctx.db.query(
                    `SELECT e.comic_id, e.chapter_id, COUNT(*) FILTER (WHERE e.tipo = 'capitulo') AS aberturas,
                            COUNT(DISTINCT e.visitante) FILTER (WHERE e.tipo = 'capitulo') AS visitantes, COUNT(DISTINCT e.user_id) AS contas,
                            COUNT(DISTINCT e.visitante) FILTER (WHERE e.tipo = 'fim') AS terminaram, COUNT(*) FILTER (WHERE e.tipo = 'area') AS areas,
                            COALESCE(SUM(e.valor) FILTER (WHERE e.tipo = 'tempo'), 0) AS segundos, MAX(e.created_at) AS ultima
                       FROM eventos e WHERE ${FILTRO} AND e.chapter_id IS NOT NULL GROUP BY e.comic_id, e.chapter_id`, [p.inicio, p.fim, p.donos]),
                ctx.db.query("SELECT comic_id, chapter_id, SUM(total) AS n FROM eventos_dia WHERE tipo = 'capitulo' GROUP BY comic_id, chapter_id"),
                ctx.db.query('SELECT comic_id, chapter_id, SUM(visualizacoes) AS n FROM leituras GROUP BY comic_id, chapter_id'),
                ctx.db.query('SELECT comic_id, chapter_id, COUNT(*) AS n FROM areas WHERE ativo GROUP BY comic_id, chapter_id'),
                online(ctx),
            ]);
            const caps = new Map();
            const de = (l) => {
                const k = `${l.comic_id}/${l.chapter_id}`;
                if (!caps.has(k)) caps.set(k, { comicId: l.comic_id, chapterId: l.chapter_id, aberturas: 0, visitantes: 0, contas: 0, terminaram: 0, cliquesAreas: 0, segundos: 0, ultima: 0, sempre: 0, comLogin: 0, areas: 0 });
                return caps.get(k);
            };
            for (const l of linhas) Object.assign(de(l), { aberturas: N(l.aberturas), visitantes: N(l.visitantes), contas: N(l.contas), terminaram: N(l.terminaram), cliquesAreas: N(l.areas), segundos: N(l.segundos), ultima: N(l.ultima) });
            for (const l of sempre) de(l).sempre = N(l.n);
            for (const l of comLogin) de(l).comLogin = N(l.n);   // contagem antiga (api/leituras.js), só de quem tem conta
            for (const l of areas) de(l).areas = N(l.n);
            return { agora: ctx.agora(), dias: p.dias, online: agora, capitulos: [...caps.values()].filter((c) => !meus || meus.has(`${c.comicId}/${c.chapterId}`)) };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/monitor/capitulo', moderador: true, autor: true,
        async executar(ctx) {
            const comic = ctx.url.searchParams.get('comic') || '', cap = ctx.url.searchParams.get('capitulo') || '';
            if (!ID.test(comic) || !ID.test(cap)) throw new HttpError(400, 'capítulo inválido');
            const meus = await soMeus(ctx, { moderador: true });
            if (meus && !meus.has(`${comic}/${cap}`)) throw new HttpError(403, 'você só vê os números dos seus capítulos');
            const p = periodo(ctx);
            const alvo = [p.inicio, p.fim, p.donos, comic, cap];
            const daqui = `${FILTRO} AND e.comic_id = $4 AND e.chapter_id = $5`;
            const [folhas, dias, cliques, areas, [t]] = await Promise.all([
                ctx.db.query(`SELECT e.n, COUNT(DISTINCT e.visitante) AS visitantes FROM eventos e WHERE ${daqui} AND e.tipo = 'folha' AND e.n >= 0 GROUP BY e.n ORDER BY e.n`, alvo),
                ctx.db.query(`SELECT ((e.created_at - ${FUSO}) / ${DIA}) AS t, COUNT(*) AS n FROM eventos e WHERE ${daqui} AND e.tipo = 'capitulo' GROUP BY 1`, alvo),
                ctx.db.query(`SELECT e.alvo, COUNT(*) AS n, COUNT(DISTINCT e.visitante) AS visitantes FROM eventos e WHERE ${daqui} AND e.tipo = 'area' GROUP BY e.alvo`, alvo),
                ctx.db.query('SELECT id, nome, pagina, ativo FROM areas WHERE comic_id = $1 AND chapter_id = $2 ORDER BY pagina, criado_em', [comic, cap]),
                ctx.db.query(`SELECT COUNT(*) FILTER (WHERE e.tipo = 'capitulo') AS aberturas, COUNT(DISTINCT e.visitante) AS visitantes,
                                     COUNT(DISTINCT e.visitante) FILTER (WHERE e.tipo = 'fim') AS terminaram,
                                     COALESCE(SUM(e.valor) FILTER (WHERE e.tipo = 'tempo'), 0) AS segundos FROM eventos e WHERE ${daqui}`, alvo),
            ]);
            const porArea = new Map(cliques.map((c) => [c.alvo, c]));
            const porDia = new Map(dias.map((d) => [N(d.t), N(d.n)]));
            const t0 = Math.floor((p.inicio - FUSO) / DIA);
            return {
                dias: p.dias, totais: numeros(t),
                folhas: folhas.map((f) => ({ n: N(f.n), visitantes: N(f.visitantes) })),
                serie: Array.from({ length: p.dias }, (_, i) => ({ em: (t0 + i) * DIA + FUSO, n: porDia.get(t0 + i) || 0 })),
                areas: areas.map((a) => ({ id: a.id, nome: a.nome, pagina: N(a.pagina), ativo: Boolean(a.ativo), cliques: N(porArea.get(a.id)?.n), visitantes: N(porArea.get(a.id)?.visitantes) })),
            };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/monitor/acoes', moderador: true,
        async executar(ctx) {
            const p = periodo(ctx);
            const alvo = [p.inicio, p.fim, p.donos];
            const por = (tipo, limite = 25) => ctx.db.query(
                `SELECT e.alvo AS nome, MIN(e.pagina) AS pagina, COUNT(*) AS n, COUNT(DISTINCT e.visitante) AS visitantes FROM eventos e
                  WHERE ${FILTRO} AND e.tipo = '${tipo}' GROUP BY e.alvo ORDER BY n DESC, 1 LIMIT ${limite}`, alvo);
            const [tipos, cliques, jogos, musicas, saidas, areas, servidor, agora] = await Promise.all([
                ctx.db.query(`SELECT e.tipo, COUNT(*) AS n, COUNT(DISTINCT e.visitante) AS visitantes FROM eventos e WHERE ${FILTRO} GROUP BY e.tipo ORDER BY n DESC`, alvo),
                por('clique', 40), por('jogo'), por('musica'), por('saida'),
                ctx.db.query(
                    `SELECT a.nome, e.comic_id, e.chapter_id, COUNT(*) AS n, COUNT(DISTINCT e.visitante) AS visitantes FROM eventos e LEFT JOIN areas a ON a.id = e.alvo
                      WHERE ${FILTRO} AND e.tipo = 'area' GROUP BY a.nome, e.alvo, e.comic_id, e.chapter_id ORDER BY n DESC LIMIT 25`, alvo),
                ctx.db.query(
                    `SELECT e.evento AS nome, COUNT(*) AS n, COUNT(DISTINCT e.user_id) AS contas FROM acessos e WHERE ${FILTRO} AND e.evento <> 'admin' GROUP BY e.evento ORDER BY n DESC`, alvo),
                online(ctx),
            ]);
            const lista = (l) => l.map((x) => ({ nome: x.nome || '(sem nome)', pagina: x.pagina, n: N(x.n), visitantes: N(x.visitantes) }));
            return {
                dias: p.dias, online: agora, tipos: tipos.map((t) => ({ tipo: t.tipo, n: N(t.n), visitantes: N(t.visitantes) })),
                cliques: lista(cliques), jogos: lista(jogos), musicas: lista(musicas), saidas: lista(saidas),
                areas: areas.map((a) => ({ nome: a.nome || '(apagada)', comicId: a.comic_id, chapterId: a.chapter_id, n: N(a.n), visitantes: N(a.visitantes) })),
                servidor: servidor.map((s) => ({ nome: EVENTO_SERVIDOR[s.nome] || s.nome, n: N(s.n), contas: N(s.contas) })),
            };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/monitor/aovivo', moderador: true,
        async executar(ctx) {
            const depois = Math.max(0, Number.parseInt(ctx.url.searchParams.get('depois'), 10) || 0);
            const linhas = await ctx.db.query(
                `SELECT e.*, u.display_name AS nome, a.nome AS area FROM eventos e
                   LEFT JOIN users u ON u.id = e.user_id LEFT JOIN areas a ON e.tipo = 'area' AND a.id = e.alvo
                  WHERE e.id > $1 AND e.tipo <> 'tempo' ORDER BY e.id DESC LIMIT 80`, [depois]);
            return {
                agora: ctx.agora(), online: await online(ctx),
                eventos: linhas.map((l) => ({
                    id: N(l.id), tipo: l.tipo, quem: l.nome || null, visitante: l.visitante.slice(0, 4), aparelho: l.aparelho, pagina: l.pagina,
                    comicId: l.comic_id, chapterId: l.chapter_id, n: l.n === null ? null : N(l.n), alvo: l.tipo === 'area' ? l.area || 'apagada' : l.alvo, em: N(l.created_at),
                })),
            };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/monitor/erros', moderador: true,
        async executar(ctx) {
            const p = periodo(ctx);
            const linhas = await ctx.db.query(
                `SELECT e.alvo, e.pagina, COUNT(*) AS n, COUNT(DISTINCT e.visitante) AS visitantes, MAX(e.created_at) AS ultima, MAX(e.aparelho) AS aparelho
                   FROM eventos e WHERE ${FILTRO} AND e.tipo = 'erro' GROUP BY e.alvo, e.pagina ORDER BY n DESC LIMIT 100`, [p.inicio, p.fim, p.donos]);
            return {
                dias: p.dias, online: await online(ctx),
                erros: linhas.map((l) => ({ mensagem: l.alvo || '(sem mensagem)', pagina: l.pagina, n: N(l.n), visitantes: N(l.visitantes), ultima: N(l.ultima), aparelho: l.aparelho })),
            };
        },
    },
];

module.exports = { rotas, RETENCAO_DIAS, diaDe };
