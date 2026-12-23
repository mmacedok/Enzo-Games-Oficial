// ============================================================================
// Estante de gibis: um móvel parado, com nichos em CSS 3D (css/estante.css).
//
// - Recebe grupos (uma coleção cada) e distribui em tábuas conforme a largura:
//   coleção "própria" ganha tábuas só dela com letreiro; as pequenas dividem a
//   mesma tábua. Gibi novo entra sozinho; vaga que sobra ganha um enfeite.
// - Cada gibi fica de frente (capa) ou guardado de lado (só a lombada). Guardado vai para a
//   esquerda da sua parte; os de frente dividem o resto da tábua em espaços iguais.
//   O puxador de metal embaixo do gibi guarda ou traz de volta só ele; arrastar para a esquerda
//   ou para a direita faz o mesmo. Cada gibi mora na sua tábua: guardar ou mostrar um só mexe
//   nela (ver `acomodar`). A escolha fica no navegador (localStorage).
// - Cada gibi tem uma etiqueta na borda da tábua com o nome da história.
// - Cada gibi é um volume 3D (capa, lombada, miolo, contracapa) do MESMO
//   tamanho. Só o gibi reage a mouse/foco; o móvel não se mexe.
//
// As funções puras (columnsFor, repartir, acomodar, montarTabuas) também rodam no Node para os testes.
// ============================================================================
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.EnzoShelf = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /** Quantos gibis cabem numa prateleira (mínimo 1). */
    function columnsFor(innerWidth, bookWidth, gap) {
        if (!(innerWidth > 0) || !(bookWidth > 0)) return 1;
        return Math.max(1, Math.floor((innerWidth + gap) / (bookWidth + gap)));
    }

    /**
     * Divide a lista, na ordem, em tábuas de até `max` de largura, usando o mínimo de tábuas
     * e deixando todas parecidas. `medir(item)` = largura do item (padrão 1: conta gibis).
     */
    function repartir(itens, max, medir = () => 1) {
        const quantas = (lista) => {
            let tabuas = lista.length ? 1 : 0;
            let soma = 0;
            for (const item of lista) {
                if (soma && soma + medir(item) > max) { tabuas++; soma = 0; }
                soma += medir(item);
            }
            return tabuas;
        };
        const tabuas = [];
        let resto = itens;
        for (let faltam = quantas(itens); resto.length; faltam--) {
            const alvo = resto.reduce((n, item) => n + medir(item), 0) / faltam;
            let n = 0;
            let soma = 0;
            while (n < resto.length) {
                const largura = medir(resto[n]);
                if (n && soma + largura > max) break;
                // Passou da média: para aqui, desde que o resto ainda caiba nas tábuas que faltam.
                if (n && soma + largura / 2 > alvo && quantas(resto.slice(n)) <= faltam - 1) break;
                soma += largura;
                n++;
            }
            tabuas.push(resto.slice(0, n));
            resto = resto.slice(n);
        }
        return tabuas;
    }

    /**
     * Acerta só a tábua que passou de `max`: sai o `escolhido` (ou, sem ele, os últimos) para a tábua
     * de baixo, se couber, ou para uma tábua nova. Os outros gibis ficam onde estavam.
     */
    function acomodar(tabuas, max, medir, escolhido) {
        const largura = (lista) => lista.reduce((n, item) => n + medir(item), 0);
        const prontas = [];
        const fila = tabuas.map((tabua) => [...tabua]);
        while (fila.length) {
            const tabua = fila.shift();
            const saem = [];
            while (tabua.length > 1 && largura(tabua) > max) {
                const i = tabua.includes(escolhido) ? tabua.indexOf(escolhido) : tabua.length - 1;
                saem.unshift(...tabua.splice(i, 1));
            }
            prontas.push(tabua);
            if (!saem.length) continue;
            if (fila.length && largura(saem) + largura(fila[0]) <= max) fila[0].unshift(...saem);
            else fila.unshift(saem);
        }
        return prontas;
    }

    /**
     * grupos: [{ id, nome, proprio, itens }] -> tábuas:
     * [{ parte, cabecalho: grupo | { id: 'outras', nome } | null, trechos: [{ grupo, itens }] }]
     * Coleção própria não divide tábua; as outras vão em fila, juntas. `dividir(fila, parte)` -> listas de gibis.
     */
    function montarTabuas(grupos, dividir) {
        const tabuas = [];
        const partes = grupos.filter((g) => g.proprio && g.itens.length).map((g) => ({ cabecalho: g, grupos: [g] }));
        const outras = grupos.filter((g) => !g.proprio && g.itens.length);
        if (outras.length) partes.push({ cabecalho: partes.length ? { id: 'outras', nome: 'Outras histórias' } : null, grupos: outras });
        for (const parte of partes) {
            const id = parte.cabecalho?.id || parte.grupos[0].id;
            const dono = new Map(parte.grupos.flatMap((grupo) => grupo.itens.map((item) => [item, grupo])));
            dividir([...dono.keys()], id).forEach((itens, i) => {
                const trechos = [];
                for (const item of itens) {
                    const grupo = dono.get(item);
                    if (trechos.at(-1)?.grupo !== grupo) trechos.push({ grupo, itens: [] });
                    trechos.at(-1).itens.push(item);
                }
                tabuas.push({ parte: id, cabecalho: i === 0 ? parte.cabecalho : null, trechos });
            });
        }
        return tabuas;
    }

    if (typeof document === 'undefined') return { columnsFor, repartir, acomodar, montarTabuas };

    const GROSSURA = 0.22;   // espessura do gibi em relação à largura (--book-d em css/estante.css)

    /** Arte de cada parte (assets/estante/). Letreiro sem arte vira texto; enfeite sem arte não aparece. */
    const ARTE = {
        serie: { letreiro: 'letreiro-serie', enfeites: ['enfeite-serie-1', 'enfeite-serie-2', 'enfeite-serie-3'] },
        degustador: { letreiro: '../degustador-pagina/degustador-cabecalho', enfeites: ['enfeite-degustador-1', 'enfeite-degustador-2'] },
        outras: { letreiro: 'letreiro-outras', enfeites: ['enfeite-outras-1', 'enfeite-outras-2', 'enfeite-outras-3', '../zezoverso/zezoverso-portal'] },
    };
    const arquivo = (nome) => (nome.startsWith('../') ? `assets/${nome.slice(3)}.png` : `assets/estante/${nome}.png`);
    const existe = (nome) => Boolean(nome && window.SiteImages?.[arquivo(nome)]);
    function imagem(nome, className, sizes) {
        const img = element('img', className);
        applySiteImage(img, arquivo(nome), sizes);
        img.alt = '';
        img.loading = 'lazy';
        img.draggable = false;
        return img;
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    /** Resolve as variáveis CSS de medida da estante em uma única leitura de layout. */
    function medirVariaveis(container) {
        const probe = element('div', '');
        probe.style.cssText = 'position:absolute;visibility:hidden;box-sizing:content-box;width:var(--recuo);height:var(--moldura);padding-left:var(--vao)';
        container.appendChild(probe);
        const s = getComputedStyle(probe);
        const res = { recuo: parseFloat(s.width) || 0, moldura: parseFloat(s.height) || 0, vao: parseFloat(s.paddingLeft) || 0 };
        probe.remove();
        return res;
    }

    /** Monta um gibi 3D. `entry` = edição de js/main.js. */
    function buildBook(entry, grupo, onOpen, onIntent) {
        const nome = grupo.nome;
        const { comic, issue, isNew, kicker, headline } = entry;
        const rotulo = [...new Set([nome, kicker.replace(`${nome} · `, ''), headline])].join(', ');

        const item = element('article', 'shelf-book');
        item.tabIndex = 0;
        item.setAttribute('role', 'link');
        item.setAttribute('aria-label', `Ler ${rotulo}`);
        item.title = rotulo;
        item.dataset.comic = grupo.id;   // cor da coleção (css/estante.css)
        item.dataset.comicId = comic.id;
        item.dataset.gibi = `${comic.id}/${entry.chapterId || comic.chapters?.[0]?.id}`;
        if (entry.chapterId) item.dataset.chapterId = entry.chapterId;
        const coverSource = entry.cover || comic.cover;
        const spineTitle = grupo.proprio ? headline : nome;

        // Capa (frente). Mantém a classe comic-cover-wrapper para os efeitos
        // gerados pelo build (ex.: olho do capítulo 2 em images.generated.css).
        const front = element('div', 'book-face book-front comic-cover-wrapper');
        const cover = element('img', 'book-cover');
        applySiteImage(cover, coverSource, '(max-width: 600px) 30vw, 170px');
        cover.alt = `Capa de ${rotulo}`;
        cover.loading = 'lazy';
        cover.decoding = 'async';
        cover.draggable = false;
        front.appendChild(cover);
        fitCover(front, coverSource);

        if (comic.id === 'capitulo-2') {
            item.classList.add('glitch-card');
            for (const tone of ['cyan', 'red']) {
                const layer = element('div', `glitch-layer ${tone}`);
                layer.style.backgroundImage = `url('${siteImageUrl(coverSource, 170)}')`;
                front.appendChild(layer);
            }
            front.appendChild(element('div', 'glitch-noise'));
        }
        if (isNew) front.appendChild(element('span', 'book-badge', 'NOVO'));
        front.appendChild(element('div', 'book-luz'));

        const spine = element('div', 'book-face book-spine');
        if (grupo.proprio || grupo.itens.length > 1) spine.appendChild(element('b', '', issue.replace('#', '')));
        spine.appendChild(element('span', '', spineTitle));
        // A letra diminui com o tamanho do nome; nome muito longo usa duas linhas.
        const duasLinhas = spineTitle.length > 26;
        spine.classList.toggle('duas-linhas', duasLinhas);
        spine.style.setProperty('--letra', Math.min(0.58, (duasLinhas ? 18 : 10.5) / spineTitle.length).toFixed(3));
        if (entry.spineSource) {
            spine.style.backgroundImage = `url('${siteImageUrl(entry.spineSource, 40)}')`;
            spine.classList.add('tem-arte');
        }

        const back = element('div', 'book-face book-back');
        const book = element('div', 'book');
        book.append(back, element('div', 'book-face book-pages'), element('div', 'book-face book-top'), spine, front);
        item.appendChild(book);

        item.addEventListener('click', () => onOpen(entry, item));
        item.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onOpen(entry, item);
            }
        });
        // Mouse em cima ou foco: a contracapa entra no verso e a 1ª página já começa a baixar.
        let intent = false;
        const prepare = () => {
            if (intent) return;
            intent = true;
            back.style.backgroundImage = `url('${entry.back}')`;
            onIntent?.(entry);
        };
        item.addEventListener('pointerenter', prepare);
        item.addEventListener('focus', prepare);
        return item;
    }

    /** Puxador de metal preso na madeira, com a seta gravada: `guardar` (esquerda) ou `mostrar` (direita). */
    function buildBotao(tipo, rotulo, acao) {
        const node = element('button', `estante-botao is-${tipo}`);
        node.type = 'button';
        node.title = rotulo;
        node.setAttribute('aria-label', rotulo);
        node.appendChild(element('i', ''));
        node.addEventListener('click', (event) => { event.stopPropagation(); acao(); });
        return node;
    }

    /** Etiqueta na borda da tábua, debaixo do gibi: número e nome da história (ou da coleção, nas tábuas divididas). */
    function buildEtiqueta(entry, grupo, item) {
        const etiqueta = element('div', 'estante-etiqueta');
        etiqueta.dataset.comic = grupo.id;
        const nome = grupo.proprio ? entry.headline : grupo.nome;
        etiqueta.classList.toggle('is-longa', nome.length > 28);
        if (grupo.proprio || grupo.itens.length > 1) etiqueta.appendChild(element('b', '', entry.issue));
        etiqueta.appendChild(element('span', '', nome));
        for (const texto of etiqueta.children) texto.setAttribute('aria-hidden', 'true');   // o gibi já anuncia o nome
        etiqueta.addEventListener('click', () => item.click());
        return etiqueta;
    }

    function buildTesteira(cabecalho) {
        const testeira = element('h3', 'estante-testeira');
        const { letreiro } = ARTE[cabecalho.id] || {};
        if (existe(letreiro)) {
            const img = imagem(letreiro, 'estante-letreiro-arte', '(max-width: 600px) 70vw, 420px');
            img.alt = cabecalho.nome;
            testeira.appendChild(img);
        } else testeira.appendChild(element('span', 'estante-letreiro', cabecalho.nome));
        return testeira;
    }

    function buildEnfeite(nome) {
        const enfeite = element('div', 'estante-enfeite');
        enfeite.setAttribute('aria-hidden', 'true');
        enfeite.appendChild(imagem(nome, '', '(max-width: 600px) 30vw, 170px'));
        return enfeite;
    }

    /**
     * Uma tábua: a pilha dos guardados, os gibis de frente e até 2 enfeites, com espaços iguais entre eles.
     * A pilha é sempre a primeira; um enfeite só fica sempre no fim. Assim nada troca de lado ao guardar ou mostrar.
     */
    function buildTabua(guardados, deFrente, enfeites) {
        const tabua = element('div', 'estante-tabua');
        const nicho = element('div', 'estante-nicho');
        for (const face of ['fundo', 'teto', 'chao', 'parede estante-parede--esq', 'parede estante-parede--dir']) {
            const node = element('div', `estante-face estante-${face}`);
            node.setAttribute('aria-hidden', 'true');
            nicho.appendChild(node);
        }
        const vagas = element('div', 'estante-vagas');
        const frente = element('div', 'estante-frente');
        const por = (peca, embaixo = element('div', 'estante-vaga-livre')) => { vagas.append(peca); frente.append(embaixo); };
        const [primeiro, segundo] = enfeites.length > 1 ? enfeites : [null, enfeites[0]];
        if (guardados.length) {
            const pilha = element('div', 'estante-pilha');
            const embaixo = element('div', 'estante-pilha');
            pilha.append(...guardados.map(({ item }) => item));
            embaixo.append(...guardados.map(({ puxador }) => puxador));
            por(pilha, embaixo);
        }
        if (primeiro) por(primeiro);
        for (const { item, etiqueta } of deFrente) por(item, etiqueta);
        if (segundo) por(segundo);
        nicho.appendChild(vagas);
        tabua.append(nicho, frente);
        return tabua;
    }

    /**
     * Monta a estante dentro de `container`.
     * grupos: [{ id, nome, proprio, itens: [edição] }] na ordem de exibição.
     * Retorna { destroy }.
     */
    function mount(container, grupos, { onOpen, onIntent }) {
        container.classList.add('bookcase', 'estante');
        container.replaceChildren();

        const books = new Map();
        const etiquetas = new Map();   // embaixo do gibi de frente: o nome e o botão de guardar
        const puxadores = new Map();   // embaixo da lombada: o botão de mostrar
        for (const grupo of grupos) {
            for (const entry of grupo.itens) {
                const item = buildBook(entry, grupo, onOpen, onIntent);
                const etiqueta = buildEtiqueta(entry, grupo, item);
                const nome = grupo.proprio ? entry.headline : grupo.nome;
                etiqueta.appendChild(buildBotao('guardar', `Guardar ${nome} de lado`, () => guardar([entry], true)));
                const puxador = buildBotao('mostrar', `Mostrar ${nome} de frente`, () => guardar([entry], false));
                puxador.dataset.comic = grupo.id;
                books.set(entry, item);
                etiquetas.set(entry, etiqueta);
                puxadores.set(entry, puxador);
                arrastavel(item, entry);
            }
        }
        // Peças que não mudam entre uma arrumação e outra: reaproveitar evita piscar e deixa animar.
        const pecas = new Map();
        const peca = (chave, criar) => pecas.get(chave) || pecas.set(chave, criar()).get(chave);

        // Arrumação da pessoa: os gibis guardados de lado.
        const CHAVE = 'enzo-estante-guardados';
        const chaveDe = ({ comic, chapterId }) => `${comic.id}/${chapterId || ''}`;
        let guardados = new Set();
        try { guardados = new Set(JSON.parse(localStorage.getItem(CHAVE))); } catch { /* sem armazenamento ou dado estragado: todos de frente */ }
        const deLado = (entry) => guardados.has(chaveDe(entry));
        const entradas = [...books.keys()];

        // Em que tábua cada gibi está, por parte. Vale para o número de colunas em que foi montada.
        const CHAVE_TABUAS = 'enzo-estante-tabuas';
        let moradas = {};
        try { moradas = JSON.parse(localStorage.getItem(CHAVE_TABUAS)) || {}; } catch { /* monta do zero */ }
        /** A parte como estava, ou nova: todos guardados se juntam; senão, cada um no lugar que tem de frente. */
        function dividir(fila, parte, { colunas, max, medir, passo, escolhido }) {
            const porChave = new Map(fila.map((entry) => [chaveDe(entry), entry]));
            const salva = moradas[parte];
            const listas = salva?.colunas === colunas && Array.isArray(salva.tabuas) ? salva.tabuas.map((tabua) => tabua.map((chave) => porChave.get(chave))) : [];
            const mesma = listas.flat().length === fila.length && new Set(listas.flat()).size === fila.length && !listas.flat().includes(undefined);
            const tabuas = acomodar(mesma ? listas : repartir(fila, max, fila.every(deLado) ? medir : () => passo), max, medir, escolhido)
                .map((tabua) => tabua.sort((a, b) => fila.indexOf(a) - fila.indexOf(b)));
            moradas[parte] = { colunas, tabuas: tabuas.map((tabua) => tabua.map(chaveDe)) };
            return tabuas;
        }

        /** Guarda gibis de lado, à esquerda, ou traz de volta para a frente. Um só é jogado; vários vão em fila. */
        function guardar(entries, lado) {
            for (const entry of entries) guardados[lado ? 'add' : 'delete'](chaveDe(entry));
            // Parte toda guardada ou toda de frente: aí sim ela se arruma de novo.
            for (const parte of corpo.children) {
                const dela = entradas.filter((entry) => parte.contains(books.get(entry)));
                if (entries.some((entry) => dela.includes(entry)) && dela.every((entry) => deLado(entry) === lado)) delete moradas[parte.dataset.comic];
            }
            const foco = container.contains(document.activeElement) && document.activeElement;
            animarTroca(() => layout(entries[0]), entries.length === 1 && books.get(entries[0]));
            try {
                localStorage.setItem(CHAVE, JSON.stringify([...guardados]));
                localStorage.setItem(CHAVE_TABUAS, JSON.stringify(moradas));
            } catch { /* vale só nesta visita */ }
            // Mudar de tábua tira o foco, e o botão clicado pode ter saído: vai para o botão que ficou no lugar dele.
            const destino = entries.length > 1 || foco?.matches?.('.shelf-book') ? foco : foco && (lado ? puxadores.get(entries[0]) : etiquetas.get(entries[0]).lastChild);
            if (destino) destino.focus({ preventScroll: true });
        }

        /** Arrastar para a esquerda guarda; para a direita traz de volta. Solto no meio do caminho, o gibi volta. */
        function arrastavel(item, entry) {
            let inicio = null;
            let puxado = false;
            const soltar = () => {
                if (!inicio) return;
                const dx = inicio.dx;
                inicio = null;
                item.classList.remove('is-arrastado');
                if (!puxado) return;
                const lado = deLado(entry);
                if (Math.abs(dx) > 56 && (dx < 0) !== lado) guardar([entry], !lado);
                else item.animate([{ translate: item.style.translate }, { translate: '0 0' }], { duration: 260, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
                item.style.translate = '';
            };
            item.addEventListener('pointerdown', (event) => {
                puxado = false;
                if (event.button === 0) inicio = { x: event.clientX, y: event.clientY, dx: 0 };
            });
            item.addEventListener('pointermove', (event) => {
                if (!inicio) return;
                inicio.dx = event.clientX - inicio.x;
                if (!puxado) {
                    if (Math.abs(inicio.dx) < 10 || Math.abs(inicio.dx) < Math.abs(event.clientY - inicio.y)) return;
                    puxado = true;
                    item.setPointerCapture(event.pointerId);
                    item.classList.add('is-arrastado');
                }
                item.style.translate = `${inicio.dx}px ${-Math.min(14, Math.abs(inicio.dx) / 5)}px`;
            });
            item.addEventListener('pointerup', soltar);
            item.addEventListener('pointercancel', () => { if (inicio) inicio.dx = 0; soltar(); });
            // O clique que o navegador dispara depois de arrastar não abre o gibi.
            item.addEventListener('click', (event) => {
                if (!puxado) return;
                puxado = false;
                event.stopImmediatePropagation();
            }, true);
        }

        const toldo = element('div', 'estante-toldo');
        const corpo = element('div', 'estante-corpo');
        const rodape = element('div', 'estante-rodape');
        toldo.setAttribute('aria-hidden', 'true');
        rodape.setAttribute('aria-hidden', 'true');
        container.append(toldo, corpo, rodape);
        let larguraMontada = 0;

        /** `escolhido`: o gibi que acabou de ser guardado ou mostrado; sem ele, só remonta se a largura mudou. */
        function layout(escolhido) {
            const { recuo, moldura, vao: gap } = medirVariaveis(container);
            const inner = corpo.clientWidth - 2 * recuo - 2 * moldura;
            if (!(inner > 0) || (!escolhido && inner === larguraMontada)) return;
            larguraMontada = inner;
            const columns = Math.min(6, Math.max(3, columnsFor(inner, 135, gap)));
            const width = Math.min(180, Math.floor((inner - gap * (columns - 1)) / columns));
            container.style.setProperty('--book-w', `${width}px`);
            container.dataset.columns = String(columns);
            for (const [entry, item] of books) {
                item.classList.toggle('de-lado', deLado(entry));
                item.removeAttribute('id');
            }

            const espessura = Math.round(width * GROSSURA);
            const medir = (entry) => (deLado(entry) ? espessura + 4 : width + gap);
            const max = inner + gap + 1;
            // Cada cabeçalho abre uma parte do móvel com tema próprio (css/estante.css), endereçável: #estante-<coleção>.
            const partes = [];
            const medidas = { colunas: columns, max, medir, passo: width + gap, escolhido };
            const tabuas = montarTabuas(grupos, (fila, parte) => dividir(fila, parte, medidas));
            for (const { parte: id, cabecalho, trechos } of tabuas) {
                if (!partes.length || cabecalho) {
                    const parte = peca(`parte ${id}`, () => element('div', 'estante-parte'));
                    parte.dataset.comic = id;
                    parte.id = `estante-${id}`;
                    parte.replaceChildren(...(cabecalho ? [peca(`testeira ${id}`, () => buildTesteira(cabecalho))] : []));
                    partes.push(parte);
                }
                const itens = trechos.flatMap((trecho) => trecho.itens);
                // Cada tábua tem os seus enfeites: um que aparece numa não tira o da outra.
                const irmas = tabuas.filter((tabua) => tabua.parte === id);
                const vez = irmas.findIndex((tabua) => tabua.trechos === trechos);
                const enfeites = (ARTE[id]?.enfeites || []).filter(existe).filter((_, i) => i % irmas.length === vez);
                for (const { grupo, itens: [entry] } of trechos) {   // #estante-torado leva ao primeiro gibi dele
                    const ancora = `estante-${grupo.id}`;
                    if (!partes.some((parte) => parte.id === ancora) && ![...books.values()].some((item) => item.id === ancora)) books.get(entry).id = ancora;
                }
                const ocupado = itens.reduce((n, entry) => n + medir(entry), 0);
                const livres = Math.min(2, Math.floor((max - ocupado) / (width + gap)));
                partes.at(-1).append(buildTabua(
                    itens.filter(deLado).map((entry) => ({ item: books.get(entry), puxador: puxadores.get(entry) })),
                    itens.filter((entry) => !deLado(entry)).map((entry) => ({ item: books.get(entry), etiqueta: etiquetas.get(entry) })),
                    enfeites.slice(0, livres).map((nome) => peca(`enfeite ${nome}`, () => buildEnfeite(nome))),
                ));
            }
            corpo.replaceChildren(...partes);
            for (const parte of partes) botaoDaParte(parte);
        }

        /** No canto da cabeceira: guarda a parte inteira de uma vez, ou mostra todos quando já estão guardados. */
        function botaoDaParte(parte) {
            const dela = entradas.filter((entry) => parte.contains(books.get(entry)));
            const todos = dela.every(deLado);
            const node = peca(`botão ${parte.id}`, () => buildBotao('guardar', '', () => {
                const itens = entradas.filter((entry) => parte.contains(books.get(entry)));
                guardar(itens, !itens.every(deLado));
            }));
            node.classList.toggle('is-guardar', !todos);
            node.classList.toggle('is-mostrar', todos);
            node.title = todos ? 'Mostrar todos de frente' : 'Guardar todos de lado';
            node.setAttribute('aria-label', node.title);
            node.dataset.texto = todos ? 'Mostrar todos' : 'Guardar todos';
            parte.querySelector('.estante-testeira')?.after(node);
        }

        /**
         * Troca a arrumação com tudo deslizando do lugar antigo para o novo. O `escolhido` é jogado:
         * sobe, gira no ar e pousa. Cada peça anda em relação à sua parte, e as partes de baixo descem ou sobem juntas.
         */
        function animarTroca(mexer, escolhido) {
            const tudo = () => [...books.values(), ...etiquetas.values(), ...puxadores.values(), ...[...pecas].filter(([chave]) => chave.startsWith('enfeite')).map(([, no]) => no)].filter((no) => no.isConnected);
            const blocos = () => [...corpo.children, rodape];
            const foto = (no) => {
                const r = no.getBoundingClientRect();
                const base = no.closest('.estante-parte').getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.bottom - base.top, alto: r.height, naTela: r.bottom > -300 && r.top < innerHeight + 300 };
            };
            const antes = new Map(tudo().map((no) => [no, {
                ...foto(no), lado: no.classList.contains('de-lado'), giro: no.matches('.shelf-book') ? getComputedStyle(no.firstChild).transform : '',
            }]));
            const topos = new Map(blocos().map((no) => [no, no.getBoundingClientRect().top]));
            mexer();
            if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            const suave = { duration: 460, easing: 'cubic-bezier(.22, .9, .3, 1)' };
            for (const no of blocos()) {
                const dy = topos.get(no) - no.getBoundingClientRect().top;
                if (Math.abs(dy) > 1) no.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], suave);
            }
            let ordem = 0;
            for (const no of tudo()) {
                const a = antes.get(no);
                const d = foto(no);
                if (!d.naTela && !a?.naTela) continue;
                if (!a) {   // etiqueta ou enfeite que acabou de entrar
                    no.animate([{ scale: 0.6, opacity: 0 }, { scale: 1, opacity: 1 }], { ...suave, duration: 300, delay: 160, fill: 'backwards' });
                    continue;
                }
                const dx = a.x - d.x;
                const dy = a.y - d.y;
                const cresce = a.alto / d.alto;
                const virou = a.lado !== no.classList.contains('de-lado');
                const jogado = no === escolhido;
                const tempo = jogado ? { duration: 620, easing: 'cubic-bezier(.35, .1, .25, 1)' }
                    : { ...suave, delay: escolhido || !virou ? 0 : Math.min(ordem++ * 18, 300), fill: 'backwards' };
                if (jogado) {
                    const tomba = Math.sign(dx) * 7;
                    no.animate([
                        { translate: `${dx}px ${dy}px`, rotate: '0deg', zIndex: 20 },
                        { translate: `${dx * 0.55}px ${dy * 0.55 - 54}px`, rotate: `${-tomba}deg`, zIndex: 20, offset: 0.42 },
                        { translate: '0 0', rotate: `${tomba * 0.6}deg`, zIndex: 20, offset: 0.8 },
                        { translate: '0 0', rotate: '0deg', zIndex: 20 },
                    ], tempo);
                } else if (Math.abs(dx) + Math.abs(dy) > 1 || Math.abs(cresce - 1) > 0.01) {
                    no.animate([{ translate: `${dx}px ${dy}px`, scale: cresce }, { translate: '0 0', scale: 1 }], tempo);
                }
                if (virou && a.giro) no.firstChild.animate([{ transform: a.giro }, { transform: getComputedStyle(no.firstChild).transform }], tempo);
            }
        }

        layout();
        // Um quadro, uma medição: o ResizeObserver dispara várias vezes durante o arrasto.
        let frame = 0;
        const observer = new ResizeObserver(() => {
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; layout(); });
        });
        observer.observe(container);

        return {
            destroy() {
                observer.disconnect();
                cancelAnimationFrame(frame);
            },
        };
    }

    return { columnsFor, repartir, acomodar, montarTabuas, mount };
});
