// ============================================================================
// Programa "Áreas interativas" do Enzo OS: desenha caixas invisíveis em cima das páginas e escolhe o que acontece
// quando o leitor mexe nelas. Salva sozinho (api/areas.js); quem roda no site é js/areas.js.
//   OsAreas.editor(corpo, ctx, jan)   ctx = { comicId, chapterId, pagina?, titulo?, arquivos? }
//     arquivos = { capa, paginas: [url] } quando o capítulo ainda não está no ar (vem do Publicar capítulo)
// ============================================================================
(() => {
    'use strict';
    const U = () => window.EnzoOS.util;
    const clonar = (o) => JSON.parse(JSON.stringify(o));
    const arredondar = (v) => Math.round(v * 100) / 100;

    // ------------------------------------------------------------ o que cada ação tem
    // Campo: [chave, rótulo, controle, ...]. Controles: arquivo(tipo), texto, longo, faixa, marca, opcoes([[valor, nome]]),
    // segundos, pagina, capitulo, area, conquista, youtube, caminhos(com texto?)
    const ESPERAR = ['esperar', 'Só seguir para a próxima ação quando esta terminar', 'marca'];
    const ACOES = {
        som: { nome: 'Tocar um som', novo: { arquivo: '', volume: 0.8, repetir: false, aoRepetir: 'parar', esperar: false }, campos: [
            ['arquivo', 'Som', 'arquivo', 'som'], ['volume', 'Volume', 'faixa'], ['repetir', 'Repetir sem parar', 'marca'],
            ['aoRepetir', 'Se clicar de novo', 'opcoes', [['parar', 'Para o som'], ['reiniciar', 'Começa de novo'], ['sobrepor', 'Toca por cima']]], ESPERAR] },
        musica: { nome: 'Música de fundo', novo: { arquivo: '', volume: 0.5, repetir: true }, campos: [['arquivo', 'Música', 'arquivo', 'som'], ['volume', 'Volume', 'faixa'], ['repetir', 'Repetir até sair do capítulo', 'marca']] },
        trilha: { nome: 'Trilha sonora da página', novo: { arquivo: '', volume: 0.7, repetir: true, ate: 0 }, campos: [['arquivo', 'Música ou som', 'arquivo', 'som'], ['volume', 'Volume com a página inteira na tela', 'faixa'], ['repetir', 'Repetir enquanto a página estiver na tela', 'marca'], ['ate', 'Toca até a página', 'ate']] },
        'parar-som': { nome: 'Parar sons e música', novo: {}, campos: [] },
        imagem: { nome: 'Mostrar imagem', novo: { arquivo: '', modo: 'janela', entrada: 'pular', duracao: 0, legenda: '', esperar: false }, campos: [
            ['arquivo', 'Imagem', 'arquivo', 'imagem'], ['modo', 'Onde aparece', 'opcoes', [['janela', 'No meio da tela'], ['tela-cheia', 'Na tela inteira'], ['na-area', 'Em cima da caixa, na página']]],
            ['entrada', 'Como entra', 'opcoes', [['surgir', 'Surge devagar'], ['pular', 'Pula'], ['girar', 'Gira'], ['deslizar', 'Desliza'], ['susto', 'Susto']]],
            ['duracao', 'Some sozinha depois de (0 = até clicar)', 'segundos'], ['legenda', 'Legenda', 'texto', 160], ESPERAR] },
        video: { nome: 'Mostrar vídeo', novo: { arquivo: '', youtube: '', modo: 'janela', esperar: false }, campos: [
            ['arquivo', 'Vídeo da biblioteca', 'arquivo', 'video'], ['youtube', 'Ou link do YouTube', 'youtube'], ['modo', 'Onde aparece', 'opcoes', [['janela', 'No meio da tela'], ['tela-cheia', 'Na tela inteira']]], ESPERAR] },
        texto: { nome: 'Mostrar texto', novo: { texto: '', titulo: '', estilo: 'balao', duracao: 0, esperar: true }, campos: [
            ['texto', 'Texto', 'longo', 500], ['estilo', 'Estilo', 'opcoes', [['balao', 'Balão de fala'], ['recordatorio', 'Recordatório (embaixo)'], ['grito', 'Grito'], ['bilhete', 'Bilhete colado'], ['erro-95', 'Janela de erro']]],
            ['titulo', 'Título (opcional)', 'texto', 60], ['duracao', 'Some sozinho depois de (0 = até clicar)', 'segundos'], ESPERAR] },
        efeito: { nome: 'Efeito na tela', novo: { efeito: 'tremer', duracao: 1500 }, campos: [
            ['efeito', 'Efeito', 'opcoes', [['tremer', 'Tremer'], ['flash', 'Clarão'], ['escuro', 'Apagar a luz'], ['negativo', 'Negativo'], ['confete', 'Confete'], ['macarrao', 'Chuva de macarrão'], ['neve', 'Neve'], ['glitch', 'Defeito na imagem'], ['zoom', 'Zoom na caixa']]],
            ['duracao', 'Dura', 'segundos']] },
        'ir-pagina': { nome: 'Pular para outra página', novo: { pagina: 0 }, campos: [['pagina', 'Página', 'pagina']] },
        'ir-capitulo': { nome: 'Abrir outro capítulo', novo: { comicId: '', chapterId: '', pagina: null }, campos: [['', 'Capítulo', 'capitulo']] },
        link: { nome: 'Abrir um link', novo: { url: '', novaAba: true }, campos: [['url', 'Endereço (https://… ou personagens.html)', 'texto', 500], ['novaAba', 'Abrir em outra aba', 'marca']] },
        escolha: { nome: 'Perguntar e dar opções', novo: { pergunta: '', opcoes: [{ texto: '', acoes: [] }, { texto: '', acoes: [] }] }, campos: [['pergunta', 'Pergunta', 'texto', 160], ['opcoes', '', 'caminhos', true]] },
        senha: { nome: 'Pedir uma senha', novo: { pergunta: '', resposta: '', erro: '' }, dica: 'As ações abaixo desta só rodam se a pessoa acertar. A resposta nunca vai para o navegador do leitor.', campos: [['pergunta', 'Pergunta', 'texto', 160], ['resposta', 'Resposta certa (acentos e maiúsculas não contam)', 'texto', 80], ['erro', 'Se errar, dizer', 'texto', 120]] },
        sorteio: { nome: 'Sortear uma surpresa', novo: { opcoes: [{ acoes: [] }, { acoes: [] }] }, campos: [['opcoes', '', 'caminhos', false]] },
        conquista: { nome: 'Dar uma conquista', novo: { conquista: 'macarronada' }, campos: [['conquista', 'Conquista', 'conquista']] },
        'mostrar-area': { nome: 'Revelar outra área', novo: { area: '' }, dica: 'A outra área precisa estar marcada como "Começa escondida".', campos: [['area', 'Área', 'area']] },
        copiar: { nome: 'Copiar um texto', novo: { texto: '', aviso: 'Copiado!' }, campos: [['texto', 'Texto que vai para a área de transferência', 'longo', 500], ['aviso', 'Aviso na tela', 'texto', 80]] },
        vibrar: { nome: 'Vibrar o celular', novo: { duracao: 300 }, campos: [['duracao', 'Dura', 'segundos']] },
    };
    const SO_FORA = ['senha', 'escolha', 'sorteio'];
    // A trilha é da página, não de uma caixa: tem quadro próprio e nunca aparece desenhada.
    const ehTrilha = (a) => a.acoes[0]?.tipo === 'trilha';
    const nova = (tipo, extra = {}) => ({ tipo, atraso: 0, ...clonar(ACOES[tipo].novo), ...extra });

    /** Modelos prontos: um clique e só falta escolher o arquivo ou escrever o texto. */
    const MODELOS = [
        { nome: 'Fala do personagem', acoes: () => [nova('texto', { texto: 'Escreva a fala aqui' })] },
        { nome: 'Som ao clicar', acoes: () => [nova('som')] },
        { nome: 'Imagem surpresa', acoes: () => [nova('imagem')] },
        { nome: 'Susto', acoes: () => [nova('som'), nova('imagem', { modo: 'tela-cheia', entrada: 'susto', duracao: 1200 }), nova('efeito', { efeito: 'tremer', duracao: 800 })] },
        { nome: 'Porta com senha', acoes: () => [nova('senha', { pergunta: 'Qual é a senha?', erro: 'Senha errada!' }), nova('texto', { texto: 'A porta abriu!', estilo: 'recordatorio' })] },
        { nome: 'Passagem secreta', acoes: () => [nova('efeito', { efeito: 'flash', duracao: 600 }), nova('ir-capitulo', { atraso: 400 })] },
        { nome: 'Achou o segredo', area: { repeticao: 'uma-vez' }, acoes: () => [nova('efeito', { efeito: 'confete', duracao: 2500 }), nova('texto', { texto: 'Você achou um segredo!', estilo: 'grito', duracao: 3000 })] },
        { nome: 'Computador com defeito', acoes: () => [nova('efeito', { efeito: 'glitch', duracao: 700 }), nova('texto', { texto: 'Este programa executou uma operação ilegal e será fechado.', titulo: 'Enzo Games', estilo: 'erro-95' })] },
    ];
    const ESCOLHAS = {
        gatilho: [['clique', 'Clicar ou tocar'], ['duplo', 'Clicar duas vezes'], ['segurar', 'Segurar apertado'], ['passar', 'Passar o mouse (tocar, no celular)'], ['aparecer', 'A caixa aparecer na tela']],
        repeticao: [['sempre', 'Sempre'], ['sessao', 'Uma vez por visita'], ['uma-vez', 'Uma vez e nunca mais']],
        publico: [['todos', 'Todo mundo'], ['logados', 'Só quem entrou na conta'], ['visitantes', 'Só quem não entrou']],
        visual: [['invisivel', 'Invisível'], ['brilho', 'Brilha ao passar o mouse'], ['pulsar', 'Fica pulsando'], ['contorno', 'Contorno sempre à vista']],
        cursor: [['mao', 'Mãozinha'], ['lupa', 'Lupa'], ['interrogacao', 'Interrogação'], ['normal', 'Seta normal (não entrega o segredo)']],
        forma: [['retangulo', 'Retângulo'], ['elipse', 'Oval']],
    };
    const PADRAO = { nome: '', rotulo: '', forma: 'retangulo', gatilho: 'clique', visual: 'invisivel', cursor: 'mao', repeticao: 'sempre', publico: 'todos', oculta: false, ativo: true, inicia: null, termina: null };

    let copiada = null;   // Ctrl+C: vale entre páginas e capítulos
    let imagens = null;   // data/images.json: caminho -> versões menores

    /** Versão da imagem com pelo menos `largura` (ou a maior que houver). */
    function versao(caminho, largura) {
        const v = imagens?.[caminho]?.variants;
        if (!v?.length) return encodeURI(caminho);
        return encodeURI((v.find((x) => (x.width || 0) >= largura) || v.at(-1)).src);
    }

    // ------------------------------------------------------------ programa
    async function editor(corpo, ctx, jan) {
        const { el, botao, api, n, catalogo, nomeCapitulo, confirmar, abas } = U();
        const [base, { resumo }, meus] = await Promise.all([
            catalogo(), api('/api/admin/areas'), window.EnzoOS.meusCapitulos(),
            imagens ? null : fetch('data/images.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((d) => { imagens = d; }),
        ]);
        const contagem = new Map(resumo.map((r) => [`${r.comicId}/${r.chapterId}`, r.total]));
        let cap = null;                     // { comicId, chapterId, paginas: [{ n, rotulo, src }] }
        let areas = [], pagina = 0, sel = null, testando = false, zoom = 100, aba = 'acoes';
        const passado = [], futuro = [];    // desfazer e refazer: { antes: {chave: área|null}, depois }
        let chaves = 0;

        // ---------------------------------------------------------- estrutura da tela
        const seletor = el('select', 'campo');
        seletor.setAttribute('aria-label', 'Capítulo');
        const miniaturas = el('div', 'ed-miniaturas fundo');
        const folha = el('div', 'ed-folha');
        const palco = el('div', 'ed-palco fundo', folha);
        const lado = el('div', 'ed-lado');
        const leitor = el('div', 'ed-leitor fundo');   // o leitor de verdade, durante o teste
        const bTestar = botao('Testar no leitor', () => testar(!testando));
        const bTrilha = botao('Trilha sonora…', () => { selecionar(null); lado.querySelector('.ed-trilha').scrollIntoView({ block: 'nearest' }); });
        const bDesfazer = botao('Desfazer', () => voltar(passado, futuro)), bRefazer = botao('Refazer', () => voltar(futuro, passado));
        bDesfazer.title = 'Ctrl+Z'; bRefazer.title = 'Ctrl+Y';
        const bNova = botao('Nova caixa', () => criar({ x: 35, y: 40, l: 30, a: 20 }));
        const zoomEm = (d) => () => { zoom = Math.min(250, Math.max(50, zoom + d)); folha.style.width = `${zoom}%`; };
        const ampliar = (texto, d, rotulo) => { const b = botao(texto, zoomEm(d)); b.setAttribute('aria-label', rotulo); b.title = rotulo; return b; };
        corpo.replaceChildren(el('div', 'ed', [
            el('div', 'ferramentas ed-topo', [seletor, bNova, bTrilha, bDesfazer, bRefazer, ampliar('−', -25, 'Afastar'), ampliar('+', 25, 'Aproximar'), bTestar]),
            miniaturas, palco, lado, leitor,
        ]));

        // ---------------------------------------------------------- salvar (sozinho, pouco depois de cada mudança)
        const doServidor = (a) => ({ ...a, chave: a.chave ?? ++chaves, estado: 'salva' });
        const limpa = ({ chave, estado, erro, relogio, salvando, removida, ...a }) => a;
        const daPagina = () => areas.filter((a) => a.pagina === pagina && !ehTrilha(a));
        const trilhasEm = (p) => areas.filter((a) => ehTrilha(a) && a.pagina <= p && p <= a.acoes[0].ate);
        const atual = () => areas.find((a) => a.chave === sel) || null;

        function situacao() {
            const ruins = areas.filter((a) => a.estado === 'erro'), indo = areas.some((a) => a.estado === 'mudou' || a.estado === 'indo');
            jan.status(testando ? 'Testando no leitor: use como um leitor usaria. Nada é contado nem gravado.'
                : ruins.length ? `Não salvo (${ruins[0].nome || 'área nova'}): ${ruins[0].erro}` : indo ? 'Salvando…' : 'Tudo salvo. Vale no site na hora.', `${n(areas.length)} ${areas.length === 1 ? 'área' : 'áreas'} no capítulo`);
            bDesfazer.disabled = !passado.length; bRefazer.disabled = !futuro.length;
        }
        function mudou(a) {
            a.estado = 'mudou';
            clearTimeout(a.relogio);
            a.relogio = setTimeout(() => salvar(a), 800);
            situacao();
        }
        async function salvar(a) {
            const { comicId, chapterId } = cap;   // o de agora: a resposta pode chegar com outro capítulo aberto
            clearTimeout(a.relogio);
            while (a.salvando) await a.salvando;   // um envio por vez: dois ao mesmo tempo criariam a área em dobro
            if (a.estado === 'salva' || a.removida) return;
            if (!a.acoes.length) { a.estado = 'erro'; a.erro = 'escolha o que acontece'; marcarCaixas(); situacao(); return; }
            a.salvando = mandar(a, comicId, chapterId);
            await a.salvando;
            if (areas.includes(a)) { marcarCaixas(); desenharMiniaturas(); situacao(); }
        }
        async function mandar(a, comicId, chapterId) {
            a.estado = 'indo';
            const velho = a.id;
            try {
                const r = await api('/api/admin/areas', { ...limpa(a), comicId, chapterId });
                a.id = r.area.id;
                if (a.removida) await api(`/api/admin/areas/${a.id}/apagar`, {}).catch(() => {});   // apagada enquanto salvava
                if (a.estado === 'indo') { a.estado = 'salva'; a.erro = ''; }
            } catch (x) {
                if (x.status === 404 && velho && !a.removida) { delete a.id; await mandar(a, comicId, chapterId); return; }   // apagada em outro lugar: cria de novo
                if (a.estado === 'indo') { a.estado = 'erro'; a.erro = x.message; }
            } finally { a.salvando = null; }
        }
        async function descarregar() { await Promise.all(areas.filter((a) => a.estado !== 'salva').map(salvar)); }
        async function podeSair() {
            await descarregar();
            const ruins = areas.filter((a) => a.estado !== 'salva');
            return !ruins.length || Boolean(await confirmar(`${ruins.length === 1 ? 'Uma área não foi salva' : `${ruins.length} áreas não foram salvas`}: ${ruins[0].erro || 'sem conexão'}.\nSair mesmo assim?`, 'Sair sem salvar', 'Falta salvar'));
        }
        jan.antesDeFechar(podeSair);
        jan.aoFechar(() => areas.forEach((a) => clearTimeout(a.relogio)));

        // ---------------------------------------------------------- desfazer
        /** Roda `fn` (que muda `areas`) e guarda o antes e o depois das áreas `quais` (chaves). */
        function lembrando(quais, fn) {
            const foto = () => Object.fromEntries(quais.map((k) => { const a = areas.find((x) => x.chave === k); return [k, a ? clonar(limpa(a)) : null]; }));
            const antes = foto();
            fn();
            const depois = foto();
            if (JSON.stringify(antes) === JSON.stringify(depois)) return;
            passado.push({ antes, depois });
            if (passado.length > 60) passado.shift();
            futuro.length = 0;
            situacao();
        }
        function voltar(de, para) {
            const passo = de.pop();
            if (!passo) return;
            para.push({ antes: passo.depois, depois: passo.antes });
            for (const [k, foto] of Object.entries(passo.antes)) {
                const chave = Number(k), a = areas.find((x) => x.chave === chave);
                if (!foto) { if (a) tirar(a); continue; }
                if (a) { const { id } = a; Object.assign(a, clonar(foto), { id }); mudou(a); } else {
                    const b = { ...clonar(foto), chave };
                    delete b.id;   // a antiga já foi apagada no servidor
                    areas.push(b); mudou(b);
                }
                sel = ehTrilha(foto) ? null : chave; pagina = foto.pagina;
            }
            desenhar();
        }
        function tirar(a) {
            clearTimeout(a.relogio);
            a.removida = true;
            areas = areas.filter((x) => x !== a);
            if (sel === a.chave) sel = null;
            if (a.id && !a.salvando) api(`/api/admin/areas/${a.id}/apagar`, {}).catch((x) => { if (x.status !== 404) U().alertar(x.message); });
        }
        function criar(caixa, resto = {}) {
            const a = { ...PADRAO, acoes: [], ...clonar(resto), pagina, caixa, chave: ++chaves };
            a.nome ||= `Área ${areas.length + 1}`;
            lembrando([a.chave], () => { areas.push(a); });
            sel = a.chave; aba = 'acoes';
            if (a.acoes.length) mudou(a); else { a.estado = 'erro'; a.erro = 'escolha o que acontece'; }
            desenhar();
        }
        function apagarSel() {
            const a = atual();
            if (a) { lembrando([a.chave], () => tirar(a)); desenhar(); }
        }

        // ---------------------------------------------------------- páginas
        function desenharMiniaturas() {
            miniaturas.replaceChildren(...cap.paginas.map((p) => {
                const quantas = areas.filter((a) => a.pagina === p.n).length;
                const b = botao([p.src ? Object.assign(el('img'), { src: p.mini || p.src, alt: '', loading: 'lazy' }) : el('span', 'ed-sem-imagem'), el('span', '', p.rotulo), quantas ? el('b', 'tag', n(quantas)) : ''], () => irPara(p.n), 'ed-mini');
                if (trilhasEm(p.n).length) b.append(Object.assign(el('b', 'tag ed-nota', '♪'), { title: 'Tem trilha sonora' }));
                b.setAttribute('aria-current', String(p.n === pagina));
                b.title = quantas ? `${p.rotulo}: ${quantas} ${quantas === 1 ? 'área' : 'áreas'}` : p.rotulo;
                return b;
            }));
        }
        function irPara(i) {
            pagina = i; sel = null;
            desenhar();
            palco.scrollTop = 0;
            miniaturas.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        function desenharFolha() {
            const p = cap.paginas.find((x) => x.n === pagina);
            folha.replaceChildren(p?.src ? Object.assign(el('img', 'ed-imagem'), { src: p.src, alt: p.rotulo, draggable: false }) : el('div', 'ed-vazia', 'A imagem desta página ainda não está no site.'));
            desenharCaixas();
        }

        // ---------------------------------------------------------- caixas em cima da página
        function posicionar(no, c) { Object.assign(no.style, { left: `${c.x}%`, top: `${c.y}%`, width: `${c.l}%`, height: `${c.a}%` }); }
        function desenharCaixas() {
            folha.querySelectorAll('.ed-caixa').forEach((c) => c.remove());
            for (const a of daPagina()) {
                const c = el('div', `ed-caixa${a.forma === 'elipse' ? ' ed-caixa--oval' : ''}`, el('span', 'ed-caixa-nome', a.nome));
                c.dataset.chave = a.chave;
                c.tabIndex = 0;
                c.setAttribute('role', 'button');
                c.setAttribute('aria-label', `Área ${a.nome}`);
                posicionar(c, a.caixa);
                c.addEventListener('focus', () => { if (sel !== a.chave) selecionar(a.chave); });
                for (const al of ['no', 'n', 'ne', 'l', 'se', 's', 'so', 'o']) { const h = el('i', `ed-alca ed-alca--${al}`); h.dataset.alca = al; c.append(h); }
                folha.append(c);
            }
            marcarCaixas();
        }
        function marcarCaixas() {
            for (const c of folha.querySelectorAll('.ed-caixa')) {
                const a = areas.find((x) => x.chave === Number(c.dataset.chave));
                c.classList.toggle('sel', a?.chave === sel);
                c.classList.toggle('falta', a?.estado === 'erro');
                c.classList.toggle('desligada', a?.ativo === false);
            }
        }
        function selecionar(chave) {
            if (sel === chave) return;
            sel = chave;
            marcarCaixas(); desenharLado();
        }

        // Desenhar, mover e esticar. No toque, arrastar o vazio rola a página: a caixa nova vem do botão.
        folha.addEventListener('pointerdown', (e) => {
            if (e.button) return;
            const r = folha.getBoundingClientRect();
            const em = (m) => ({ x: Math.min(100, Math.max(0, ((m.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((m.clientY - r.top) / r.height) * 100)) });
            const no = e.target.closest('.ed-caixa'), alca = e.target.dataset.alca, p0 = em(e);
            if (!no && e.pointerType === 'touch') { selecionar(null); return; }
            e.preventDefault();
            folha.setPointerCapture(e.pointerId);
            let a = null, rascunho = null, c0 = null, foto = null, mexeu = false;
            if (no) {
                a = areas.find((x) => x.chave === Number(no.dataset.chave));
                no.focus({ preventScroll: true });
                selecionar(a.chave);
                c0 = { ...a.caixa }; foto = clonar(limpa(a));
            } else {
                rascunho = el('div', 'ed-rascunho');
                folha.append(rascunho);
            }
            const mover = (m) => {
                const p = em(m), dx = p.x - p0.x, dy = p.y - p0.y;
                if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) > 3) mexeu = true;
                if (!mexeu) return;
                let c;
                if (rascunho) c = { x: Math.min(p0.x, p.x), y: Math.min(p0.y, p.y), l: Math.abs(dx), a: Math.abs(dy) };
                else if (!alca) c = { ...c0, x: Math.min(100 - c0.l, Math.max(0, c0.x + dx)), y: Math.min(100 - c0.a, Math.max(0, c0.y + dy)) };
                else {
                    let [x1, y1, x2, y2] = [c0.x, c0.y, c0.x + c0.l, c0.y + c0.a];
                    if (['no', 'o', 'so'].includes(alca)) x1 = Math.min(p.x, x2 - 1); if (['ne', 'l', 'se'].includes(alca)) x2 = Math.max(p.x, x1 + 1);
                    if (['no', 'n', 'ne'].includes(alca)) y1 = Math.min(p.y, y2 - 1); if (['so', 's', 'se'].includes(alca)) y2 = Math.max(p.y, y1 + 1);
                    c = { x: x1, y: y1, l: x2 - x1, a: y2 - y1 };
                }
                for (const k of Object.keys(c)) c[k] = arredondar(c[k]);
                posicionar(rascunho || no, c);
                if (a) a.caixa = c; else rascunho.caixa = c;
            };
            const soltar = () => {
                folha.removeEventListener('pointermove', mover);
                for (const t of ['pointerup', 'pointercancel']) folha.removeEventListener(t, soltar);
                rascunho?.remove();
                if (rascunho) { const c = rascunho.caixa; if (c && c.l > 1 && c.a > 0.6) criar(c); else selecionar(null); return; }
                if (!mexeu) return;
                passado.push({ antes: { [a.chave]: foto }, depois: { [a.chave]: clonar(limpa(a)) } });
                futuro.length = 0;
                mudou(a); desenharLado();
            };
            folha.addEventListener('pointermove', mover);
            for (const t of ['pointerup', 'pointercancel']) folha.addEventListener(t, soltar);
        });

        // ---------------------------------------------------------- teclado
        const teclas = (e) => {
            if (!jan.focada() || document.querySelector('dialog[open]') || testando || e.target.closest?.('input, textarea, select')) return;
            const a = atual(), ctrl = e.ctrlKey || e.metaKey, t = e.key.toLowerCase();
            const passo = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[t];
            if (ctrl && t === 'z') voltar(e.shiftKey ? futuro : passado, e.shiftKey ? passado : futuro);
            else if (ctrl && t === 'y') voltar(futuro, passado);
            else if (ctrl && t === 'c' && a && !String(getSelection())) copiada = copiaDe(a);
            else if (ctrl && t === 'v' && copiada) colar();
            else if (ctrl && t === 'd' && a) { copiada = copiaDe(a); colar(); } else if ((t === 'delete' || t === 'backspace') && a) apagarSel();
            else if (t === 'escape' && a) { document.activeElement?.blur(); selecionar(null); } else if (passo && a && e.target.closest?.('.ed-caixa')) {
                const d = e.shiftKey ? 2 : 0.25, c = a.caixa;
                lembrando([a.chave], () => { a.caixa = { ...c, x: arredondar(Math.min(100 - c.l, Math.max(0, c.x + passo[0] * d))), y: arredondar(Math.min(100 - c.a, Math.max(0, c.y + passo[1] * d))) }; });
                posicionar(e.target.closest('.ed-caixa'), a.caixa);
                mudou(a);
            } else return;
            e.preventDefault();
        };
        document.addEventListener('keydown', teclas);
        jan.aoFechar(() => document.removeEventListener('keydown', teclas));
        const copiaDe = (a) => { const { id, ...resto } = clonar(limpa(a)); return { ...resto, deCapitulo: `${cap.comicId}/${cap.chapterId}`, dePagina: a.pagina }; };
        function colar() {
            const { deCapitulo, dePagina, caixa: c, ...resto } = clonar(copiada);
            const mesma = deCapitulo === `${cap.comicId}/${cap.chapterId}` && dePagina === pagina;   // na mesma página, cola um pouco ao lado
            criar(mesma ? { ...c, x: arredondar(Math.min(100 - c.l, c.x + 3)), y: arredondar(Math.min(100 - c.a, c.y + 3)) } : c, resto);
        }

        // ---------------------------------------------------------- testar
        // Abre o leitor de verdade (reader.html?teste) dentro da janela, com as áreas como estão aqui, salvas ou não.
        const ESCOPOS = { pagina: 'Só esta página', vizinhas: 'Esta página e as vizinhas', mudancas: 'Todas as páginas com área ou trilha', capitulo: 'Capítulo inteiro' };
        const comTrilha = (a) => [a.pagina - 1, a.acoes[0].ate + 1];   // com uma página antes e uma depois, para ouvir o som chegar e ir embora

        function paginasDoTeste(escopo) {
            const faixas = {
                pagina: () => [[pagina, pagina]],
                vizinhas: () => [[pagina - 1, pagina + 1], ...trilhasEm(pagina).map(comTrilha)],
                mudancas: () => [[pagina, pagina], ...areas.map((a) => (ehTrilha(a) ? comTrilha(a) : [a.pagina, a.pagina]))],
                capitulo: () => [[-1, Infinity]],
            }[escopo]();
            return cap.paginas.filter((p) => p.original && faixas.some(([de, ate]) => p.n >= de && p.n <= ate)).map((p) => p.n);
        }
        /** Quantas páginas este teste pede: uma basta para clique; trilha precisa das vizinhas; pular de página, do capítulo. */
        function escopoIdeal(quais) {
            if (quais.some(ehTrilha)) return 'vizinhas';
            const acoes = quais.flatMap((a) => a.acoes).flatMap((x) => [x, ...(x.opcoes || []).flatMap((o) => o.acoes)]);
            if (acoes.some((x) => x.tipo === 'ir-pagina')) return 'capitulo';
            return acoes.some((x) => x.tipo === 'mostrar-area' && areas.find((a) => a.id === x.area)?.pagina !== pagina) ? 'mudancas' : 'pagina';
        }

        function testar(ligar, quais = [...daPagina(), ...trilhasEm(pagina)]) {
            testando = ligar;
            corpo.firstChild.classList.toggle('ed--testando', ligar);
            bTestar.textContent = ligar ? '← Voltar a editar' : 'Testar no leitor';
            situacao();
            leitor.replaceChildren();
            if (!ligar) { delete window.EnzoTeste; return; }
            const quadro = el('iframe');
            quadro.title = 'Leitor de teste';
            const escopo = lista(Object.entries(ESCOPOS), escopoIdeal(quais), () => abrir());
            escopo.setAttribute('aria-label', 'Páginas do teste');
            const celular = marca('Tela de celular', false, (sim) => leitor.classList.toggle('ed-leitor--celular', sim));
            leitor.classList.remove('ed-leitor--celular');
            const dica = el('span', 'suave');
            function abrir() {
                const mostrar = paginasDoTeste(escopo.value);
                dica.textContent = areas.some((a) => ehTrilha(a) && mostrar.some((n) => n >= a.pagina && n <= a.acoes[0].ate)) ? 'Role devagar: o som fica grudado na página e vai embora com ela.' : '';
                window.EnzoTeste = {
                    db: { ...base, comics: [{ id: cap.comicId, title: cap.titulo, featured: false, cover: cap.paginas.find((p) => p.n === -1)?.original, chapters: [{ id: cap.chapterId, pages: cap.paginas.filter((p) => p.n >= 0).map((p) => p.original) }] }] },
                    areas: areas.filter((a) => a.ativo && a.acoes.length).map((a) => ({ ...clonar(limpa(a)), id: a.id || `nova-${a.chave}` })),
                    mostrar, inicio: pagina, enderecoDe: window.OsMidia.url,
                };
                quadro.src = `reader.html?previa=1&teste=${Date.now()}`;
            }
            quadro.addEventListener('load', () => quadro.contentWindow.focus());
            abrir();
            leitor.append(el('div', 'ferramentas', [escopo, celular, botao('Começar de novo', abrir), dica]), quadro);
        }
        jan.aoFechar(() => { delete window.EnzoTeste; });

        // ---------------------------------------------------------- painel da direita
        const campo = (rotulo, no, dica) => el('label', 'ed-campo', [rotulo ? el('span', '', rotulo) : '', no, dica ? el('small', 'suave', dica) : '']);
        const marca = (rotulo, valor, aoMudar) => { const i = Object.assign(el('input'), { type: 'checkbox', checked: Boolean(valor) }); i.addEventListener('change', () => aoMudar(i.checked)); return el('label', 'up-check ed-marca', [i, rotulo]); };
        const lista = (opcoes, valor, aoMudar) => { const s = el('select', 'campo'); opcoes.forEach(([v, nome]) => s.append(new Option(nome, v))); s.value = valor; s.addEventListener('change', () => aoMudar(s.value)); return s; };
        const linha = (valor, aoMudar, extra = {}) => { const i = Object.assign(el(extra.longo ? 'textarea' : 'input', 'campo'), { value: valor ?? '', ...extra }); i.addEventListener('input', () => aoMudar(i.value)); return i; };
        const numeroDe = (valor, aoMudar, extra) => { const i = linha(valor, (v) => { if (v !== '' && Number.isFinite(Number(v))) aoMudar(Number(v)); }, { type: 'number', ...extra }); i.classList.add('ed-numero'); return i; };

        /** Várias letras seguidas viram um desfazer só: `fechar` (no fim da edição de um campo) guarda o passo. */
        function lembrador(a) {
            let foto = clonar(limpa(a));
            const fechar = () => { if (JSON.stringify(foto) === JSON.stringify(limpa(a))) return; passado.push({ antes: { [a.chave]: foto }, depois: { [a.chave]: clonar(limpa(a)) } }); futuro.length = 0; foto = clonar(limpa(a)); situacao(); };
            return { fechar, pronto: () => { fechar(); mudou(a); } };
        }

        function desenharLado() {
            const a = atual();
            if (!a) { semSelecao(); return; }
            const { fechar, pronto } = lembrador(a);
            const t = abas([{ id: 'acoes', nome: 'O que acontece' }, { id: 'quando', nome: 'Quando' }, { id: 'caixa', nome: 'Caixa' }], (id, painel) => {
                aba = id;
                painel.replaceChildren(...{ acoes: () => painelAcoes(a, pronto), quando: () => painelQuando(a, pronto), caixa: () => painelCaixa(a, pronto) }[id]());
            });
            const nome = linha(a.nome, (v) => { a.nome = v; mudou(a); const r = folha.querySelector(`[data-chave="${a.chave}"] .ed-caixa-nome`); if (r) r.textContent = v; }, { maxLength: 60 });
            nome.addEventListener('change', fechar);
            t.no.addEventListener('change', fechar);
            lado.replaceChildren(campo('Nome (só a equipe vê)', nome), t.no, el('div', 'ferramentas ed-rodape', [
                botao('Testar no leitor', () => testar(true, [a])),
                botao('Duplicar', () => { copiada = copiaDe(a); colar(); }), botao('Apagar', apagarSel, 'btn perigo'),
            ]));
            t.ir(aba);
        }

        function semSelecao() {
            const minhas = daPagina();
            lado.replaceChildren(quadroTrilha(), el('div', 'cartao', [
                el('h3', '', 'Como fazer'), el('ol', 'ed-passos', [el('li', '', 'Arraste o mouse em cima da página para desenhar uma caixa. No celular, use Nova caixa.'), el('li', '', 'Escolha o que acontece: som, imagem, texto, link…'), el('li', '', 'Clique em Testar no leitor para ver como fica no site.')]),
            ]), el('div', 'cartao', [el('h3', '', 'Áreas desta página'), minhas.length ? el('div', 'ed-lista', minhas.map((a) => botao([el('b', '', a.nome), el('span', 'suave', a.acoes.map((x) => ACOES[x.tipo]?.nome).join(', ') || 'sem ação')], () => selecionar(a.chave), 'btn ed-item'))) : el('p', 'vazio', 'Nenhuma ainda.')]),
            copiada ? botao(`Colar "${copiada.nome}" aqui`, colar) : '');
        }

        /** Trilha sonora da página aberta: escolher o som já liga. */
        function quadroTrilha() {
            const a = areas.find((x) => ehTrilha(x) && x.pagina === pagina), outras = trilhasEm(pagina).filter((x) => x !== a);
            const quadro = el('div', 'cartao ed-trilha', el('h3', '', 'Trilha sonora desta página'));
            const refazer = () => { desenharMiniaturas(); desenharLado(); };
            for (const o of outras) quadro.append(el('p', 'suave', `A trilha da ${cap.paginas.find((p) => p.n === o.pagina)?.rotulo || 'outra página'} também toca aqui.`));
            if (!a) {
                const acao = nova('trilha', { ate: pagina });
                quadro.append(el('p', 'suave', 'Começa quando a página aparece e vai baixando conforme ela sai da tela, como se o som estivesse colado nela.'),
                    controle(null, acao, ACOES.trilha.campos[0], () => {
                        const t = { ...PADRAO, nome: 'Trilha sonora', gatilho: 'aparecer', caixa: { x: 0, y: 0, l: 100, a: 100 }, acoes: [acao], pagina, chave: ++chaves };
                        lembrando([t.chave], () => { areas.push(t); });
                        mudou(t); refazer();
                    }));
                return quadro;
            }
            const { fechar, pronto } = lembrador(a);
            quadro.addEventListener('change', fechar);
            quadro.append(...ACOES.trilha.campos.map((c) => controle(a, a.acoes[0], c, () => { pronto(); refazer(); }, () => mudou(a))), el('div', 'ferramentas ed-rodape', [
                botao('Testar no leitor', () => testar(true, [a])), botao('Tirar trilha', () => { lembrando([a.chave], () => tirar(a)); refazer(); }, 'btn perigo'),
            ]));
            return quadro;
        }

        // --- aba "O que acontece"
        function painelAcoes(a, pronto) {
            const caixa = el('div', 'ed-acoes');
            const redesenhar = () => {
                caixa.replaceChildren(...(a.acoes.length ? [] : [el('p', 'ed-chamada', 'Comece por um modelo pronto ou monte do zero:'), el('div', 'ed-modelos', MODELOS.map((m) => botao(m.nome, () => {
                    Object.assign(a, clonar(m.area || {}), { acoes: m.acoes() });
                    if (/^Área \d+$/.test(a.nome)) a.nome = m.area?.nome || m.nome;
                    pronto(); desenharCaixas(); desenharLado();
                })))]), listaDeAcoes(a, a.acoes, false, () => { pronto(); redesenhar(); }, pronto));
            };
            redesenhar();
            return [caixa];
        }

        /** Uma lista de ações editável. `refazer` = mudou a estrutura; `mudei` = mudou só um valor. */
        function listaDeAcoes(area, acoes, dentro, refazer, mudei) {
            const mais = el('select', 'campo');
            mais.setAttribute('aria-label', 'Adicionar ação');
            mais.append(new Option(acoes.length ? 'Adicionar outra ação…' : 'Adicionar ação…', ''), ...Object.entries(ACOES).filter(([t]) => t !== 'trilha' && (!dentro || !SO_FORA.includes(t))).map(([t, x]) => new Option(x.nome, t)));
            mais.addEventListener('change', () => { acoes.push(nova(mais.value)); refazer(); });
            mais.disabled = acoes.length >= (dentro ? 6 : 12);
            const peca = (texto, rotulo, fn, desligada) => { const b = botao(texto, fn); b.title = rotulo; b.setAttribute('aria-label', rotulo); b.disabled = Boolean(desligada); return b; };
            return el('div', 'ed-lista-acoes', [...acoes.map((x, i) => {
                const tipo = ACOES[x.tipo];
                const espera = numeroDe(x.atraso / 1000, (v) => { x.atraso = Math.round(v * 1000); mudei(); }, { min: 0, max: 60, step: 0.1 });
                return el('section', 'ed-acao', [
                    el('div', 'ed-acao-topo', [el('b', '', `${i + 1}. ${tipo.nome}`), el('span', '', [
                        peca('▲', 'Subir', () => { acoes.splice(i - 1, 0, ...acoes.splice(i, 1)); refazer(); }, i === 0),
                        peca('▼', 'Descer', () => { acoes.splice(i + 1, 0, ...acoes.splice(i, 1)); refazer(); }, i === acoes.length - 1),
                        peca('×', 'Tirar esta ação', () => { acoes.splice(i, 1); refazer(); }),
                    ])]),
                    tipo.dica ? el('p', 'suave', tipo.dica) : '',
                    ...tipo.campos.map((c) => controle(area, x, c, refazer, mudei)),
                    el('label', 'ed-espera', ['Esperar', espera, 'segundos antes']),
                ]);
            }), mais]);
        }

        function controle(area, x, [chave, rotulo, tipo, extra], refazer, mudei) {
            const por = (v) => { x[chave] = v; mudei(); };
            if (tipo === 'marca') return marca(rotulo, x[chave], por);
            if (tipo === 'opcoes') return campo(rotulo, lista(extra, x[chave], por));
            if (tipo === 'texto') return campo(rotulo, linha(x[chave], por, { maxLength: extra }));
            if (tipo === 'longo') return campo(rotulo, linha(x[chave], por, { longo: true, maxLength: extra, rows: 3 }));
            if (tipo === 'segundos') return campo(`${rotulo} (segundos)`, numeroDe(x[chave] / 1000, (v) => por(Math.round(v * 1000)), { min: 0, max: 60, step: 0.1 }));
            if (tipo === 'faixa') { const i = linha(x[chave], (v) => por(Number(v)), { type: 'range', min: 0, max: 1, step: 0.05 }); i.value = x[chave]; i.className = 'ed-faixa'; return campo(rotulo, i); }
            if (tipo === 'arquivo') {
                const nome = el('span', `ed-arquivo fundo${x[chave] ? '' : ' falta'}`, x[chave] ? x[chave].split('/').pop().replace(/-[0-9a-f]{8}(\.\w+)$/, '$1') : 'nenhum arquivo');
                const usar = (p) => { if (p) { x[chave] = p; if (x.tipo === 'video') x.youtube = ''; refazer(); } };
                const enviar = async (arquivo) => {
                    const antes = nome.textContent;
                    bEnviar.disabled = true;
                    try { usar(await window.OsMidia.enviar(extra, (t) => { nome.textContent = t; }, arquivo)); } catch (erro) { U().alertar(erro.message); }
                    nome.textContent = antes; bEnviar.disabled = false;
                };
                const bEnviar = botao('Enviar do computador…', () => enviar());
                const no = el('div', 'ed-campo ed-solta', [el('span', '', rotulo), el('div', 'ed-escolher', [extra === 'imagem' && x[chave] ? Object.assign(el('img'), { src: window.OsMidia.url(x[chave]), alt: '' }) : '', nome]),
                    el('div', 'ed-escolher', [bEnviar, botao('Biblioteca…', async () => usar(await window.OsMidia.escolher(extra)))])]);
                no.title = 'Também dá para soltar o arquivo aqui';
                no.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); no.classList.add('sobre'); } });
                no.addEventListener('dragleave', () => no.classList.remove('sobre'));
                no.addEventListener('drop', (e) => { e.preventDefault(); no.classList.remove('sobre'); if (e.dataTransfer.files[0]) enviar(e.dataTransfer.files[0]); });
                return no;
            }
            if (tipo === 'youtube') {
                const i = linha(x[chave], (v) => { const m = v.match(/(?:youtu\.be\/|v=|shorts\/|embed\/|^)([\w-]{11})(?:[?&#].*)?$/); por(m ? m[1] : v.trim()); }, { placeholder: 'https://youtu.be/…' });
                return campo(rotulo, i);
            }
            if (tipo === 'pagina') return campo(rotulo, lista(cap.paginas.map((p) => [p.n, p.rotulo]), x[chave], (v) => por(Number(v))));
            if (tipo === 'ate') return campo(rotulo, lista(cap.paginas.filter((p) => p.n >= pagina).map((p) => [p.n, p.n === pagina ? 'Só esta' : p.rotulo]), x[chave], (v) => { por(Number(v)); desenharMiniaturas(); }));
            if (tipo === 'conquista') {
                const C = window.EnzoConquistas;
                return campo(rotulo, lista([...C.LISTA.map((c) => [c.id, c.titulo]), ...Array.from({ length: C.SECRETOS }, (_, i) => [C.idSecreto(i + 1), `Enzo secreto nº ${i + 1}`])], x[chave], por));
            }
            if (tipo === 'area') {
                const outras = areas.filter((o) => o !== area && o.id && !ehTrilha(o));
                return campo(rotulo, lista([['', outras.length ? 'Escolha a área' : 'Desenhe outra área primeiro'], ...outras.map((o) => [o.id, `${o.nome}${o.oculta ? '' : ' (não começa escondida)'}`])], x[chave], por));
            }
            if (tipo === 'capitulo') {
                const s = lista([['', 'Escolha o capítulo'], ...todosCapitulos().map((c) => [`${c.comicId}/${c.chapterId}`, c.nome])], x.comicId ? `${x.comicId}/${x.chapterId}` : '', (v) => { const i = v.lastIndexOf('/'); x.comicId = v.slice(0, i); x.chapterId = v.slice(i + 1); mudei(); });
                const p = linha(x.pagina === null ? '' : x.pagina + 1, (v) => { x.pagina = Number(v) >= 1 ? Math.round(Number(v)) - 1 : null; mudei(); }, { type: 'number', min: 1 });
                p.classList.add('ed-numero');
                return el('div', '', [campo(rotulo, s), campo('Já na página (vazio = do começo)', p)]);
            }
            // caminhos: cada opção tem as próprias ações
            return el('div', 'ed-caminhos', [...x.opcoes.map((o, i) => el('fieldset', 'grupo', [
                el('legend', '', extra ? `Opção ${i + 1}` : `Surpresa ${i + 1}`),
                extra ? campo('Texto do botão', linha(o.texto, (v) => { o.texto = v; mudei(); }, { maxLength: 60 })) : '',
                listaDeAcoes(area, o.acoes, true, refazer, mudei),
                x.opcoes.length > 2 ? botao('Tirar opção', () => { x.opcoes.splice(i, 1); refazer(); }) : '',
            ])), x.opcoes.length < 6 ? botao('Mais uma opção', () => { x.opcoes.push(extra ? { texto: '', acoes: [] } : { acoes: [] }); refazer(); }) : '']);
        }

        // --- abas "Quando" e "Caixa"
        function painelQuando(a, pronto) {
            const por = (k) => (v) => { a[k] = v; pronto(); marcarCaixas(); };
            const L = window.Lancamentos;
            const data = (k) => { const i = el('input', 'campo'); Object.assign(i, { type: 'datetime-local', value: a[k] ? L.paraCampo(a[k]) : '' }); i.addEventListener('change', () => { const ms = L.deFortaleza(i.value); a[k] = i.value && Number.isFinite(ms) ? ms : null; pronto(); }); return i; };
            return [marca('Ligada', a.ativo, por('ativo')),
                campo('Acontece quando o leitor', lista(ESCOLHAS.gatilho, a.gatilho, por('gatilho'))), campo('Quantas vezes', lista(ESCOLHAS.repeticao, a.repeticao, por('repeticao'))),
                campo('Para quem', lista(ESCOLHAS.publico, a.publico, por('publico'))), marca('Começa escondida (só funciona depois que outra área a revelar)', a.oculta, por('oculta')),
                campo('Só a partir de (opcional)', data('inicia')), campo('Até (opcional)', data('termina'), 'Horário de Fortaleza.')];
        }
        function painelCaixa(a, pronto) {
            const por = (k) => (v) => { a[k] = v; pronto(); desenharCaixas(); };
            const medida = (k, nome) => campo(nome, numeroDe(a.caixa[k], (v) => {
                const c = { ...a.caixa, [k]: arredondar(Math.min(100, Math.max(k === 'l' || k === 'a' ? 0.5 : 0, v))) };
                c.x = Math.min(c.x, 100 - c.l); c.y = Math.min(c.y, 100 - c.a);
                a.caixa = c; mudou(a); desenharCaixas();
            }, { min: 0, max: 100, step: 0.5 }));
            const dica = linha(a.rotulo, (v) => { a.rotulo = v; mudou(a); }, { maxLength: 80 });
            return [campo('Aparência', lista(ESCOLHAS.visual, a.visual, por('visual'))), campo('Seta do mouse em cima', lista(ESCOLHAS.cursor, a.cursor, por('cursor'))), campo('Formato', lista(ESCOLHAS.forma, a.forma, por('forma'))),
                campo('Dica (aparece ao parar o mouse e para leitor de tela)', dica), el('div', 'ed-medidas', [medida('x', 'Esquerda %'), medida('y', 'Topo %'), medida('l', 'Largura %'), medida('a', 'Altura %')])];
        }

        // ---------------------------------------------------------- capítulos
        function todosCapitulos() {
            const saida = [];
            for (const c of [...base.comics].sort((x, y) => (x.featured === false) - (y.featured === false) || (y.order || 0) - (x.order || 0))) {
                for (const k of c.chapters || []) if (!meus || meus.has(`${c.id}/${k.id}`)) saida.push({ comicId: c.id, chapterId: String(k.id), nome: nomeCapitulo(base, c.id, k.id), grupo: c.featured === false ? c.title : 'Série principal', capa: k.cover || (c.featured === false ? null : c.cover) || c.cover, paginas: k.pages || [] });
            }
            return saida;
        }
        function encherSeletor() {
            const itens = todosCapitulos();
            // Rascunhos que ainda não estão no catálogo (vindos do Publicar capítulo ou com áreas já feitas).
            const extras = [...contagem.keys()].map((k) => { const i = k.lastIndexOf('/'); return { comicId: k.slice(0, i), chapterId: k.slice(i + 1) }; });
            if (ctx?.comicId) extras.push(ctx);
            for (const x of extras) if (!itens.some((i) => i.comicId === x.comicId && i.chapterId === x.chapterId)) itens.push({ comicId: x.comicId, chapterId: x.chapterId, nome: x.titulo || nomeCapitulo(base, x.comicId, x.chapterId), grupo: 'Ainda não publicados', capa: null, paginas: [] });
            const grupos = new Map();
            for (const i of itens) {
                if (!grupos.has(i.grupo)) grupos.set(i.grupo, Object.assign(document.createElement('optgroup'), { label: i.grupo }));
                const quantas = contagem.get(`${i.comicId}/${i.chapterId}`);
                grupos.get(i.grupo).append(new Option(quantas ? `${i.nome} (${quantas})` : i.nome, `${i.comicId}/${i.chapterId}`));
            }
            seletor.replaceChildren(...grupos.values());
            return itens;
        }
        const itens = encherSeletor();

        async function abrirCapitulo(id, naPagina) {
            const i = itens.find((x) => `${x.comicId}/${x.chapterId}` === id);
            if (!i) { corpo.replaceChildren(el('p', 'vazio', meus ? 'Você ainda não é autor de nenhum capítulo. Publique um, ou peça a um administrador para te creditar.' : 'Nenhum capítulo no site ainda.')); return; }
            const r = await api(`/api/admin/areas?${new URLSearchParams({ comic: i.comicId, capitulo: i.chapterId })}`);
            areas.forEach((a) => clearTimeout(a.relogio));
            areas = r.areas.map(doServidor);
            passado.length = 0; futuro.length = 0;
            const locais = ctx?.arquivos && ctx.comicId === i.comicId && ctx.chapterId === i.chapterId ? ctx.arquivos : null;
            const capa = locais ? locais.capa : i.capa;
            const lidas = locais ? locais.paginas : i.paginas;
            const quantas = Math.max(lidas.length, 1, ...areas.map((a) => a.pagina + 1));
            const de = (p, l) => (!p ? null : locais ? p : versao(p, l));
            const folhaDe = (n, rotulo, p) => ({ n, rotulo, original: p, src: de(p, 1000), mini: de(p, 1) });
            cap = { comicId: i.comicId, chapterId: i.chapterId, titulo: i.nome, paginas: [...(capa ? [folhaDe(-1, 'Capa', capa)] : []), ...Array.from({ length: quantas }, (_, k) => folhaDe(k, `Pág. ${k + 1}`, lidas[k]))] };
            seletor.value = id;
            jan.titulo(i.nome);
            irPara(cap.paginas.some((p) => p.n === naPagina) ? naPagina : 0);
        }
        seletor.addEventListener('change', async () => {
            const alvo = seletor.value;
            if (await podeSair()) await abrirCapitulo(alvo, 0); else seletor.value = `${cap.comicId}/${cap.chapterId}`;
        });
        function desenhar() { desenharMiniaturas(); desenharFolha(); desenharLado(); situacao(); }

        await abrirCapitulo(ctx?.comicId ? `${ctx.comicId}/${ctx.chapterId}` : seletor.value, ctx?.pagina ?? 0);
    }

    window.OsAreas = { editor };
})();
