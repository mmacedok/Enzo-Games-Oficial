// ============================================================================
// Áreas interativas: caixas (normalmente invisíveis) desenhadas em cima das páginas dos gibis. Quando o leitor
// dispara o gatilho, as ações rodam em ordem (som, imagem, texto, link, efeito...). Formato em docs/PAINEL-90.md.
// Ficam no banco: salvar vale na hora, sem deploy, e dá para criar antes de o capítulo ir ao ar.
//
//   GET  /api/site/areas?comic=&capitulo=      o que o leitor recebe (sem nome, sem resposta de senha)
//   POST /api/site/areas/:id/senha             { resposta, passo } -> { certo, acoes }
//   GET  /api/admin/areas?comic=&capitulo=     tudo do capítulo; sem parâmetros, quantas cada capítulo tem
//   POST /api/admin/areas                      cria ou atualiza (com `id`)
//   POST /api/admin/areas/:id/apagar
// ============================================================================
const crypto = require('node:crypto');
const { HttpError } = require('./http.js');
const { registrar } = require('./admin.js');
const { capituloAberto, exigirAutoria, soMeus } = require('./autores.js');
const { ID, UUID, CONTROLE, CONTROLE_TEXTO, exigirUuid } = require('./validacao.js');
const Conquistas = require('../js/conquistas.js');

const MAX_POR_CAPITULO = 80;
const ARQUIVO = /^assets\/(?!.*\.\.)[^\\?#"'<>]{1,200}$/;
const TIPO_DE = { imagem: /\.(png|jpe?g|webp|gif)$/i, som: /\.(mp3|ogg|wav|m4a)$/i, video: /\.(mp4|webm)$/i };
const NOME_TIPO = { imagem: 'de imagem', som: 'de som', video: 'de vídeo' };
const PAGINA_DO_SITE = /^[a-z0-9-]+\.html(\?[^\s"'<>\\]*)?(#[^\s"'<>\\]*)?$/i;

// ------------------------------------------------------------ campos
const recusar = (onde, texto) => { throw new HttpError(400, `${onde}: ${texto}`); };

function texto(v, max, onde, { obrigatorio = false, linhas = false } = {}) {
    const limpo = String(v ?? '').normalize('NFC').replace(linhas ? CONTROLE_TEXTO : CONTROLE, linhas ? '' : ' ').trim();
    if (!limpo && obrigatorio) recusar(onde, 'falta escrever o texto');
    if ([...limpo].length > max) recusar(onde, `texto grande demais (máximo ${max} letras)`);
    return limpo;
}
const vazio = (v) => v === undefined || v === null || v === '';
const numero = (v, min, max, padrao) => { const n = Number(v); return vazio(v) || !Number.isFinite(n) ? padrao : Math.min(max, Math.max(min, n)); };
const umDe = (v, lista) => (lista.includes(v) ? v : lista[0]);

function arquivo(v, tipo, onde) {
    if (typeof v !== 'string' || !ARQUIVO.test(v) || !TIPO_DE[tipo].test(v)) recusar(onde, `escolha um arquivo ${NOME_TIPO[tipo]}`);
    return v;
}
function idDe(v, onde, oque) {
    if (typeof v !== 'string' || !ID.test(v)) recusar(onde, `escolha ${oque}`);
    return v;
}
function endereco(v, onde) {
    const u = String(v ?? '').trim();
    if (PAGINA_DO_SITE.test(u)) return u;
    let lido = null;
    try { lido = new URL(u); } catch { /* recusa logo abaixo */ }
    if (lido?.protocol !== 'https:' || lido.username || lido.password || u.length > 500) recusar(onde, 'o link precisa começar com https:// ou ser uma página do site (ex.: personagens.html)');
    return lido.href;
}

// ------------------------------------------------------------ ações
/** tipo -> (ação crua, onde) => só os campos conhecidos, limpos. */
const ACOES = {
    som: (a, o) => ({ arquivo: arquivo(a.arquivo, 'som', o), volume: numero(a.volume, 0, 1, 0.8), repetir: a.repetir === true, esperar: a.esperar === true, aoRepetir: umDe(a.aoRepetir, ['parar', 'reiniciar', 'sobrepor']) }),
    musica: (a, o) => ({ arquivo: arquivo(a.arquivo, 'som', o), volume: numero(a.volume, 0, 1, 0.5), repetir: a.repetir !== false }),
    trilha: (a, o) => ({ arquivo: arquivo(a.arquivo, 'som', o), volume: numero(a.volume, 0, 1, 0.7), repetir: a.repetir !== false, ate: Math.round(numero(a.ate, -1, 500, -1)) }),
    'parar-som': () => ({}),
    imagem: (a, o) => ({
        arquivo: arquivo(a.arquivo, 'imagem', o), modo: umDe(a.modo, ['janela', 'na-area', 'tela-cheia']),
        entrada: umDe(a.entrada, ['surgir', 'pular', 'girar', 'deslizar', 'susto']), duracao: duracao(a, 0), legenda: texto(a.legenda, 160, o), esperar: a.esperar === true,
    }),
    video: (a, o) => {
        const modo = umDe(a.modo, ['janela', 'tela-cheia']);
        if (vazio(a.youtube)) return { arquivo: arquivo(a.arquivo, 'video', o), modo, esperar: a.esperar === true };
        if (!/^[\w-]{11}$/.test(String(a.youtube))) recusar(o, 'link do YouTube inválido');
        return { youtube: String(a.youtube), modo, esperar: a.esperar === true };
    },
    texto: (a, o) => ({ texto: texto(a.texto, 500, o, { obrigatorio: true, linhas: true }), titulo: texto(a.titulo, 60, o), estilo: umDe(a.estilo, ['balao', 'recordatorio', 'grito', 'bilhete', 'erro-95']), duracao: duracao(a, 0), esperar: a.esperar === true }),
    'ir-pagina': (a) => ({ pagina: Math.round(numero(a.pagina, -1, 500, 0)) }),
    'ir-capitulo': (a, o) => ({ comicId: idDe(a.comicId, o, 'o gibi'), chapterId: idDe(a.chapterId, o, 'o capítulo'), pagina: vazio(a.pagina) ? null : Math.round(numero(a.pagina, -1, 500, 0)) }),
    link: (a, o) => ({ url: endereco(a.url, o), novaAba: a.novaAba !== false }),
    efeito: (a) => ({ efeito: umDe(a.efeito, ['tremer', 'flash', 'escuro', 'negativo', 'confete', 'macarrao', 'neve', 'glitch', 'zoom']), duracao: duracao(a, 1500, 20000) }),
    vibrar: (a) => ({ duracao: duracao(a, 300, 2000) }),
    conquista: (a, o) => { if (!Conquistas.idValido(a.conquista)) recusar(o, 'escolha a conquista'); return { conquista: a.conquista }; },
    copiar: (a, o) => ({ texto: texto(a.texto, 500, o, { obrigatorio: true, linhas: true }), aviso: texto(a.aviso, 80, o) }),
    'mostrar-area': (a, o) => { if (!UUID.test(String(a.area))) recusar(o, 'escolha a área que vai aparecer'); return { area: a.area }; },
    senha: (a, o) => ({ pergunta: texto(a.pergunta, 160, o, { obrigatorio: true }), resposta: texto(a.resposta, 80, o, { obrigatorio: true }), erro: texto(a.erro, 120, o) }),
    escolha: (a, o) => ({ pergunta: texto(a.pergunta, 160, o, { obrigatorio: true }), opcoes: caminhos(a.opcoes, o, true) }),
    sorteio: (a, o) => ({ opcoes: caminhos(a.opcoes, o, false) }),
};
const SO_FORA = ['senha', 'escolha', 'sorteio', 'trilha'];   // não entram dentro de uma escolha ou sorteio

function duracao(a, padrao, max = 60000) { return Math.round(numero(a.duracao, 0, max, padrao)); }

/** Caminhos de uma escolha ou de um sorteio: 2 a 6, cada um com as próprias ações (pode ser nenhuma). */
function caminhos(opcoes, onde, comTexto) {
    if (!Array.isArray(opcoes) || opcoes.length < 2 || opcoes.length > 6) recusar(onde, 'precisa de 2 a 6 opções');
    return opcoes.map((o, i) => {
        const aqui = `${onde}, opção ${i + 1}`;
        const acoes = Array.isArray(o?.acoes) ? o.acoes : [];
        if (acoes.length > 6) recusar(aqui, 'no máximo 6 ações');
        return { ...(comTexto ? { texto: texto(o?.texto, 60, aqui, { obrigatorio: true }) } : {}), acoes: acoes.map((a, k) => limparAcao(a, `${aqui}, ação ${k + 1}`, true)) };
    });
}

function limparAcao(a, onde, dentro = false) {
    if (!a || typeof a !== 'object' || !Object.hasOwn(ACOES, a.tipo)) recusar(onde, 'tipo de ação desconhecido');
    if (dentro && SO_FORA.includes(a.tipo)) recusar(onde, 'senha, escolha, sorteio e trilha não podem ficar dentro de outra escolha');
    return { tipo: a.tipo, atraso: Math.round(numero(a.atraso, 0, 60000, 0)), ...ACOES[a.tipo](a, onde) };
}

/** Valida a área inteira e separa em colunas do banco. */
function limparArea(corpo) {
    const { comicId, chapterId, pagina } = corpo;
    if (typeof comicId !== 'string' || !ID.test(comicId) || typeof chapterId !== 'string' || !ID.test(chapterId)) throw new HttpError(400, 'capítulo inválido');
    if (!Number.isInteger(pagina) || pagina < -1 || pagina > 500) throw new HttpError(400, 'página inválida');
    const c = corpo.caixa || {};
    if (![c.x, c.y, c.l, c.a].every(Number.isFinite)) throw new HttpError(400, 'caixa inválida');
    const casas = (n) => Math.round(n * 100) / 100;
    const l = casas(Math.min(100, Math.max(0.5, c.l))), a = casas(Math.min(100, Math.max(0.5, c.a)));
    const caixa = { x: casas(Math.min(100 - l, Math.max(0, c.x))), y: casas(Math.min(100 - a, Math.max(0, c.y))), l, a };
    if (!Array.isArray(corpo.acoes) || !corpo.acoes.length || corpo.acoes.length > 12) throw new HttpError(400, 'a área precisa de 1 a 12 ações');
    const data = (v, nome) => {
        if (vazio(v)) return null;
        if (!Number.isSafeInteger(v) || v < 0) throw new HttpError(400, `data de ${nome} inválida`);
        return v;
    };
    const inicia = data(corpo.inicia, 'início'), termina = data(corpo.termina, 'fim');
    if (inicia && termina && termina <= inicia) throw new HttpError(400, 'a data de fim tem que ser depois do início');
    const acoes = corpo.acoes.map((x, i) => limparAcao(x, `ação ${i + 1}`));
    // A trilha é da página inteira (e das seguintes, até `ate`): não divide a caixa com outras ações.
    const trilha = acoes.find((x) => x.tipo === 'trilha');
    if (trilha) {
        if (acoes.length > 1) throw new HttpError(400, 'a trilha da página não se mistura com outras ações');
        trilha.ate = Math.max(pagina, trilha.ate);
        Object.assign(caixa, { x: 0, y: 0, l: 100, a: 100 });
    }
    return {
        comicId, chapterId, pagina, caixa, inicia, termina, acoes,
        nome: texto(corpo.nome, 60, 'nome') || 'Área sem nome',
        ativo: corpo.ativo !== false,
        opcoes: {
            forma: umDe(corpo.forma, ['retangulo', 'elipse']),
            rotulo: texto(corpo.rotulo, 80, 'dica'),
            gatilho: trilha ? 'aparecer' : umDe(corpo.gatilho, ['clique', 'duplo', 'segurar', 'passar', 'aparecer']),
            visual: umDe(corpo.visual, ['invisivel', 'brilho', 'pulsar', 'contorno']),
            cursor: umDe(corpo.cursor, ['mao', 'lupa', 'interrogacao', 'normal']),
            repeticao: umDe(corpo.repeticao, ['sempre', 'sessao', 'uma-vez']),
            publico: umDe(corpo.publico, ['todos', 'logados', 'visitantes']),
            oculta: corpo.oculta === true,
        },
    };
}

// ------------------------------------------------------------ leitura
const ms = (v) => (v === null ? null : Number(v));
const daLinha = (l) => ({
    id: l.id, comicId: l.comic_id, chapterId: l.chapter_id, pagina: Number(l.pagina), caixa: JSON.parse(l.caixa), nome: l.nome,
    ...JSON.parse(l.opcoes), acoes: JSON.parse(l.acoes), ativo: Boolean(l.ativo), inicia: ms(l.inicia), termina: ms(l.termina),
});

/** Corta na primeira senha: a resposta e o que vem depois só saem quando o leitor acerta. `base` = índice da primeira ação. */
function ateASenha(acoes, base = 0) {
    const i = acoes.findIndex((a) => a.tipo === 'senha');
    if (i < 0) return acoes;
    const { resposta, ...senha } = acoes[i];
    return [...acoes.slice(0, i), { ...senha, passo: base + i }];
}

const valeAgora = (area, ctx) => area.ativo
    && (!area.inicia || area.inicia <= ctx.agora()) && (!area.termina || area.termina > ctx.agora())
    && (area.publico === 'todos' || (area.publico === 'logados') === Boolean(ctx.usuario));

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Freio da senha: 20 erros por área e endereço a cada 10 minutos (em memória, por processo).
const erros = new Map();
function barrarExcesso(chave, agora) {
    const t = erros.get(chave);
    if (t && agora - t.desde <= 600000 && t.n >= 20) throw new HttpError(429, 'muitas tentativas: espere uns minutos');
}
function contarErro(chave, agora) {
    if (erros.size > 5000) erros.clear();
    const t = erros.get(chave);
    if (!t || agora - t.desde > 600000) erros.set(chave, { desde: agora, n: 1 });
    else t.n++;
}

const INSERIR = 'INSERT INTO areas (id, comic_id, chapter_id, pagina, caixa, nome, opcoes, acoes, ativo, inicia, termina, atualizado_em, criado_em, criado_por)';
const DO_CAPITULO = 'SELECT * FROM areas WHERE comic_id = $1 AND chapter_id = $2';

/** A área tem de existir, e num capítulo em que a conta pode mexer. */
async function exigirAreaMinha(ctx, id) {
    const [l] = await ctx.db.query('SELECT comic_id, chapter_id FROM areas WHERE id = $1', [exigirUuid(id, 'área não encontrada')]);
    if (!l) throw new HttpError(404, 'área não encontrada (foi apagada?)');
    await exigirAutoria(ctx, l.comic_id, l.chapter_id);
}

const rotas = [
    {
        metodo: 'GET', caminho: '/api/site/areas',
        async executar(ctx) {
            const comic = ctx.url.searchParams.get('comic') || '', capitulo = ctx.url.searchParams.get('capitulo') || '';
            if (!ID.test(comic) || !ID.test(capitulo)) throw new HttpError(400, 'capítulo inválido');
            const linhas = await ctx.db.query(`${DO_CAPITULO} AND ativo ORDER BY pagina, criado_em, id`, [comic, capitulo]);
            if (!linhas.length || !(await capituloAberto(ctx, comic, capitulo))) return { areas: [] };
            return {
                areas: linhas.map(daLinha).filter((a) => valeAgora(a, ctx))
                    .map(({ nome, ativo, inicia, termina, publico, ...a }) => ({ ...a, acoes: ateASenha(a.acoes) })),
            };
        },
    },
    {
        metodo: 'POST', caminho: /^\/api\/site\/areas\/([^/]{1,64})\/senha$/,
        async executar(ctx) {
            const id = exigirUuid(ctx.params[0], 'área não encontrada');
            const { resposta, passo } = await ctx.corpo();
            const [l] = await ctx.db.query('SELECT * FROM areas WHERE id = $1', [id]);
            const area = l && daLinha(l);
            if (!area || !valeAgora(area, ctx) || !(await capituloAberto(ctx, area.comicId, area.chapterId))) throw new HttpError(404, 'área não encontrada');
            const senha = Number.isInteger(passo) ? area.acoes[passo] : null;
            if (senha?.tipo !== 'senha') throw new HttpError(400, 'passo inválido');
            const quem = `${id}|${ctx.request.headers.get('cf-connecting-ip') || ctx.usuario?.id || ''}`;
            barrarExcesso(quem, ctx.agora());   // antes de comparar: depois do limite, nem a resposta certa passa
            if (semAcento(resposta) !== semAcento(senha.resposta)) {
                contarErro(quem, ctx.agora());
                return { certo: false, acoes: [] };
            }
            return { certo: true, acoes: ateASenha(area.acoes.slice(passo + 1), passo + 1) };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/areas', autor: true,
        async executar(ctx) {
            const comic = ctx.url.searchParams.get('comic'), capitulo = ctx.url.searchParams.get('capitulo');
            if (comic && capitulo) {
                await exigirAutoria(ctx, comic, capitulo);
                return { areas: (await ctx.db.query(`${DO_CAPITULO} ORDER BY pagina, criado_em, id`, [comic, capitulo])).map(daLinha) };
            }
            const meus = await soMeus(ctx);
            const linhas = await ctx.db.query('SELECT comic_id, chapter_id, COUNT(*) AS total, COUNT(*) FILTER (WHERE ativo) AS ativas FROM areas GROUP BY comic_id, chapter_id');
            return { resumo: linhas.filter((l) => !meus || meus.has(`${l.comic_id}/${l.chapter_id}`)).map((l) => ({ comicId: l.comic_id, chapterId: l.chapter_id, total: Number(l.total), ativas: Number(l.ativas) })) };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/areas', autor: true,
        async executar(ctx) {
            const corpo = await ctx.corpo();
            const a = limparArea(corpo);
            const campos = [a.comicId, a.chapterId, a.pagina, JSON.stringify(a.caixa), a.nome, JSON.stringify(a.opcoes), JSON.stringify(a.acoes), a.ativo, a.inicia, a.termina, ctx.agora()];
            await exigirAutoria(ctx, a.comicId, a.chapterId);
            if (corpo.id) {
                await exigirAreaMinha(ctx, String(corpo.id));
                const [linha] = await ctx.db.query(
                    `UPDATE areas SET comic_id = $1, chapter_id = $2, pagina = $3, caixa = $4, nome = $5, opcoes = $6, acoes = $7, ativo = $8,
                            inicia = $9, termina = $10, atualizado_em = $11 WHERE id = $12 RETURNING *`, [...campos, corpo.id]);
                if (!linha) throw new HttpError(404, 'área não encontrada (foi apagada?)');
                return { area: daLinha(linha) };
            }
            const [linha] = await ctx.db.query(
                `${INSERIR} SELECT $12::text, $1::text, $2::text, $3::int, $4::text, $5::text, $6::text, $7::text, $8::boolean, $9::bigint, $10::bigint, $11::bigint, $11::bigint, $13::text
                  WHERE (SELECT COUNT(*) FROM areas WHERE comic_id = $1 AND chapter_id = $2) < $14::int RETURNING *`,
                [...campos, crypto.randomUUID(), ctx.usuario.id, MAX_POR_CAPITULO]);
            if (!linha) throw new HttpError(409, `este capítulo já tem ${MAX_POR_CAPITULO} áreas`);
            // Só a criação vai ao histórico: o editor salva sozinho a cada mudança.
            await registrar(ctx, 'area-nova', null, `${a.comicId}/${a.chapterId} pág. ${a.pagina + 1}: ${a.nome}`);
            return { area: daLinha(linha) };
        },
    },
    {
        metodo: 'POST', caminho: /^\/api\/admin\/areas\/([^/]{1,64})\/apagar$/, autor: true,
        async executar(ctx) {
            await exigirAreaMinha(ctx, ctx.params[0]);
            const [l] = await ctx.db.query('DELETE FROM areas WHERE id = $1 RETURNING comic_id, chapter_id, pagina, nome', [ctx.params[0]]);
            if (!l) throw new HttpError(404, 'área não encontrada');
            await registrar(ctx, 'area-rm', null, `${l.comic_id}/${l.chapter_id} pág. ${Number(l.pagina) + 1}: ${l.nome}`);
            return { ok: true };
        },
    },
];

module.exports = { rotas };
