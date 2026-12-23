// ============================================================================
// Leitor de gibis — ÚNICO motor de renderização de reader.html.
// ============================================================================
(() => {
    'use strict';

    const qs = (id) => document.getElementById(id);

    /** Botão de casa: volta para o gibi aberto na estante (js/main.js, `pousar`). */
    const casaDo = (comic, chapter) => (chapter ? `index.html#gibi-${encodeURIComponent(`${comic.id}/${chapter.id}`)}` : 'index.html');
    const ZOOM_MIN = 0.5;
    const ZOOM_MAX = 3;
    const ZOOM_STEP = 0.25;

    const ui = {
        chapterSelect: qs('chapter-select'),
        viewport: qs('reader-viewport'),
        imageContainer: qs('image-container'),
        zoomInBtn: qs('zoom-in-btn'),
        zoomOutBtn: qs('zoom-out-btn'),
        zoomResetBtn: qs('zoom-reset-btn'),
        zoomText: qs('zoom-level-text'),
        fullscreenBtn: qs('fullscreen-btn'),
        revLabel: qs('rev-label'),
        revSelect: qs('rev-select'),
    };

    const state = {
        db: null,
        comic: null,
        chapterIndex: 0,
        zoom: readStoredZoom(),
        unlocked: false,
        lastScroll: 0,
        // Progresso na nuvem (js/auth-widget.js): restaura uma vez por capítulo aberto,
        // a menos que o leitor já tenha rolado/tocado a página.
        restoredKey: null,
        interacted: false,
        jumped: false,           // já pulou para a página salva
        finishedKey: null,       // edição já gravada como concluída
        rev: null,               // versão fora do padrão aberta por um "os de verdade"
    };
    // "Testar no leitor" do painel (js/os-areas.js): capítulo e áreas vêm da janela de cima. Sem conta, sem contagem e sem gravar nada.
    const teste = new URLSearchParams(window.location.search).has('teste') && window.parent !== window ? window.parent.EnzoTeste : null;
    if (teste) {
        document.body.classList.add('leitor-teste');
        delete window.EnzoConta;   // sem convite, pacote do dia nem conquista
        document.querySelector('[data-conta]')?.remove();
    }
    const conta = () => window.EnzoConta;
    // Para o feedback (js/feedback.js): o que está aberto e em que página a pessoa parou.
    (window.EnzoEstado ??= {}).leitor = () => {
        const chapter = state.comic?.chapters[state.chapterIndex];
        if (!chapter) return { onde: 'Leitor sem gibi aberto' };
        const paginas = [...document.querySelectorAll('.page-wrapper[data-pagina]')];
        const vista = paginas.find((p) => p.getBoundingClientRect().bottom > innerHeight / 2) ?? paginas.at(-1);
        const n = Number(vista?.dataset.pagina ?? -1) + 1;
        const img = vista?.querySelector('img');
        return {
            onde: `${state.comic.title || state.comic.id}${state.comic.chapters.length > 1 ? `, ${chapter.title || chapter.id}` : ''}, ${n ? `página ${n} de ${Number(paginas.at(-1).dataset.pagina) + 1}` : 'capa'}`,
            gibi: state.comic.id, capitulo: chapter.id, imagem: img?.dataset.original || img?.currentSrc.replace(location.origin, ''),
            rev: ui.revSelect?.value || state.rev, zoom: state.zoom,
        };
    };

    // ---------------------------------------------------------------- helpers
    function readStoredZoom() {
        const stored = Number.parseFloat(localStorage.getItem('reader-zoom'));
        return Number.isFinite(stored) ? clampZoom(stored) : 1;
    }

    function clampZoom(value) {
        return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
    }

    /** Índice numérico do capítulo, tolerante a ids não numéricos. */
    const chapterNumber = (comic) => {
        const match = String(comic.id || '').match(/(\d+)/);
        return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
    };

    // Só o parâmetro `chapter` é confiável; o comicId pode vir do localStorage.
    function readUrlState() {
        const params = new URLSearchParams(window.location.search);
        return {
            comicId: params.get('comic') || localStorage.getItem('currentComicId'),
            chapterId: params.get('chapter'),
        };
    }

    /**
     * Gibis da mesma coleção do atual, em ordem: a série principal navega só
     * entre capítulos da série; um spin-off (featured: false) fica no próprio spin-off.
     */
    function sameCollection() {
        const spinOff = state.comic.featured === false;
        return [...state.db.comics]
            .filter((c) => (spinOff ? c.id === state.comic.id : c.featured !== false))
            .sort((a, b) => (a.order ?? chapterNumber(a)) - (b.order ?? chapterNumber(b)));
    }

    // ------------------------------------------------------------------ render
    function populateChapterSelect() {
        ui.chapterSelect.innerHTML = '';
        const comics = sameCollection();
        for (const comic of comics) {
            const group = document.createElement('optgroup');
            group.label = comic.title || comic.id;
            for (const chapter of comic.chapters || []) {
                const option = document.createElement('option');
                option.value = JSON.stringify([comic.id, chapter.id]);
                option.textContent = comic.chapters.length === 1 ? (comic.title || comic.id) : `${comic.title} · ${chapter.title || chapter.id}`;
                option.selected = comic.id === state.comic.id && chapter.id === state.comic.chapters[state.chapterIndex]?.id;
                group.appendChild(option);
            }
            ui.chapterSelect.appendChild(group);
        }
        buildChapterPanel();
    }

    // Lista própria de capítulos (o <select> fica por baixo, guardando o valor e o carregamento).
    // Capítulo ainda sem progresso na conta ganha o selo LACRADO (só quando há login).
    function buildChapterPanel() {
        const label = ui.chapterSelect.closest('.tira-recordatorio');
        if (!label) return;
        let panel = label.querySelector('.capitulos-painel');
        if (!panel) {
            panel = document.createElement('div');
            panel.className = 'capitulos-painel';
            panel.hidden = true;
            panel.setAttribute('role', 'listbox');
            label.appendChild(panel);
        }
        panel.innerHTML = '';
        const account = conta();
        const logged = !!account?.usuario;
        for (const group of ui.chapterSelect.querySelectorAll('optgroup')) {
            if (group.querySelectorAll('option').length > 1) {
                const head = document.createElement('div');
                head.className = 'capitulos-grupo';
                head.textContent = group.label;
                panel.appendChild(head);
            }
            for (const option of group.querySelectorAll('option')) {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'capitulos-item';
                item.setAttribute('role', 'option');
                item.dataset.value = option.value;
                item.setAttribute('aria-selected', String(option.selected));
                if (option.selected) item.classList.add('atual');
                const text = document.createElement('span');
                text.textContent = option.textContent;
                item.appendChild(text);
                let ids = [];
                try { ids = JSON.parse(option.value); } catch {}
                if (logged && !option.selected && ids.length === 2 && !account.progressoDe?.(ids[0], ids[1])) {
                    item.appendChild(Object.assign(document.createElement('span'), { className: 'selo-lacrado', textContent: 'LACRADO' }));
                }
                panel.appendChild(item);
            }
        }
    }

    function setChapterPanel(open) {
        const label = ui.chapterSelect.closest('.tira-recordatorio');
        const panel = label?.querySelector('.capitulos-painel');
        if (!panel) return;
        panel.hidden = !open;
        label.setAttribute('aria-expanded', String(open));
        if (open) panel.querySelector('.atual')?.scrollIntoView({ block: 'nearest' });
    }

    function buildPageImage(url, index) {
        const img = document.createElement('img');
        applySiteImage(img, url);
        img.className = 'webtoon-image';
        img.loading = index === 0 ? 'eager' : 'lazy';
        img.decoding = 'async';
        img.alt = `Página ${index + 1}`;
        img.addEventListener('click', () => document.body.classList.toggle('ui-hidden'));
        return img;
    }

    function buildExpandButton(url, index) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'page-expand-btn';
        button.innerHTML = '<i class="ri-fullscreen-line" aria-hidden="true"></i><span>Ampliar</span>';
        button.setAttribute('aria-label', `Ampliar página ${index + 1}`);
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            openPageViewer(url, index);
        });
        return button;
    }

    /** Páginas deitadas ficam ilegíveis no celular: oferece tela cheia com rolagem. */
    function addExpandIfWide(wrapper, image, url, index) {
        if (image.width > image.height) wrapper.appendChild(buildExpandButton(url, index));
        else if (!image.width && !image.height) {
            image.addEventListener('load', () => {
                if (image.naturalWidth > image.naturalHeight && !wrapper.querySelector('.page-expand-btn')) {
                    wrapper.appendChild(buildExpandButton(url, index));
                }
            }, { once: true });
        }
    }

    let pageViewer = null;
    function openPageViewer(url, index) {
        if (!pageViewer) {
            pageViewer = document.createElement('dialog');
            pageViewer.className = 'page-viewer';
            pageViewer.setAttribute('aria-label', 'Página ampliada');
            pageViewer.innerHTML = `
                <div class="page-viewer-scroll"><img alt=""></div>
                <button type="button" class="btn btn--small viewer-close">Fechar ×</button>
                <p class="page-viewer-hint">Arraste para os lados para ler</p>`;
            pageViewer.querySelector('.viewer-close').addEventListener('click', () => pageViewer.close());
            document.body.appendChild(pageViewer);
        }
        const img = pageViewer.querySelector('img');
        applySiteImage(img, url, '2000px');
        img.alt = `Página ${index + 1} ampliada`;
        pageViewer.showModal();
        pageViewer.querySelector('.page-viewer-scroll').scrollLeft = 0;
    }

    function buildCaboCocoMask(box) {
        const mask = document.createElement('div');
        mask.className = 'cabo-coco-mask';
        if (box) Object.assign(mask.style, box);
        mask.innerHTML =
            '<span class="cabo-coco-text">CONTEÚDO BANIDO<br>' +
            '<small>EM 456 PAÍSES</small></span>';
        mask.setAttribute('role', 'img');
        mask.setAttribute('aria-label', 'Conteúdo banido em 456 países');
        return mask;
    }

    function buildMacarronadaHotspot() {
        const hotspot = document.createElement('div');
        hotspot.className = 'macarronada-hotspot';
        hotspot.setAttribute('role', 'button');
        hotspot.setAttribute('tabindex', '0');
        hotspot.title = 'Macarronada escondida';
        hotspot.setAttribute('aria-label', 'Revelar macarronada escondida');
        hotspot.addEventListener('click', (event) => {
            event.stopPropagation();
            showAchievement();
        });
        hotspot.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                showAchievement();
            }
        });
        return hotspot;
    }

    /**
     * Enzo secreto nº N: área invisível sobre um elemento da página
     * (easter egg `kind: "enzo-secreto"`, `numero` e `box` no manifest).
     * Clicar coleciona (js/conquistas.js); achar de novo só lembra que já tem.
     */
    /** Coleciona o Enzo secreto nº `numero` (brilho na área + notificação). */
    async function collectSecret(numero, trigger) {
        const id = window.EnzoConquistas?.idSecreto(numero);
        if (!id || !conta()) return;
        trigger.classList.remove('is-found');
        void trigger.offsetWidth;
        trigger.classList.add('is-found');
        if (await conta().conquista(id)) conta().anunciarConquista(id);
        else if (conta().temConquista(id)) showPopup(`enzo-secreto-${numero}-repetido`, ['enzo-secreto', '🐱'], 'Enzo secreto', `O Nº ${numero} já está na sua coleção!`);
        else showPopup('enzo-secreto-erro', ['aviso', '⚠️'], 'Enzo secreto', 'Não deu para salvar agora. Clique de novo daqui a pouco.');
    }

    function buildEnzoSecreto(egg) {
        const trigger = document.createElement('div');
        trigger.className = 'enzo-secreto-hotspot';
        trigger.setAttribute('role', 'button');
        trigger.tabIndex = 0;
        trigger.setAttribute('aria-label', 'Algo escondido na página');
        Object.assign(trigger.style, egg.box || {});
        const collect = (event) => { event.stopPropagation(); collectSecret(egg.numero, trigger); };
        trigger.addEventListener('click', collect);
        trigger.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); collect(event); }
        });
        return trigger;
    }

    function buildEasterEgg(egg) {
        const trigger = document.createElement('div');
        trigger.className = 'easter-egg-trigger';
        trigger.setAttribute('role', 'button');
        trigger.setAttribute('tabindex', '0');
        trigger.title = 'Segredo escondido';
        Object.assign(trigger.style, egg.box || {});

        const image = document.createElement('img');
        applySiteImage(image, egg.image);
        image.className = 'easter-egg-image';
        image.alt = 'Easter egg';
        image.loading = 'lazy';

        let timeoutId = null;
        const reveal = () => {
            image.classList.add('show-secret');
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => image.classList.remove('show-secret'), 10000);
            // Imagem secreta com `numero` no manifest também é um Enzo secreto colecionável.
            if (egg.numero) collectSecret(egg.numero, trigger);
        };
        trigger.addEventListener('click', (event) => { event.stopPropagation(); reveal(); });
        trigger.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); reveal(); }
        });

        trigger.appendChild(image);
        return trigger;
    }

    function buildNextChapterCard() {
        const { comic, chapterIndex, db } = state;
        let nextUrl = null;
        let nextTitle = '';

        if (chapterIndex < comic.chapters.length - 1) {
            const next = comic.chapters[chapterIndex + 1];
            nextUrl = `reader.html?comic=${encodeURIComponent(comic.id)}&chapter=${encodeURIComponent(next.id)}`;
            nextTitle = next.title || 'Próximo Capítulo';
        } else {
            const ordered = sameCollection();
            const position = ordered.findIndex((c) => c.id === comic.id);
            const nextComic = position !== -1 ? ordered[position + 1] : null;
            if (nextComic) {
                const firstChapter = nextComic.chapters?.[0];
                nextUrl = `reader.html?comic=${encodeURIComponent(nextComic.id)}` +
                    (firstChapter ? `&chapter=${encodeURIComponent(firstChapter.id)}` : '');
                nextTitle = nextComic.title || nextComic.id;
            }
        }

        if (!nextUrl) return null;

        const container = document.createElement('div');
        container.className = 'next-chapter-container';

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'floating-island next-chapter-btn';
        button.innerHTML = `
            <span class="reader-title"></span>
            <span class="next-chapter-arrow"><i class="ri-arrow-right-line"></i></span>
        `;
        button.querySelector('.reader-title').textContent = `Ler ${nextTitle}`;
        button.addEventListener('click', () => {
            const url = new URL(nextUrl, window.location.href);
            localStorage.setItem('currentComicId', url.searchParams.get('comic'));
            const chapter = url.searchParams.get('chapter');
            if (chapter) localStorage.setItem('currentChapterId', chapter);
            else localStorage.removeItem('currentChapterId');
            loadComic(url.searchParams.get('comic'), chapter, 'push');
        });

        container.appendChild(button);
        return container;
    }

    /**
     * Fim do capítulo: última página + "Ler próximo" + Cartas dos Leitores (js/comentarios.js).
     * No computador as cartas ficam à direita da última página; no celular, embaixo do botão.
     */
    function buildChapterEnd(chapter) {
        const pages = ui.imageContainer.querySelectorAll('.page-wrapper:not(.cover-wrapper)');
        const lastPage = pages[pages.length - 1];
        const nextCard = buildNextChapterCard();
        const letters = window.EnzoComentarios?.criar({ comicId: state.comic.id, chapterId: chapter.id });
        const autores = window.EnzoAutores?.criar(state.comic.id, chapter.id);   // quem fez (js/autores.js)
        const disco = window.EnzoMusicas?.criarDiscografia(state.comic.id);   // músicas do gibi, completas
        const feedback = document.createElement('p');
        feedback.className = 'site-feedback';
        feedback.innerHTML = 'Viu algo errado neste capítulo? <button type="button" class="feedback-botao" data-feedback>Feedback</button>';
        if (!lastPage || !letters) {
            if (autores) ui.imageContainer.appendChild(autores);
            if (nextCard) ui.imageContainer.appendChild(nextCard);
            if (disco) ui.imageContainer.appendChild(disco);
            ui.imageContainer.appendChild(feedback);
            return;
        }
        const end = document.createElement('div');
        end.className = 'fim-capitulo';
        lastPage.replaceWith(end);
        end.append(lastPage, ...(autores ? [autores] : []), ...(nextCard ? [nextCard] : []), feedback, ...(disco ? [disco] : []), letters);
    }

    /** Cartas ao lado da página quando cabem (empurra as páginas um pouco para a esquerda se precisar). */
    function placeLetters() {
        const end = ui.imageContainer.querySelector('.fim-capitulo');
        ui.imageContainer.style.translate = '';
        if (!end) return;
        const free = (ui.viewport.clientWidth - ui.imageContainer.offsetWidth) / 2;
        const width = Math.min(380, Math.max(280, free - 44));
        const shift = Math.max(0, width + 44 - free);
        const side = window.innerWidth >= 1024 && state.zoom <= 1 && shift <= free - 16;
        end.classList.toggle('fim-capitulo--lado', side);
        end.style.setProperty('--cartas-largura', `${width}px`);
        if (side && shift) ui.imageContainer.style.translate = `${-Math.ceil(shift)}px 0`;
    }

    const censorshipOf = (chapter) => (state.db.censorship?.[state.comic.id] || []).filter((entry) => !entry.chapterId || entry.chapterId === chapter.id);

    function renderChapter() {
        const chapter = state.comic.chapters[state.chapterIndex];
        window.EnzoMusicas?.parar();
        ui.imageContainer.innerHTML = '';

        if (state.rev) { renderRev(); return; }

        if (!chapter || !chapter.pages?.length) {
            const empty = document.createElement('p');
            empty.className = 'reader-empty';
            empty.textContent = 'Este capítulo ainda não tem páginas.';
            ui.imageContainer.appendChild(empty);
            return;
        }

        // Spin-offs têm capa por capítulo; a série usa a capa do gibi.
        const cover = chapter.cover || state.comic.cover;
        const mostra = (pagina) => !teste || teste.mostrar.includes(pagina);
        if (cover && mostra(-1)) {
            const coverWrapper = document.createElement('div');
            coverWrapper.className = 'page-wrapper cover-wrapper';
            coverWrapper.dataset.pagina = -1;
            const coverImage = buildPageImage(cover, 0);
            coverImage.alt = `Capa de ${state.comic.title}`;
            coverWrapper.appendChild(coverImage);
            ui.imageContainer.appendChild(coverWrapper);
        }

        const masks = censorshipOf(chapter);
        chapter.pages.forEach((url, index) => {
            if (!mostra(index)) return;
            const wrapper = document.createElement('div');
            wrapper.className = 'page-wrapper';
            wrapper.dataset.pagina = index;
            const image = buildPageImage(url, index);
            wrapper.appendChild(image);
            addExpandIfWide(wrapper, image, url, index);

            const mask = masks.find((entry) => entry.pageIndex === index);
            if (mask && !state.unlocked) wrapper.appendChild(buildCaboCocoMask(mask.box));

            const eggs = (state.db.easterEggs || []).filter(
                (egg) => egg.comicId === state.comic.id && egg.pageIndex === index && (!egg.chapterId || egg.chapterId === chapter.id),
            );
            for (const egg of eggs) {
                if (egg.kind === 'macarronada') wrapper.appendChild(buildMacarronadaHotspot());
                else if (egg.kind === 'enzo-secreto') wrapper.appendChild(buildEnzoSecreto(egg));
                else wrapper.appendChild(buildEasterEgg(egg));
            }

            // Botão da página ou balões de fala que tocam um trecho da música (js/musicas.js).
            for (const area of window.EnzoMusicas?.areasDaPagina(state.comic.id, chapter.id, index) || []) wrapper.appendChild(area);

            ui.imageContainer.appendChild(wrapper);
        });

        if (!teste) buildChapterEnd(chapter);
        ui.viewport.scrollTop = 0;
        ui.viewport.classList.toggle('zoomed', state.zoom > 1);
        updateZoomUI();
        window.EnzoAreas?.abrir(state.comic.id, chapter.id, ui.imageContainer, ui.viewport, teste);   // áreas interativas (js/areas.js)
    }

    // -------------------------------------------------------------------- revs
    // data/revs.json (api/revs.js): a versão padrão de um capítulo entra no lugar das páginas publicadas e vale para todo
    // mundo, como o capítulo normal. Quem tem a tag "os de verdade" escolhe as outras; nelas só há páginas e tarjas, sem
    // capa, áreas, segredos, música, cartas ou progresso de leitura.
    async function applyRevs(db) {
        let index;
        try {
            const response = await fetch('data/revs.json', { cache: 'no-store' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            index = await response.json();
        } catch (error) {
            console.error('Não deu para carregar as Revs:', error.message);
            return;
        }
        for (const comic of db.comics) {
            for (const chapter of comic.chapters || []) {
                const item = index[`${comic.id}/${chapter.id}`];
                if (!item?.revs.length) continue;
                chapter.versions = [{ id: 'original', nome: 'Original', paginas: chapter.pages }, ...item.revs];
                const chosen = chapter.versions.find((v) => v.id === item.padrao) || chapter.versions[chapter.versions.length - 1];
                chapter.defaultVersion = chosen.id;
                chapter.pages = chosen.paginas;
            }
        }
    }

    function renderRev() {
        const chapter = state.comic.chapters[state.chapterIndex];
        const notice = document.createElement('p');
        notice.className = 'rev-aviso';
        notice.textContent = [state.rev.nome, state.rev.nota, 'versão só para os de verdade'].filter(Boolean).join(' · ');
        ui.imageContainer.appendChild(notice);
        const masks = censorshipOf(chapter);
        state.rev.paginas.forEach((url, index) => {
            const wrapper = document.createElement('div');
            wrapper.className = 'page-wrapper';
            const image = buildPageImage(url, index);
            wrapper.appendChild(image);
            addExpandIfWide(wrapper, image, url, index);
            const mask = masks.find((entry) => entry.pageIndex === index);
            if (mask && !state.unlocked) wrapper.appendChild(buildCaboCocoMask(mask.box));
            ui.imageContainer.appendChild(wrapper);
        });
        ui.viewport.scrollTop = 0;
        updateZoomUI();
    }

    /** Lista das versões: só para os de verdade, e só em capítulo que tem Rev. */
    function updateRevSelect() {
        if (!ui.revSelect) return;
        const chapter = state.comic.chapters[state.chapterIndex];
        const versions = (conta()?.deVerdade?.() && chapter?.versions) || [];
        if (state.rev && !versions.includes(state.rev)) openRev(chapter.defaultVersion);   // saiu da conta
        ui.revLabel.hidden = !versions.length;
        ui.revSelect.replaceChildren(...versions.map((v) => new Option(v.nome, v.id)));
        ui.revSelect.value = state.rev?.id || chapter?.defaultVersion || '';
    }

    function openRev(id) {
        const chapter = state.comic.chapters[state.chapterIndex];
        const rev = id === chapter.defaultVersion ? null : chapter.versions?.find((v) => v.id === id) || null;
        if (rev === state.rev) return;
        clearTimeout(saveTimer);
        saveProgress();   // guarda onde estava no capítulo antes de trocar
        state.rev = rev;
        renderChapter();
        if (!rev) {   // voltou à versão atual: retoma a página salva
            state.restoredKey = null;
            state.interacted = false;
            applyAccount();
        }
    }

    // -------------------------------------------------------------------- zoom
    function updateZoomUI() {
        const width = Math.min(800, ui.viewport.clientWidth - 40) * state.zoom;
        ui.imageContainer.style.width = `${Math.max(120, width)}px`;
        ui.imageContainer.querySelectorAll('.webtoon-image').forEach(img => { img.sizes = `${Math.round(width)}px`; });
        placeLetters();
        ui.zoomText.textContent = `${Math.round(state.zoom * 100)}%`;
        ui.viewport.classList.toggle('zoomed', state.zoom > 1);
    }

    function changeZoom(delta) {
        state.zoom = clampZoom(Math.round((state.zoom + delta) * 100) / 100);
        localStorage.setItem('reader-zoom', String(state.zoom));
        updateZoomUI();
    }

    function resetZoom() {
        state.zoom = 1;
        localStorage.setItem('reader-zoom', '1');
        updateZoomUI();
    }

    // ---------------------------------------------------------------- censura
    /** Tira as tarjas do Cabo Côco (só para conta que o admin liberou no terminal). */
    function unlockCensorship() {
        state.unlocked = true;
        document.querySelectorAll('.cabo-coco-mask').forEach((mask) => {
            mask.style.opacity = '0';
            setTimeout(() => mask.remove(), 500);
        });
    }

    // ------------------------------------------------------------ achievement
    /** Aviso de rodapé (recordatório de gibi, js/site.js). icon = [nome em assets/ui, emoji]. */
    function showPopup(id, icon, label, text, burst = '') {
        window.siteToast({ id, icon, label, text, burst });
    }
    function showAchievement() {
        if (qs('macarronada-achievement')) return;
        showPopup('macarronada-achievement', ['conquista-macarronada', '🍝'], 'Caçador de Macarronada', 'PARABÉNS! VOCÊ ACHOU 1 DE 999 MACARRONADAS!', 'CONQUISTA!');
        conta()?.conquista('macarronada');
    }

    // -------------------------------------------------------- cloud progress
    /** Página (sem contar a capa) que está no meio da tela agora. */
    function currentPage() {
        const pages = ui.imageContainer.querySelectorAll('.page-wrapper:not(.cover-wrapper)');
        const middle = ui.viewport.getBoundingClientRect().top + ui.viewport.clientHeight / 2;
        let page = 0;
        pages.forEach((wrapper, index) => { if (wrapper.getBoundingClientRect().top <= middle) page = index; });
        return { page, total: pages.length };
    }

    /** Leu a edição: chegou à última página (ou ao fim da rolagem, se ela for curta). */
    function readToEnd() {
        const { page, total } = currentPage();
        const atBottom = ui.viewport.scrollTop + ui.viewport.clientHeight >= ui.viewport.scrollHeight - 80;
        return { page, total, completed: total > 0 && (page === total - 1 || atBottom) };
    }

    function saveProgress(leaving = false) {
        const chapter = state.comic?.chapters?.[state.chapterIndex];
        if (!chapter || !conta()?.usuario || state.rev) return;
        const { page, total, completed } = readToEnd();
        if (!total) return;
        conta().salvarLeitura({ comicId: state.comic.id, chapterId: chapter.id, page, zoom: state.zoom, completed }, leaving);
        // Conquistas "ler todas as edições de X" (js/conquistas.js).
        if (completed && !leaving) conta().verificarColecoes?.(state.db);
    }

    let saveTimer = 0;
    const saveProgressSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveProgress, 1500); };

    /**
     * Chegou ao fim da edição: grava NA HORA (sem esperar a pausa na rolagem),
     * senão quem sai logo depois de terminar perde a edição lida.
     */
    function saveIfFinished() {
        const chapter = state.comic?.chapters?.[state.chapterIndex];
        const key = chapter && `${state.comic.id}/${chapter.id}`;
        if (!key || state.rev || state.finishedKey === key || !conta()?.usuario || !readToEnd().completed) return;
        state.finishedKey = key;
        clearTimeout(saveTimer);
        saveProgress();
    }

    /** Aplica a conta ao capítulo aberto: tarja liberada e "continuar de onde parou". */
    function applyAccount() {
        const account = conta();
        if (!state.unlocked && account?.censuraLiberada?.()) unlockCensorship();   // sem login ou sem liberação do admin: continua censurado
        if (state.comic) updateRevSelect();
        if (!account?.usuario || !state.comic || state.rev) return;
        // Edições lidas antes desta conquista existir também contam.
        account.verificarColecoes?.(state.db);
        buildChapterPanel();
        const chapter = state.comic.chapters?.[state.chapterIndex];
        const key = chapter && `${state.comic.id}/${chapter.id}`;
        if (chapter) account.registrarVisualizacao?.(state.comic.id, chapter.id);
        if (!key || state.restoredKey === key) return;
        state.restoredKey = key;
        const saved = account.progressoDe(state.comic.id, chapter.id);
        if (!saved || saved.page <= 0 || saved.completed || state.interacted || state.doComeco) return;
        const target = ui.imageContainer.querySelectorAll('.page-wrapper:not(.cover-wrapper)')[saved.page];
        if (!target) return;
        const paddingTop = parseFloat(getComputedStyle(ui.viewport).paddingTop) || 0;
        // Pelas caixas na tela: a última página fica dentro de .fim-capitulo (offsetTop mudaria de referência).
        const top = target.getBoundingClientRect().top - ui.viewport.getBoundingClientRect().top + ui.viewport.scrollTop - paddingTop;
        state.lastScroll = top;
        state.jumped = true;
        ui.viewport.scrollTop = top;
        showPopup('reading-restored', ['marcador', '📖'], 'Continuando de onde parou', `Página ${saved.page + 1}`);
    }

    // ------------------------------------------------------------------ events
    function setupEventListeners() {
        ui.chapterSelect.addEventListener('change', (event) => {
            let value;
            try { value = JSON.parse(event.target.value); } catch { return; } // value vazio: ignora
            if (!Array.isArray(value)) return;
            const [comicId, chapterId] = value;
            loadComic(comicId, chapterId, 'push');
        });

        const recordatorio = ui.chapterSelect.closest('.tira-recordatorio');
        if (recordatorio) {
            recordatorio.tabIndex = 0;
            recordatorio.setAttribute('role', 'button');
            recordatorio.setAttribute('aria-haspopup', 'listbox');
            recordatorio.setAttribute('aria-expanded', 'false');
            ui.chapterSelect.tabIndex = -1;
            const painel = () => recordatorio.querySelector('.capitulos-painel');
            recordatorio.addEventListener('click', (event) => {
                event.preventDefault();
                const item = event.target.closest('.capitulos-item');
                if (item) {
                    setChapterPanel(false);
                    ui.chapterSelect.value = item.dataset.value;
                    ui.chapterSelect.dispatchEvent(new Event('change'));
                    return;
                }
                if (event.target.closest('.capitulos-painel')) return;
                setChapterPanel(painel()?.hidden !== false);
            });
            recordatorio.addEventListener('keydown', (event) => {
                if (event.target !== recordatorio) return;
                if (['Enter', ' ', 'ArrowDown'].includes(event.key)) { event.preventDefault(); setChapterPanel(true); painel()?.querySelector('.capitulos-item')?.focus(); }
            });
            recordatorio.addEventListener('keydown', (event) => {
                const panel = event.target.closest?.('.capitulos-painel');
                if (!panel) return;
                const items = [...panel.querySelectorAll('.capitulos-item')];
                const i = items.indexOf(document.activeElement);
                if (event.key === 'ArrowDown') { event.preventDefault(); items[Math.min(i + 1, items.length - 1)]?.focus(); }
                else if (event.key === 'ArrowUp') { event.preventDefault(); items[Math.max(i - 1, 0)]?.focus(); }
            });
            recordatorio.addEventListener('keydown', (event) => { if (event.key === 'Escape') { setChapterPanel(false); recordatorio.focus(); } });
            document.addEventListener('click', (event) => { if (!recordatorio.contains(event.target)) setChapterPanel(false); });
        }

        ui.revSelect?.addEventListener('change', () => openRev(ui.revSelect.value));
        ui.zoomInBtn?.addEventListener('click', () => changeZoom(ZOOM_STEP));
        ui.zoomOutBtn?.addEventListener('click', () => changeZoom(-ZOOM_STEP));
        ui.zoomResetBtn?.addEventListener('click', resetZoom);

        ui.fullscreenBtn?.addEventListener('click', () => {
            if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen()
                    .catch((err) => console.error('Erro de fullscreen:', err.message));
            } else {
                document.exitFullscreen();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.target.matches('input, textarea, select, [contenteditable]')) return;
            switch (event.key) {
                case 'ArrowUp':
                case 'ArrowDown':
                    document.body.classList.add('ui-hidden');
                    break;
                case '+':
                case '=':
                    changeZoom(ZOOM_STEP);
                    break;
                case '-':
                    changeZoom(-ZOOM_STEP);
                    break;
                case '0':
                    resetZoom();
                    break;
                default:
                    break;
            }
        });

        // Ctrl/Cmd + roda do mouse ajusta o zoom sem sair da página.
        ui.viewport.addEventListener('wheel', (event) => {
            if (!event.ctrlKey && !event.metaKey) return;
            event.preventDefault();
            changeZoom(event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
        }, { passive: false });

        // Um quadro, um cálculo: resize e rolagem disparam várias vezes por quadro.
        let zoomFrame = 0;
        window.addEventListener('resize', () => {
            if (zoomFrame) return;
            zoomFrame = requestAnimationFrame(() => { zoomFrame = 0; updateZoomUI(); });
        });

        // Barra some ao rolar para baixo e volta ao rolar para cima.
        let scrollFrame = 0;
        ui.viewport.addEventListener('scroll', () => {
            if (scrollFrame) return;
            scrollFrame = requestAnimationFrame(() => {
                scrollFrame = 0;
                const top = ui.viewport.scrollTop;
                if (Math.abs(top - state.lastScroll) < 12) return;
                document.body.classList.toggle('ui-hidden', top > state.lastScroll && top > 120);
                state.lastScroll = top;
                saveProgressSoon();
                saveIfFinished();
            });
        }, { passive: true });
        // Leitor já mexeu na página: não pula mais para a página salva na conta.
        for (const type of ['wheel', 'touchstart', 'pointerdown']) {
            ui.viewport.addEventListener(type, () => { state.interacted = true; }, { passive: true });
        }
        document.addEventListener('keydown', (event) => {
            if (/^(Arrow|Page|Home$|End$| $)/.test(event.key)) state.interacted = true; // só teclas de navegação (Tab não conta)
        });
        // Saindo da página (ou trocando de aba): grava a página atual na conta.
        window.addEventListener('pagehide', () => { clearTimeout(saveTimer); saveProgress(true); });
        document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(saveTimer); saveProgress(true); } });
        window.addEventListener('popstate', () => {
            const { comicId, chapterId } = readUrlState();
            if (comicId) loadComic(comicId, chapterId, 'none');
        });
    }

    // -------------------------------------------------------------------- boot
    function loadComic(comicId, chapterId = null, navigation = 'replace') {
        const comic = state.db.comics.find((entry) => entry.id === comicId);
        if (!comic) {
            renderMissingComic(comicId);
            return;
        }

        // Trocou de capítulo: guarda onde parou no anterior antes de redesenhar.
        if (state.comic) { clearTimeout(saveTimer); saveProgress(); }
        state.comic = comic;
        state.rev = null;
        state.unlocked = false;
        state.interacted = false;
        state.jumped = false;
        state.finishedKey = null;
        document.body.classList.toggle('theme-degustador', comic.id === 'degustador');

        const sameComic = comic.id === localStorage.getItem('currentComicId');
        const wanted = chapterId
            || (sameComic ? localStorage.getItem('currentChapterId') : null)
            || comic.chapters?.[0]?.id;
        const index = comic.chapters?.findIndex((chapter) => chapter.id === wanted);
        state.chapterIndex = index > -1 ? index : 0;

        localStorage.setItem('currentComicId', comic.id);
        const activeChapter = comic.chapters?.[state.chapterIndex];
        const casa = qs('back-btn');
        if (casa) casa.dataset.nav = casaDo(comic, activeChapter);
        if (activeChapter) localStorage.setItem('currentChapterId', activeChapter.id);

        const url = new URL(window.location.href);
        url.searchParams.set('comic', comic.id);
        if (activeChapter) url.searchParams.set('chapter', activeChapter.id);
        if (navigation === 'push') history.pushState(null, '', url);
        else if (navigation === 'replace') history.replaceState(null, '', url);

        populateChapterSelect();
        renderChapter();
        if (navigation === 'push') ui.viewport.scrollTo(0, 0);
        document.title = `${comic.title || 'Leitura'} — Enzo Games`;
        applyAccount();
    }

    function renderMissingComic(comicId) {
        document.body.classList.remove('theme-degustador');
        ui.imageContainer.innerHTML = `
            <div class="reader-empty reader-error">
                <h2>Este gibi ainda não está disponível</h2>
                <p>Não encontramos o conteúdo <code></code>.</p>
                <a href="index.html" class="btn reader-error-link">Voltar para o Início</a>
            </div>
        `;
        ui.imageContainer.querySelector('code').textContent = comicId;
    }

    function renderNoComicSelected() {
        ui.imageContainer.innerHTML = `
            <div class="reader-empty reader-error">
                <h2>Nenhum gibi selecionado</h2>
                <a href="index.html" class="btn reader-error-link">Voltar para o Início</a>
            </div>
        `;
    }

    /** A folha que veio da home desliza para cima da página de verdade e some quando a imagem dela estiver pronta. */
    async function encaixarFolha(folha) {
        const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        if (conta()) await Promise.race([conta().pronto, espera(700)]); // a conta pode pular para a página salva
        const paginas = [...ui.imageContainer.querySelectorAll('.page-wrapper:not(.cover-wrapper)')];
        if (paginas[0] && !state.jumped) {
            const paddingTop = parseFloat(getComputedStyle(ui.viewport).paddingTop) || 0;
            const alvo = paginas[0].getBoundingClientRect().top - ui.viewport.getBoundingClientRect().top + ui.viewport.scrollTop - paddingTop;
            state.lastScroll = alvo;
            ui.viewport.scrollTop = alvo;
        }
        document.body.classList.remove('ui-hidden');
        const meio = innerHeight * 0.4;
        const imagem = paginas.find((pagina) => pagina.getBoundingClientRect().bottom > meio)?.querySelector('img');
        if (imagem) {
            await Promise.race([imagem.decode().catch(() => {}), espera(1500)]);
            const de = folha.getBoundingClientRect();
            const para = imagem.getBoundingClientRect();
            folha.style.transform = `translate(${para.left - de.left}px, ${para.top - de.top}px) scale(${para.width / de.width}, ${para.height / de.height})`;
        }
        document.body.classList.remove('enter-from-comic');
        folha.classList.add('is-pronta');
        setTimeout(() => folha.remove(), 420);
    }

    async function init() {
        qs('back-btn')?.addEventListener('click', (event) => { window.location.href = event.currentTarget.dataset.nav || 'index.html'; });
        // Veio da home com o gibi aberto: a página da animação já está na tela (reader.html, `#folha-entrada`).
        const folha = qs('folha-entrada');
        try {
            state.doComeco = sessionStorage.getItem('enzo-do-comeco') === '1';
            sessionStorage.removeItem('enzo-enter-comic');
            sessionStorage.removeItem('enzo-do-comeco');
        } catch { /* sem sessionStorage */ }

        setupEventListeners();
        updateZoomUI();
        if (teste) {
            state.db = teste.db;
            [state.comic] = teste.db.comics;
            document.body.classList.toggle('theme-degustador', state.comic.id === 'degustador');
            populateChapterSelect();
            renderChapter();
            return;
        }
        conta()?.aoMudar(applyAccount);

        let { comicId, chapterId } = readUrlState();
        // Aparelho novo, sem gibi na URL nem no localStorage: usa o último lido na conta.
        if (!comicId && conta()) {
            const lastRead = (await conta().pronto).dados?.lastRead;
            if (lastRead) ({ comicId, chapterId } = lastRead);
        }
        if (!comicId) {
            renderNoComicSelected();
            return;
        }

        try {
            state.db = await window.carregarCatalogo();
            if (!Array.isArray(state.db?.comics)) throw new Error('database.json sem a lista "comics"');
            await applyRevs(state.db);
            await window.EnzoMusicas?.carregar();   // botões e balões que tocam música (data/musicas.json); sem ele, nada muda
            loadComic(comicId, chapterId);
            state.doComeco = false;
            if (folha) await encaixarFolha(folha);
        } catch (error) {
            console.error('Erro ao carregar o banco de dados:', error);
            ui.imageContainer.innerHTML = `
                <div class="reader-empty reader-error">
                    <h2>Não foi possível carregar as páginas</h2>
                    <p class="reader-error-detail"></p>
                </div>
            `;
            ui.imageContainer.querySelector('.reader-error-detail').textContent = error.message;
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
