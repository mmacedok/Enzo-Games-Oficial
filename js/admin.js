// ============================================================================
// Painel do admin (admin.html): um terminal que conversa com /api/admin/*.
// Tudo é comando ("help" lista), mas quase tudo também é clicável: nomes abrem a conta,
// botões agem no lugar e a tela é SUBSTITUÍDA (nada de empilhar linhas): só há uma tela,
// migalhas para voltar e uma linha de aviso. Digitar continua funcionando.
// Quem não é admin só vê "acesso negado": a API responde 404 para os outros,
// então esta página não tem nada de secreto — o poder está no servidor.
// Todo texto vindo do banco entra com textContent (nunca innerHTML).
// ============================================================================
(() => {
    'use strict';

    const C = window.EnzoConquistas;
    const B = window.EnzoBaralho;
    const JOGOS = { 'flappy-enzo': 'Flappy Enzo', 'estilingue-torado': 'Estilingue (total)', 'ronda-noturna': 'Degustação Noturna' };
    const APELIDOS_JOGO = { estilingue: 'estilingue-torado', flappy: 'flappy-enzo', 'flappy-enzo': 'flappy-enzo', degustacao: 'ronda-noturna', ronda: 'ronda-noturna', 'ronda-noturna': 'ronda-noturna' };
    const APELIDOS_PACOTE = {
        est: 'estacionamento',
        estacionamento: 'estacionamento',
        tor: 'toradolandia',
        toradolandia: 'toradolandia',
        pis: 'piscina-de-macarronada',
        'piscina-de-macarronada': 'piscina-de-macarronada',
    };
    const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;

    const $ = (id) => document.getElementById(id);
    const saida = $('saida');
    const entrada = $('entrada');
    const ps = $('ps');
    const feedback = $('feedback');

    const estado = {
        eu: null,
        alvo: null,         // conta aberta (detalhe da API)
        contas: [],         // última lista de "users" (open <n>)
        partidas: [],       // última lista de partidas (hide/show/rm <n>)
        historico: [],
        posHistorico: 0,
        confirmar: null,    // ação esperando "s"
        tela: null,         // comando da tela aberta (para "atualizar")
        pilha: [],          // comandos das telas anteriores (para "voltar")
        secoes: {},         // seções dobráveis abertas/fechadas (lembra entre contas)
        numeros: null,
        apiFalhou: false,
        cargo: null,        // 'dono' | 'admin' | 'moderador'
        mod: false,         // moderador: só lançamentos e histórico
    };
    // Comandos que o moderador pode usar (a API também confere: o resto responde 404 para ele).
    const COMANDOS_DO_MODERADOR = new Set(['launch', 'log', 'help', 'whoami', 'exit', 'site', 'clear']);

    // ---------------------------------------------------------------- servidor
    const pedir = window.EnzoApi.exigir;

    // ---------------------------------------------------------------- saída
    function el(tag, classe, texto) {
        const no = document.createElement(tag);
        if (classe) no.className = classe;
        if (texto !== undefined && texto !== null) no.textContent = String(texto);
        return no;
    }

    /** Onde o conteúdo entra: a saída (boot) ou a tela atual (ou uma seção dobrável dela). */
    let destino = saida;
    let tela = null;

    function imprimir(no) {
        destino.appendChild(no);
        return no;
    }

    /** Roda `fn` imprimindo dentro de `caixa` (ex.: o corpo de uma seção). */
    function dentroDe(caixa, fn) {
        const antes = destino;
        destino = caixa;
        try { fn(); } finally { destino = antes; }
    }

    /**
     * Troca a tela inteira (não acrescenta). `caminho` são as migalhas: [[rótulo, comando?], ...].
     * `comando` fica guardado para "atualizar"; o anterior vai para a pilha do "voltar".
     */
    function novaTela(comando, caminho = []) {
        if (estado.tela && estado.tela !== comando) {
            estado.pilha.push(estado.tela);
            if (estado.pilha.length > 30) estado.pilha.shift();
        }
        estado.tela = comando;
        const migalhas = el('nav', 'migalhas');
        migalhas.setAttribute('aria-label', 'Onde estou');
        const btVoltar = el('button', 'cmd cmd--link', '‹ voltar');
        btVoltar.type = 'button';
        btVoltar.disabled = !estado.pilha.length;
        btVoltar.title = 'voltar para a tela anterior (Esc)';
        btVoltar.addEventListener('click', () => voltar());
        migalhas.appendChild(btVoltar);
        [['início', estado.mod ? 'launch' : 'status'], ...caminho].forEach(([rotulo, cmd], i, todos) => {
            if (i) migalhas.appendChild(span('migalha-sep', '›'));
            if (cmd && i < todos.length - 1) migalhas.appendChild(botao(rotulo, cmd, { link: true }));
            else migalhas.appendChild(span('migalha-atual', rotulo));
        });
        const atualizar = el('button', 'cmd cmd--link migalha-atualizar', '↻ atualizar');
        atualizar.type = 'button';
        atualizar.addEventListener('click', () => {
            const atual = estado.tela;
            estado.tela = null;
            if (atual) rodar(atual);
        });
        migalhas.appendChild(atualizar);
        tela = el('div', 'tela');
        saida.replaceChildren(migalhas, tela);
        saida.scrollTop = 0;
        destino = tela;
        return tela;
    }

    /** Uma linha só de retorno, sempre no mesmo lugar (some sozinha; a próxima substitui). */
    let apagaAviso = 0;
    function notificar(conteudo, tipo = 'ok', { fixo = false } = {}) {
        clearTimeout(apagaAviso);
        delete feedback.dataset.carregando;
        feedback.className = `feedback feedback--${tipo}`;
        feedback.replaceChildren(...[].concat(conteudo).map((p) => (p instanceof Node ? p : document.createTextNode(String(p)))));
        if (!fixo && conteudo) apagaAviso = setTimeout(() => { if (!estado.confirmar) feedback.replaceChildren(); }, tipo === 'erro' ? 9000 : 4500);
    }

    function linha(partes, classe = '') {
        const p = el('p', `l ${classe}`.trim());
        for (const parte of [].concat(partes)) {
            if (parte === null || parte === undefined || parte === false) continue;
            p.append(parte instanceof Node ? parte : document.createTextNode(String(parte)));
        }
        return imprimir(p);
    }
    const ok = (texto) => notificar(`✔ ${texto}`, 'ok');
    const aviso = (texto) => linha(texto, 'l--aviso');
    const erro = (texto) => notificar(`✖ ${texto}`, 'erro');
    const apagado = (texto) => linha(texto, 'l--apagado');
    const secao = (texto) => linha(`── ${texto} ${'─'.repeat(Math.max(4, 44 - texto.length))}`, 'l--secao');
    const span = (classe, texto) => el('span', classe, texto);

    /**
     * [rótulo] que roda um comando. Com `preencher`, só deixa o comando no prompt para
     * completar (ex.: "grant "). Com `seguro`, exige um segundo clique ("certeza?") no próprio botão.
     */
    function botao(rotulo, comando, { perigo = false, link = false, preencher = false, seguro = false } = {}) {
        const b = el('button', `cmd${perigo ? ' cmd--perigo' : ''}${link ? ' cmd--link' : ''}`, rotulo);
        b.type = 'button';
        b.title = comando;
        let armado = 0;
        b.addEventListener('click', () => {
            if (preencher) { entrada.value = comando; entrada.focus(); return; }
            if (seguro && !armado) {
                b.textContent = 'certeza?';
                b.classList.add('cmd--armado');
                armado = setTimeout(() => { armado = 0; b.textContent = rotulo; b.classList.remove('cmd--armado'); }, 3000);
                return;
            }
            clearTimeout(armado);
            armado = 0;
            b.textContent = rotulo;
            b.classList.remove('cmd--armado');
            rodar(comando);
        });
        return b;
    }
    const botaoSeguro = (rotulo, comando) => botao(rotulo, comando, { perigo: true, seguro: true });

    /** `aoClicar(i)` deixa a linha inteira clicável (além dos botões dentro dela). */
    function tabela(cabecalho, linhas, aoClicar = null) {
        const grade = el('div', `tabela${aoClicar ? ' tabela--clicavel' : ''}`);
        grade.style.gridTemplateColumns = `repeat(${cabecalho.length}, auto)`;
        for (const titulo of cabecalho) grade.appendChild(el('span', 'cab', titulo));
        for (const celulas of linhas) {
            const tr = el('div', 'tabela-linha');
            const indice = grade.querySelectorAll('.tabela-linha').length;
            for (const celula of celulas) {
                const td = el('span');
                if (aoClicar) td.addEventListener('click', (e) => { if (!e.target.closest('button, input, a')) aoClicar(indice); });
                for (const parte of [].concat(celula)) {
                    if (parte === null || parte === undefined) continue;
                    td.append(parte instanceof Node ? parte : document.createTextNode(String(parte)));
                }
                tr.appendChild(td);
            }
            grade.appendChild(tr);
        }
        return imprimir(grade);
    }

    const esperar = (ms) => new Promise((r) => setTimeout(r, calmo ? 0 : ms));
    const data = (ms) => (ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
    const duracao = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    const idCurto = (id) => String(id).slice(0, 8);
    const jogo = (id) => JOGOS[id] || id.replace(/^estilingue-torado-/, 'Estilingue fase ');
    const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || '?';

    function atualizarPrompt() {
        const pasta = estado.alvo ? `~/${primeiroNome(estado.alvo.name).toLowerCase()}` : '~';
        ps.textContent = estado.confirmar ? 'confirmar [s/N]:' : `${estado.mod ? 'mod' : 'root'}@enzo:${pasta}$`;
    }

    // ---------------------------------------------------------------- painel lateral
    function barra(parte, total, largura = 18) {
        const cheio = total > 0 ? Math.max(0, Math.min(largura, Math.round((parte / total) * largura))) : 0;
        const b = el('span', 'numero-barra');
        b.append('[', el('b', '', '|'.repeat(cheio)), '·'.repeat(largura - cheio), ']');
        return b;
    }

    function mostrarNumeros(n) {
        estado.numeros = n;
        const caixa = $('numeros');
        caixa.replaceChildren();
        const itens = [
            ['contas', n.contas, null, 'users'],
            ['ativos 7d', n.ativos_7d, n.contas, 'users'],
            ['sessões', n.sessoes, n.contas, 'users'],
            ['partidas', n.partidas, n.partidas + n.partidas_fora, 'scores'],
            ['conquistas', n.conquistas, null, 'users'],
            ['caps lidos', n.capitulos_lidos, null, 'users'],
            ['banidos', n.banidos, n.contas, 'users'],
        ];
        for (const [rotulo, valor, total, destino] of itens) {
            const item = el('button', 'numero');
            item.type = 'button';
            item.title = destino;
            item.addEventListener('click', () => rodar(destino));
            item.append(el('span', 'numero-rotulo', rotulo), el('span', 'numero-valor', valor));
            if (total !== null) item.appendChild(barra(valor, total));
            caixa.appendChild(item);
        }
    }

    function mostrarAtalhos() {
        const nav = $('atalhos');
        nav.replaceChildren(el('p', 'atalhos-titulo', 'atalhos rápidos'));
        const lista = estado.mod ? ['launch', 'log', 'help', 'exit'] : ['status', 'users', 'launch', 'upload', 'team', 'scores', 'tcg', 'log', 'help', 'exit'];
        for (const comando of lista) nav.appendChild(botao(comando, comando));
    }

    // ---------------------------------------------------------------- central de comando
    const VERBOS_DO_LOG = {
        publish: 'publicou', schedule: 'agendou', unpublish: 'escondeu', upload: 'enviou', cargo: 'mudou o cargo de',
        ban: 'baniu', unban: 'desbaniu', kick: 'derrubou', 'early-access': 'deu acesso antecipado a', 'early-revoke': 'tirou o acesso antecipado de',
    };

    /** Atalhos da central por cargo: [grupo, descrição, cor, [[ícone, título, ajuda, comando]]]. */
    function gruposDaCentral() {
        const publicar = [['🚦', 'Lançamentos', 'publica, agenda ou esconde capítulos', 'launch']];
        const historico = ['📜', 'Histórico', 'quem mudou o quê e quando', 'log'];
        const ajuda = ['❓', 'Ajuda', 'todos os comandos', 'help'];
        const site = ['🏠', 'Abrir o site', 'ver como o leitor vê', 'site'];
        if (estado.mod) return [['GIBIS', 'Publicar capítulos', '#26f3ff', [...publicar, historico]], ['AJUDA', 'Atalhos', '#a78bff', [ajuda, site]]];
        return [
            ['GIBIS', 'Publicar capítulos', '#26f3ff', [...publicar, ['📤', 'Upload de capítulos', 'arraste capa e páginas e publique', 'upload']]],
            ['LEITORES', 'Contas e equipe', '#ff3df0', [['👥', 'Leitores', 'contas, conquistas e cartas', 'users'], ['🛡', 'Equipe e cargos', 'moderadores e admins', 'team'], ['🌐', 'Acessos', 'de onde vêm as visitas', 'ips']]],
            ['PARTIDAS', 'Ranking e placares', '#5aa8ff', [['⚔️', 'Batalha online', 'histórico das partidas', 'tcg'], ['🏆', 'Placares', 'todos os jogos', 'scores'], ['🐦', 'Flappy', 'ranking do Flappy Enzo', 'scores flappy'], ['🌙', 'Degustação', 'ranking da Degustação', 'scores degustacao']]],
            ['SISTEMA', 'Estado e ajuda', '#a78bff', [['📊', 'Status', 'números e últimas ações', 'status'], historico, ajuda, site]],
        ];
    }

    function mostrarDashboard() {
        // No celular a central começa fechada: senão ela come a tela e a saída do terminal some.
        if (!estado.central && window.matchMedia('(max-width: 760px)').matches) $('dashboard').open = false;
        estado.central = true;
        const grade = $('dashboard-grid');
        grade.replaceChildren();
        grade.classList.add('central');

        const saudacao = el('div', 'central-topo');
        const nomeEu = primeiroNome(estado.eu?.name || '');
        saudacao.append(
            el('h2', 'central-ola', `Olá, ${nomeEu}`),
            el('span', 'central-cargo', estado.mod ? '🛡 moderador · lançamentos e histórico' : estado.cargo === 'dono' ? '👑 dono' : '⚙ admin'),
        );
        const numeros = el('div', 'central-numeros');
        numeros.id = 'central-numeros';
        const paineis = el('div', 'central-paineis');
        const lanc = el('section', 'central-painel central-painel--lanc');
        lanc.id = 'central-lanc';
        const ativ = el('section', 'central-painel central-painel--ativ');
        ativ.id = 'central-ativ';
        paineis.append(lanc, ativ);
        grade.append(saudacao, numeros, paineis);

        const acoes = el('div', 'central-acoes');
        for (const [titulo, descricao, cor, itens] of gruposDaCentral()) {
            const grupo = el('section', 'central-grupo');
            grupo.style.setProperty('--g', cor);
            grupo.append(el('h3', '', titulo), el('p', '', descricao));
            for (const [icone, nome, ajuda, comando] of itens) {
                const b = botao('', comando);
                b.classList.add('central-acao');
                b.append(el('span', 'central-icone', icone), el('span', 'central-texto', nome), el('small', '', ajuda));
                grupo.appendChild(b);
            }
            acoes.appendChild(grupo);
        }
        grade.appendChild(acoes);
        atualizarCentral();
    }

    let centralEmCurso = null;
    /** Preenche (ou refaz) os números e os dois painéis da central com dados de verdade. */
    function atualizarCentral() {
        if (!$('central-lanc')) return Promise.resolve();
        centralEmCurso ??= (async () => {
            const L = window.Lancamentos;
            const [catalogo, revelados, log, geral] = await Promise.all([
                fetch('data/database.json', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
                fetch('/api/site/revelados', { cache: 'no-store' }).then((r) => r.json()).catch(() => null),
                pedir('/api/admin/log').catch(() => null),
                estado.mod ? Promise.resolve(null) : pedir('/api/admin/overview').catch(() => null),
            ]);

            // ---- números
            const numeros = $('central-numeros');
            const itens = [];
            let capitulos = [];
            if (catalogo && revelados && L) {
                const idx = L.indexar({ ...revelados, meus: [] });
                for (const comic of catalogo.comics) for (const cap of comic.chapters || []) capitulos.push({ comic, cap, ...L.situacao(comic, cap, idx) });
                const conta = (e) => capitulos.filter((x) => x.estado === e).length;
                itens.push(['no ar', conta('no-ar'), 'launch', 'ok'], ['agendados', conta('agendado'), 'launch', 'ambar'], ['escondidos', conta('escondido'), 'launch', 'rosa']);
            }
            if (geral) {
                const n = geral.numeros;
                itens.unshift(['contas', n.contas, 'users', ''], ['ativos 7d', n.ativos_7d, 'users', ''], ['partidas', n.partidas, 'scores', '']);
                estado.numeros = n;
                mostrarNumeros(n);
            }
            numeros.replaceChildren(...itens.map(([rotulo, valor, destino, cor]) => {
                const b = el('button', `central-numero${cor ? ` central-numero--${cor}` : ''}`);
                b.type = 'button';
                b.addEventListener('click', () => rodar(destino));
                b.append(el('strong', '', valor), el('span', '', rotulo));
                return b;
            }));

            // ---- lançamentos: o que está agendado e o que ainda está escondido
            const painel = $('central-lanc');
            painel.replaceChildren(el('h3', '', '🚦 Lançamentos'));
            const agendados = capitulos.filter((x) => x.estado === 'agendado').sort((a, b) => a.em - b.em);
            const escondidos = capitulos.filter((x) => x.estado === 'escondido');
            const nomeCap = (x) => `${x.comic.title}${x.comic.featured === false ? ` · cap. ${x.cap.id}` : ''}`;
            const linhaLanc = (x, rotulo, classe) => {
                const b = el('button', 'central-linha');
                b.type = 'button';
                b.addEventListener('click', () => rodar('launch'));
                b.append(el('span', `central-selo central-selo--${classe}`, rotulo), el('span', 'central-linha-texto', nomeCap(x)));
                return b;
            };
            if (!agendados.length && !escondidos.length) painel.append(el('p', 'central-vazio', capitulos.length ? 'Nada esperando: tudo que existe já está no ar.' : 'Não consegui ler o catálogo.'));
            for (const x of agendados.slice(0, 4)) painel.append(linhaLanc(x, `abre ${L.formatar(x.em)}`, 'agendado'));
            for (const x of escondidos.slice(0, 5 - Math.min(agendados.length, 4) + 1)) painel.append(linhaLanc(x, 'escondido', 'escondido'));
            const resto = agendados.length + escondidos.length - painel.querySelectorAll('.central-linha').length;
            if (resto > 0) painel.append(el('p', 'central-vazio', `+ ${resto} capítulo(s) na aba lançamentos`));
            painel.append(Object.assign(botao('abrir lançamentos', 'launch'), { className: 'cmd central-mais' }));

            // ---- atividade recente
            const pa = $('central-ativ');
            pa.replaceChildren(el('h3', '', '📜 Atividade recente'));
            const recentes = (log?.log || []).slice(0, 6);
            if (!recentes.length) pa.append(el('p', 'central-vazio', 'Nenhuma ação registrada ainda.'));
            for (const l of recentes) {
                const alvo = l.alvoNome ? primeiroNome(l.alvoNome) : (l.detalhe || '');
                const linhaAtiv = el('div', 'central-ativ-linha');
                linhaAtiv.append(
                    el('span', 'central-ativ-quando', data(l.em)),
                    el('span', 'central-ativ-texto', `${primeiroNome(l.admin)} ${VERBOS_DO_LOG[l.acao] || l.acao} ${alvo}`.trim()),
                );
                pa.append(linhaAtiv);
            }
            pa.append(Object.assign(botao('ver histórico completo', 'log'), { className: 'cmd central-mais' }));
        })().catch(() => null).finally(() => { centralEmCurso = null; });
        return centralEmCurso;
    }
    window.setInterval(() => { if (!document.hidden && $('dashboard')?.open) atualizarCentral(); }, 60000);

    const quadrosAscii = [
        ['  .------.', ' (  o  o  )', '|    __    |', '|   (__)   |', ' (  ||  )', '  [====]'].join('\n'),
        ['  .------.', ' (  -  -  )', '|    __    |', '|   (__)   |', ' (  ||  )', '  [====]'].join('\n'),
        ['  .------.', ' (  o  o  )', '|    __    |', '|   (__)   |', ' (  ||  )', '  [====]'].join('\n'),
        ['  .------.', ' (  O  O  )', '|    __    |', '|   (__)   |', ' (  ||  )', '  [====]'].join('\n'),
    ];
    let quadro = 0;
    function desenharAscii() {
        $('ascii-mascote').textContent = quadrosAscii[quadro % quadrosAscii.length];
        $('dashboard-mobile-pulse').textContent = '[' + '#'.repeat((quadro % 5) + 1).padEnd(5, '.') + ']';
        const progresso = '#'.repeat((quadro % 13) + 3).padEnd(15, '.');
        const n = estado.numeros;
        $('dashboard-sinal').textContent = `+-- ENZO / TELEMETRIA ----------------+\n| LINK     ${estado.apiFalhou ? 'OFFLINE' : n ? 'ONLINE ' : 'AUTH...'}   ${String(quadro % 100).padStart(2, '0')}            |\n| CONTAS   ${String(n?.contas ?? '--').padStart(5)}                   |\n| PULSO    [${progresso}]   |\n+------------------------------------+`;
        quadro++;
    }
    desenharAscii();
    if (!calmo) setInterval(() => { if (!document.hidden) desenharAscii(); }, 650);

    // ---------------------------------------------------------------- conta aberta
    /** Marca [x]/[ ] e a grade de secretos em todas as vistas daquela conta. */
    function marcarConquista(userId, conquista, ligada) {
        for (const no of document.querySelectorAll('[data-user][data-conquista]')) {
            if (no.dataset.user !== userId || no.dataset.conquista !== conquista) continue;
            if (no.classList.contains('caixa')) { no.setAttribute('aria-checked', String(ligada)); no.textContent = ligada ? '[x]' : '[ ]'; }
            else no.setAttribute('aria-pressed', String(ligada));
        }
        if (estado.alvo?.id === userId) {
            const lista = estado.alvo.achievements.filter((a) => a.id !== conquista);
            if (ligada) lista.push({ id: conquista, em: Date.now() });
            estado.alvo.achievements = lista;
        }
    }

    function campo(userId, nome, valor) {
        for (const no of document.querySelectorAll(`[data-campo="${nome}"]`)) {
            if (no.dataset.user !== userId) continue;
            if (no.tagName === 'INPUT') no.value = valor;
            else no.textContent = valor;
        }
    }

    /** Seção dobrável: o título abre/fecha; lembra o estado entre uma conta e outra. */
    function secaoDobravel(chave, titulo, preencher, abertaPadrao = true) {
        const d = el('details', 'secao');
        d.dataset.secao = chave;
        d.open = estado.secoes[chave] ?? abertaPadrao;
        d.addEventListener('toggle', () => { estado.secoes[chave] = d.open; });
        d.appendChild(el('summary', '', titulo));
        const corpo = el('div', 'secao-corpo');
        d.appendChild(corpo);
        imprimir(d);
        dentroDe(corpo, preencher);
    }

    /** Linha de controle: rótulo, valor atual e botões que agem no lugar. */
    function acaoLinha(rotulo, valor, controles) {
        const linhaAcao = el('div', 'acao-linha');
        linhaAcao.append(el('span', 'acao-rotulo', rotulo), el('b', 'acao-valor', valor), ...controles);
        return imprimir(linhaAcao);
    }

    /** Botões −1000 … +1000 de um comando numérico (credits/dust). Os negativos pedem um 2º clique. */
    function passos(comando) {
        return [-1000, -100, -10, 10, 100, 1000].map((n) => (n < 0
            ? botaoSeguro(`−${Math.abs(n)}`, `${comando} ${n} --sim`)
            : botao(`+${n}`, `${comando} ${n}`)));
    }

    const cargoTexto = (cargo) => (cargo === 'dono' ? span('ok', '👑 dono') : cargo === 'admin' ? span('ok', '⚙ admin') : cargo === 'moderador' ? span('aviso', '🛡 moderador') : span('apagado', 'leitor'));
    /** Botões de cargo da conta aberta. Qualquer admin cria/tira moderador; só o dono mexe em admin (a API confere). */
    function botoesDeCargo(c, souEu) {
        if (souEu || c.cargo === 'dono') return [];
        const dono = estado.cargo === 'dono';
        const b = [];
        if (!c.cargo) b.push(botao('🛡 tornar moderador', 'cargo moderador'));
        if (c.cargo === 'moderador') {
            if (dono) b.push(botaoSeguro('👑 transformar em admin', 'cargo admin --sim'));
            b.push(botaoSeguro('tirar cargo', 'cargo nenhum --sim'));
        }
        if (c.cargo === 'admin' && dono) b.push(botaoSeguro('rebaixar a moderador', 'cargo moderador --sim'), botaoSeguro('tirar cargo', 'cargo nenhum --sim'));
        return b;
    }

    function mostrarConta(c) {
        const souEu = c.id === estado.eu.id;
        const banido = c.role === 'banned';
        linha([c.name, banido ? span('erro', '  [banido]') : null, c.admin ? span('ok', '  [admin]') : null], 'l--titulo');
        if (/^https:\/\//.test(c.avatarUrl || '')) {
            const img = el('img', 'avatar');
            img.src = c.avatarUrl;
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            imprimir(img);
        }
        apagado('tudo aqui age no lugar: clique nas caixas, números e botões · Esc ou ‹ voltar retorna.');

        const copiar = el('button', 'cmd cmd--link', 'copiar');
        copiar.type = 'button';
        copiar.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(c.id); notificar('✔ id copiado.', 'ok'); } catch (e) { notificar('não deu para copiar (o navegador bloqueou).', 'aviso'); }
        });
        const sessoes = span('', c.sessoes);
        sessoes.dataset.user = c.id;
        sessoes.dataset.campo = 'sessoes';
        tabela(['campo', 'valor'], [
            ['id', [idCurto(c.id), ' ', copiar]],
            ['e-mail', c.email],
            ['papel', [c.role, ' ', ...(souEu || c.admin ? [] : [banido ? botao('desbanir', 'unban') : botaoSeguro('banir', 'ban --sim')])]],
            ['cargo', [cargoTexto(c.cargo), ' ', ...botoesDeCargo(c, souEu)]],
            ['censura', [c.censuraLiberada ? span('ok', 'liberada') : span('apagado', 'travada'), ' ', c.censuraLiberada ? botao('travar', 'censura off') : botao('liberar', 'censura on')]],
            ['os de verdade', [c.deVerdade ? span('ok', 'sim') : span('apagado', 'não'), ' ', c.deVerdade ? botao('tirar', 'deverdade off') : botao('pôr', 'deverdade on')]],
            ['desde', data(c.criadoEm)],
            ['último login', data(c.ultimoLogin)],
            ['sessões ativas', [sessoes, ...(souEu ? [] : [' ', botaoSeguro('derrubar', 'kick --sim')])]],
        ]);

        const fala = el('input', 'campo-texto');
        fala.value = c.fala || '';
        fala.placeholder = '(fala do Enzo)';
        fala.maxLength = 200;
        fala.setAttribute('aria-label', 'Fala pública');
        fala.dataset.user = c.id;
        fala.dataset.campo = 'fala';
        fala.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); rodar(`fala ${fala.value.trim() || '-'}`); }
        });
        const salvar = el('button', 'cmd', 'salvar');
        salvar.type = 'button';
        salvar.addEventListener('click', () => rodar(`fala ${fala.value.trim() || '-'}`));
        const linhaFala = el('div', 'acao-linha');
        linhaFala.append(el('span', 'acao-rotulo', 'fala'), fala, salvar, botao('do Enzo', 'fala -'));
        imprimir(linhaFala);

        const tem = new Map(c.achievements.map((a) => [a.id, a.em]));
        secaoDobravel('conquistas', `conquistas ${C.LISTA.filter((d) => tem.has(d.id)).length}/${C.LISTA.length}`, () => {
            acaoLinha('em lote', '', [botao('dar todas', 'grant conquistas'), botaoSeguro('tirar todas', 'revoke conquistas --sim')]);
            tabela(['', 'id', 'nome', 'desde'], C.LISTA.map((d) => {
                const ligada = tem.has(d.id);
                const caixa = el('button', 'caixa', ligada ? '[x]' : '[ ]');
                caixa.type = 'button';
                caixa.setAttribute('role', 'checkbox');
                caixa.setAttribute('aria-checked', String(ligada));
                caixa.setAttribute('aria-label', d.titulo);
                caixa.dataset.user = c.id;
                caixa.dataset.conquista = d.id;
                caixa.addEventListener('click', () => rodar(`${caixa.getAttribute('aria-checked') === 'true' ? 'revoke' : 'grant'} ${d.id}`));
                return [caixa, d.id, d.titulo, ligada ? data(tem.get(d.id)) : span('apagado', 'bloqueada')];
            }));
        });

        const bInfo = c.baralho || { carteira: { creditos: 0, po: 0 }, pacotes: [], colecao: {}, diferentes: 0, total: 7 };
        const diferentes = bInfo.diferentes ?? (bInfo.colecao ? Object.keys(bInfo.colecao).length : 0);
        const totalCartas = bInfo.total ?? (B?.CARTAS?.length || 7);
        secaoDobravel('baralho', `baralho ${diferentes}/${totalCartas}`, () => {
            const contagemPacotes = {};
            for (const p of (bInfo.pacotes || [])) contagemPacotes[p.tipo] = (contagemPacotes[p.tipo] || 0) + 1;
            const pacotesTexto = Object.entries(contagemPacotes).map(([tipo, n]) => `${n}× ${tipo}`).join(', ') || 'nenhum';
            const tiposPacote = B?.PACOTES?.length
                ? B.PACOTES.map((p) => [p.id, p.nome || p.id])
                : [['estacionamento', 'estacionamento'], ['toradolandia', 'toradolândia'], ['piscina-de-macarronada', 'piscina']];

            acaoLinha('créditos', bInfo.carteira?.creditos ?? 0, passos('credits'));
            acaoLinha('pó', bInfo.carteira?.po ?? 0, passos('dust'));
            acaoLinha('pacotes', pacotesTexto, tiposPacote.map(([id, nome]) => botao(`+ ${nome}`, `pack ${id}`)));

            if (bInfo.pacotes?.length) {
                tabela(['pacote', 'origem', 'desde', ''], bInfo.pacotes.map((p) => [
                    p.tipo, p.origem, data(p.criadoEm), botao('tirar', `unpack ${p.id}`),
                ]));
                acaoLinha('pacotes', '', [botaoSeguro('tirar todos os pacotes', 'unpack all --sim')]);
            }

            tabela(['#', 'carta', 'raridade', 'qtd', ''], (B?.CARTAS || []).map((carta) => {
                const qtd = bInfo.colecao?.[carta.id];
                return [
                    String(carta.numero),
                    carta.nome,
                    carta.raridade,
                    qtd ? String(qtd) : span('apagado', '·'),
                    [botao('−', `card ${carta.id} -1`), ' ', botao('+', `card ${carta.id} +1`), ' ', botao('tirar', `card ${carta.id} =0`)],
                ];
            }));
            acaoLinha('coleção', '', [botao('dar as que faltam', 'cards all'), botaoSeguro('esvaziar coleção', 'cards clear --sim')]);
            if (c.deck) {
                acaoLinha('deck de batalha', `${c.deck.nome || '(sem nome)'} · ${c.deck.cartas} cartas · ${c.deck.publico ? 'LISTADO' : 'privado'}`,
                    c.deck.publico ? [botaoSeguro('tirar da lista', 'undeck --sim')] : []);
            }
        });

        const secretos = c.achievements.filter((a) => C.numeroSecreto(a.id) !== null).length;
        secaoDobravel('secretos', `enzos secretos ${secretos}/${C.SECRETOS}`, () => {
            const grade = el('div', 'grade');
            acaoLinha('em lote', '', [botao('dar todos', 'grant secretos'), botaoSeguro('tirar todos', 'revoke secretos --sim')]);
            grade.setAttribute('aria-label', 'Enzos secretos (clique para dar ou tirar)');
            for (let n = 1; n <= C.SECRETOS; n++) {
                const id = C.idSecreto(n);
                const b = el('button', '', String(n).padStart(2, '0'));
                b.type = 'button';
                b.setAttribute('aria-pressed', String(tem.has(id)));
                b.dataset.user = c.id;
                b.dataset.conquista = id;
                b.title = `enzo secreto #${n}`;
                b.addEventListener('click', () => rodar(`${b.getAttribute('aria-pressed') === 'true' ? 'revoke' : 'grant'} #${n}`));
                grade.appendChild(b);
            }
            imprimir(grade);
        }, false);

        secaoDobravel('partidas', `partidas ${c.scores.length}${c.scores.length === 100 ? '+' : ''}`, () => {
            if (c.scores.length) listarPartidas(c.scores.map((s) => ({ ...s, name: c.name, userId: c.id })), false);
            else apagado('nenhuma partida.');
        }, false);

        secaoDobravel('acessos', `acessos ${(c.acessos || []).length}${(c.acessos || []).length === 50 ? '+' : ''}`, () => {
            if (c.acessos?.length) listarAcessos(c.acessos, false);
            else apagado('nenhum acesso guardado desta conta.');
        }, false);

        const lidos = c.reading.filter((r) => r.completed).length;
        secaoDobravel('leitura', `leitura ${lidos}/${c.reading.length} capítulos completos`, () => {
            if (c.reading.length) {
                tabela(['gibi', 'capítulo', 'pág', 'fim', 'quando'], c.reading.map((r) => [
                    r.comicId, r.chapterId, r.page + 1, r.completed ? span('ok', '✔') : span('apagado', '·'), data(r.em),
                ]));
            } else apagado('não leu nada logado ainda.');
        }, false);
    }

    /** Apaga a tela atual e desenha a conta aberta de novo (usado ao abrir e depois de cada mudança). */
    function desenharConta() {
        tela.replaceChildren();
        dentroDe(tela, () => mostrarConta(estado.alvo));
    }

    /** Busca a conta de novo e redesenha no lugar, mantendo a rolagem. */
    async function recarregarConta() {
        if (!estado.alvo || estado.tela !== `open ${estado.alvo.id}`) return;
        const minha = tela;
        const rolagem = saida.scrollTop;
        const nova = await pedir(`/api/admin/users/${encodeURIComponent(estado.alvo.id)}`);
        if (tela !== minha) return;
        estado.alvo = nova;
        desenharConta();
        saida.scrollTop = rolagem;
    }

    function listarPartidas(partidas, comNome = true) {
        estado.partidas = partidas;
        const cab = ['#', ...(comNome ? ['leitor'] : []), 'jogo', 'pontos', 'tempo', 'ranking', 'quando', ''];
        tabela(cab, partidas.map((s, i) => {
            const status = span(s.verified ? 'ok' : 'aviso', s.verified ? 'sim' : 'fora');
            status.dataset.partida = s.id;
            status.dataset.campo = 'status';
            const acoes = el('span');
            acoes.dataset.partida = s.id;
            acoes.dataset.campo = 'acoes';
            acoes.append(botao(s.verified ? 'tirar' : 'devolver', `${s.verified ? 'hide' : 'show'} ${i + 1}`), ' ', botaoSeguro('apagar', `rm ${i + 1} --sim`));
            const convidado = s.metadata && s.metadata.includes('convidado') ? span('apagado', ' (local)') : null;
            return [
                String(i + 1),
                ...(comNome ? [botao(primeiroNome(s.name), `open ${s.userId}`, { link: true })] : []),
                jogo(s.gameId),
                [String(s.score), convidado],
                s.durationMs ? duracao(s.durationMs) : '—',
                status,
                data(s.em),
                acoes,
            ];
        }));
    }

    function marcarPartida(id, { verified, apagada }) {
        for (const no of document.querySelectorAll('[data-partida]')) {
            if (no.dataset.partida !== id) continue;
            if (apagada) { no.closest('.tabela-linha').style.textDecoration = 'line-through'; if (no.dataset.campo === 'acoes') no.replaceChildren(span('apagado', 'apagada')); continue; }
            if (no.dataset.campo === 'status') { no.textContent = verified ? 'sim' : 'fora'; no.className = verified ? 'ok' : 'aviso'; }
        }
        const s = estado.partidas.find((p) => p.id === id);
        if (s && verified !== undefined) s.verified = verified;
    }

    /** "Belo Horizonte, MG · BR" (o que a Cloudflare souber; vazio = sem dado, como no PC local). */
    function lugar(a) {
        const partes = [a.cidade, a.estado].filter(Boolean).join(', ');
        return [partes, a.pais].filter(Boolean).join(' · ') || span('apagado', 'sem localização');
    }

    function listarAcessos(acessos, comNome = true) {
        tabela(['quando', ...(comNome ? ['leitor'] : []), 'ação', 'IP', 'lugar', 'operadora', 'aparelho'], acessos.map((a) => [
            data(a.em),
            ...(comNome ? [a.userId ? botao(primeiroNome(a.nome), `open ${a.userId}`, { link: true }) : span('apagado', '—')] : []),
            a.evento,
            a.ip ? botao(a.ip, `ip ${a.ip}`, { link: true }) : span('apagado', '—'),
            lugar(a),
            a.operadora || span('apagado', '—'),
            a.aparelho || span('apagado', '—'),
        ]));
    }

    // ---------------------------------------------------------------- comandos
    function exigirAlvo() {
        if (!estado.alvo) throw new Error('nenhuma conta aberta. use "users" e depois "open <n>".');
        return estado.alvo;
    }

    /** "3" (da última lista), id inteiro, começo do id (4+) ou pedaço do nome/e-mail. */
    async function acharConta(ref) {
        if (!ref) throw new Error('uso: open <n | id | nome>');
        const n = Number(ref);
        if (Number.isInteger(n) && n >= 1 && n <= estado.contas.length) return estado.contas[n - 1].id;
        if (/^[0-9a-f-]{36}$/.test(ref)) return ref;
        const porId = estado.contas.filter((c) => c.id.startsWith(ref));
        if (ref.length >= 4 && porId.length === 1) return porId[0].id;
        const { users } = await pedir(`/api/admin/users?q=${encodeURIComponent(ref)}`);
        if (users.length === 1) return users[0].id;
        if (!users.length) throw new Error(`nenhuma conta com "${ref}".`);
        estado.contas = users;
        novaTela(`users ${ref}`, [['leitores', 'users'], [`"${ref}"`, null]]);
        aviso(`${users.length} contas batem com "${ref}". clique numa:`);
        listarContas(users);
        return null;
    }

    function conquistaDoArgumento(arg) {
        if (!arg) throw new Error('uso: grant <conquista | #n>. "achievements" lista os ids.');
        const n = arg.replace(/^#/, '');
        if (/^\d+$/.test(n)) {
            const id = C.idSecreto(Number(n));
            if (C.numeroSecreto(id) === null) throw new Error(`secretos vão de 1 a ${C.SECRETOS}.`);
            return id;
        }
        if (!C.idValido(arg)) throw new Error(`conquista "${arg}" não existe. "achievements" lista os ids.`);
        return arg;
    }

    function partidaDoArgumento(arg) {
        const n = Number(arg);
        const s = estado.partidas[n - 1];
        if (!Number.isInteger(n) || !s) throw new Error('uso: <comando> <n> (número da última lista de partidas).');
        return s;
    }

    function listarContas(users) {
        tabela(['#', 'nome', 'e-mail', 'papel', 'conq', 'secr', 'jogos', 'último login'], users.map((u, i) => [
            String(i + 1),
            botao(u.name, `open ${u.id}`, { link: true }),
            u.email,
            u.role === 'banned' ? span('erro', 'banido') : [u.role, u.admin ? span('ok', '*') : null, u.censuraLiberada ? span('aviso', ' 🔓') : null],
            String(u.conquistas),
            String(u.secretos),
            String(u.partidas),
            data(u.ultimoLogin),
        ]), (i) => rodar(`open ${users[i].id}`));
    }

    /** Tela de leitores: busca ao vivo e a linha inteira abre a conta. */
    async function telaLeitores(busca) {
        novaTela(busca ? `users ${busca}` : 'users', [['leitores', null]]);
        const campoBusca = el('input', 'campo-texto campo-busca');
        campoBusca.type = 'search';
        campoBusca.placeholder = 'buscar por nome ou e-mail…';
        campoBusca.value = busca;
        campoBusca.setAttribute('aria-label', 'Buscar leitor');
        const lista = el('div', 'lista');
        imprimir(campoBusca);
        imprimir(lista);

        let ultima = 0;
        let espera = 0;
        const carregar = async (q) => {
            const minha = ++ultima;
            const { users, maisPaginas } = await pedir(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
            if (minha !== ultima) return;
            estado.contas = users;
            lista.replaceChildren();
            dentroDe(lista, () => {
                if (!users.length) { apagado(q ? `ninguém bate com "${q}".` : 'nenhuma conta.'); return; }
                listarContas(users);
                apagado(`${users.length}${maisPaginas ? '+' : ''} conta(s) · clique numa linha para abrir.`);
            });
        };
        campoBusca.addEventListener('input', () => {
            clearTimeout(espera);
            espera = setTimeout(() => carregar(campoBusca.value.trim()).catch((e) => erro(e.message)), 250);
        });
        await carregar(busca);
        campoBusca.focus({ preventScroll: true });
    }

    /** Pergunta no próprio terminal (linha de aviso), com [sim] [não] clicáveis; "s"/"n" digitados também valem. */
    function pedirConfirmacao(pergunta, acao) {
        estado.confirmar = acao;
        const sim = botao('sim', 's', { perigo: true });
        notificar([`${pergunta} `, sim, ' ', botao('não', 'n')], 'aviso', { fixo: true });
        atualizarPrompt();
    }

    const GRUPOS_LOTE = { all: 'todos', todas: 'todos', todos: 'todos', conquistas: 'conquistas', secretos: 'secretos' };

    /** grant/revoke all|conquistas|secretos: em lote. Tirar pede confirmação (ou --sim do botão de 2 cliques). */
    async function trocarLote(ligar, grupoArg, args) {
        const alvo = exigirAlvo();
        const grupo = GRUPOS_LOTE[grupoArg];
        const aplicar = async () => {
            const r = await pedir(`/api/admin/users/${alvo.id}/achievements`, { grupo, unlocked: ligar });
            ok(`${ligar ? '+' : '−'} ${r.changed} (${grupo}) ${ligar ? 'desbloqueadas para' : 'removidas de'} ${primeiroNome(alvo.name)}.`);
            await recarregarConta();
        };
        if (!ligar && !args.includes('--sim')) pedirConfirmacao(`tirar ${grupo === 'todos' ? 'TODAS as conquistas e Enzos secretos' : grupo} de ${alvo.name}?`, aplicar);
        else await aplicar();
    }

    /** "3" (número da carta), id ou pedaço do nome. */
    function cartaDoArgumento(ref) {
        if (!ref) throw new Error('uso: card <n|id|nome> [+n|-n|=n]. "cards" lista as cartas.');
        const lista = B?.CARTAS || [];
        const n = Number(ref.replace(/^#/, ''));
        const porNumero = Number.isInteger(n) ? lista.find((c) => c.numero === n) : null;
        const texto = ref.toLowerCase();
        const achadas = porNumero ? [porNumero] : lista.filter((c) => c.id === texto || c.nome.toLowerCase().includes(texto) || c.id.includes(texto));
        if (achadas.length !== 1) throw new Error(achadas.length ? `"${ref}" bate com ${achadas.length} cartas; use o número ou o id.` : `carta "${ref}" não existe. "cards" lista as cartas.`);
        return achadas[0];
    }

    async function mexerCarta(args) {
        const alvo = exigirAlvo();
        const carta = cartaDoArgumento(args[0]);
        const pedido = args[1] ?? '+1';
        const m = /^([+=-]?)(\d{1,3})$/.exec(pedido.replace('−', '-'));
        if (!m) throw new Error('quantidade: +n soma, -n tira, =n define (ex.: card 3 +2).');
        const n = Number(m[2]);
        const corpo = m[1] === '=' ? { carta: carta.id, qtd: n } : { carta: carta.id, delta: (m[1] === '-' ? -1 : 1) * n };
        if (corpo.delta === 0) throw new Error('quantidade diferente de zero.');
        const novo = await pedir(`/api/admin/users/${alvo.id}/cartas`, corpo);
        ok(`${carta.nome}: ${novo.colecao[carta.id] ?? 0} com ${primeiroNome(alvo.name)}.`);
        await recarregarConta();
    }

    async function trocarConquista(ligar, arg) {
        const alvo = exigirAlvo();
        const conquista = conquistaDoArgumento(arg);
        const r = await pedir(`/api/admin/users/${alvo.id}/achievement`, { achievement: conquista, unlocked: ligar });
        marcarConquista(alvo.id, conquista, ligar);
        const nome = C.definicao(conquista)?.titulo || `enzo secreto #${C.numeroSecreto(conquista)}`;
        if (!r.changed) notificar(`${nome}: nada mudou (${ligar ? 'já tinha' : 'não tinha'}).`, 'aviso');
        else ok(`${ligar ? '+' : '−'} ${nome} ${ligar ? 'desbloqueada para' : 'removida de'} ${primeiroNome(alvo.name)}.`);
    }

    /** Gibis com `hidden` no catálogo (data/comics.manifest.json) e quais já foram revelados. */
    async function lerGibis() {
        const catalogo = await (await fetch('data/database.json', { cache: 'no-store' })).json();
        const { ids, agora } = await (await fetch('/api/site/revelados', { cache: 'no-store' })).json();
        return { escondidos: catalogo.comics.filter((c) => c.hidden === true), ids, agora };
    }

    async function telaGibis() {
        const { escondidos, ids, agora } = await lerGibis();
        novaTela('reveal', [['gibis escondidos', null]]);
        if (!escondidos.length) { apagado('nenhum gibi escondido no catálogo.'); return; }
        tabela(['id', 'título', 'estado', ''], escondidos.map((c) => {
            const porHorario = Number.isFinite(c.revealAt);
            const revelado = ids.includes(c.id) || (porHorario && c.revealAt <= agora);
            const quando = porHorario ? data(c.revealAt) : '';
            const estadoTexto = revelado ? (porHorario && !ids.includes(c.id) ? `revelado (${quando})` : 'revelado') : (porHorario ? `escondido · abre ${quando}` : 'escondido');
            return [c.id, c.title, span(revelado ? 'ok' : 'aviso', estadoTexto),
                revelado ? botao('esconder', `hide ${c.id}`) : botao('revelar', `reveal ${c.id}`)];
        }));
        apagado('os botões mudam o site na hora.');
    }

    /** reveal/hide <id> age; sem id só mostra a tela dos gibis. */
    async function trocarGibi(revelar, id) {
        if (id) {
            const { escondidos } = await lerGibis();
            if (!escondidos.some((c) => c.id === id)) throw new Error(`"${id}" não tem hidden no catálogo. Escondidos: ${escondidos.map((c) => c.id).join(', ') || 'nenhum'}.`);
            const r = await pedir('/api/admin/reveal', { id, revelar });
            if (!r.mudou) notificar(`${id} já estava ${revelar ? 'revelado' : 'escondido'}.`, 'aviso');
            else ok(`${id} ${revelar ? 'revelado: já aparece no site' : 'escondido de novo'}.`);
        }
        await telaGibis();
    }

    // ---------------------------------------------------------------- lançamentos
    /**
     * Aba "lançamentos": todos os capítulos do catálogo com o estado que os leitores veem e botões para publicar,
     * agendar (horário de Fortaleza) ou esconder, sem digitar comando. Regras em js/lancamentos.js; API em api/lancamentos.js.
     */
    /** Aba "upload": arrastar capa e páginas, conferir a ordem e publicar (js/admin-upload.js; API em api/upload.js). */
    async function telaUpload() {
        novaTela('upload', [['upload de capítulos', null]]);
        await window.AdminUpload.montar({ el, imprimir, pedir, ok, erro, apagado });
    }

    async function telaLancamentos() {
        const L = window.Lancamentos;
        const [catalogo, dados, doBanco] = await Promise.all([
            fetch('data/database.json', { cache: 'no-store' }).then((r) => r.json()),
            fetch('/api/site/revelados', { cache: 'no-store' }).then((r) => r.json()),
            estado.mod ? { acessos: [] } : pedir('/api/admin/lancamentos/acessos'),
        ]);
        // Acesso antecipado do próprio admin não entra na conta: aqui o estado é o que os leitores em geral veem.
        const idx = L.indexar({ ...dados, meus: [] });
        const porCap = new Map();   // 'gibi/capítulo' -> leitores com acesso antecipado
        for (const a of doBanco.acessos) porCap.set(a.c, [...(porCap.get(a.c) || []), a.usuario]);
        const itens = [];
        for (const comic of catalogo.comics) {
            for (const cap of comic.chapters || []) {
                itens.push({ comic, cap, ...L.situacao(comic, cap, idx), ordem: Number(comic.order) || 0 });
            }
        }
        const peso = { escondido: 0, agendado: 1, 'no-ar': 2 };
        itens.sort((a, b) => (peso[a.estado] - peso[b.estado]) || (b.ordem - a.ordem) || (Number(b.cap.id) || 0) - (Number(a.cap.id) || 0));

        novaTela('launch', [['lançamentos', null]]);
        const conta = (e) => itens.filter((i) => i.estado === e).length;
        linha([span('l--secao', `${conta('escondido')} escondidos · ${conta('agendado')} agendados · ${conta('no-ar')} no ar`)]);
        apagado('horário sempre de Fortaleza. Publicar muda o site na hora, sem deploy.');

        const filtros = el('div', 'lanc-filtros');
        const lista = el('div', 'lanc-lista');
        imprimir(filtros);
        imprimir(lista);
        let filtro = estado.filtroLanc || 'todos';

        const recarregar = () => { estado.tela = null; return rodar('launch'); };
        const aplicar = async (item, corpo, texto) => {
            await pedir('/api/admin/lancamentos', { comic: item.comic.id, capitulo: item.cap.id, ...corpo });
            ok(texto);
            await recarregar();
        };
        const nome = (item) => `${item.comic.title}${item.comic.featured === false ? ` · capítulo ${item.cap.id}` : ''}`;
        const miniatura = (item) => {
            const origem = item.cap.cover || item.comic.cover;
            const img = el('img', 'lanc-capa');
            img.alt = '';
            img.loading = 'lazy';
            img.src = window.SiteImages?.[origem]?.variants?.[0]?.src || origem;
            return img;
        };
        const painel = (cartao, item, tipo) => {
            cartao.querySelector('.lanc-painel')?.remove();
            const p = el('div', 'lanc-painel');
            const aviso = el('input');
            aviso.type = 'checkbox';
            aviso.checked = tipo === 'publicar' || tipo === 'agendar';
            const rotuloAviso = el('label', 'lanc-check');
            rotuloAviso.append(aviso, ' avisar os leitores na home ("Novo capítulo!" por 7 dias)');
            const acoes = el('div', 'lanc-acoes');
            const cancelar = el('button', 'cmd cmd--link', 'cancelar');
            cancelar.type = 'button';
            cancelar.addEventListener('click', () => p.remove());
            if (tipo === 'publicar') {
                p.append(el('p', 'lanc-pergunta', `Publicar "${nome(item)}" agora? Os leitores passam a ver na hora.`), rotuloAviso);
                const go = el('button', 'cmd lanc-go', '🚀 confirmar publicação');
                go.type = 'button';
                go.addEventListener('click', () => { go.disabled = true; aplicar(item, { acao: 'publicar', avisar: aviso.checked }, `${nome(item)} publicado: já aparece no site.`).catch((e) => { erro(e.message); go.disabled = false; }); });
                acoes.append(go, cancelar);
            } else {
                const campo = el('input', 'lanc-data');
                campo.type = 'datetime-local';
                const amanha = new Date(Date.now() + 24 * 60 * 60 * 1000);
                campo.value = item.estado === 'agendado' && item.em ? L.paraCampo(item.em) : `${L.paraCampo(amanha.getTime()).slice(0, 10)}T10:00`;
                const dica = el('span', 'lanc-dica', '');
                const atualizarDica = () => { const ms = L.deFortaleza(campo.value); dica.textContent = Number.isFinite(ms) ? `abre em ${L.formatar(ms)}` : 'escolha a data e a hora'; };
                campo.addEventListener('input', atualizarDica);
                atualizarDica();
                p.append(el('p', 'lanc-pergunta', `Quando "${nome(item)}" abre para os leitores? (horário de Fortaleza)`), campo, ' ', dica, rotuloAviso);
                const go = el('button', 'cmd lanc-go', '🕒 agendar');
                go.type = 'button';
                go.addEventListener('click', () => {
                    const ms = L.deFortaleza(campo.value);
                    if (!Number.isFinite(ms)) { erro('escolha a data e a hora.'); return; }
                    if (ms <= Date.now()) { erro('o horário tem que ser no futuro.'); return; }
                    go.disabled = true;
                    aplicar(item, { acao: 'agendar', em: ms, avisar: aviso.checked }, `${nome(item)} agendado para ${L.formatar(ms)}.`).catch((e) => { erro(e.message); go.disabled = false; });
                });
                acoes.append(go, cancelar);
            }
            p.appendChild(acoes);
            cartao.appendChild(p);
        };
        const chaveDe = (item) => `${item.comic.id}/${item.cap.id}`;
        const quemVe = (item) => porCap.get(chaveDe(item)) || [];
        const resumoAcesso = (item) => (quemVe(item).length ? `👥 vê antes: ${quemVe(item).map((u) => primeiroNome(u.name)).join(', ')}` : '');
        /** Acesso antecipado: busca um leitor e dá (ou tira) o acesso a este capítulo, sem publicar para todos. */
        const painelAcesso = (cartao, item, linhaAcesso) => {
            cartao.querySelector('.lanc-painel')?.remove();
            const p = el('div', 'lanc-painel');
            p.appendChild(el('p', 'lanc-pergunta', `Quem vê "${nome(item)}" antes de todo mundo?`));
            const pessoas = el('div', 'lanc-acoes');
            const resultados = el('div', 'lanc-acoes');
            const busca = el('input', 'lanc-data');
            busca.type = 'search';
            busca.placeholder = 'buscar leitor por nome ou e-mail';
            busca.setAttribute('aria-label', 'buscar leitor');
            const mudar = async (u, dar) => {
                await pedir('/api/admin/lancamentos/acesso', { comic: item.comic.id, capitulo: item.cap.id, usuario: u.id, dar });
                const resto = quemVe(item).filter((x) => x.id !== u.id);
                porCap.set(chaveDe(item), dar ? [...resto, u] : resto);
                linhaAcesso.textContent = resumoAcesso(item);
                ok(dar ? `${primeiroNome(u.name)} agora vê "${nome(item)}" antes dos outros.` : `${primeiroNome(u.name)} perdeu o acesso antecipado.`);
                desenharPessoas();
                resultados.replaceChildren();
                busca.value = '';
            };
            const desenharPessoas = () => {
                pessoas.replaceChildren(...(quemVe(item).length
                    ? quemVe(item).map((u) => acaoBotao(`✕ ${u.name}`, () => mudar(u, false).catch((e) => erro(e.message)), true))
                    : [el('span', 'lanc-dica', 'ninguém ainda: só você vê antes.')]));
            };
            let espera = 0;
            busca.addEventListener('input', () => {
                clearTimeout(espera);
                espera = setTimeout(async () => {
                    const q = busca.value.trim();
                    if (q.length < 2) { resultados.replaceChildren(); return; }
                    try {
                        const r = await pedir(`/api/admin/users?q=${encodeURIComponent(q)}`);
                        const novos = r.users.filter((u) => !quemVe(item).some((x) => x.id === u.id)).slice(0, 8);
                        resultados.replaceChildren(...(novos.length
                            ? novos.map((u) => acaoBotao(`+ ${u.name} (${u.email || 'sem e-mail'})`, () => mudar(u, true).catch((e) => erro(e.message))))
                            : [el('span', 'lanc-dica', 'ninguém com esse nome.')]));
                    } catch (e) { erro(e.message); }
                }, 300);
            });
            const fechar = el('button', 'cmd cmd--link', 'fechar');
            fechar.type = 'button';
            fechar.addEventListener('click', () => p.remove());
            const acoes = el('div', 'lanc-acoes');
            acoes.appendChild(fechar);
            desenharPessoas();
            p.append(pessoas, busca, resultados, acoes);
            cartao.appendChild(p);
            busca.focus();
        };
        const leitor = (item) => {
            const b = el('a', 'cmd', '👁 ver como leitor');
            b.href = `reader.html?comic=${encodeURIComponent(item.comic.id)}&chapter=${encodeURIComponent(item.cap.id)}&previa=1`;
            b.target = '_blank';
            b.rel = 'noopener';
            return b;
        };
        const acaoBotao = (rotulo, fn, perigo = false) => {
            const b = el('button', `cmd${perigo ? ' cmd--perigo' : ''}`, rotulo);
            b.type = 'button';
            b.addEventListener('click', fn);
            return b;
        };
        const cartaoDe = (item) => {
            const c = el('article', `lanc-cartao lanc-cartao--${item.estado}`);
            const topo = el('div', 'lanc-topo');
            const texto = el('div', 'lanc-texto');
            const selo = { escondido: '🙈 ESCONDIDO', agendado: '🕒 AGENDADO', 'no-ar': '🟢 NO AR' }[item.estado];
            const quando = item.estado === 'agendado' ? `abre ${L.formatar(item.em)}` : item.estado === 'no-ar' && item.em ? `desde ${L.formatar(item.em)}` : '';
            texto.append(el('strong', 'lanc-nome', nome(item)),
                el('span', 'lanc-sub', `${item.cap.title || `Capítulo ${item.cap.id}`} · ${(item.cap.pages || []).length} páginas`),
                el('span', `lanc-selo lanc-selo--${item.estado}`, `${selo}${quando ? ` · ${quando}` : ''}`));
            const linhaAcesso = el('span', 'lanc-acesso', item.estado === 'no-ar' ? '' : resumoAcesso(item));
            texto.appendChild(linhaAcesso);
            topo.append(miniatura(item), texto);
            const botoes = el('div', 'lanc-acoes');
            if (item.estado === 'no-ar') {
                botoes.append(acaoBotao('🙈 esconder', () => painelEsconder(c, item), true), leitor(item));
            } else {
                botoes.append(acaoBotao('🚀 publicar agora', () => painel(c, item, 'publicar')),
                    acaoBotao(item.estado === 'agendado' ? '🕒 mudar horário' : '🕒 agendar…', () => painel(c, item, 'agendar')));
                if (item.estado === 'agendado') botoes.append(acaoBotao('✖ cancelar agendamento', () => aplicar(item, { acao: 'esconder' }, `${nome(item)}: agendamento cancelado, segue escondido.`).catch((e) => erro(e.message)), true));
                if (!estado.mod) botoes.append(acaoBotao('👥 acesso antecipado', () => painelAcesso(c, item, linhaAcesso)));
                botoes.append(leitor(item));
            }
            c.append(topo, botoes);
            return c;
        };
        const painelEsconder = (cartao, item) => {
            cartao.querySelector('.lanc-painel')?.remove();
            const p = el('div', 'lanc-painel');
            p.appendChild(el('p', 'lanc-pergunta', `Esconder "${nome(item)}" dos leitores? Quem estiver lendo continua até sair; depois não aparece mais.`));
            const go = el('button', 'cmd cmd--perigo', '🙈 sim, esconder');
            go.type = 'button';
            go.addEventListener('click', () => { go.disabled = true; aplicar(item, { acao: 'esconder' }, `${nome(item)} escondido dos leitores.`).catch((e) => { erro(e.message); go.disabled = false; }); });
            const cancelar = el('button', 'cmd cmd--link', 'cancelar');
            cancelar.type = 'button';
            cancelar.addEventListener('click', () => p.remove());
            const acoes = el('div', 'lanc-acoes');
            acoes.append(go, cancelar);
            p.appendChild(acoes);
            cartao.appendChild(p);
        };
        const desenhar = () => {
            estado.filtroLanc = filtro;
            filtros.replaceChildren(...[['todos', 'todos', itens.length], ['escondido', '🙈 escondidos', conta('escondido')], ['agendado', '🕒 agendados', conta('agendado')], ['no-ar', '🟢 no ar', conta('no-ar')]].map(([chave, rotulo, n]) => {
                const b = el('button', `cmd lanc-filtro${filtro === chave ? ' lanc-filtro--ativo' : ''}`, `${rotulo} (${n})`);
                b.type = 'button';
                b.addEventListener('click', () => { filtro = chave; desenhar(); });
                return b;
            }));
            const vistos = itens.filter((i) => filtro === 'todos' || i.estado === filtro);
            lista.replaceChildren(...(vistos.length ? vistos.map(cartaoDe) : [el('p', 'l l--apagado', 'nenhum capítulo nesse filtro.')]));
        };
        desenhar();
    }

    // ---------------------------------------------------------------- histórico da Batalha
    const MOTIVOS_TCG = {
        vida: 'zerou a vida', empate: 'empate', limiteTurnos: 'limite de turnos',
        desistencia: 'desistência', inatividade: 'inatividade (3 estouros de tempo)',
    };

    /** Histórico das partidas online da Batalha dos Torados (api: GET /api/admin/tcg/partidas). Busca opcional por jogador. */
    async function telaTcg(busca = '') {
        const consulta = (pagina) => `/api/admin/tcg/partidas?pagina=${pagina}${busca ? `&q=${encodeURIComponent(busca)}` : ''}`;
        const primeira = await pedir(consulta(0));
        novaTela(`tcg${busca ? ` ${busca}` : ''}`, [['batalha online', null]]);
        const nomeCarta = (id) => window.EnzoBaralho?.carta?.(id)?.nome || id;
        const nome = (p) => (p ? p.name : '—');

        const ativas = primeira.aoVivo;
        const paradas = primeira.abandonadas || [];
        if (ativas.length) {
            secao('rolando agora');
            for (const v of ativas) {
                linha([span('ok', '● '), `${nome(v.a)} × ${nome(v.b)}`, span('l--apagado', ` · começou ${data(v.desde)}${v.turnos ? ` · turno ${v.turnos}` : ''} · última jogada ${data(v.ultimaJogada)}`)]);
            }
        }
        if (paradas.length) {
            secao('encerradas por abandono (ninguém jogou por 10 min; sem resultado e fora do placar)');
            for (const v of paradas) {
                linha([span('aviso', '○ '), `${nome(v.a)} × ${nome(v.b)}`, span('l--apagado', ` · começou ${data(v.desde)}${v.turnos ? ` · parou no turno ${v.turnos}` : ''} · encerrada ${data(v.encerradaEm)}`)]);
            }
        }
        secao(busca ? `partidas de "${busca}"` : 'partidas que terminaram');
        const lista = el('div', 'tcg-lista');
        imprimir(lista);
        const rodape = el('div', 'tcg-rodape');
        imprimir(rodape);

        const cartao = (p) => {
            const c = el('div', 'tcg-partida');
            const resultado = p.empate ? span('aviso', 'empate') : span('ok', `🏆 ${nome(p.vencedor)}`);
            const topo = el('div', 'tcg-topo');
            topo.append(span('l--apagado', data(p.fimEm)), ' ', el('strong', '', `${nome(p.a)} × ${nome(p.b)}`), ' · ', resultado,
                span('l--apagado', ` · ${MOTIVOS_TCG[p.motivo] || p.motivo || '?'} · ${p.rodadas} rodada${p.rodadas === 1 ? '' : 's'}`));
            const detalhe = el('div', 'tcg-decks');
            detalhe.hidden = true;
            if (p.decks.length === 2) {
                [p.a, p.b].forEach((jogador, i) => {
                    detalhe.appendChild(el('p', 'l', `deck de ${nome(jogador)}: ${(p.decks[i] || []).map(nomeCarta).join(', ') || '—'}`));
                });
            } else detalhe.appendChild(el('p', 'l l--apagado', 'decks não guardados nessa partida.'));
            const ver = el('button', 'cmd cmd--link', 'decks');
            ver.type = 'button';
            ver.addEventListener('click', () => { detalhe.hidden = !detalhe.hidden; ver.textContent = detalhe.hidden ? 'decks' : 'esconder decks'; });
            topo.append(' ', ver);
            c.append(topo, detalhe);
            return c;
        };

        let pagina = 0;
        const desenhar = (r) => {
            if (!r.partidas.length && pagina === 0) lista.appendChild(el('p', 'l l--apagado', busca ? 'nenhuma partida desse jogador.' : 'nenhuma partida online terminou ainda.'));
            for (const p of r.partidas) lista.appendChild(cartao(p));
            rodape.replaceChildren();
            if (r.temMais) {
                const mais = el('button', 'cmd', 'mais antigas');
                mais.type = 'button';
                mais.addEventListener('click', async () => {
                    mais.disabled = true;
                    pagina += 1;
                    try { desenhar(await pedir(consulta(pagina))); } catch (e) { erro(e.message); pagina -= 1; mais.disabled = false; }
                });
                rodape.appendChild(mais);
            }
        };
        desenhar(primeira);
        apagado('só partidas online (contra outra pessoa); as contra o NPC não ficam guardadas. "tcg <nome>" filtra por jogador.');
    }

    /** Valor numérico de credits/dust: inteiro diferente de zero. */
    function valorNumerico(args, nome) {
        if (!args[0]) throw new Error(`uso: ${nome} <n> (número inteiro).`);
        const n = Number(args[0]);
        if (!Number.isInteger(n)) throw new Error(`${nome}: número inteiro.`);
        if (n === 0) throw new Error(`${nome}: valor diferente de zero.`);
        return n;
    }

    /** Soma/tira créditos ou pó; tirar pede confirmação (a menos que venha "--sim" do botão de 2 cliques). */
    async function mexerCarteira(args, campoApi, rotulo) {
        const alvo = exigirAlvo();
        const n = valorNumerico(args, campoApi === 'creditos' ? 'credits' : 'dust');
        const aplicar = async () => {
            const novo = await pedir(`/api/admin/users/${alvo.id}/baralho`, { [campoApi]: n });
            ok(`${rotulo} de ${primeiroNome(alvo.name)}: ${novo.carteira[campoApi]} (${n > 0 ? '+' : ''}${n}).`);
            await recarregarConta();
        };
        if (n < 0 && !args.includes('--sim')) pedirConfirmacao(`tirar ${Math.abs(n)} ${rotulo} de ${alvo.name}?`, aplicar);
        else await aplicar();
    }

    const COMANDOS = {
        help: {
            desc: 'lista os comandos',
            fn() {
                novaTela('help', [['ajuda', null]]);
                tabela(['comando', 'o que faz'], Object.entries(COMANDOS).filter(([nome]) => !estado.mod || COMANDOS_DO_MODERADOR.has(nome)).map(([nome, c]) => {
                    const pedeArgumento = /</.test(c.uso || '');
                    return [botao(c.uso || nome, pedeArgumento ? `${nome} ` : nome, { link: true, preencher: pedeArgumento }), c.desc];
                }));
                apagado('clique num comando para rodar (os que pedem argumento vão para o prompt) · ↑/↓ histórico · Tab completa · / foca o prompt · Esc volta.');
            },
        },
        status: {
            desc: 'início: números do site e últimas ações',
            async fn() {
                const { numeros, log, agora } = await pedir('/api/admin/overview');
                novaTela('status');
                mostrarNumeros(numeros);
                const linhas = [
                    ['contas', `${numeros.contas} (${numeros.banidos} banidas)`, 'users'],
                    ['ativas em 7 dias', numeros.ativos_7d, 'users'],
                    ['sessões abertas', numeros.sessoes, 'users'],
                    ['partidas no ranking', numeros.partidas, 'scores'],
                    ['partidas fora do ranking', numeros.partidas_fora, 'scores'],
                    ['conquistas desbloqueadas', numeros.conquistas, 'users'],
                    ['capítulos lidos até o fim', numeros.capitulos_lidos, 'users'],
                    ['relógio do servidor', data(agora), null],
                ];
                tabela(['métrica', 'valor'], linhas.map(([rotulo, valor, destino]) => [
                    destino ? botao(rotulo, destino, { link: true }) : rotulo,
                    String(valor),
                ]), (i) => { if (linhas[i][2]) rodar(linhas[i][2]); });
                if (log.length) { secao('últimas ações'); mostrarLog(log); }
            },
        },
        users: {
            uso: 'users [busca]',
            desc: 'lista contas (nome ou e-mail), com busca ao vivo',
            async fn(args) { await telaLeitores(args.join(' ')); },
        },
        open: {
            uso: 'open <n|id|nome>',
            desc: 'abre uma conta (tudo sobre ela)',
            async fn(args) {
                const id = await acharConta(args.join(' '));
                if (!id) return;
                const conta = await pedir(`/api/admin/users/${encodeURIComponent(id)}`);
                estado.alvo = conta;
                novaTela(`open ${conta.id}`, [['leitores', 'users'], [conta.name, null]]);
                atualizarPrompt();
                desenharConta();
            },
        },
        tcg: {
            uso: 'tcg [jogador]',
            desc: 'histórico das partidas online da Batalha dos Torados (filtra por jogador)',
            async fn(args) { await telaTcg(args.join(' ').trim()); },
        },
        upload: {
            uso: 'upload',
            desc: 'upload de capítulos: arrasta capa e páginas, confere a ordem e publica (série principal ou spin-off)',
            async fn() { await telaUpload(); },
        },
        launch: {
            uso: 'launch',
            desc: 'lançamentos: publica, agenda ou esconde capítulos com botões (horário de Fortaleza)',
            async fn() { await telaLancamentos(); },
        },
        reveal: {
            uso: 'reveal [id]',
            desc: 'gibis escondidos: revela um (sem id: a tela dos gibis)',
            async fn(args) { await trocarGibi(true, args[0]); },
        },
        close: {
            desc: 'fecha a conta aberta e volta aos leitores',
            async fn() { estado.alvo = null; atualizarPrompt(); await telaLeitores(''); },
        },
        grant: { uso: 'grant <id|#n|all|conquistas|secretos>', desc: 'dá conquista, enzo secreto #n ou um lote inteiro', fn: (args) => (GRUPOS_LOTE[args[0]] ? trocarLote(true, args[0], args) : trocarConquista(true, args[0])) },
        revoke: { uso: 'revoke <id|#n|all|conquistas|secretos>', desc: 'tira conquista, enzo secreto #n ou um lote inteiro', fn: (args) => (GRUPOS_LOTE[args[0]] ? trocarLote(false, args[0], args) : trocarConquista(false, args[0])) },
        card: { uso: 'card <n|id|nome> [+n|-n|=n]', desc: 'soma, tira ou define cartas na coleção da conta aberta', fn: mexerCarta },
        cards: {
            uso: 'cards [all|clear]',
            desc: 'sem argumento lista as cartas; all dá as que faltam; clear esvazia a coleção',
            async fn(args) {
                const modo = (args[0] || '').toLowerCase();
                if (!modo) {
                    novaTela('cards', [['cartas', null]]);
                    tabela(['#', 'id', 'nome', 'raridade', 'tipo'], (B?.CARTAS || []).map((c) => [String(c.numero), c.id, c.nome, c.raridade, c.tipo]));
                    apagado('use "card <n> +1" na conta aberta para mexer numa carta.');
                    return;
                }
                const alvo = exigirAlvo();
                if (modo === 'all') {
                    const novo = await pedir(`/api/admin/users/${alvo.id}/cartas`, { todas: true });
                    ok(`${primeiroNome(alvo.name)} agora tem ${novo.diferentes}/${novo.total} cartas diferentes.`);
                    await recarregarConta();
                } else if (modo === 'clear') {
                    const limpar = async () => {
                        await pedir(`/api/admin/users/${alvo.id}/cartas`, { limpar: true });
                        ok(`coleção de ${primeiroNome(alvo.name)} esvaziada.`);
                        await recarregarConta();
                    };
                    if (args.includes('--sim')) await limpar();
                    else pedirConfirmacao(`esvaziar a coleção de ${alvo.name}?`, limpar);
                } else throw new Error('uso: cards [all|clear].');
            },
        },
        undeck: {
            uso: 'undeck',
            desc: 'tira da lista "Decks de players" o deck da conta aberta (nome ou descrição ruim)',
            async fn(args) {
                const alvo = exigirAlvo();
                const tirar = async () => {
                    const r = await pedir(`/api/admin/users/${alvo.id}/deck/despublicar`, {});
                    if (r.tirado) ok(`deck de ${primeiroNome(alvo.name)} tirado da lista.`); else notificar('esse deck não estava listado.', 'aviso');
                    await recarregarConta();
                };
                if (args.includes('--sim')) await tirar();
                else pedirConfirmacao(`tirar da lista o deck de ${alvo.name}?`, tirar);
            },
        },
        unpack: {
            uso: 'unpack <id|all>',
            desc: 'tira pacotes fechados da conta aberta (um pelo id, ou todos)',
            async fn(args) {
                const alvo = exigirAlvo();
                if (!args[0]) throw new Error('uso: unpack <id|all>. Os ids aparecem na seção baralho.');
                const tirar = async () => {
                    const corpo = args[0] === 'all' ? { todos: true } : { id: args[0] };
                    const novo = await pedir(`/api/admin/users/${alvo.id}/pacotes/remover`, corpo);
                    ok(`pacote(s) tirado(s) de ${primeiroNome(alvo.name)} (${novo.pacotes.length} fechado(s) restam).`);
                    await recarregarConta();
                };
                if (args[0] === 'all' && !args.includes('--sim')) pedirConfirmacao(`tirar TODOS os pacotes fechados de ${alvo.name}?`, tirar);
                else await tirar();
            },
        },
        achievements: {
            desc: 'ids das conquistas',
            fn() {
                novaTela('achievements', [['conquistas', null]]);
                tabela(['id', 'nome', 'como ganha'], C.LISTA.map((d) => [
                    estado.alvo ? botao(d.id, `grant ${d.id}`, { link: true }) : d.id, d.titulo, d.descricao,
                ]));
                apagado(`e os enzos secretos: #1 a #${C.SECRETOS}.${estado.alvo ? ` Clique num id para dar a ${primeiroNome(estado.alvo.name)}.` : ''}`);
            },
        },
        ban: {
            desc: 'bane a conta aberta (some do ranking, cai a sessão)',
            async fn(args) {
                const alvo = exigirAlvo();
                const banir = async () => {
                    await pedir(`/api/admin/users/${alvo.id}/role`, { role: 'banned' });
                    ok(`${primeiroNome(alvo.name)} banido.`);
                    await recarregarConta();
                };
                if (args.includes('--sim')) await banir();
                else pedirConfirmacao(`banir ${alvo.name}?`, banir);
            },
        },
        cargo: {
            uso: 'cargo <moderador|admin|nenhum>',
            desc: 'dá, muda ou tira o cargo da conta aberta (moderador: só lançamentos e histórico; admin: tudo, só o dono dá)',
            async fn(args) {
                const alvo = exigirAlvo();
                const pedido = (args[0] || '').toLowerCase();
                if (!['moderador', 'admin', 'nenhum'].includes(pedido)) throw new Error('uso: cargo <moderador|admin|nenhum>.');
                const novo = pedido === 'nenhum' ? null : pedido;
                const aplicar = async () => {
                    await pedir(`/api/admin/users/${alvo.id}/cargo`, { cargo: novo });
                    ok(novo ? `${primeiroNome(alvo.name)} agora é ${novo}.` : `${primeiroNome(alvo.name)} voltou a ser leitor.`);
                    await recarregarConta();
                    atualizarCentral();
                };
                if (args.includes('--sim') || novo === 'moderador') await aplicar();
                else pedirConfirmacao(`${novo ? `tornar ${alvo.name} ${novo}` : `tirar o cargo de ${alvo.name}`}?`, aplicar);
            },
        },
        team: {
            desc: 'equipe: dono, admins e moderadores (clique num nome para mudar o cargo)',
            async fn() {
                const { equipe, souDono } = await pedir('/api/admin/equipe');
                novaTela('team', [['equipe', null]]);
                tabela(['nome', 'cargo', 'último login'], equipe.map((m) => [
                    botao(m.name, `open ${m.id}`, { link: true }), cargoTexto(m.cargo), data(m.ultimoLogin),
                ]));
                apagado(souDono
                    ? 'para dar cargo: abra a conta do leitor (users → nome) e use os botões de cargo. Só você (dono) cria ou tira admin.'
                    : 'para dar moderador: abra a conta do leitor (users → nome). Só o dono cria ou tira admin.');
            },
        },
        censura: {
            uso: 'censura [on|off]',
            desc: 'libera (on) ou trava (off) a censura do Cabo Côco na conta aberta; sem argumento inverte',
            async fn(args) {
                const alvo = exigirAlvo();
                const pedido = (args[0] || '').toLowerCase();
                if (pedido && !['on', 'off'].includes(pedido)) throw new Error('uso: censura [on|off].');
                const liberar = pedido ? pedido === 'on' : !alvo.censuraLiberada;
                const r = await pedir(`/api/admin/users/${alvo.id}/censura`, { liberada: liberar });
                alvo.censuraLiberada = liberar;
                if (!r.mudou) notificar(`censura de ${primeiroNome(alvo.name)} já estava ${liberar ? 'liberada' : 'travada'}.`, 'aviso');
                else ok(`censura de ${primeiroNome(alvo.name)} ${liberar ? 'LIBERADA (vê o Cabo Côco sem tarja)' : 'travada de novo'}.`);
                await recarregarConta();
            },
        },
        deverdade: {
            uso: 'deverdade [on|off]',
            desc: 'põe (on) ou tira (off) a conta aberta da tag "os de verdade" (lê as Revs); sem argumento inverte',
            async fn(args) {
                const alvo = exigirAlvo();
                const pedido = (args[0] || '').toLowerCase();
                if (pedido && !['on', 'off'].includes(pedido)) throw new Error('uso: deverdade [on|off].');
                const deVerdade = pedido ? pedido === 'on' : !alvo.deVerdade;
                const r = await pedir(`/api/admin/users/${alvo.id}/de-verdade`, { deVerdade });
                alvo.deVerdade = deVerdade;
                if (!r.mudou) notificar(`${primeiroNome(alvo.name)} já ${deVerdade ? 'era' : 'não era'} dos de verdade.`, 'aviso');
                else ok(`${primeiroNome(alvo.name)} ${deVerdade ? 'agora é dos de verdade' : 'saiu dos de verdade'}.`);
                await recarregarConta();
            },
        },
        unban: {
            desc: 'desbane a conta aberta',
            async fn() {
                const alvo = exigirAlvo();
                await pedir(`/api/admin/users/${alvo.id}/role`, { role: 'player' });
                ok(`${primeiroNome(alvo.name)} de volta como player.`);
                await recarregarConta();
            },
        },
        kick: {
            desc: 'derruba as sessões da conta aberta',
            async fn(args) {
                const alvo = exigirAlvo();
                const derrubar = async () => {
                    const { sessoes } = await pedir(`/api/admin/users/${alvo.id}/kick`, {});
                    campo(alvo.id, 'sessoes', '0');
                    ok(`${sessoes} sessão(ões) derrubada(s).`);
                };
                if (args.includes('--sim')) await derrubar();
                else pedirConfirmacao(`derrubar as sessões de ${alvo.name}?`, derrubar);
            },
        },
        fala: {
            uso: 'fala <texto|->',
            desc: 'troca a fala pública ("-" volta à do Enzo)',
            async fn(args, resto) {
                const alvo = exigirAlvo();
                const texto = resto.trim() === '-' ? null : resto;
                const { fala } = await pedir(`/api/admin/users/${alvo.id}/fala`, { fala: texto });
                alvo.fala = fala;
                campo(alvo.id, 'fala', fala || '');
                ok(fala ? `fala agora: "${fala}"` : 'fala voltou para a do Enzo.');
            },
        },
        credits: {
            uso: 'credits <n>',
            desc: 'soma ou tira créditos da conta aberta',
            fn: (args) => mexerCarteira(args, 'creditos', 'créditos'),
        },
        dust: {
            uso: 'dust <n>',
            desc: 'soma ou tira pó da conta aberta',
            fn: (args) => mexerCarteira(args, 'po', 'pó'),
        },
        pack: {
            uso: 'pack <tipo> [qtd]',
            desc: 'dá pacotes à conta aberta (est, tor, pis)',
            async fn(args) {
                const alvo = exigirAlvo();
                if (!args[0]) throw new Error('uso: pack <tipo> [quantidade].');
                const tipo = APELIDOS_PACOTE[args[0].toLowerCase()];
                if (!tipo) throw new Error('pacote: est, tor ou pis (ou nome completo).');
                const qtd = args[1] !== undefined ? Number(args[1]) : 1;
                if (!Number.isInteger(qtd) || qtd < 1 || qtd > 10) throw new Error('quantidade: de 1 a 10.');
                const novo = await pedir(`/api/admin/users/${alvo.id}/baralho`, { pacote: tipo, quantidade: qtd });
                ok(`+ ${qtd}× ${tipo} para ${primeiroNome(alvo.name)} (${novo.pacotes.length} pacote(s) fechado(s)).`);
                await recarregarConta();
            },
        },
        scores: {
            uso: 'scores [flappy|degustacao]',
            desc: 'últimas 100 partidas de todo mundo',
            async fn(args) {
                const id = args[0] ? APELIDOS_JOGO[args[0].toLowerCase()] : null;
                if (args[0] && !id) throw new Error('jogos: flappy, degustacao.');
                const { scores } = await pedir(`/api/admin/scores${id ? `?game=${id}` : ''}`);
                novaTela(id ? `scores ${args[0].toLowerCase()}` : 'scores', [['partidas', null]]);
                const filtros = [['todos', null, 'scores'], ['Flappy', 'flappy-enzo', 'scores flappy'], ['Estilingue', 'estilingue-torado', 'scores estilingue'], ['Degustação', 'ronda-noturna', 'scores degustacao']];
                linha(['jogo: ', ...filtros.flatMap(([rotulo, jogoId, cmd]) => [jogoId === id ? span('ok', `[${rotulo}]`) : botao(rotulo, cmd), ' '])]);
                if (!scores.length) { apagado('nenhuma partida.'); estado.partidas = []; return; }
                listarPartidas(scores);
                apagado('tirar/devolver mexem no ranking · apagar pede um segundo clique · clique no nome para abrir o leitor.');
            },
        },
        hide: {
            uso: 'hide <n|id>', desc: 'tira uma partida do ranking ou esconde um gibi',
            async fn(args) {
                if (!/^\d+$/.test(args[0] || '')) return trocarGibi(false, args[0]);
                const s = partidaDoArgumento(args[0]);
                await pedir(`/api/admin/scores/${s.id}/verify`, { verified: false });
                marcarPartida(s.id, { verified: false });
                ok(`partida ${args[0]} (${jogo(s.gameId)} ${s.score}) fora do ranking.`);
            },
        },
        show: {
            uso: 'show <n>', desc: 'devolve a partida ao ranking',
            async fn(args) {
                const s = partidaDoArgumento(args[0]);
                await pedir(`/api/admin/scores/${s.id}/verify`, { verified: true });
                marcarPartida(s.id, { verified: true });
                ok(`partida ${args[0]} (${jogo(s.gameId)} ${s.score}) de volta ao ranking.`);
            },
        },
        rm: {
            uso: 'rm <n>', desc: 'apaga a partida para sempre',
            async fn(args) {
                const s = partidaDoArgumento(args[0]);
                const apagar = async () => {
                    await pedir(`/api/admin/scores/${s.id}/delete`, {});
                    marcarPartida(s.id, { apagada: true });
                    ok('partida apagada.');
                };
                if (args.includes('--sim')) await apagar();
                else pedirConfirmacao(`apagar a partida ${args[0]} (${jogo(s.gameId)}, ${s.score} pts de ${primeiroNome(s.name)})?`, apagar);
            },
        },
        radar: {
            desc: 'painel ao vivo: mapa dos acessos, tráfego 24h, feed e memória',
            fn() {
                novaTela('radar', [['radar', null]]);
                const caixa = el('div', 'deck deck--tela');
                imprimir(caixa);
                if (window.EnzoDeck) window.EnzoDeck.montar(caixa, { compacto: true });
                else apagado('painel indisponível (js/admin-deck.js não carregou).');
                apagado('atualiza sozinho a cada 15 s · clique numa linha do feed para investigar o IP.');
            },
        },
        ips: {
            desc: 'de onde vieram os acessos: lugares, IPs repartidos entre contas e os mais recentes',
            async fn() {
                const [resumo, lista] = await Promise.all([pedir('/api/admin/acessos/resumo'), pedir('/api/admin/acessos')]);
                novaTela('ips', [['acessos', null]]);
                apagado(`guarda login, partidas, cartas, compras, salas e ações de admin; some depois de ${resumo.retencaoDias} dias.`);
                linha([`sem login (${resumo.dias} dias): ${resumo.semLogin.ips} IP(s), ${resumo.semLogin.acessos} acesso(s) `, botao('ver', 'anonimos', { link: true })]);
                secao(`lugares · últimos ${resumo.dias} dias`);
                if (resumo.lugares.length) {
                    tabela(['lugar', 'acessos', 'contas', 'IPs'], resumo.lugares.map((l) => [
                        l.cidade || l.estado ? botao(lugar(l), `onde ${l.cidade || l.estado}`, { link: true }) : lugar(l),
                        String(l.acessos), String(l.contas), String(l.ips),
                    ]));
                } else apagado('nenhum acesso guardado ainda (no PC local não há IP nem lugar; só no site publicado).');
                if (resumo.repartidos.length) {
                    secao('IPs usados por mais de uma conta');
                    tabela(['IP', 'contas', 'acessos', 'último'], resumo.repartidos.map((r) => [
                        botao(r.ip, `ip ${r.ip}`, { link: true }), String(r.contas), String(r.acessos), data(r.ultimo),
                    ]));
                }
                secao('mais recentes');
                if (lista.acessos.length) listarAcessos(lista.acessos); else apagado('nada ainda.');
            },
        },
        ip: {
            uso: 'ip <endereço>',
            desc: 'tudo o que veio de um IP (e quais contas o usaram)',
            async fn(args) {
                const ip = args[0];
                if (!ip) throw new Error('uso: ip <endereço>.');
                const { acessos, maisPaginas } = await pedir(`/api/admin/acessos?ip=${encodeURIComponent(ip)}`);
                novaTela(`ip ${ip}`, [['acessos', 'ips'], [ip, null]]);
                if (!acessos.length) { apagado(`nenhum acesso guardado do IP ${ip}.`); return; }
                const contas = new Map(acessos.filter((a) => a.userId).map((a) => [a.userId, a.nome]));
                linha([`${contas.size} conta(s): `, ...[...contas].flatMap(([id, nome]) => [botao(primeiroNome(nome), `open ${id}`, { link: true }), ' '])]);
                listarAcessos(acessos);
                if (maisPaginas) apagado('mostrando os 50 mais recentes.');
            },
        },
        anonimos: {
            desc: 'quem entrou sem login (IP, lugar e página)',
            async fn() {
                const { acessos, maisPaginas } = await pedir('/api/admin/acessos?anonimo=1');
                novaTela('anonimos', [['acessos', 'ips'], ['sem login', null]]);
                if (!acessos.length) { apagado('nenhum visitante sem login guardado ainda (só aparece no site publicado).'); return; }
                tabela(['quando', 'IP', 'lugar', 'operadora', 'página'], acessos.map((a) => [
                    data(a.em), a.ip ? botao(a.ip, `ip ${a.ip}`, { link: true }) : span('apagado', '—'), lugar(a), a.operadora || span('apagado', '—'), a.pagina || span('apagado', '—'),
                ]));
                if (maisPaginas) apagado('mostrando os 50 mais recentes.');
            },
        },
        onde: {
            uso: 'onde <estado|cidade|país>',
            desc: 'acessos de um lugar (MG, Belo Horizonte, BR…)',
            async fn(args) {
                const texto = args.join(' ').trim();
                if (!texto) throw new Error('uso: onde <estado | cidade | país>.');
                const param = /^[A-Za-z]{2}$/.test(texto) ? `pais=${texto}` : `lugar=${encodeURIComponent(texto)}`;
                const { acessos, maisPaginas } = await pedir(`/api/admin/acessos?${param}`);
                novaTela(`onde ${texto}`, [['acessos', 'ips'], [texto, null]]);
                if (!acessos.length) { apagado(`nenhum acesso guardado de "${texto}".`); return; }
                listarAcessos(acessos);
                if (maisPaginas) apagado('mostrando os 50 mais recentes.');
            },
        },
        log: {
            desc: 'histórico das ações de admin',
            async fn() {
                const { log } = await pedir('/api/admin/log');
                novaTela('log', [['histórico', null]]);
                if (!log.length) { apagado('nenhuma ação ainda.'); return; }
                mostrarLog(log);
            },
        },
        site: { desc: 'abre o site numa aba nova', fn() { window.open('index.html', '_blank', 'noopener'); } },
        whoami: {
            desc: 'quem está no terminal',
            fn() {
                novaTela('whoami', [['eu', null]]);
                tabela(['campo', 'valor'], [['nome', estado.eu.name], ['id', estado.eu.id], ['cargo', estado.cargo || '—'], ['poder', estado.mod ? 'lançamentos e histórico' : 'root']]);
            },
        },
        clear: { desc: 'volta ao início', fn: () => (estado.mod ? COMANDOS.launch.fn() : COMANDOS.status.fn()) },
        exit: { desc: 'volta para o site', fn() { location.href = 'index.html'; } },
    };
    // o painel ao vivo (js/admin-deck.js) roda comandos por aqui
    window.EnzoAdmin = { rodar: (comando) => rodar(comando) };
    const APELIDOS = { ls: 'users', cd: 'open', '?': 'help', cls: 'clear', quit: 'exit', sair: 'exit', ajuda: 'help' };

    function mostrarLog(log) {
        tabela(['quando', 'admin', 'ação', 'conta', 'detalhe'], log.map((l) => [
            data(l.em),
            primeiroNome(l.admin),
            span(/ban|rm|kick|revoke|off/.test(l.acao) ? 'aviso' : 'ok', l.acao),
            l.alvoNome ? botao(primeiroNome(l.alvoNome), `open ${l.alvo}`, { link: true }) : span('apagado', idCurto(l.alvo || '—')),
            l.detalhe || '',
        ]));
    }

    // ---------------------------------------------------------------- execução
    let fila = Promise.resolve();

    async function responderConfirmacao(sim) {
        const acao = estado.confirmar;
        estado.confirmar = null;
        notificar('');
        atualizarPrompt();
        if (!acao) return;
        if (sim) await acao();
        else notificar('cancelado.', 'aviso');
    }

    async function executar(texto) {
        const limpo = texto.trim();
        if (estado.confirmar) {
            if (!limpo) return;
            if (/^(s|sim|y|yes)$/i.test(limpo)) return responderConfirmacao(true);
            if (/^(n|nao|não|no)$/i.test(limpo)) return responderConfirmacao(false);
            // qualquer outro comando cancela a pergunta pendente
            estado.confirmar = null;
            notificar('');
            atualizarPrompt();
        }
        if (!limpo) return;
        const [primeira, ...args] = limpo.split(/\s+/);
        const nome = APELIDOS[primeira.toLowerCase()] || primeira.toLowerCase();
        const comando = COMANDOS[nome];
        if (!comando) { erro(`${primeira}: comando não encontrado. tente "help".`); return; }
        if (estado.mod && !COMANDOS_DO_MODERADOR.has(nome)) { erro('seu cargo (moderador) só usa os lançamentos e o histórico.'); return; }
        await comando.fn(args, limpo.slice(primeira.length).trim());
    }

    /** Roda um comando na fila (cliques rápidos não se atropelam). */
    function rodar(texto) {
        fila = fila.then(async () => {
            let lento = setTimeout(() => {
                lento = 0;
                if (feedback.textContent) return;   // já há um aviso (sucesso, erro ou pergunta): não sobrescreve
                notificar('… carregando', 'apagado', { fixo: true });
                feedback.dataset.carregando = '1';
            }, 400);
            try {
                await executar(texto);
            } finally {
                if (lento) clearTimeout(lento);
                if (feedback.dataset.carregando) notificar('');
                if (/^(launch|log|team|cargo|upload|unban|ban|reveal)\b/i.test(texto.trim())) atualizarCentral();
            }
        }).catch((e) => {
            erro(e.status === 404 && /rota/.test(e.message) ? 'permissão negada.' : e.message);
        }).finally(atualizarPrompt);
        return fila;
    }

    /** Volta para a tela anterior (botão "‹ voltar" e a tecla Esc). */
    function voltar() {
        const anterior = estado.pilha.pop();
        if (!anterior) return;
        estado.tela = null;
        rodar(anterior);
    }

    // ---------------------------------------------------------------- teclado
    function completar() {
        const valor = entrada.value;
        const partes = valor.split(/\s+/);
        let opcoes;
        let prefixo;
        if (partes.length <= 1) {
            prefixo = '';
            opcoes = Object.keys(COMANDOS).filter((c) => c.startsWith(partes[0].toLowerCase()));
        } else if (['grant', 'revoke'].includes(partes[0]) && partes.length === 2) {
            prefixo = `${partes[0]} `;
            opcoes = C.LISTA.map((d) => d.id).filter((id) => id.startsWith(partes[1]));
        } else if (partes[0] === 'scores' && partes.length === 2) {
            prefixo = 'scores ';
            opcoes = ['flappy', 'degustacao'].filter((j) => j.startsWith(partes[1]));
        } else if (partes[0] === 'pack' && partes.length === 2) {
            prefixo = 'pack ';
            opcoes = ['estacionamento', 'toradolandia', 'piscina-de-macarronada', 'est', 'tor', 'pis'].filter((p) => p.startsWith(partes[1].toLowerCase()));
        } else return;
        if (opcoes.length === 1) entrada.value = `${prefixo}${opcoes[0]} `;
        else if (opcoes.length > 1) {
            notificar(opcoes.flatMap((o) => [botao(o, `${prefixo}${o} `, { link: true, preencher: true }), ' ']), 'apagado', { fixo: true });
        }
    }

    $('prompt').addEventListener('submit', (evento) => {
        evento.preventDefault();
        const texto = entrada.value;
        entrada.value = '';
        if (texto.trim() && !estado.confirmar) {
            estado.historico.push(texto);
            if (estado.historico.length > 100) estado.historico.shift();
        }
        estado.posHistorico = estado.historico.length;
        rodar(texto);
    });

    entrada.addEventListener('keydown', (evento) => {
        if (evento.key === 'Tab') { evento.preventDefault(); completar(); return; }
        if (evento.key === 'ArrowUp' || evento.key === 'ArrowDown') {
            if (!estado.historico.length) return;
            evento.preventDefault();
            const passo = evento.key === 'ArrowUp' ? -1 : 1;
            estado.posHistorico = Math.max(0, Math.min(estado.historico.length, estado.posHistorico + passo));
            entrada.value = estado.historico[estado.posHistorico] ?? '';
        }
        if (evento.key === 'l' && evento.ctrlKey) { evento.preventDefault(); rodar('clear'); }
    });

    // Esc: cancela a pergunta pendente, limpa o prompt ou volta uma tela.
    document.addEventListener('keydown', (evento) => {
        if (evento.key !== 'Escape' || evento.defaultPrevented) return;
        if (estado.confirmar) { rodar('n'); return; }
        if (document.activeElement === entrada && entrada.value) { entrada.value = ''; return; }
        const busca = document.activeElement;
        if (busca?.type === 'search' && busca.value) { busca.value = ''; busca.dispatchEvent(new Event('input')); return; }
        voltar();
    });

    // Clicar no vazio do terminal devolve o foco ao prompt (sem roubar de botões, campos ou seleção de texto).
    saida.addEventListener('mouseup', (evento) => {
        if (evento.target.closest('button, input, textarea, select, summary, a')) return;
        if (!getSelection().toString()) entrada.focus({ preventScroll: true });
    });

    const relogio = $('relogio');
    const tique = () => { relogio.textContent = new Date().toLocaleTimeString('pt-BR'); };
    let pulso = 0;
    const andarRelogio = () => {
        clearInterval(pulso);
        pulso = document.hidden ? 0 : setInterval(tique, 1000);
        tique();
    };
    andarRelogio();
    document.addEventListener('visibilitychange', andarRelogio);

    // ---------------------------------------------------------------- boot
    async function pedirBoot(caminho) {
        const controle = new AbortController();
        const tempo = setTimeout(() => controle.abort(), 10000);
        try {
            return await pedir(caminho, undefined, { signal: controle.signal });
        } catch (e) {
            if (controle.signal.aborted) throw new Error('a API não respondeu em 10 segundos.');
            throw e;
        } finally {
            clearTimeout(tempo);
        }
    }

    async function boot() {
        estado.apiFalhou = false;
        entrada.disabled = true;
        for (const [texto, classe] of [
            ['ENZO-OS 1.0 (degustação noturna) tty1', 'l--apagado'],
            ['montando /dev/macarronada ............ ok', ''],
            ['carregando gibis e placares .......... ok', ''],
            ['verificando credenciais ...', ''],
        ]) { linha(texto, classe); await esperar(160); }

        let eu;
        try {
            const config = await pedirBoot('/api/auth/config');
            if (!config.enabled) throw Object.assign(new Error('login desligado neste servidor.'), { fim: true });
            eu = await pedirBoot('/api/auth/me');
        } catch (e) {
            if (e.fim) {
                aviso(e.message);
                return;
            }
            estado.apiFalhou = true;
            desenharAscii();
            erro(`não foi possível verificar sua sessão: ${e.message}`);
            const tentar = el('button', 'cmd', 'tentar novamente');
            tentar.type = 'button';
            tentar.addEventListener('click', () => { saida.replaceChildren(); destino = saida; boot(); });
            linha(['a API está indisponível. ', tentar, ' ou volte mais tarde.'], 'l--aviso');
            return;
        }
        if (!eu.loggedIn) {
            linha('SEM SESSÃO', 'l--gigante l--aviso');
            linha(['faça login no site primeiro: ', Object.assign(el('a', '', 'abrir o site'), { href: 'index.html' })]);
            return;
        }
        if (!eu.admin && eu.cargo !== 'moderador') {
            linha('ACESSO NEGADO', 'l--gigante l--erro');
            linha(`${primeiroNome(eu.user.name)}, este terminal não é para você.`, 'l--erro');
            linha(['volte para os gibis: ', Object.assign(el('a', '', 'enzo games'), { href: 'index.html' })]);
            return;
        }
        estado.eu = eu.user;
        estado.cargo = eu.cargo || (eu.admin ? 'admin' : null);
        estado.mod = eu.cargo === 'moderador';
        if (estado.mod) {
            document.body.classList.add('modo-mod');
            window.EnzoDeck?.desligarLateral?.();
        }
        mostrarAtalhos();
        mostrarDashboard();
        desenharAscii();
        entrada.disabled = false;
        entrada.focus();
        atualizarPrompt();
        const doHash = decodeURIComponent((location.hash.match(/cmd=(.*)$/) || [])[1] || '');
        await rodar(doHash || (estado.mod ? 'launch' : 'status'));
        notificar(`✔ acesso concedido. bem-vindo, ${eu.user.firstName}. Clique nos números, nomes e botões; "/" foca o prompt.`, 'ok');
    }

    document.addEventListener('keydown', (evento) => {
        if (evento.key !== '/' || evento.altKey || evento.ctrlKey || evento.metaKey) return;
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
        evento.preventDefault();
        entrada.focus();
    });

    boot();
})();
