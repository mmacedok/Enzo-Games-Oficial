// ============================================================================
// Enzo OS (admin.html): o computador de escritório da equipe. Aqui ficam a área de trabalho, as janelas, os menus e a
// lista de programas; o conteúdo de cada programa está em js/os-*.js.
// Administrador vê tudo; moderador e autor, só os programas da função deles. A API confere de novo em cada rota: esta página
// não protege nada. Todo texto vindo do banco entra com textContent.
//
// Programa: { id, nome, icone, w, h, grupo, mod?, oculto?, cru?, render(corpo, ctx, jan) }
//   jan = { titulo(t), status(...textos), aoFechar(fn), visivel() }
// ============================================================================
(() => {
    'use strict';
    const api = window.EnzoApi.exigir;
    const $ = (id) => document.getElementById(id);
    const estreito = () => matchMedia('(max-width: 720px)').matches;
    const PASTA = 'assets/admin/90/';

    // ---------------------------------------------------------------- ajudantes usados por todos os programas
    function el(tag, classe, filho) {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (filho !== undefined && filho !== null) e.append(...(Array.isArray(filho) ? filho : [filho]));
        return e;
    }
    const botao = (texto, aoClicar, classe = 'btn') => { const b = el('button', classe, texto); b.type = 'button'; b.addEventListener('click', aoClicar); return b; };
    const fmt = new Intl.NumberFormat('pt-BR');
    const n = (v) => fmt.format(Number(v) || 0);
    const figura = (nome, classe) => Object.assign(el('img', classe), { src: `${PASTA}${nome}.png`, alt: '', draggable: false });

    function quando(ms) {
        if (!ms) return '—';
        const s = Math.max(0, (Date.now() - ms) / 1000);
        if (s < 60) return 'agora';
        if (s < 3600) return `há ${Math.floor(s / 60)} min`;
        if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
        if (s < 86400 * 30) return `há ${Math.floor(s / 86400)} d`;
        return new Date(ms).toLocaleDateString('pt-BR');
    }
    const dataHora = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

    function avatar(pessoa, grande = false) {
        const a = el('span', `avatar${grande ? ' grande' : ''}`);
        if (pessoa.avatarUrl && /^https:\/\//.test(pessoa.avatarUrl)) a.style.backgroundImage = `url("${pessoa.avatarUrl.replace(/"/g, '%22')}")`;
        else a.textContent = (pessoa.name || '?').trim().charAt(0).toUpperCase();
        return a;
    }
    const pessoa = (p) => el('span', 'pessoa', [avatar(p), el('b', '', p.name || '(sem nome)')]);

    /** Tabela: colunas [{ t: título, v: (linha) => nó|texto, num?, some?, ordem?: (linha) => valor }]; aoClicar(linha) deixa a linha clicável. */
    function tabela(colunas, linhas, aoClicar) {
        const t = el('table', 'tabela'), corpo = el('tbody');
        let ordenada = null, sentido = -1;
        const encher = (lista) => corpo.replaceChildren(...lista.map((l) => {
            const tr = el('tr', aoClicar ? 'clica' : '');
            colunas.forEach((c) => tr.append(el('td', `${c.num ? 'num' : ''} ${c.some ? 'some-cel' : ''}`.trim(), c.v(l))));
            if (aoClicar) { tr.tabIndex = 0; tr.addEventListener('click', () => aoClicar(l)); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') aoClicar(l); }); }
            return tr;
        }));
        const cab = el('tr', '', colunas.map((c) => {
            const th = el('th', `${c.num ? 'num' : ''} ${c.some ? 'some-cel' : ''}`.trim());
            th.scope = 'col';
            if (!c.ordem) { th.append(c.t); return th; }
            const b = botao(c.t, () => {
                sentido = ordenada === c ? -sentido : -1;
                ordenada = c;
                for (const o of cab.children) o.removeAttribute('aria-sort');
                th.setAttribute('aria-sort', sentido < 0 ? 'descending' : 'ascending');
                encher([...linhas].sort((a, z) => { const x = c.ordem(a), y = c.ordem(z); return (x < y ? -1 : x > y ? 1 : 0) * sentido; }));
            }, '');
            b.title = 'Ordenar por esta coluna';
            th.append(b);
            return th;
        }));
        encher(linhas);
        t.append(el('thead', '', cab), corpo);
        return el('div', 'rolo', t);
    }
    const cartao = (titulo, ...filhos) => el('section', 'cartao', [el('h3', '', titulo), ...filhos]);
    /** Selos das funções de uma conta: { cargo, autor }. */
    const selosDe = (p) => [p.cargo && FUNCOES[p.cargo], p.autor && 'Autor'].filter(Boolean).map((t) => el('span', `selo-cargo selo-cargo--${t === 'Autor' ? 'autor' : p.cargo}`, t));
    const FUNCOES = { dono: 'Dono', admin: 'Administrador', moderador: 'Moderador' };
    const numeroCartao = (valor, rotulo) => el('div', 'visor', el('div', 'numero', [typeof valor === 'string' ? valor : n(valor), el('small', '', rotulo)]));
    const carregando = (corpo) => corpo.replaceChildren(el('p', 'vazio', 'Carregando…'));
    const falhou = (corpo, e) => corpo.replaceChildren(el('p', 'erro', `Não deu: ${e.message || e}`));

    /** Campo de busca com atraso; chama aoMudar(texto). */
    function busca(placeholder, aoMudar) {
        const i = el('input', 'campo');
        Object.assign(i, { type: 'search', placeholder });
        i.setAttribute('aria-label', placeholder);
        let t = 0;
        i.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => aoMudar(i.value.trim()), 250); });
        return i;
    }

    /** Abas: itens [{ id, nome }]; aoEscolher(id, painel). Devolve { no, ir(id) }. */
    function abas(itens, aoEscolher) {
        const barra = el('div', 'abas'), painel = el('div', 'aba-painel');
        barra.setAttribute('role', 'tablist');
        painel.setAttribute('role', 'tabpanel');
        const ir = (id) => {
            for (const b of barra.children) { const sim = b.dataset.id === id; b.setAttribute('aria-selected', String(sim)); b.tabIndex = sim ? 0 : -1; }
            aoEscolher(id, painel);
        };
        for (const i of itens) {
            const b = botao(i.nome, () => ir(i.id), 'aba');
            b.dataset.id = i.id;
            b.setAttribute('role', 'tab');
            barra.append(b);
        }
        barra.addEventListener('keydown', (e) => {
            const passo = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
            if (!passo) return;
            const todas = [...barra.children];
            const alvo = todas[(todas.indexOf(document.activeElement) + passo + todas.length) % todas.length];
            alvo.focus(); alvo.click();
        });
        return { no: el('div', '', [barra, painel]), ir };
    }

    /** Caixa de diálogo do sistema. botoes: [{ texto, valor, classe? }]. Resolve com o valor (null = Esc). */
    function dialogo({ titulo, conteudo, icone = 'ic-info', botoes = [{ texto: 'OK', valor: true, classe: 'principal' }], larga = false }) {
        return new Promise((ok) => {
            const d = el('dialog', `caixa${larga ? ' caixa--larga' : ''}`);
            d.setAttribute('aria-label', titulo);
            let valor = null;
            d.append(el('div', 'caixa-titulo', titulo),
                el('div', 'caixa-corpo', [larga ? '' : figura(icone), conteudo instanceof Node ? conteudo : el('div', '', conteudo)]),
                el('div', 'caixa-botoes', botoes.map((b) => botao(b.texto, () => { valor = b.valor; d.close(); }, `btn ${b.classe || ''}`))));
            d.addEventListener('close', () => { d.remove(); ok(valor); });
            d.fechar = (v) => { valor = v; d.close(); };
            document.body.append(d);
            d.showModal();
            if (!larga) d.querySelector('.caixa-botoes .btn').focus();
        });
    }
    const confirmar = (texto, acao = 'Sim', titulo = 'Tem certeza?') => dialogo({ titulo, conteudo: texto, icone: 'ic-alerta', botoes: [{ texto: acao, valor: true, classe: 'principal' }, { texto: 'Cancelar', valor: null }] });
    const alertar = (texto, titulo = 'Enzo OS', icone = 'ic-erro') => dialogo({ titulo, conteudo: texto, icone });

    // Catálogo do site (uma leitura por visita): nomes de gibi e capítulo em qualquer programa.
    let catalogoPronto = null;
    function catalogo(denovo = false) {
        if (denovo || !catalogoPronto) catalogoPronto = fetch('data/database.json', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('não consegui ler o catálogo'); return r.json(); });
        return catalogoPronto;
    }
    const bonito = (id) => String(id).replace(/[-_]+/g, ' ').replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
    /** "Enzo Games 3" (série) ou "Degustador · cap. 2" (spin-off). `base` = catálogo, ou null. */
    function nomeCapitulo(base, comicId, chapterId) {
        const c = base?.comics.find((x) => x.id === comicId);
        const titulo = c?.title || bonito(comicId);
        return String(chapterId).startsWith(comicId) ? titulo.replace(/^Capítulo (\d+)$/, 'Enzo Games $1') : `${titulo} · cap. ${chapterId}`;
    }

    const util = { el, botao, api, tabela, n, figura, quando, dataHora, avatar, pessoa, cartao, numeroCartao, carregando, falhou, busca, abas, dialogo, confirmar, alertar, catalogo, nomeCapitulo, selosDe };

    // ---------------------------------------------------------------- programas
    // admin vê tudo; moderador e autor veem os programas com `mod` e `autor` (a mesma pessoa pode ter as duas funções).
    const estado = { eu: null, admin: false, mod: false, autor: false };
    const podeAbrir = (a) => estado.admin || (estado.mod && a.mod) || (estado.autor && a.autor);
    /** Capítulos em que a conta pode mexer: null = todos; senão um Set de "gibi/capítulo" (só os que têm o crédito dela). */
    async function meusCapitulos({ moderador = false } = {}) {
        if (estado.admin || (moderador && estado.mod)) return null;
        const { creditos } = await api('/api/admin/autores');
        return new Set(creditos.filter((c) => c.autores.some((a) => a.id === estado.eu.id)).map((c) => c.c));
    }
    const P = () => window.OsProgramas;
    const APPS = [
        { id: 'upload', nome: 'Publicar capítulo', icone: 'ic-upload', grupo: 'Publicar', w: 980, h: 660, autor: true, render: (c) => window.OsGibis.upload(c) },
        { id: 'areas', nome: 'Áreas interativas', icone: 'ic-areas', grupo: 'Publicar', w: 1120, h: 700, autor: true, render: (c, ctx, jan) => window.OsAreas.editor(c, ctx, jan) },
        { id: 'gibis', nome: 'Gibis', icone: 'ic-gibis', grupo: 'Publicar', w: 1000, h: 680, autor: true, render: (c) => window.OsGibis.gibis(c, estado.admin) },
        { id: 'midia', nome: 'Sons e imagens', icone: 'ic-midia', grupo: 'Publicar', w: 860, h: 600, autor: true, render: (c, ctx, jan) => window.OsMidia.programa(c, jan) },
        { id: 'lancamentos', nome: 'Lançamentos', icone: 'ic-lancamentos', grupo: 'Publicar', w: 960, h: 640, mod: true, autor: true, render: (c) => window.OsEquipe.lancamentos(c, estado.admin) },
        { id: 'monitor', nome: 'Monitor', icone: 'ic-monitor', grupo: 'Leitores', w: 1080, h: 700, mod: true, autor: true, render: (c, ctx, jan) => window.OsMonitor.render(c, ctx, jan, estado) },
        { id: 'visao', nome: 'Visão geral', icone: 'ic-visao-geral', grupo: 'Leitores', w: 880, h: 620, mod: true, autor: true, render: (c) => P().visao(c, estado) },
        { id: 'cartas', nome: 'Cartas dos leitores', icone: 'ic-cartas', grupo: 'Leitores', w: 800, h: 620, mod: true, render: (c, ctx, jan) => P().cartas(c, estado, jan) },
        { id: 'feedback', nome: 'Feedback', icone: 'ic-info', grupo: 'Leitores', w: 820, h: 640, render: (c, ctx, jan) => P().feedback(c, jan) },
        { id: 'leitores', nome: 'Leitores', icone: 'ic-leitores', grupo: 'Leitores', w: 900, h: 620, mod: true, render: (c) => P().leitores(c, estado) },
        { id: 'contas', nome: 'Contas', icone: 'ic-contas', grupo: 'Leitores', w: 900, h: 620, render: (c) => P().contas(c) },
        { id: 'placares', nome: 'Placares', icone: 'ic-jogos', grupo: 'Jogos', w: 860, h: 580, render: (c, ctx, jan) => P().placares(c, jan) },
        { id: 'partidas', nome: 'Batalha online', icone: 'ic-batalha', grupo: 'Jogos', w: 900, h: 600, render: (c) => P().partidas(c) },
        { id: 'equipe', nome: 'Equipe e funções', icone: 'ic-equipe', grupo: 'Sistema', w: 760, h: 520, render: (c) => P().equipe(c) },
        { id: 'acessos', nome: 'Acessos', icone: 'ic-acessos', grupo: 'Sistema', w: 960, h: 600, render: (c) => P().acessos(c) },
        { id: 'historico', nome: 'Histórico', icone: 'ic-log', grupo: 'Sistema', w: 860, h: 580, mod: true, render: (c) => P().historico(c) },
        { id: 'terminal', nome: 'Terminal', icone: 'ic-terminal', grupo: 'Sistema', w: 900, h: 600, cru: true, render: (c, ctx) => Object.assign(el('iframe'), { src: ctx?.url || 'terminal.html', title: 'Linha de comando' }) },
        { id: 'aparencia', nome: 'Aparência', icone: 'ic-aparencia', grupo: 'Sistema', w: 720, h: 560, mod: true, autor: true, render: (c) => aparencia(c) },
        { id: 'perfil', nome: 'Perfil', icone: 'ic-contas', w: 880, h: 640, oculto: true, render: (c, ctx) => window.OsEquipe.perfil(c, ctx.id) },
    ];
    const GRUPOS = ['Publicar', 'Leitores', 'Jogos', 'Sistema'];
    const visiveis = () => APPS.filter((a) => !a.oculto && podeAbrir(a));

    const abrirTerminal = (cmd = '') => abrir('terminal', { url: `terminal.html?t=${Date.now()}${cmd ? `#cmd=${encodeURIComponent(cmd)}` : ''}` });
    const abrirPerfil = (id) => abrir('perfil', { id });

    // ---------------------------------------------------------------- aparência
    const CORES = [['escritorio', 'Escritório'], ['contabilidade', 'Contabilidade'], ['ameixa', 'Ameixa'], ['plantao', 'Plantão noturno']];
    const PAPEIS = [['escritorio', 'Escritório'], ['nuvens', 'Nuvens'], ['carpete', 'Carpete'], ['liso', 'Cor lisa'], ['hacker', 'Hacker verde'], ['degustador', 'Degustador da Noite'], ['cacada', 'Caçada'], ['batalha', 'Batalha dos Torados'], ['zezoverso', 'ZeZoVerso']];
    const raiz = document.documentElement;
    const guardar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch { /* sem armazenamento */ } };
    const ler = (chave) => { try { return localStorage.getItem(chave); } catch { return null; } };

    function vestir(cores, papel) {
        raiz.dataset.cores = CORES.some(([id]) => id === cores) ? cores : 'escritorio';
        raiz.dataset.papel = PAPEIS.some(([id]) => id === papel) ? papel : 'escritorio';
        guardar('enzoOsCores', raiz.dataset.cores);
        guardar('enzoOsPapel', raiz.dataset.papel);
    }
    function aparencia(corpo) {
        const opcao = (atual, id, nome, amostra, aoEscolher) => {
            const b = botao([amostra, nome], () => { aoEscolher(); aparencia(corpo); }, 'papel-opcao');
            b.setAttribute('aria-pressed', String(atual === id));
            return b;
        };
        const cores = CORES.map(([id, nome]) => {
            const a = el('span', 'cor-opcao', el('i'));
            // As cores de cada esquema só existem no CSS do <html>: a amostra copia de lá.
            const antes = raiz.dataset.cores;
            raiz.dataset.cores = id;
            const estilo = getComputedStyle(raiz);
            for (const v of ['--face', '--titulo', '--mesa']) a.style.setProperty(v, estilo.getPropertyValue(v));
            raiz.dataset.cores = antes;
            return opcao(antes, id, nome, a, () => vestir(id, raiz.dataset.papel));
        });
        const papeis = PAPEIS.map(([id, nome]) => {
            const a = el('span', 'papel');
            const arquivo = ['escritorio', 'nuvens', 'carpete'].includes(id) ? `90/papel-${id}` : `papel-${id}`;
            a.style.backgroundImage = id === 'liso' ? 'none' : `url(assets/admin/${arquivo}.webp)`;
            a.style.backgroundSize = id === 'carpete' ? '96px' : '';
            return opcao(raiz.dataset.papel, id, nome, a, () => vestir(raiz.dataset.cores, id));
        });
        corpo.replaceChildren(cartao('Cores das janelas', el('div', 'papeis', cores)), cartao('Papel de parede', el('div', 'papeis', papeis)));
    }

    // ---------------------------------------------------------------- janelas
    const janelas = new Map();   // id -> { app, no, tarefa, corpo, rodar, jan }
    let zTopo = 10, cascata = 0;
    const posicoes = (() => { try { return JSON.parse(ler('enzoOsJanelas')) || {}; } catch { return {}; } })();

    function focar(j) {
        janelas.forEach((o) => { o.no.classList.toggle('foco', o === j); o.tarefa.classList.toggle('foco', o === j); });
        if (!j) return;
        j.no.classList.remove('mini');
        j.no.style.zIndex = ++zTopo;
    }
    function minimizar(j) {
        j.no.classList.add('mini');
        const resto = [...janelas.values()].filter((o) => !o.no.classList.contains('mini')).sort((a, b) => b.no.style.zIndex - a.no.style.zIndex);
        focar(resto[0] || null);
    }
    function lembrar(j) {
        if (estreito() || !j.no.isConnected || j.no.classList.contains('mini')) return;
        const max = j.no.classList.contains('max');
        posicoes[j.app.id] = { ...(max ? posicoes[j.app.id] : { x: j.no.offsetLeft, y: j.no.offsetTop, l: j.no.offsetWidth, a: j.no.offsetHeight }), max };
        guardar('enzoOsJanelas', JSON.stringify(posicoes));
    }
    async function fechar(j) {
        if (await j.sair?.() === false) return;   // o programa pode segurar (ex.: envio pela metade)
        lembrar(j);
        j.limpar.splice(0).forEach((f) => f());
        j.no.remove(); j.tarefa.remove();
        janelas.delete(j.app.id);
        focar([...janelas.values()].filter((o) => !o.no.classList.contains('mini')).sort((a, b) => b.no.style.zIndex - a.no.style.zIndex)[0] || null);
    }

    const glifo = (d) => { const s = el('span'); s.innerHTML = `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="${d}"/></svg>`; return s.firstChild; };
    const GLIFOS = { atualizar: 'M8.5 3.2A4 4 0 1 0 9 6M9 .8v2.8H6.2', mini: 'M1 8.5h6', max: 'M1 1.5h8v7H1zM1 2.7h8', fechar: 'M1.5 1.5l7 7M8.5 1.5l-7 7' };

    function abrir(id, ctx) {
        const app = APPS.find((a) => a.id === id);
        if (!app || !podeAbrir(app)) return;
        const ja = janelas.get(id);
        if (ja) {
            focar(ja);
            if (ctx) ja.rodar(ctx);
            return;
        }
        const area = $('janelas');
        const lembrada = posicoes[id];
        const no = el('div', 'janela');
        no.setAttribute('role', 'dialog'); no.setAttribute('aria-label', app.nome);
        const larg = Math.min(lembrada?.l || app.w, area.clientWidth - 8), alt = Math.min(lembrada?.a || app.h, area.clientHeight - 8);
        const passo = (cascata++ % 7) * 26;
        const x = lembrada?.x ?? Math.max(0, Math.min(area.clientWidth - larg - 8, 110 + passo));
        const y = lembrada?.y ?? Math.max(0, Math.min(area.clientHeight - alt - 8, 14 + passo));
        Object.assign(no.style, { width: `${larg}px`, height: `${alt}px`, left: `${Math.min(x, area.clientWidth - 80)}px`, top: `${Math.max(0, Math.min(y, area.clientHeight - 40))}px` });
        if (lembrada?.max) no.classList.add('max');

        const j = { app, no, ctx, limpar: [], sair: null };
        const titulo = el('span', 'jan-titulo', app.nome);
        const status = el('div', 'barra-status');
        const corpo = el('div', `jan-corpo${app.cru ? ' cru' : ''}`);
        const ctrl = (nome, rotulo, fn, classe = '') => { const b = botao(glifo(GLIFOS[nome]), fn, classe); b.title = rotulo; b.setAttribute('aria-label', rotulo); return b; };
        const trocarMax = () => { lembrar(j); no.classList.toggle('max'); lembrar(j); };
        const sistema = botao(figura(app.icone, 'jan-ico'), (e) => {
            const r = e.currentTarget.getBoundingClientRect();
            menuEm(r.left, r.bottom, [
                { texto: 'Atualizar', fn: () => j.rodar() }, null,
                { texto: 'Minimizar', fn: () => minimizar(j) }, { texto: no.classList.contains('max') ? 'Restaurar' : 'Maximizar', fn: trocarMax }, null,
                { texto: 'Fechar', fn: () => fechar(j) },
            ]);
        }, 'jan-sistema');
        sistema.setAttribute('aria-label', 'Menu da janela');
        const barra = el('div', 'jan-barra', [sistema, titulo, el('div', 'jan-botoes', [
            ...(app.cru ? [] : [ctrl('atualizar', 'Atualizar', () => j.rodar())]),
            ctrl('mini', 'Minimizar', () => minimizar(j)), ctrl('max', 'Maximizar', trocarMax, 'maximizar'), ctrl('fechar', 'Fechar', () => fechar(j), 'fechar'),
        ])]);
        no.append(barra, corpo, status);
        area.append(no);

        j.corpo = corpo;
        j.tarefa = botao([figura(app.icone, 'mini-ico'), el('span', '', app.nome)], () => { if (no.classList.contains('foco')) minimizar(j); else focar(j); }, 'tarefa');
        j.tarefa.title = app.nome;
        $('tarefas').append(j.tarefa);
        janelas.set(id, j);
        j.jan = {
            titulo: (t) => { titulo.textContent = t ? `${t} - ${app.nome}` : app.nome; },
            status: (...textos) => status.replaceChildren(...textos.filter((t) => t !== null && t !== undefined).map((t) => el('span', '', t))),
            aoFechar: (fn) => j.limpar.push(fn),
            antesDeFechar: (fn) => { j.sair = fn; },
            visivel: () => no.isConnected && !no.classList.contains('mini') && !document.hidden,
            focada: () => no.classList.contains('foco'),
        };
        j.rodar = async (novo = j.ctx) => {
            if (await j.sair?.() === false || !no.isConnected) return;   // o programa ainda tem o que salvar
            j.ctx = novo;
            j.limpar.splice(0).forEach((f) => f());
            j.sair = null;
            j.jan.titulo(''); status.replaceChildren();
            if (!app.cru) carregando(corpo);
            const dentro = app.render(corpo, j.ctx, j.jan);
            if (dentro instanceof Node) corpo.replaceChildren(dentro);
            else dentro?.catch?.((x) => falhou(corpo, x));
        };

        no.addEventListener('pointerdown', () => { if (!no.classList.contains('foco')) focar(j); }, true);
        new ResizeObserver(() => { clearTimeout(j.relogio); j.relogio = setTimeout(() => lembrar(j), 400); }).observe(no);
        barra.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) trocarMax(); });
        barra.addEventListener('pointerdown', (e) => {
            if (e.button || e.target.closest('button') || no.classList.contains('max') || estreito()) return;
            const x0 = e.clientX - no.offsetLeft, y0 = e.clientY - no.offsetTop;
            barra.setPointerCapture(e.pointerId);
            const mover = (m) => {
                no.style.left = `${Math.max(-no.offsetWidth + 80, Math.min(area.clientWidth - 80, m.clientX - x0))}px`;
                no.style.top = `${Math.max(0, Math.min(area.clientHeight - 30, m.clientY - y0))}px`;
            };
            const soltar = () => { barra.removeEventListener('pointermove', mover); for (const t of ['pointerup', 'pointercancel']) barra.removeEventListener(t, soltar); lembrar(j); };
            barra.addEventListener('pointermove', mover);
            for (const t of ['pointerup', 'pointercancel']) barra.addEventListener(t, soltar);
        });
        focar(j);
        j.rodar();
    }

    /** Arruma as janelas abertas: 'cascata' ou 'lado' (em grade). */
    function organizar(como) {
        const abertas = [...janelas.values()].filter((j) => !j.no.classList.contains('mini'));
        if (!abertas.length) return;
        const { clientWidth: L, clientHeight: A } = $('janelas');
        const colunas = Math.ceil(Math.sqrt(abertas.length)), linhas = Math.ceil(abertas.length / colunas);
        abertas.forEach((j, i) => {
            j.no.classList.remove('max');
            const pos = como === 'lado'
                ? { left: (i % colunas) * (L / colunas), top: Math.floor(i / colunas) * (A / linhas), width: L / colunas, height: A / linhas }
                : { left: i * 26, top: i * 26, width: Math.min(j.app.w, L - i * 26), height: Math.min(j.app.h, A - i * 26) };
            for (const [k, v] of Object.entries(pos)) j.no.style[k] = `${Math.floor(v)}px`;
            j.no.style.zIndex = ++zTopo;
            lembrar(j);
        });
        focar(abertas.at(-1));
    }

    // ---------------------------------------------------------------- menus
    let menuAberto = null;
    const fecharMenu = () => { menuAberto?.remove(); menuAberto = null; };
    /** Menu de contexto em (x, y). itens: { texto, fn, desligado? } ou null (linha). */
    function menuEm(x, y, itens) {
        fecharMenu();
        const m = el('div', 'menu', itens.map((i) => {
            if (!i) return el('hr');
            const b = botao(i.texto, () => { fecharMenu(); i.fn(); }, '');
            b.disabled = Boolean(i.desligado);
            return b;
        }));
        m.setAttribute('role', 'menu');
        $('os').append(m);
        m.style.left = `${Math.max(0, Math.min(x, innerWidth - m.offsetWidth - 2))}px`;
        m.style.top = `${Math.max(0, Math.min(y, innerHeight - m.offsetHeight - 2))}px`;
        menuAberto = m;
        setas(m);
        m.querySelector('button:not(:disabled)')?.focus();
    }
    function setas(menu) {
        menu.addEventListener('keydown', (e) => {
            const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (!passo) return;
            e.preventDefault();
            const b = [...menu.querySelectorAll('button:not(:disabled)')];
            b[(b.indexOf(document.activeElement) + passo + b.length) % b.length].focus();
        });
    }
    function iniciar(abrirMenu) {
        $('iniciar-menu').hidden = !abrirMenu;
        $('iniciar').setAttribute('aria-expanded', String(abrirMenu));
        if (abrirMenu) $('iniciar-menu').querySelector('button')?.focus({ preventScroll: true });
    }

    function montarMesa() {
        $('mesa').replaceChildren(...visiveis().map((a) => {
            const b = el('button', 'icone', [figura(a.icone, 'arte'), el('span', 'nome', a.nome)]);
            b.type = 'button';
            b.addEventListener('dblclick', () => abrir(a.id));
            b.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); abrir(a.id); } });
            b.addEventListener('click', () => { if (matchMedia('(pointer: coarse)').matches) abrir(a.id); else b.focus(); });   // no toque, um toque abre
            return b;
        }));
        const item = (icone, nome, fn) => botao([figura(icone, 'mini-ico'), nome], () => { iniciar(false); fn(); }, '');
        const lista = el('div');
        for (const g of GRUPOS) {
            const apps = visiveis().filter((a) => a.grupo === g);
            if (apps.length) lista.append(el('p', 'iniciar-grupo', g), ...apps.map((a) => item(a.icone, a.nome, () => abrir(a.id))));
        }
        lista.append(el('hr'), item('ic-site', 'Sair para o site', () => { location.href = 'index.html'; }));
        $('iniciar-menu').replaceChildren(el('div', 'iniciar-faixa', el('span', '', 'Enzo OS 95')), lista);
        setas($('iniciar-menu'));
    }

    $('iniciar').addEventListener('click', () => iniciar($('iniciar-menu').hidden));
    document.addEventListener('pointerdown', (e) => {
        if (!e.target.closest('#iniciar-menu, #iniciar')) iniciar(false);
        if (!e.target.closest('.menu')) fecharMenu();
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { fecharMenu(); if (!$('iniciar-menu').hidden) { iniciar(false); $('iniciar').focus(); } } });
    $('os').addEventListener('contextmenu', (e) => {
        if (e.defaultPrevented || !e.target.closest('.mesa, .papel, .barra-tarefas')) return;
        e.preventDefault();
        const nenhuma = !janelas.size;
        menuEm(e.clientX, e.clientY, [
            { texto: 'Janelas em cascata', fn: () => organizar('cascata'), desligado: nenhuma },
            { texto: 'Janelas lado a lado', fn: () => organizar('lado'), desligado: nenhuma },
            { texto: 'Minimizar tudo', fn: () => janelas.forEach(minimizar), desligado: nenhuma }, null,
            { texto: 'Aparência…', fn: () => abrir('aparencia') },
        ]);
    });

    // ---------------------------------------------------------------- bandeja
    const tique = () => { const d = new Date(); $('relogio').textContent = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); $('relogio').title = d.toLocaleDateString('pt-BR', { dateStyle: 'full' }); };
    async function contarOnline() {
        if (document.hidden) return;
        try {
            const { online } = await api(`/api/admin/monitor/aovivo?depois=${Number.MAX_SAFE_INTEGER}`);
            $('online').textContent = `${n(online)} no site`;
            $('online').hidden = false;
        } catch { $('online').hidden = true; }
    }

    // ---------------------------------------------------------------- começo
    function aviso(titulo, texto, acao) {
        const a = $('aviso');
        a.replaceChildren(el('div', 'caixa', [el('div', 'caixa-titulo', titulo), el('div', 'caixa-corpo', [figura('ic-alerta'), el('div', '', texto)]), el('div', 'caixa-botoes', acao ? [acao] : [])]));
        a.hidden = false;
    }
    async function ligar() {
        vestir(ler('enzoOsCores'), ler('enzoOsPapel'));
        tique(); setInterval(tique, 15000);
        let eu;
        try {
            const config = await api('/api/auth/config');
            if (!config.enabled) { aviso('Login desligado', 'O login está desligado neste servidor.'); return; }
            eu = await api('/api/auth/me');
        } catch (x) { aviso('Sem conexão', `Não foi possível verificar a sua sessão: ${x.message}`, botao('Tentar de novo', () => location.reload())); return; }
        const voltar = Object.assign(el('a', 'btn', 'Ir para o site'), { href: 'index.html' });
        if (!eu.loggedIn) { aviso('Sem sessão', 'Entre na sua conta pelo site e depois volte aqui.', voltar); return; }
        if (!eu.admin && eu.cargo !== 'moderador' && !eu.autor) { aviso('Acesso negado', 'Esta área é só para a equipe.', voltar); return; }
        estado.eu = eu.user;
        Object.assign(estado, { admin: eu.admin, mod: eu.cargo === 'moderador', autor: eu.autor });
        montarMesa();
        $('online').addEventListener('click', () => abrir('monitor', { aba: 'aovivo' }));
        if (estado.admin || estado.mod) { contarOnline(); setInterval(contarOnline, 60000); }
        const pedido = new URLSearchParams(location.search).get('abrir');
        abrir(visiveis().some((a) => a.id === pedido) ? pedido : 'visao');
    }

    window.EnzoOS = { abrir, meusCapitulos, abrirTerminal, abrirPerfil, menuEm, util };
    ligar();
})();
