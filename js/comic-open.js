// ============================================================================
// Do clique até a leitura.
//   1. Da estante: o gibi voa para a "mesa" com a ficha do lado (nome, páginas, onde parou)
//      e um botão grande de ler. Arrastar gira; ‹ › trocam de gibi sem voltar à estante.
//   2. Ler: a capa abre e a página cresce até o tamanho exato em que o leitor a mostra.
//      O leitor (js/reader.core.js) recebe a mesma página no mesmo lugar e só encaixa:
//      as duas telas parecem uma só.
//   3. Do destaque (`direto`): pula a mesa e vai da página aberta para o leitor.
//
// EnzoOpen.fly(gibi) resolve { acao: 'ler' | 'fechar', gibi, doComeco, trocarEndereco }
// (trocarEndereco: a mesa já ocupou uma entrada do histórico, então o leitor entra no lugar dela).
// gibi = { source, coverSrc, coverGrande, coverSource, title, spineSrc, backSrc, pageSrc, firstSrc, ficha, vizinho }
// Com "reduzir movimento" ativado, resolve 'ler' na hora e não anima nada.
// ============================================================================
(() => {
    'use strict';

    const ENTRADA = 'enzo-enter-comic';   // lida por reader.html e js/reader.core.js
    const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let running = false;

    /** Página no tamanho em que o leitor vai mostrá-la: é a mesma que ele pede depois, então já está no cache. */
    const largeImageUrl = (source) => siteImageUrl(source, Math.min(800, innerWidth - 40));

    const preloaded = new Set();
    function preload(url) {
        if (!url || preloaded.has(url)) return;
        preloaded.add(url);
        const image = new Image();
        image.decoding = 'async';
        image.src = url;
    }

    function element(tag, className, parent, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text !== undefined) node.textContent = text;
        parent?.appendChild(node);
        return node;
    }
    function button(className, parent, text, label) {
        const node = element('button', className, parent, text);
        node.type = 'button';
        if (label) node.setAttribute('aria-label', label);
        return node;
    }

    const absoluta = (url) => new URL(String(url), document.baseURI).href;
    const urlCss = (url) => `url("${absoluta(url).replace(/"/g, '%22')}")`;

    function cleanup() {
        document.querySelectorAll('.comic-fly').forEach((node) => node.remove());
        document.querySelectorAll('.is-flying-source').forEach((node) => node.classList.remove('is-flying-source'));
        document.documentElement.classList.remove('gibi-aberto');
        running = false;
    }
    // Voltar pelo navegador (cache de página) não pode deixar a animação na tela.
    addEventListener('pageshow', (event) => { if (event.persisted) cleanup(); });

    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    /** Com a aba escondida o navegador congela as animações: nunca espere além da duração + folga. */
    const finished = (animation, ms) => Promise.race([animation.finished.catch(() => {}), wait(ms + 900)]);
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const anima = (node, quadros, ms, easing = 'cubic-bezier(0.2, 0.8, 0.2, 1)') =>
        finished(node.animate(quadros, { duration: ms, fill: 'forwards', easing }), ms);

    function fly(gibi) {
        if (running) return new Promise(() => {}); // clique duplo: ignora
        if (!gibi.source || reducedMotion() || typeof Element.prototype.animate !== 'function') return Promise.resolve({ acao: 'ler', gibi });
        running = true;
        return (gibi.direto ? lerDireto(gibi) : mesa(gibi)).finally(() => { running = false; });
    }

    // ------------------------------------------------------------ passagem para o leitor
    /** Onde o leitor vai mostrar a página: largura, topo e cor de fundo iguais aos dele (css/style.css, .reader-viewport). */
    function destino(proporcao) {
        const vw = document.documentElement.clientWidth;
        const raiz = getComputedStyle(document.documentElement);
        const px = (nome, padrao) => parseFloat(raiz.getPropertyValue(nome)) || padrao;
        const width = Math.min(px('--reader-page-width', 800), vw - 40);
        return { left: (vw - width) / 2, top: px('--reader-bar-space', 96), width, height: width / proporcao };
    }

    /** Cresce a folha solta de `de` até o lugar do leitor e deixa o recado para ele continuar dali. */
    async function encaixar(stage, src, de, proporcao, ms) {
        const para = destino(proporcao);
        const folha = element(src ? 'img' : 'div', 'comic-fly-folha', stage);
        if (src) { folha.alt = ''; folha.src = src; }
        Object.assign(folha.style, { left: `${para.left}px`, top: `${para.top}px`, width: `${para.width}px`, height: `${para.height}px` });
        const inicio = `translate(${de.left - para.left}px, ${de.top - para.top}px) scale(${de.width / para.width}, ${de.height / para.height})`;
        stage.classList.add('is-lendo');
        await anima(folha, [{ transform: inicio }, { transform: 'none' }], ms, 'cubic-bezier(0.5, 0, 0.15, 1)');
        try {
            sessionStorage.setItem(ENTRADA, JSON.stringify({ src: src && absoluta(src), ...para }));
        } catch { /* modo privado: só perde a entrada suave */ }
    }

    const proporcaoDe = (img) => (img?.naturalWidth ? img.naturalWidth / img.naturalHeight : 9 / 16);

    async function lerDireto(gibi) {
        const de = gibi.source.getBoundingClientRect();
        const stage = element('div', 'comic-fly', document.body);
        stage.dataset.comic = gibi.ficha?.comicId || '';
        element('div', 'comic-fly-leitor', stage);
        const img = new Image();
        if (gibi.pageSrc) img.src = gibi.pageSrc;
        await Promise.race([img.decode?.().catch(() => {}), wait(500)]);
        await encaixar(stage, gibi.pageSrc, de, proporcaoDe(img), 620);
        return { acao: 'ler', gibi };
    }

    // ------------------------------------------------------------ mesa
    function mostrarPagina(img, src) {
        img.hidden = !src;
        if (src) img.src = src;
    }

    /** A capa da estante é pequena: troca pela grande assim que ela estiver pronta para desenhar. */
    async function capaGrande({ book, coverImg }, gibi) {
        const grande = new Image();
        grande.src = gibi.coverGrande;
        try { await grande.decode(); } catch { return; }
        if (coverImg.getAttribute('src') !== gibi.coverSrc) return;   // já virou outro gibi
        coverImg.src = gibi.coverGrande;
        book.style.setProperty('--cover', urlCss(gibi.coverGrande));
    }

    /** Veste as faces do gibi 3D; chamada de novo ao trocar com ‹ ›. */
    function vestir(partes, gibi) {
        const { book, coverFront, coverImg, spine, spineText, back, pageImg } = partes;
        if (gibi.coverSrc) book.style.setProperty('--cover', urlCss(gibi.coverSrc));
        coverImg.src = gibi.coverSrc;
        if (gibi.coverGrande && gibi.coverGrande !== gibi.coverSrc) capaGrande(partes, gibi);
        if (gibi.coverSource && window.fitCover) window.fitCover(coverFront, gibi.coverSource);
        spineText.textContent = gibi.title || '';
        spine.classList.toggle('tem-arte', Boolean(gibi.spineSrc));
        spine.style.backgroundImage = gibi.spineSrc ? urlCss(gibi.spineSrc) : '';
        if (gibi.backSrc) back.style.setProperty('--back', urlCss(gibi.backSrc));
        mostrarPagina(pageImg, gibi.pageSrc);
    }

    function preencherFicha(ficha, dados = {}) {
        ficha.colecao.textContent = dados.colecao || '';
        ficha.titulo.textContent = dados.titulo || '';
        ficha.resumo.textContent = [dados.numero, dados.paginas && `${dados.paginas} ${dados.paginas === 1 ? 'página' : 'páginas'}`].filter(Boolean).join(' · ');
        const parou = dados.parou > 0;
        ficha.progresso.hidden = !parou;
        ficha.progresso.style.setProperty('--lido', `${parou ? Math.round((dados.parou / dados.paginas) * 100) : 0}%`);
        ficha.ler.textContent = parou ? `Continuar da página ${dados.parou + 1}` : (dados.lido ? 'Ler de novo' : 'Ler agora');
        ficha.comeco.hidden = !parou;
    }

    async function mesa(primeiro) {
        let gibi = primeiro;
        const vw = document.documentElement.clientWidth;
        const vh = document.documentElement.clientHeight;
        const deitada = vw >= 820 || vw > vh * 1.2;   // ficha ao lado; em pé, embaixo

        const stage = element('div', 'comic-fly');
        stage.dataset.comic = gibi.ficha?.comicId || '';
        stage.setAttribute('role', 'dialog');
        stage.setAttribute('aria-modal', 'true');
        const backdrop = element('div', 'comic-fly-backdrop', stage);
        element('div', 'comic-fly-leitor', stage);

        // Tamanho e lugar do gibi.
        let height = deitada ? Math.min(vh * 0.78, 720) : Math.min(vh * 0.56, (vw * 0.66) * 16 / 9);
        let width = height * 9 / 16;
        if (deitada && width > vw * 0.36) { width = vw * 0.36; height = width * 16 / 9; }
        const fichaLarg = 420;
        const left = deitada ? Math.max(70, (vw - width - fichaLarg - 70) / 2) : (vw - width) / 2;
        const top = deitada ? (vh - height) / 2 : Math.max(52, (vh * 0.68 - height) / 2);

        const book = element('div', 'comic-fly-book', stage);
        Object.assign(book.style, { width: `${width}px`, height: `${height}px`, left: `${left}px`, top: `${top}px` });
        book.style.setProperty('--d', `${Math.round(width * 0.16)}px`);
        const tilt = element('div', 'comic-fly-tilt', book);
        const front = element('div', 'comic-fly-front', tilt);
        for (const face of ['back', 'right', 'top', 'bottom']) element('div', `comic-fly-face comic-fly-${face}`, tilt);
        const spine = element('div', 'comic-fly-face comic-fly-spine', tilt);
        const spineText = element('span', '', spine);
        const page = element('div', 'comic-fly-page', front);
        const pageImg = element('img', '', page);
        pageImg.alt = '';
        // Página deitada (comum no Degustador): mostra inteira em vez de recortar.
        pageImg.onload = () => pageImg.classList.toggle('is-landscape', pageImg.naturalWidth > pageImg.naturalHeight);
        const cover = element('div', 'comic-fly-cover', front);
        const coverFront = element('div', 'comic-fly-cover-front', cover);
        const coverImg = element('img', '', coverFront);
        coverImg.alt = '';
        element('div', 'comic-fly-glare', coverFront);
        element('div', 'comic-fly-cover-back', cover);
        const partes = { book, coverFront, coverImg, spine, spineText, back: tilt.querySelector('.comic-fly-back'), pageImg };
        vestir(partes, gibi);

        // Ficha: o que é, onde parou e o botão de ler.
        const no = element('div', 'comic-ficha', stage);
        if (deitada) Object.assign(no.style, { left: `${left + width + 70}px`, width: `${Math.min(fichaLarg, vw - left - width - 100)}px` });
        else Object.assign(no.style, { left: '0', right: '0', bottom: '0' });
        const ficha = {
            no,
            colecao: element('span', 'comic-ficha-colecao', no),
            titulo: element('h2', 'comic-ficha-titulo', no),
            resumo: element('p', 'comic-ficha-resumo', no),
            progresso: element('span', 'comic-ficha-progresso', no),
            ler: button('comic-ficha-ler', no),
            comeco: button('comic-ficha-comeco', no, 'Ler do começo'),
        };
        preencherFicha(ficha, gibi.ficha);
        const virar = button('comic-fly-virar', stage, '', 'Virar o gibi e ver o verso');
        Object.assign(virar.style, { left: `${left + width / 2}px`, top: `${top + height + (deitada ? 14 : 8)}px` });
        element('span', '', virar, 'Virar');
        const anterior = button('comic-fly-seta is-anterior', stage, '‹', 'Gibi anterior');
        const proximo = button('comic-fly-seta is-proximo', stage, '›', 'Próximo gibi');
        for (const seta of [anterior, proximo]) seta.style.top = `${top + height / 2}px`;
        anterior.style.left = `${Math.max(4, left - 62)}px`;
        proximo.style.left = `${Math.min(vw - 52, left + width + 10)}px`;
        const close = button('comic-fly-close', stage, '✕', 'Fechar');

        /** Transform que põe o gibi exatamente onde está a vaga dele na estante. */
        const naEstante = (source) => {
            const vaga = source.closest?.('.shelf-book') || source;
            const r = vaga.getBoundingClientRect();
            const lado = vaga.classList.contains('de-lado');
            const escala = Math.min(1, r.height / height) || 1;
            return `translate(${r.left + r.width / 2 - left - width / 2}px, ${r.top + r.height / 2 - top - height / 2}px) scale(${escala}) rotateY(${lado ? 90 : 22}deg)`;
        };
        // Mede a vaga antes de mexer no DOM (evita layout síncrono depois de inserir o palco).
        const inicioEstante = naEstante(gibi.source);

        document.body.appendChild(stage);
        document.documentElement.classList.add('gibi-aberto');
        gibi.source.classList.add('is-flying-source');

        const pouso = 'translate(0, 0) scale(1) rotateY(0deg)';
        backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, fill: 'forwards', easing: 'ease-out' });
        stage.classList.add('is-inspecting');   // a ficha e o botão já valem durante o voo
        const chegada = anima(book, [{ transform: inicioEstante }, { transform: 'translate(0, 0) scale(1.03) rotateY(-5deg)', offset: 0.75 }, { transform: pouso }], 520);
        ficha.ler.focus?.({ preventScroll: true });

        const giro = criarGiro(stage, tilt, coverFront);
        let trocando = false;
        async function trocar(passo) {
            const outro = gibi.vizinho?.(passo);
            if (!outro || trocando) return;
            trocando = true;
            giro.zerar();
            await anima(book, [{ transform: pouso, opacity: 1 }, { transform: `translateX(${-passo * 46}%) rotateY(${passo * 38}deg)`, opacity: 0 }], 170, 'ease-in');
            gibi.source.classList.remove('is-flying-source');
            gibi = outro;
            stage.dataset.comic = gibi.ficha?.comicId || '';
            // A estante acompanha por trás: ao fechar, o gibi volta para a vaga certa.
            gibi.source.closest('.shelf-book')?.scrollIntoView({ block: 'center', behavior: 'instant' });
            gibi.source.classList.add('is-flying-source');
            vestir(partes, gibi);
            preencherFicha(ficha, gibi.ficha);
            atualizarSetas();
            await Promise.race([coverImg.decode?.().catch(() => {}), wait(350)]);
            await anima(book, [{ transform: `translateX(${passo * 46}%) rotateY(${-passo * 38}deg)`, opacity: 0 }, { transform: pouso, opacity: 1 }], 260);
            trocando = false;
        }
        const atualizarSetas = () => {
            anterior.hidden = !gibi.vizinho?.(-1);
            proximo.hidden = !gibi.vizinho?.(1);
        };
        atualizarSetas();

        // O botão voltar (do navegador ou do celular) fecha a mesa em vez de sair da página.
        const historico = window.history;
        if (historico) historico.scrollRestoration = 'manual';   // fechar não pode rolar a estante
        historico?.pushState?.(null, '', location.href);

        // Espera a decisão.
        const escolha = await new Promise((resolve) => {
            const ao = (node, fn) => node.addEventListener('click', (event) => { event.stopPropagation(); fn(); });
            ao(ficha.ler, () => resolve('ler'));
            ao(ficha.comeco, () => resolve('comeco'));
            ao(close, () => resolve('fechar'));
            ao(backdrop, () => { if (!giro.arrastou()) resolve('fechar'); });
            ao(book, () => { if (!giro.arrastou() && !trocando) resolve('ler'); });
            ao(virar, () => giro.virar());
            ao(anterior, () => trocar(-1));
            ao(proximo, () => trocar(1));
            stage.voltar = () => resolve('voltar');
            window.addEventListener('popstate', stage.voltar);
            stage.tecla = (event) => {
                const acoes = { Escape: () => resolve('fechar'), ArrowLeft: () => trocar(-1), ArrowRight: () => trocar(1), v: () => giro.virar(), V: () => giro.virar() };
                if (acoes[event.key]) { event.preventDefault(); acoes[event.key](); return; }
                // O foco não sai da mesa.
                if (event.key === 'Tab') {
                    const botoes = [ficha.ler, ficha.comeco, virar, anterior, proximo, close].filter((b) => !b.hidden);
                    event.preventDefault();
                    botoes[(botoes.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1) + botoes.length) % botoes.length].focus();
                }
            };
            document.addEventListener('keydown', stage.tecla);
        });
        document.removeEventListener('keydown', stage.tecla);
        window.removeEventListener('popstate', stage.voltar);
        const soltarRolagem = () => { if (historico) historico.scrollRestoration = 'auto'; };
        if (escolha === 'fechar') window.addEventListener('popstate', soltarRolagem, { once: true });
        else soltarRolagem();
        giro.encerrar();
        stage.classList.remove('is-inspecting');

        if (escolha === 'fechar' || escolha === 'voltar') {
            if (escolha === 'fechar') historico?.back?.();
            tilt.style.transform = '';
            backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
            await anima(book, [{ transform: pouso }, { transform: naEstante(gibi.source) }], 380, 'cubic-bezier(0.5, 0, 0.6, 1)');
            const vaga = gibi.source.closest?.('.shelf-book');
            cleanup();
            vaga?.focus?.({ preventScroll: true });
            return { acao: 'fechar', gibi };
        }

        // A capa abre enquanto o gibi desliza para o meio; a página sai de dentro dele e vira a do leitor.
        const doComeco = escolha === 'comeco';
        if (doComeco) mostrarPagina(pageImg, gibi.firstSrc);
        await chegada;
        tilt.style.transition = 'transform 0.22s ease-out';
        tilt.style.transform = 'rotateX(0deg) rotateY(0deg)';
        const meio = (vw - width) / 2 - left + width * 0.12;
        book.animate([{ transform: pouso }, { transform: `translateX(${meio}px) scale(1.04)` }], { duration: 460, fill: 'forwards', easing: 'ease-in-out' });
        cover.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-168deg)' }], { duration: 560, fill: 'forwards', easing: 'cubic-bezier(0.45, 0, 0.2, 1)' });
        await Promise.all([wait(380), pageImg.hidden || Promise.race([pageImg.decode?.().catch(() => {}), wait(900)])]);
        const proporcao = proporcaoDe(pageImg);
        const de = page.getBoundingClientRect();
        // Página deitada aparece inteira no meio da folha: cresce a partir daí, sem esticar.
        const altura = proporcao > 1 ? de.width / proporcao : de.height;
        await encaixar(stage, pageImg.hidden ? null : pageImg.src, { left: de.left, top: de.top + (de.height - altura) / 2, width: de.width, height: altura }, proporcao, 480);
        return { acao: 'ler', gibi, doComeco, trocarEndereco: true };
    }

    /** Giro do gibi na mesa: o mouse inclina de leve, arrastar gira por inteiro, `virar` mostra o verso. */
    function criarGiro(stage, tilt, coverFront) {
        let baseX = 0, baseY = 0, hoverX = 0, hoverY = 0, curX = 0, curY = 0;
        let frame = 0, down = null, dragged = false, fim = false;

        const aplicar = () => {
            frame = 0;
            curX += (baseX + hoverX - curX) * 0.16;
            curY += (baseY + hoverY - curY) * 0.16;
            tilt.style.transform = `rotateX(${curX.toFixed(2)}deg) rotateY(${curY.toFixed(2)}deg)`;
            coverFront.style.setProperty('--mx', `${clamp(50 + curY * 1.6, 0, 100).toFixed(1)}%`);
            coverFront.style.setProperty('--my', `${clamp(30 - curX * 1.6, 0, 100).toFixed(1)}%`);
            if (Math.abs(baseX + hoverX - curX) > 0.05 || Math.abs(baseY + hoverY - curY) > 0.05) pedir();
        };
        const pedir = () => { if (!frame && !fim) frame = requestAnimationFrame(aplicar); };
        const onDown = (event) => {
            dragged = false;
            if (event.target.closest('button, .comic-ficha')) return;
            down = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY };
        };
        const onMove = (event) => {
            if (down) {
                if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > 8) dragged = true;
                if (dragged) {
                    baseY += (event.clientX - down.lastX) * 0.55;
                    baseX = clamp(baseX - (event.clientY - down.lastY) * 0.3, -50, 50);
                    hoverX = hoverY = 0;
                    pedir();
                }
                down.lastX = event.clientX; down.lastY = event.clientY;
            } else if (event.pointerType === 'mouse') {
                hoverY = clamp((event.clientX / innerWidth - 0.5) * 2, -1, 1) * 14;
                hoverX = clamp(-(event.clientY / innerHeight - 0.5) * 2, -1, 1) * 9;
                pedir();
            }
        };
        // Soltou: assenta na frente ou no verso, o que estiver mais perto.
        const onUp = () => {
            if (down && dragged) { baseY = Math.round(baseY / 180) * 180; baseX = 0; pedir(); }
            down = null;
        };
        const onWheel = (event) => event.preventDefault();
        stage.addEventListener('pointerdown', onDown);
        stage.addEventListener('pointermove', onMove);
        stage.addEventListener('wheel', onWheel, { passive: false });
        addEventListener('pointerup', onUp);
        addEventListener('pointercancel', onUp);
        return {
            arrastou: () => dragged,
            virar() { baseY = (Math.round(baseY / 180) + 1) * 180; baseX = 0; pedir(); },
            zerar() { baseX = baseY = curX = curY = 0; pedir(); },
            encerrar() {
                fim = true;
                if (frame) cancelAnimationFrame(frame);
                removeEventListener('pointerup', onUp);
                removeEventListener('pointercancel', onUp);
                // De volta à frente pelo caminho mais curto.
                const yaw = ((curY % 360) + 540) % 360 - 180;
                tilt.style.transform = `rotateX(${curX}deg) rotateY(${yaw}deg)`;
                void tilt.offsetWidth;
            },
        };
    }

    window.EnzoOpen = { fly, preload, largeImageUrl };
})();
