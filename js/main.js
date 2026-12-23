// ============================================================================
// Coleções na estante (js/shelf.js) e destaque do lançamento.
// A estante (#comic-shelf) mostra todas as coleções, um gibi por capítulo: a série
// principal, o Degustador e depois os outros. O destaque (#hero-comic) é o último da série.
// Regras: valida o banco ANTES de tocar no DOM e nunca usa HTML interpolado
// com dados do catálogo (evita quebra de atributo e XSS).
// ============================================================================
(() => {
    'use strict';

    const state = { comics: [], censorship: {} };
    const edicoes = new Map();   // "gibi/capítulo" → edição na estante

    /** Índice numérico do capítulo, tolerante a ids não numéricos. */
    const chapterNumber = (comic) => {
        const match = String(comic.id || '').match(/(\d+)/);
        return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
    };

    const byReleaseOrder = (a, b) =>
        (a.order ?? chapterNumber(a)) - (b.order ?? chapterNumber(b)) || String(a.id).localeCompare(String(b.id));

    const isSpinOff = (comic) => comic.featured === false;

    // Lombada desenhada (assets/estante/lombada-<gibi>-NN.png): só entra se o build já registrou o arquivo
    // (assim não há 404); sem ele, a estante usa a lombada de cor.
    const spineSource = (name, n) => {
        const source = `assets/estante/lombada-${name}-${String(n).padStart(2, '0')}.png`;
        return window.SiteImages?.[source] ? source : null;
    };

    // Contracapas (verso do gibi), sempre a mesma para cada gibi: rodízio pelo número do capítulo.
    const contracapa = (n) => `assets/estante/contracapa-${(n % 4) + 1}.webp`;

    /**
     * Edições de uma coleção ("serie" ou o id de um spin-off). Cada edição: { comic, chapterId, cover,
     * firstPage, kicker ("Capítulo 3"), headline (nome da história), issue ("#3"),
     * isNew, spine (texto da lombada), spineSource, back (contracapa) }.
     */
    function editionsFor(colecao) {
        if (colecao === 'serie') {
            const series = state.comics.filter((comic) => !isSpinOff(comic)).sort(byReleaseOrder);
            return series.map((comic, index) => {
                const n = chapterNumber(comic) === Number.MAX_SAFE_INTEGER ? index + 1 : chapterNumber(comic);
                return {
                    comic,
                    chapterId: null,
                    cover: comic.cover,
                    firstPage: comic.chapters[0]?.pages?.[0],
                    kicker: comic.title || comic.id,
                    headline: comic.description || comic.title || comic.id,
                    issue: `#${n}`,
                    isNew: index === series.length - 1,
                    spine: 'ENZO GAMES',
                    spineSource: spineSource('serie', n),
                    back: contracapa(n - 1),
                };
            });
        }
        const comic = state.comics.find((entry) => entry.id === colecao);
        if (!comic) return [];
        return comic.chapters.map((chapter, index) => ({
            comic,
            chapterId: chapter.id,
            cover: chapter.cover || comic.cover,
            firstPage: chapter.pages?.[0],
            kicker: `Capítulo ${chapter.id}`,
            headline: chapter.title || `Capítulo ${chapter.id}`,
            issue: `#${chapter.id}`,
            isNew: index === comic.chapters.length - 1,
            spine: String(comic.title || comic.id).toUpperCase(),
            spineSource: spineSource(comic.id, chapter.id),
            back: contracapa(Math.round((comic.order || 0) / 10) + index),
        }));
    }

    /** Coleções da estante, na ordem: série, Degustador e depois os outros spin-offs. */
    function gruposDaEstante() {
        const spinOffs = state.comics.filter(isSpinOff).sort(byReleaseOrder)
            .sort((a, b) => (b.id === 'degustador') - (a.id === 'degustador')).map((comic) => comic.id);
        const ids = ['serie', ...spinOffs];
        const grupos = ids.map((id) => ({
            id,
            nome: id === 'serie' ? 'Enzo Games' : (state.comics.find((comic) => comic.id === id)?.title || id),
            proprio: id === 'serie' || id === 'degustador',
            itens: editionsFor(id),
        })).filter((grupo) => grupo.itens.length);
        // Selo NOVO: o último capítulo das coleções grandes e só o spin-off mais recente entre os pequenos.
        const pequenos = grupos.filter((grupo) => !grupo.proprio);
        for (const grupo of pequenos.slice(0, -1)) grupo.itens.forEach((edition) => { edition.isNew = false; });
        return grupos;
    }

    const readerUrl = (edition) =>
        `reader.html?comic=${encodeURIComponent(edition.comic.id)}` +
        (edition.chapterId ? `&chapter=${encodeURIComponent(edition.chapterId)}` : '');

    const capituloDe = (edition) => edition.comic.chapters.find((chapter) => chapter.id === edition.chapterId) || edition.comic.chapters[0];
    const chaveDe = (edition) => `${edition.comic.id}/${capituloDe(edition)?.id}`;

    /** Página `n` em tamanho de leitura. Página com tarja de censura não aparece na animação. */
    function paginaGrande(edition, n) {
        const capitulo = capituloDe(edition);
        const tarja = (state.censorship[edition.comic.id] || []).some((mask) => mask.pageIndex === n && (!mask.chapterId || mask.chapterId === capitulo.id));
        const pagina = capitulo?.pages?.[n];
        return pagina && !tarja ? window.EnzoOpen.largeImageUrl(pagina) : null;
    }

    /** Edição no formato que js/comic-open.js mostra na mesa. `source` = capa na estante. */
    function gibiDe(edition, source) {
        const capitulo = capituloDe(edition);
        const salvo = window.EnzoConta?.progressoDe?.(edition.comic.id, capitulo?.id);
        const parou = salvo && !salvo.completed ? salvo.page : 0;
        const coverImg = source.querySelector('.book-cover');
        const serie = !isSpinOff(edition.comic);
        return {
            edition,
            source,
            coverSrc: coverImg?.currentSrc || siteImageUrl(edition.cover),
            coverGrande: siteImageUrl(edition.cover, 420),
            coverSource: edition.cover,
            title: `${edition.spine} ${edition.issue}`,
            spineSrc: edition.spineSource && siteImageUrl(edition.spineSource, 100),
            backSrc: siteImageUrl(edition.back, 420),
            pageSrc: paginaGrande(edition, parou),
            firstSrc: paginaGrande(edition, 0),
            ficha: {
                comicId: serie ? 'serie' : edition.comic.id,
                colecao: serie ? 'Enzo Games' : edition.comic.title,
                titulo: edition.headline,
                numero: serie || edition.comic.chapters.length > 1 ? edition.kicker : '',
                paginas: capitulo?.pages?.length || 0,
                parou,
                lido: Boolean(salvo?.completed),
            },
            vizinho(passo) {
                // Na ordem de leitura, não importa como a estante está arrumada.
                const chaves = [...edicoes.keys()];
                const chave = chaves[chaves.indexOf(chaveDe(edition)) + passo];
                const vaga = [...estante.querySelectorAll('.shelf-book')].find((book) => book.dataset.gibi === chave);
                return chave && vaga && source.closest('.shelf-book') ? gibiDe(edicoes.get(chave), vaga.querySelector('.book-front')) : null;
            },
        };
    }

    /**
     * Abre a edição no leitor. Com `source` (a capa clicada), o gibi vai para a mesa e abre
     * (js/comic-open.js). `direto`: pula a mesa e vai da página aberta para o leitor.
     */
    async function openEdition(edition, source, direto = false) {
        let escolhida = edition;
        let trocar = false;
        if (source && window.EnzoOpen) {
            try {
                const gibi = gibiDe(edition, source);
                const fim = await window.EnzoOpen.fly(direto ? { ...gibi, direto, pageSrc: gibi.firstSrc } : gibi);
                if (fim.acao === 'fechar') return;
                escolhida = fim.gibi.edition;
                trocar = fim.trocarEndereco;
                if (fim.doComeco) sessionStorage.setItem('enzo-do-comeco', '1');
            } catch (error) {
                console.error('Falha na animação de abrir o gibi:', error);
            }
        }
        localStorage.setItem('currentComicId', escolhida.comic.id);
        if (escolhida.chapterId) localStorage.setItem('currentChapterId', escolhida.chapterId);
        else localStorage.removeItem('currentChapterId');
        if (trocar) location.replace(readerUrl(escolhida));
        else location.href = readerUrl(escolhida);
    }

    function preloadFirstPage(edition) {
        window.EnzoOpen?.preload(siteImageUrl(edition.cover, 420));
        window.EnzoOpen?.preload(window.EnzoOpen.largeImageUrl(edition.firstPage));
    }

    function makeActivatable(element, edition, getSource, direto) {
        element.tabIndex = 0;
        element.setAttribute('role', 'link');
        element.addEventListener('click', () => openEdition(edition, getSource?.(), direto));
        element.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openEdition(edition, getSource?.(), direto);
            }
        });
        element.addEventListener('pointerenter', () => preloadFirstPage(edition), { once: true });
        element.addEventListener('focus', () => preloadFirstPage(edition), { once: true });
    }

    // ------------------------------------------------------------------ hero
    function buildHero(edition) {
        const { kicker, headline } = edition;
        const banner = document.createElement('div');
        banner.className = 'hero-banner';
        banner.setAttribute('aria-label', `Ler ${kicker}: ${headline}`);
        makeActivatable(banner, edition, () => banner.querySelector('.destaque-pagina--1'), true);

        const bg = document.createElement('div');
        bg.className = 'hero-bg';
        bg.style.backgroundImage = `url('${siteImageUrl(edition.cover)}')`;

        const content = document.createElement('div');
        content.className = 'hero-content';

        const text = document.createElement('div');
        text.className = 'hero-text';
        const tag = document.createElement('span');
        tag.className = 'hero-kicker';
        tag.textContent = headline === kicker ? 'Novo' : `Novo · ${kicker}`;
        const title = document.createElement('h2');
        title.textContent = headline;
        const description = document.createElement('p');
        const paginas = edition.comic.chapters[0].pages || [];
        description.textContent = paginas.length > 2
            ? 'As duas primeiras páginas já estão abertas. A terceira é por sua conta.'
            : 'O capítulo mais recente da saga. Pegue sua macarronada e boa leitura!';
        const button = document.createElement('span');
        button.className = 'btn';
        button.textContent = 'Ler agora';
        text.append(tag, title, description, button);

        content.append(text, EnzoDestaque.livro(paginas, edition.cover, kicker));
        banner.append(bg, content);
        return banner;
    }

    function buildComingSoon() {
        const banner = document.createElement('div');
        banner.className = 'hero-banner hero-banner-placeholder';

        const bg = document.createElement('div');
        bg.className = 'hero-bg is-muted';

        const content = document.createElement('div');
        content.className = 'hero-content is-centered';
        const text = document.createElement('div');
        text.className = 'hero-text is-centered';
        const title = document.createElement('h2');
        title.textContent = 'Preparando novo lançamento...';
        const description = document.createElement('p');
        description.textContent = 'Fique ligado para as próximas aventuras de Enzo!';
        text.append(title, description);
        content.appendChild(text);
        banner.append(bg, content);
        return banner;
    }

    // ------------------------------------------------------------------ load
    function validate(database) {
        if (!database || !Array.isArray(database.comics)) {
            throw new Error('database.json inválido: campo "comics" ausente ou não é uma lista.');
        }
        return database.comics.filter((comic) => {
            const valid = comic && typeof comic.id === 'string' && Array.isArray(comic.chapters);
            if (!valid) console.warn('[catálogo] gibi ignorado por falta de id/chapters:', comic);
            return valid;
        });
    }

    // Na chegada à home, o lançamento voa da estante para a frente da tela uma vez por aba
    // (voltar do leitor não repete). `?semgibi` desliga.
    // Os presentes e o convite de visitante (js/baralho.js) esperam o gibi sair da frente.
    const CHAVE_CHEGADA = 'enzo-gibi-chegada';
    let chegadaFeita = false;
    let liberarChegada = () => {};
    if (document.getElementById('hero-comic')) {
        window.EnzoIntro = { pronto: new Promise((resolve) => { liberarChegada = resolve; }) };
    }
    function abrirNaChegada(edition, heroSection) {
        if (chegadaFeita) return;
        chegadaFeita = true;
        let abrir = !new URLSearchParams(location.search).has('semgibi');
        try {
            if (sessionStorage.getItem(CHAVE_CHEGADA)) abrir = false;
            else if (abrir) sessionStorage.setItem(CHAVE_CHEGADA, '1');
        } catch { /* sem armazenamento: abre mesmo assim */ }
        if (!abrir) { liberarChegada(); return; }
        requestAnimationFrame(() => {
            const source = heroSection.querySelector('.destaque-livro');
            if (!source) { liberarChegada(); return; }
            openEdition(edition, source).finally(liberarChegada);
        });
    }

    const estante = document.getElementById('comic-shelf');
    let montada = null;

    function render() {
        const heroSection = document.getElementById('hero-comic');
        montada?.destroy();
        const grupos = gruposDaEstante();
        edicoes.clear();
        for (const edition of grupos.flatMap((grupo) => grupo.itens)) edicoes.set(chaveDe(edition), edition);
        const latest = grupos[0]?.itens.at(-1) || null;
        heroSection.replaceChildren(latest ? buildHero(latest) : buildComingSoon());
        if (latest && !location.hash) abrirNaChegada(latest, heroSection);
        else liberarChegada();
        if (!latest) {
            const empty = document.createElement('p');
            empty.className = 'loading';
            empty.textContent = 'Sua coleção está vazia. Adicione páginas em "assets/".';
            estante.replaceChildren(empty);
            return;
        }
        montada = EnzoShelf.mount(estante, grupos, {
            onOpen: (edition, item) => openEdition(edition, item.querySelector('.book-front')),
            onIntent: preloadFirstPage,
        });
        // Endereço com #estante-<coleção>: a parte só existe agora, então a rolagem é por aqui.
        if (location.hash.startsWith('#estante-')) document.getElementById(location.hash.slice(1))?.scrollIntoView();
        if (location.hash.startsWith('#gibi-')) pousar(decodeURIComponent(location.hash.slice(6)));
    }

    /** Voltou do leitor: a estante para no gibi que estava aberto e ele pousa na vaga. */
    function pousar(chave) {
        const item = [...estante.querySelectorAll('.shelf-book')].find((book) => book.dataset.gibi === chave);
        if (!item) return;
        history.replaceState(null, '', location.pathname + location.search);
        item.scrollIntoView({ block: 'center', behavior: 'instant' });
        item.focus({ preventScroll: true });
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        item.animate([
            { transform: 'translateY(-70px) scale(1.5)', opacity: 0, zIndex: 30 },
            { transform: 'translateY(-34px) scale(1.16)', opacity: 1, zIndex: 30, offset: 0.55 },
            { transform: 'translateY(3px) scale(1)', zIndex: 30, offset: 0.86 },
            { transform: 'none', zIndex: 30 },
        ], { duration: 620, delay: 120, fill: 'backwards', easing: 'ease-out' });
    }

    function renderError(error) {
        const box = document.createElement('div');
        box.className = 'home-error';
        const title = document.createElement('h3');
        title.textContent = 'Não foi possível carregar os gibis.';
        const hint = document.createElement('p');
        hint.textContent = 'Tente novamente em instantes.';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'btn btn--small';
        retry.textContent = 'Tentar novamente';
        retry.addEventListener('click', init);
        const detail = document.createElement('p');
        detail.className = 'home-error-detail';
        detail.textContent = `Erro técnico: ${error.message}`;
        box.append(title, hint, retry, detail);
        estante.replaceChildren(box);
    }

    /**
     * Faixa "Novo capítulo!" no alto da home: só aparece quando o admin publicou o capítulo marcando "avisar os leitores"
     * (aba lançamentos do terminal), por 7 dias, e some de vez para quem fechar.
     */
    function mostrarAvisoLancamento() {
        const aviso = [...(window.EnzoAvisosLancamento || [])].sort((a, b) => b.em - a.em).find((a) => {
            const [comicId, capId] = a.c.split('/');
            return state.comics.some((c) => c.id === comicId && (c.chapters || []).some((cap) => cap.id === capId));
        });
        if (!aviso) return;
        const chave = `enzo-aviso-lancamento:${aviso.c}:${aviso.em}`;
        try { if (localStorage.getItem(chave)) return; } catch (e) { /* sem armazenamento: mostra */ }
        const [comicId, capId] = aviso.c.split('/');
        const comic = state.comics.find((c) => c.id === comicId);
        const cap = comic.chapters.find((c) => c.id === capId);
        const faixa = document.createElement('div');
        faixa.className = 'aviso-lancamento';
        faixa.setAttribute('role', 'status');
        const link = document.createElement('a');
        link.href = `reader.html?comic=${encodeURIComponent(comicId)}${comic.chapters.length > 1 ? `&chapter=${encodeURIComponent(capId)}` : ''}`;
        const nome = comic.featured === false ? `${comic.title}: ${cap.title || `Capítulo ${cap.id}`}` : (comic.description || comic.title);
        link.textContent = `🎉 Novo capítulo: ${nome} — ler agora`;
        const fechar = document.createElement('button');
        fechar.type = 'button';
        fechar.className = 'aviso-lancamento-fechar';
        fechar.setAttribute('aria-label', 'Fechar aviso');
        fechar.textContent = '✕';
        fechar.addEventListener('click', () => {
            try { localStorage.setItem(chave, '1'); } catch (e) { /* ignora */ }
            faixa.remove();
        });
        faixa.append(link, fechar);
        document.querySelector('main')?.prepend(faixa);
    }

    async function init() {
        if (!estante) return;
        try {
            const banco = await window.carregarCatalogo();
            state.comics = validate(banco);
            state.censorship = banco.censorship || {};
            render();
            mostrarAvisoLancamento();
        } catch (error) {
            console.error('Erro ao carregar banco de dados:', error);
            renderError(error);
            liberarChegada();
        }
    }

    // ----------------------------------------------------- easter egg: jogo
    // Os arquivos de cada jogo só baixam no 1º clique.
    const scriptsCarregados = new Set();
    function carregarScript(src) {
        if (scriptsCarregados.has(src)) return Promise.resolve();
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = () => { scriptsCarregados.add(src); resolve(); };
            script.onerror = () => reject(new Error(`Falha ao carregar ${src}`));
            document.body.appendChild(script);
        });
    }

    // Cada easter egg: scripts em ordem e o objeto global que abre o jogo.
    const JOGOS = {
        flappy: { scripts: ['js/game-dialog.js?v=rastro1', 'js/flappy-core.js?v=1', 'js/flappy.js?v=rev0926'], global: 'FlappyEnzo' },
        ronda: { scripts: ['js/game-dialog.js?v=rastro1', 'js/cacada-inimigos.js?v=rev0926e', 'js/cacada-core.js?v=rev0926e', 'js/cacada-artes.js?v=1', 'js/cacada-mundo-expansao.js?v=1', 'js/cacada-mundo.js?v=rev0926e', 'js/cacada.js?v=rev0926e'], global: 'CacadaInominavel', exigeLogin: true },
    };
    const carregando = {};
    let esperandoLogin = null; // jogo que abre sozinho quando a pessoa terminar de entrar
    async function abrirJogo(nome) {
        const jogo = JOGOS[nome];
        if (jogo.exigeLogin) {
            const conta = window.EnzoConta;
            if (conta) await conta.pronto.catch(() => {});
            if (!conta?.usuario) {
                if (!conta?.loginAtivo) {
                    alert('A Caçada só abre com login do Google, e o login está indisponível agora. Tente de novo mais tarde.');
                    return;
                }
                if (!esperandoLogin) conta.aoMudar(() => {
                    if (conta.usuario && esperandoLogin) { const n = esperandoLogin; esperandoLogin = null; abrirJogo(n); }
                });
                esperandoLogin = nome;
                conta.pedirLogin();
                return;
            }
        }
        carregando[nome] ??= jogo.scripts.reduce((fila, src) => fila.then(() => carregarScript(src)), Promise.resolve());
        carregando[nome]
            .then(() => window[jogo.global].abrir())
            .catch((error) => { console.error('[jogo]', error); carregando[nome] = null; });
    }

    // Os jogos abrem pelos cartões da home (js/jogos-home.js): 'flappy' e 'ronda' (Caçada ao Inominável).
    window.EnzoJogos = { abrir: abrirJogo };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
