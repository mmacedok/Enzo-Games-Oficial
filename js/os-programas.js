// ============================================================================
// Programas simples do Enzo OS: Visão geral, Leitores, Contas, Equipe, Acessos, Batalha online, Placares,
// Cartas dos leitores e Histórico. Todo texto vindo do banco entra com textContent.
// ============================================================================
(() => {
    'use strict';
    const U = () => window.EnzoOS.util;

    /** Baixa as linhas em CSV (o Excel brasileiro separa por ponto e vírgula). */
    function baixarCsv(nome, colunas, linhas) {
        const campo = (v) => {
            const t = String(v ?? '');
            const seguro = /^[=+\-@\t\r]/.test(t) && !/^-?\d+([.,]\d+)?$/.test(t) ? `'${t}` : t;   // texto de leitor não vira fórmula
            return /[";\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
        };
        const texto = [colunas.map((c) => campo(c[0])), ...linhas.map((l) => colunas.map((c) => campo(c[1](l))))].map((l) => l.join(';')).join('\r\n');
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([`﻿${texto}`], { type: 'text/csv' })), download: `${nome}-${new Date().toISOString().slice(0, 10)}.csv` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }

    // ---------------------------------------------------------------- Visão geral
    async function visao(corpo, estado) {
        const { el, botao, api, n, tabela, cartao, numeroCartao, quando, catalogo, nomeCapitulo } = U();
        const doSite = estado.admin || estado.mod;   // quem só é autor vê os próprios capítulos, sem os números do site
        const [base, resumo, gibis, geral, historia] = await Promise.all([
            catalogo().catch(() => null), doSite ? api('/api/admin/monitor/resumo?dias=1&semEquipe=1') : null, api('/api/admin/monitor/gibis?dias=7&semEquipe=1'),
            estado.admin ? api('/api/admin/overview') : null, estado.mod ? api('/api/admin/log') : null,
        ]);
        const log = (geral || historia)?.log.slice(0, 8);
        const nome = (estado.eu.firstName || estado.eu.name || '').split(' ')[0];
        const h = resumo?.atual;
        const soma = (campo) => gibis.capitulos.reduce((s, c) => s + c[campo], 0);
        const numeros = h
            ? [numeroCartao(resumo.online, 'no site agora'), numeroCartao(h.visitantes, 'visitantes hoje'), numeroCartao(h.capitulos, 'capítulos abertos hoje')]
            : [numeroCartao((await window.EnzoOS.meusCapitulos()).size, 'capítulos seus'), numeroCartao(soma('aberturas'), 'aberturas em 7 dias'), numeroCartao(soma('terminaram'), 'leram até o fim'), numeroCartao(soma('sempre'), 'aberturas desde o início')];
        if (geral) numeros.push(numeroCartao(geral.numeros.contas, 'contas'), numeroCartao(geral.numeros.ativos_7d, 'contas ativas em 7 dias'), numeroCartao(geral.numeros.partidas, 'partidas no ranking'));
        const top = gibis.capitulos.filter((c) => c.aberturas).sort((a, b) => b.aberturas - a.aberturas).slice(0, 8);
        const { abrir } = window.EnzoOS;
        corpo.replaceChildren(
            el('h2', 'saudacao', `Olá, ${nome}!`),
            el('div', 'ferramentas', [
                ...(estado.admin || estado.autor ? [botao('Publicar capítulo', () => abrir('upload')), botao('Áreas interativas', () => abrir('areas'))] : []),
                ...(doSite ? [botao('Cartas dos leitores', () => abrir('cartas'))] : []),
                botao('Monitor', () => abrir('monitor')), botao('Lançamentos', () => abrir('lancamentos')),
            ]),
            el('div', 'grade', numeros),
            el('div', log ? 'duas' : '', [
                cartao(doSite ? 'Mais lidos em 7 dias' : 'Seus capítulos em 7 dias', top.length ? tabela([
                    { t: 'Capítulo', v: (l) => nomeCapitulo(base, l.comicId, l.chapterId) },
                    { t: 'Aberturas', num: true, v: (l) => n(l.aberturas) }, { t: 'Terminaram', num: true, v: (l) => n(l.terminaram) },
                ], top, (l) => abrir('monitor', { capitulo: l })) : el('p', 'vazio', 'Nenhum capítulo aberto nesta semana.')),
                !log ? '' : cartao('O que a equipe fez', log.length ? tabela([
                    { t: 'Quem', v: (l) => l.admin }, { t: 'O quê', v: (l) => [nomeAcao(l.acao), l.alvoNome || l.alvo, l.detalhe].filter(Boolean).join(' · ') }, { t: 'Quando', some: true, v: (l) => quando(l.em) },
                ], log) : el('p', 'vazio', 'Nenhuma ação registrada.')),
            ]));
    }

    // ---------------------------------------------------------------- Feedback
    /** O que os leitores mandaram (js/feedback.js). "Copiar para a IA" leva o relatório inteiro, pronto para colar na conversa. */
    async function feedback(corpo, jan) {
        const { el, botao, api, quando, abas, carregando, falhou, confirmar, alertar } = U();
        let situacao = 'aberto', painel = null;
        const copiar = async (b, texto) => {
            const antes = b.textContent;
            try { await navigator.clipboard.writeText(texto); b.textContent = 'Copiado!'; setTimeout(() => { b.textContent = antes; }, 1500); } catch { alertar('O navegador não deixou copiar. Abra "Ver tudo" e copie à mão.'); }
        };
        async function mostrar() {
            carregando(painel);
            try {
                const d = await api(`/api/admin/feedback?situacao=${situacao}`);
                jan.status(d.abertos === 1 ? '1 aberto' : `${d.abertos} abertos`);
                const mudar = (f, fn) => async () => { try { await fn(f); mostrar(); } catch (e) { alertar(e.message); } };
                const cartoes = d.feedbacks.map((f) => {
                    const copia = botao('Copiar para a IA', () => copiar(copia, f.relatorio), 'btn principal');
                    const tudo = el('details', '', [el('summary', '', 'Ver tudo'), el('pre', 'feedback-relatorio', f.relatorio)]);
                    return el('section', 'cartao', [
                        el('h3', '', `${f.tipo} · ${f.onde}`),
                        el('p', 'feedback-texto', f.texto || '(só apontou na tela)'),
                        el('p', 'suave', `${f.quem || 'visitante'} · ${quando(f.em)}`),
                        el('div', 'ferramentas', [copia,
                            botao(situacao === 'aberto' ? 'Marcar como resolvido' : 'Reabrir', mudar(f, () => api('/api/admin/feedback/situacao', { id: f.id, situacao: situacao === 'aberto' ? 'feito' : 'aberto' }))),
                            botao('Apagar', async () => { if (await confirmar('Apagar este feedback para sempre?', 'Apagar')) mudar(f, () => api('/api/admin/feedback/apagar', { id: f.id }))(); })]),
                        tudo,
                    ]);
                });
                const todos = botao(`Copiar todos (${d.feedbacks.length})`, () => copiar(todos, d.feedbacks.map((f) => f.relatorio).join('\n\n---\n\n')));
                painel.replaceChildren(el('div', 'ferramentas', [botao('↻ Atualizar', mostrar), ...(d.feedbacks.length > 1 ? [todos] : [])]),
                    ...(cartoes.length ? cartoes : [el('p', 'vazio', situacao === 'aberto' ? 'Nenhum feedback aberto.' : 'Nenhum feedback resolvido.')]));
            } catch (e) { falhou(painel, e); }
        }
        const a = abas([{ id: 'aberto', nome: 'Abertos' }, { id: 'feito', nome: 'Resolvidos' }], (id, p) => { situacao = id; painel = p; mostrar(); });
        corpo.replaceChildren(a.no);
        a.ir('aberto');
    }

    /** Nome de gente para o que fica no histórico (registrar() em api/). */
    const NOMES_ACAO = {
        'area-nova': 'criou área interativa', 'area-rm': 'apagou área interativa', midia: 'enviou arquivo', 'midia-rm': 'apagou arquivo',
        publish: 'publicou', schedule: 'agendou', unpublish: 'escondeu', upload: 'enviou capítulo', 'gibi-troca': 'trocou páginas', rev: 'enviou uma Rev', 'rev-apagar': 'apagou uma Rev', 'rev-padrao': 'mudou a Rev padrão',
        ban: 'baniu', unban: 'desbaniu', kick: 'derrubou a sessão', cargo: 'mudou a função', 'autor-on': 'tornou autor', 'autor-off': 'tirou de autor', autores: 'mudou os autores', nome: 'mudou o nome', fala: 'mudou a fala do Enzo',
        'censura-on': 'liberou sem censura', 'censura-off': 'tirou o sem censura', 'de-verdade-on': 'pôs nos de verdade', 'de-verdade-off': 'tirou dos de verdade', 'early-access': 'deu acesso antecipado', 'early-revoke': 'tirou o acesso antecipado',
        grant: 'deu conquista', revoke: 'tirou conquista', 'grant-lote': 'deu conquistas', 'revoke-lote': 'tirou conquistas', reveal: 'revelou conquista', hide: 'escondeu conquista',
        'score-on': 'validou placar', 'score-off': 'invalidou placar', 'rm-score': 'apagou placar', 'comment-rm': 'apagou carta', 'comment-censor': 'passou tarja em carta',
        baralho: 'mexeu no baralho', carta: 'mexeu em carta', 'pacote-rm': 'tirou pacotes', 'deck-postar': 'postou deck', 'deck-remover': 'removeu deck', 'deck-despublicar': 'despublicou deck',
    };
    const nomeAcao = (a) => NOMES_ACAO[a] || a;

    // ---------------------------------------------------------------- Leitores (contas que leram)
    async function leitores(corpo, estado) {
        const { el, botao, api, n, tabela, pessoa, busca, carregando, falhou, quando, dataHora, avatar, catalogo, nomeCapitulo } = U();
        const base = await catalogo().catch(() => null);
        const e = { q: '', ordem: 'total', pagina: 0 };
        const lista = el('div');
        const ordenar = (texto, ordem) => { const b = botao(texto, () => { e.ordem = ordem; e.pagina = 0; carregar(); }); b.dataset.ordem = ordem; return b; };
        const ferr = el('div', 'ferramentas', [busca('Buscar leitor pelo nome…', (q) => { e.q = q; e.pagina = 0; carregar(); }), ordenar('Mais visualizações', 'total'), ordenar('Mais recentes', 'recente')]);

        async function carregar() {
            ferr.querySelectorAll('[data-ordem]').forEach((b) => b.classList.toggle('on', b.dataset.ordem === e.ordem));
            carregando(lista);
            try {
                const d = await api(`/api/admin/leituras?q=${encodeURIComponent(e.q)}&ordem=${e.ordem}&pagina=${e.pagina}`);
                if (!d.leitores.length) { lista.replaceChildren(el('p', 'vazio', e.q ? 'Ninguém com esse nome.' : 'Ninguém leu ainda desde que a contagem começou.')); return; }
                lista.replaceChildren(tabela([
                    { t: 'Leitor', v: pessoa }, { t: 'Visualizações', num: true, v: (l) => n(l.total) },
                    { t: 'Capítulos', num: true, some: true, v: (l) => n(l.capitulos) }, { t: 'Última leitura', v: (l) => quando(l.ultima) },
                ], d.leitores, ver), el('div', 'rodape-tab', [
                    el('span', 'suave', `${n(d.geral.leitores)} leitores com conta · ${n(d.geral.visualizacoes)} visualizações. Quem lê sem conta aparece no Monitor.`),
                    el('span', '', [e.pagina > 0 ? botao('‹ Anteriores', () => { e.pagina--; carregar(); }) : '', d.maisPaginas ? botao('Próximos ›', () => { e.pagina++; carregar(); }) : '']),
                ]));
            } catch (x) { falhou(lista, x); }
        }
        const voltar = () => { corpo.replaceChildren(ferr, lista); carregar(); };

        async function ver(l) {
            carregando(corpo);
            try {
                const d = await api(`/api/admin/leitores/${encodeURIComponent(l.id)}`);
                const maximo = Math.max(1, ...d.leituras.map((x) => x.visualizacoes));
                const barra = (v) => { const i = el('i'); i.style.width = `${(v / maximo) * 100}%`; return el('span', 'pessoa', [el('b', '', n(v)), el('span', 'barrinha', i)]); };
                corpo.replaceChildren(
                    el('div', 'ferramentas', [botao('‹ Leitores', voltar), estado.mod ? '' : botao('Abrir perfil', () => window.EnzoOS.abrirPerfil(d.id))]),
                    el('div', 'ficha', [avatar(d, true), el('div', '', [el('h2', '', d.name),
                        el('div', 'suave', `No site desde ${new Date(d.desde).toLocaleDateString('pt-BR')} · último acesso ${quando(d.ultimoLogin)}`),
                        el('div', 'suave', `${n(d.total)} visualizações em ${n(d.leituras.length)} capítulos`)])]),
                    d.leituras.length ? tabela([
                        { t: 'Capítulo', v: (x) => nomeCapitulo(base, x.comicId, x.chapterId) }, { t: 'Visualizações', v: (x) => barra(x.visualizacoes) },
                        { t: 'Progresso', some: true, v: (x) => (x.completo ? 'leu até o fim' : x.pagina === null ? '—' : `página ${x.pagina + 1}`) },
                        { t: 'Última vez', v: (x) => quando(x.ultima) }, { t: 'Primeira vez', some: true, v: (x) => dataHora(x.primeira) },
                    ], d.leituras) : el('p', 'vazio', 'Sem leituras registradas.'));
            } catch (x) { falhou(corpo, x); }
        }
        voltar();
    }

    // ---------------------------------------------------------------- Contas
    async function contas(corpo) {
        const { el, api, n, tabela, pessoa, busca, carregando, falhou, quando } = U();
        const lista = el('div');
        let q = '';
        corpo.replaceChildren(el('div', 'ferramentas', [busca('Buscar por nome, e-mail ou id…', (t) => { q = t; carregar(); })]), lista);
        async function carregar() {
            carregando(lista);
            try {
                const d = await api(`/api/admin/users?q=${encodeURIComponent(q)}`);
                lista.replaceChildren(d.users.length ? tabela([
                    { t: 'Conta', v: pessoa }, { t: 'E-mail', some: true, v: (u) => u.email || '—' },
                    { t: 'Função', v: (u) => (u.role === 'banned' ? el('span', 'selo-cargo ruim', 'banida') : el('span', 'pessoa', U().selosDe(u))) },
                    { t: 'Conquistas', num: true, some: true, v: (u) => n(u.conquistas) }, { t: 'Último acesso', v: (u) => quando(u.ultimoLogin) },
                ], d.users, (u) => window.EnzoOS.abrirPerfil(u.id)) : el('p', 'vazio', 'Nenhuma conta.'), d.maisPaginas ? el('p', 'suave', 'Há mais contas: refine a busca.') : '');
            } catch (x) { falhou(lista, x); }
        }
        carregar();
    }

    // ---------------------------------------------------------------- Equipe
    async function equipe(corpo) {
        const { el, botao, api, avatar, quando, cartao, selosDe } = U();
        const d = await api('/api/admin/equipe');
        corpo.replaceChildren(el('div', 'grade', d.equipe.length ? d.equipe.map((m) => el('div', 'visor', [
            el('div', 'ficha', [avatar(m, true), el('div', '', [el('h2', '', m.name), el('span', 'pessoa', selosDe(m)), el('div', 'suave', `visto ${quando(m.ultimoLogin)}`)])]),
            botao('Abrir perfil', () => window.EnzoOS.abrirPerfil(m.id))])) : [el('p', 'vazio', 'Ninguém na equipe ainda.')]),
        cartao('O que cada função pode', el('dl', 'funcoes', [
            el('dt', '', 'Administrador'), el('dd', '', 'Tudo: publicar, contas, banir, dar conquistas e funções. Só o dono cria ou tira administrador.'),
            el('dt', '', 'Moderador'), el('dd', '', 'Cartas dos leitores (tarja e apagar), banir leitores (menos quem é da equipe), Monitor do site inteiro, publicar e agendar capítulos já enviados.'),
            el('dt', '', 'Autor'), el('dd', '', 'Publica gibis e mexe só nos capítulos em que tem crédito: páginas, áreas interativas, lançamento e números deles.'),
        ])),
        el('p', 'suave', 'Para dar ou tirar uma função, abra o perfil da pessoa no programa Contas. O selo aparece para todo mundo no site. O crédito de cada capítulo fica em Gibis.'));
    }

    // ---------------------------------------------------------------- Acessos
    async function acessos(corpo) {
        const { el, api, tabela, cartao, numeroCartao, quando } = U();
        const [radar, lista] = await Promise.all([api('/api/admin/acessos/radar'), api('/api/admin/acessos')]);
        const t = radar.totais;
        corpo.replaceChildren(el('div', 'grade', [numeroCartao(t.acessos, 'acessos em 24 h'), numeroCartao(t.ips, 'endereços diferentes'), numeroCartao(t.semLogin, 'sem login')]),
            cartao('Eventos recentes', tabela([
                { t: 'Quem', v: (a) => a.nome || a.name || 'visitante' }, { t: 'O quê', v: (a) => a.evento },
                { t: 'Onde', some: true, v: (a) => [a.cidade, a.estado, a.pais].filter(Boolean).join(', ') || '—' },
                { t: 'Aparelho', some: true, v: (a) => a.aparelho || '—' }, { t: 'Quando', v: (a) => quando(a.em ?? a.criadoEm ?? a.created_at) },
            ], lista.acessos)));
    }

    // ---------------------------------------------------------------- Batalha online
    async function partidas(corpo) {
        const { el, api, n, tabela, cartao, quando } = U();
        const d = await api('/api/admin/tcg/partidas');
        const nomes = (p) => `${p.a?.name || '?'} × ${p.b?.name || '?'}`;
        corpo.replaceChildren(
            cartao('Ao vivo', d.aoVivo.length ? tabela([{ t: 'Partida', v: nomes }, { t: 'Turno', num: true, v: (p) => String(p.turnos ?? '—') }, { t: 'Desde', v: (p) => quando(p.desde) }, { t: '', v: (p) => (p.abandonada ? 'parada' : '') }], d.aoVivo) : el('p', 'vazio', 'Nenhuma partida rolando agora.')),
            cartao('Terminadas', d.partidas.length ? tabela([{ t: 'Partida', v: nomes }, { t: 'Vencedor', v: (p) => (p.empate ? 'empate' : p.vencedor?.name || '—') }, { t: 'Rodadas', num: true, some: true, v: (p) => n(p.rodadas) }, { t: 'Fim', v: (p) => quando(p.fimEm) }], d.partidas) : el('p', 'vazio', 'Nenhuma partida terminada.')));
    }

    // ---------------------------------------------------------------- Placares
    async function placares(corpo, jan) {
        const { el, botao, api, n, tabela, quando, carregando, falhou, confirmar, alertar } = U();
        const lista = el('div');
        const jogo = el('select', 'campo');
        jogo.setAttribute('aria-label', 'Jogo');
        jogo.append(new Option('Todos os jogos', ''));
        let atuais = [];
        const jogoDe = (s) => s.gameId || s.game || '—';
        corpo.replaceChildren(el('div', 'ferramentas', [jogo, botao('Salvar planilha (CSV)', () => baixarCsv('placares', [['Jogador', (s) => s.name], ['Jogo', jogoDe], ['Pontos', (s) => s.score], ['No ranking', (s) => (s.verified ? 'sim' : 'não')]], atuais))]), lista);
        jogo.addEventListener('change', () => carregar());

        const mexer = (s, rota, corpoDo) => async () => {
            if (rota === 'delete' && !await confirmar(`Apagar a partida de ${s.name} (${n(s.score)} pontos)? Não dá para desfazer.`, 'Apagar')) return;
            try { await api(`/api/admin/scores/${s.id}/${rota}`, corpoDo); carregar(); } catch (x) { alertar(x.message); }
        };
        async function carregar() {
            carregando(lista);
            try {
                atuais = (await api(`/api/admin/scores${jogo.value ? `?game=${encodeURIComponent(jogo.value)}` : ''}`)).scores;
                if (jogo.options.length === 1) [...new Set(atuais.map(jogoDe))].sort().forEach((j) => jogo.append(new Option(j, j)));
                jan.status(`${n(atuais.length)} partidas (as 100 mais recentes)`);
                lista.replaceChildren(atuais.length ? tabela([
                    { t: 'Jogador', v: (s) => s.name, ordem: (s) => s.name }, { t: 'Jogo', v: jogoDe, ordem: jogoDe },
                    { t: 'Pontos', num: true, v: (s) => n(s.score ?? s.pontos), ordem: (s) => Number(s.score ?? s.pontos) },
                    { t: 'Quando', some: true, v: (s) => quando(s.em ?? s.criadoEm ?? s.createdAt) },
                    { t: 'No ranking', v: (s) => { const b = botao(s.verified ? 'Sim' : 'Não', mexer(s, 'verify', { verified: !s.verified })); b.setAttribute('aria-pressed', String(Boolean(s.verified))); b.title = s.verified ? 'Tirar do ranking' : 'Pôr no ranking'; return b; } },
                    { t: '', v: (s) => botao('Apagar', mexer(s, 'delete', {}), 'btn perigo') },
                ], atuais) : el('p', 'vazio', 'Sem partidas.'));
            } catch (x) { falhou(lista, x); }
        }
        await carregar();
    }

    // ---------------------------------------------------------------- Cartas dos leitores (comentários de todos os capítulos)
    async function cartas(corpo, estado, jan) {
        const { el, botao, api, n, avatar, busca, carregando, falhou, dataHora, catalogo, nomeCapitulo, confirmar, alertar, dialogo } = U();
        const base = await catalogo().catch(() => null);
        const lista = el('div');
        const e = { q: '', pagina: 1 };
        corpo.replaceChildren(el('div', 'ferramentas', [busca('Buscar no texto ou pelo nome…', (q) => { e.q = q; e.pagina = 1; carregar(); })]), lista);

        /** O texto com as tarjas: o que o leitor vê preto aparece aqui marcado, mas legível. */
        function textoDe(c) {
            const p = el('p', 'carta-texto');
            let pos = 0;
            for (const [a, b] of c.trechos) { p.append(c.texto.slice(pos, a), el('mark', '', c.texto.slice(a, b))); pos = b; }
            p.append(c.texto.slice(pos));
            return p;
        }
        async function tarja(c) {
            const area = el('textarea', 'campo');
            Object.assign(area, { value: c.texto, readOnly: true, rows: 6 });
            const ok = await dialogo({ titulo: 'Passar tarja', larga: true, conteudo: el('div', '', [el('p', '', 'Selecione com o mouse o trecho que os leitores não devem ver e clique em Passar tarja.'), area]),
                botoes: [{ texto: 'Passar tarja', valor: 'sim', classe: 'principal' }, { texto: 'Cancelar', valor: null }] });
            if (!ok) return;
            if (area.selectionStart === area.selectionEnd) { alertar('Nenhum trecho selecionado.'); return; }
            await censurar(c, [...c.trechos, [area.selectionStart, area.selectionEnd]]);
        }
        async function censurar(c, trechos) {
            try { await api(`/api/admin/comments/${c.id}/censor`, { trechos }); carregar(); } catch (x) { alertar(x.message); }
        }
        async function apagar(c) {
            if (!await confirmar(`Apagar a carta de ${c.autor.name}?`, 'Apagar')) return;
            try { await api(`/api/comments/${c.id}/delete`, {}); carregar(); } catch (x) { alertar(x.message); }
        }
        async function banir(c) {
            if (!c.banido && !await confirmar(`Banir ${c.autor.name}? A conta sai do site agora e as cartas dela somem para os leitores.`, 'Banir')) return;
            try { await api(`/api/admin/users/${c.autor.id}/role`, { role: c.banido ? 'player' : 'banned' }); carregar(); } catch (x) { alertar(x.message); }
        }
        async function carregar() {
            carregando(lista);
            try {
                const d = await api(`/api/admin/cartas?q=${encodeURIComponent(e.q)}&pagina=${e.pagina}`);
                jan.status(`${n(d.total)} cartas`);
                lista.replaceChildren(...(d.cartas.length ? d.cartas.map((c) => {
                    const onde = Object.assign(el('a', '', nomeCapitulo(base, c.comicId, c.chapterId)), { href: `reader.html?${new URLSearchParams({ comic: c.comicId, chapter: c.chapterId, previa: 1 })}`, target: '_blank', rel: 'noopener' });
                    return el('article', 'carta', [
                        el('div', 'carta-topo', [el('span', 'pessoa', [avatar(c.autor), el('b', '', c.autor.name), c.banido ? el('span', 'selo-cargo ruim', 'banida') : '']), el('span', 'suave', [onde, ` · ${dataHora(c.em)}`])]),
                        textoDe(c),
                        !c.podeMexer ? el('p', 'suave', 'Carta de administrador: só outro administrador mexe.') : el('div', 'ferramentas', [botao('Passar tarja…', () => tarja(c)), c.censurado ? botao('Tirar tarjas', () => censurar(c, [])) : '', estado.admin ? botao('Ver conta', () => window.EnzoOS.abrirPerfil(c.autor.id)) : '', c.podeBanir ? botao(c.banido ? 'Desbanir' : 'Banir', () => banir(c)) : '', botao('Apagar', () => apagar(c), 'btn perigo')]),
                    ]);
                }) : [el('p', 'vazio', e.q ? 'Nenhuma carta com isso.' : 'Nenhuma carta ainda.')]),
                el('div', 'rodape-tab', [el('span', ''), el('span', '', [e.pagina > 1 ? botao('‹ Mais novas', () => { e.pagina--; carregar(); }) : '', d.maisPaginas ? botao('Mais antigas ›', () => { e.pagina++; carregar(); }) : ''])]));
            } catch (x) { falhou(lista, x); }
        }
        await carregar();
    }

    // ---------------------------------------------------------------- Histórico
    async function historico(corpo) {
        const { el, botao, api, tabela, dataHora, busca } = U();
        const { log } = await api('/api/admin/log');
        const colunas = [['Quando', (l) => dataHora(l.em)], ['Quem', (l) => l.admin], ['Ação', (l) => nomeAcao(l.acao)], ['Alvo', (l) => l.alvoNome || l.alvo || ''], ['Detalhe', (l) => l.detalhe || '']];
        const lista = el('div');
        let vistas = log;
        const mostrar = (q = '') => {
            vistas = log.filter((l) => colunas.some(([, v]) => String(v(l)).toLowerCase().includes(q.toLowerCase())));
            lista.replaceChildren(vistas.length ? tabela(colunas.map(([t, v], i) => ({ t, v, some: i > 2 })), vistas) : el('p', 'vazio', 'Nada registrado.'));
        };
        corpo.replaceChildren(el('div', 'ferramentas', [busca('Filtrar…', mostrar), botao('Salvar planilha (CSV)', () => baixarCsv('historico', colunas, vistas))]), lista);
        mostrar();
    }

    window.OsProgramas = { visao, leitores, contas, equipe, acessos, partidas, placares, cartas, feedback, historico, baixarCsv };
})();
