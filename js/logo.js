// Logo animado do cabeçalho. Três versões, sorteadas (1/3 cada) ao abrir a página e a cada clique: 'capa' (letras de capa de gibi, a cabeça do Enzo é o "O"),
// 'macarrao' (o nome escrito com um fio de macarrão) e 'fliperama' (pixel art).
// Quem clica nas três ganha a conquista "tres-logos" (js/conquistas.js).
// Uso: <h1 data-logo> com a imagem da cabeça dentro. Contornos das letras em js/logo-letras.js.
(function () {
    'use strict';
    const L = 760, A = 352;
    const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sorteio = (a, b) => a + Math.random() * (b - a);
    const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
    /** Mola amortecida como easing do CSS: passa do ponto e volta. */
    const mola = (saltos, freio) => {
        const pontos = Array.from({ length: 41 }, (_, k) => {
            const t = k / 40;
            return k === 40 ? 1 : +(1 - Math.exp(-freio * t) * Math.cos(saltos * Math.PI * 2 * t)).toFixed(3);
        });
        const texto = `linear(${pontos.join(',')})`;
        return CSS.supports('transition-timing-function', texto) ? texto : 'cubic-bezier(.3,1.6,.5,1)';
    };
    const MOLE = mola(2.2, 5), FIRME = mola(1.4, 6);

    /* ------------------------------------------------------------ cabeça (nas medidas da arte: 600 x 542) */
    const OLHOS = 'M128 259L275 261C270 295 250 317 203 317C160 317 136 287 128 259Z'
        + 'M323 261L471 259C463 287 440 317 396 317C350 317 328 295 323 261Z';
    const cabeca = (img) => `
        <image href="${img}" width="600" height="542"/>
        <clipPath id="lg-olhos"><path d="${OLHOS}"/></clipPath>
        <g clip-path="url(#lg-olhos)">
            <path d="${OLHOS}" fill="#fff"/>
            <g data-p="pupilas"><circle cx="232" cy="262" r="21" fill="#0b0b0b"/><circle cx="364" cy="262" r="21" fill="#0b0b0b"/></g>
            <path d="M120 257H480V266H120Z" fill="#d9d6dc" opacity=".7"/>
            <g data-p="palpebras" style="translate:0 -90px"><path d="M110 170H490V312H110Z" fill="#fb8d03"/><path d="M110 310H490V326H110Z" fill="#0b0b0b"/></g>
        </g>`;

    /** Olhar (segue o mouse) e piscadas da cabeça. */
    function darVida(svg, cena) {
        const pupilas = svg.querySelector('[data-p="pupilas"]'), palpebras = svg.querySelector('[data-p="palpebras"]');
        const imgEl = svg.querySelector('image');
        const ABERTO = '0 -90px', FECHADO = '0 0';
        let x = 0, y = 0, alvoX = 0, alvoY = 0, tonto = 0, ultimoTx = '';
        const escrever = () => {
            const tx = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
            if (tx !== ultimoTx) { ultimoTx = tx; pupilas.style.translate = tx; }
        };
        const vida = {
            dormindo: false,
            get tonto() { return tonto; },
            set tonto(v) { tonto = v; if (v > 0) cena.acordar(); },
            fechar: (ms) => palpebras.animate({ translate: [ABERTO, FECHADO] }, { duration: ms, fill: 'forwards', easing: 'ease-in' }),
            abrir: (ms) => palpebras.animate({ translate: [FECHADO, ABERTO] }, { duration: ms, fill: 'forwards', easing: 'ease-out' }),
            piscar() {
                if (!vida.dormindo) palpebras.animate({ translate: [ABERTO, FECHADO, FECHADO, ABERTO], offset: [0, 0.35, 0.5, 1] }, 230);
            },
            olhar(px, py) { alvoX = px; alvoY = py; cena.acordar(); },
        };
        cena.quadro((t) => {
            if (tonto > t) {
                x = Math.cos(t / 60) * 22; y = 8 + Math.sin(t / 60) * 14;
                escrever();
                return true;
            }
            const dx = alvoX - x, dy = alvoY - y;
            if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) {
                x = alvoX; y = alvoY;
                escrever();
                return false;
            }
            x += dx * 0.16; y += dy * 0.16;
            escrever();
            return true;
        });
        cena.mouse((m) => {
            const caixa = imgEl.getBoundingClientRect();
            const dx = m.tela.x - (caixa.left + caixa.width / 2), dy = m.tela.y - (caixa.top + caixa.height / 2);
            const longe = Math.hypot(dx, dy) || 1, forca = Math.min(1, longe / 160);
            vida.olhar(dx / longe * 34 * forca, Math.max(-4, dy / longe * 26 * forca));
        });
        const proxima = () => cena.depois(sorteio(2200, 5200), () => {
            vida.piscar();
            if (Math.random() < 0.25) cena.depois(260, vida.piscar);
            proxima();
        });
        proxima();
        return vida;
    }

    /* ------------------------------------------------------------ cena: relógio, mouse e limpeza */
    function criarCena(el) {
        const corte = new AbortController(), quadros = [], relogios = new Set(), ouvintes = [], limpezas = [];
        let visivel = true, pedido = 0, encerrada = false;
        const passo = (t) => {
            pedido = 0;
            if (encerrada || !visivel || document.hidden) return;
            let ativo = false;
            for (const q of quadros) if (q(t) !== false) ativo = true;
            if (ativo && !encerrada && visivel && !document.hidden) pedido = requestAnimationFrame(passo);
        };
        const acordar = () => { if (!pedido && !encerrada && !parado && visivel && !document.hidden && quadros.length) pedido = requestAnimationFrame(passo); };
        const vigia = new IntersectionObserver(([e]) => {
            visivel = e.isIntersecting;
            el.classList.toggle('logo-fora', !visivel);
            if (visivel) acordar();
        });
        vigia.observe(el);
        document.addEventListener('visibilitychange', acordar, { signal: corte.signal });
        addEventListener('pointermove', (ev) => {
            if (!visivel) return;
            const c = el.getBoundingClientRect();
            const m = { tela: { x: ev.clientX, y: ev.clientY }, x: (ev.clientX - c.left) / c.width * L, y: (ev.clientY - c.top) / c.height * A };
            for (const o of ouvintes) o(m);
            acordar();
        }, { passive: true, signal: corte.signal });
        const cena = {
            quadro: (f) => { quadros.push(f); acordar(); },
            acordar,
            mouse: (f) => ouvintes.push(f),
            aoEncerrar: (f) => limpezas.push(f),
            depois(ms, f) {
                const id = setTimeout(() => { relogios.delete(id); f(); }, ms);
                relogios.add(id);
            },
            /** Repete uma brincadeira sorteada, sem repetir a última, só com o logo na tela. */
            brincar(min, max, lista) {
                let ultima = -1;
                const marcar = () => cena.depois(sorteio(min, max), () => {
                    if (visivel && !document.hidden) {
                        let n;
                        do n = Math.floor(Math.random() * lista.length); while (n === ultima && lista.length > 1);
                        ultima = n;
                        lista[n]();
                    }
                    marcar();
                });
                marcar();
            },
            encerrar() {
                encerrada = true;
                corte.abort(); vigia.disconnect(); cancelAnimationFrame(pedido);
                relogios.forEach(clearTimeout);
                for (const f of limpezas) f();
            },
        };
        return cena;
    }

    /* ============================================================ 1. capa de gibi */
    const CORES = `
        <linearGradient id="lg-pelo" x2="0" y2="1"><stop stop-color="#ffd640"/><stop offset=".55" stop-color="#ff9d0a"/><stop offset="1" stop-color="#f87800"/></linearGradient>
        <linearGradient id="lg-lado" x2="0" y2="1"><stop stop-color="#9c2f00"/><stop offset="1" stop-color="#571400"/></linearGradient>
        <linearGradient id="lg-creme" x2="0" y2="1"><stop stop-color="#fffdf2"/><stop offset="1" stop-color="#ffe39a"/></linearGradient>`;
    const RABO = 'M596 300C668 304 700 282 694 240C690 214 712 200 728 212';

    function capa(el, img, cena) {
        const D = window.LogoLetras, O = D.O, centroO = [O.x + O.w / 2, O.y + O.w * 0.47];
        const letra = (id, cor) => {
            const r = D[id];
            return `<g data-l="${id}"><g><path d="${r.tinta}" fill="#111"/><path d="${r.lado}" fill="url(#lg-lado)"/><path d="${r.face}" fill="url(#${cor})"/>`
                + `${r.pelo ? `<path d="${r.pelo}" fill="#111"/>` : ''}<path d="${r.sombra}" fill="#a33a00" opacity=".3"/><path d="${r.luz}" fill="#fff" opacity=".82"/></g></g>`;
        };
        const estrela = Array.from({ length: 22 }, (_, k) => {
            const a = k / 22 * Math.PI * 2, r = k % 2 ? 78 : 128;
            return `${(Math.cos(a) * r).toFixed(0)},${(Math.sin(a) * r * 0.85).toFixed(0)}`;
        }).join(' ');
        el.innerHTML = `<svg viewBox="0 0 ${L} ${A}" aria-hidden="true" focusable="false"><defs>${CORES}
            <clipPath id="lg-faces"><path d="${D.E.face}${D.N.face}${D.Z.face}"/></clipPath></defs>
            <g data-p="impactos"></g>
            <g data-p="rabo"><g class="logo-rabo" fill="none" stroke-linecap="round"><path d="${RABO}" stroke="#111" stroke-width="34"/><path d="${RABO}" stroke="#ff9500" stroke-width="21"/><path d="${RABO}" stroke="#111" stroke-width="21" stroke-linecap="butt" stroke-dasharray="7 15"/></g></g>
            ${letra('Z', 'lg-pelo')}${letra('N', 'lg-pelo')}${letra('E', 'lg-pelo')}
            <g clip-path="url(#lg-faces)"><path data-p="brilho" d="M-150 0H-70L-150 ${A}H-230Z" fill="#fff" opacity=".75"/></g>
            <g data-l="O"><g><path d="${O.tinta}" fill="#111"/><path d="${O.lado}" fill="url(#lg-lado)"/><g transform="translate(${O.x} ${O.y}) scale(${O.w / 600})">${cabeca(img)}</g></g></g>
            ${['g4', 'g3', 'g2', 'g1', 'g0'].map((g) => letra(g, 'lg-creme')).join('')}
            <g data-p="sono" font-family="Bangers, sans-serif" fill="#fff5d1" stroke="#111" stroke-width="7" paint-order="stroke" stroke-linejoin="round"></g></svg>`;
        if (parado) return;
        const svg = el.firstElementChild;
        const pega = (id) => svg.querySelector(`[data-l="${id}"]`), parte = (p) => svg.querySelector(`[data-p="${p}"]`);
        const novo = (tag, attrs) => {
            const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
            for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
            return n;
        };
        const NOME = ['E', 'N', 'Z', 'O'], GAMES = ['g0', 'g1', 'g2', 'g3', 'g4'];
        for (const id of [...NOME, ...GAMES]) {
            const [x, y] = id === 'O' ? centroO : D[id].c;
            pega(id).style.transformOrigin = pega(id).firstElementChild.style.transformOrigin = `${x}px ${y}px`;
        }
        parte('rabo').style.transformOrigin = '606px 300px';
        const vida = darVida(svg, cena);

        const bater = (x, y, cor, tam = 1) => {
            const p = novo('polygon', { points: estrela, fill: cor, stroke: '#111', 'stroke-width': 5 });
            parte('impactos').append(p);
            p.animate({ translate: [`${x}px ${y}px`, `${x}px ${y}px`], scale: [0.3 * tam, 1.25 * tam], rotate: ['0deg', '14deg'], opacity: [1, 1, 0] },
                { duration: 330, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'both' }).onfinish = () => p.remove();
        };
        const empurrar = (id, forca, atraso = 0) => pega(id).animate(
            { translate: ['0 0', `${forca}px 0`, '0 0'], rotate: ['0deg', `${forca * 0.45}deg`, '0deg'], offset: [0, 0.12, 1], easing: ['ease-out', MOLE] },
            { duration: 900, delay: atraso });
        const pular = (id, altura, atraso = 0) => pega(id).animate({
            translate: ['0 0', '0 0', `0 ${-altura}px`, '0 0', '0 0', '0 0'],
            scale: ['1 1', '1.1 .84', '.94 1.1', '.98 1.04', '1.1 .88', '1 1'],
            offset: [0, 0.16, 0.42, 0.66, 0.76, 1],
            easing: ['ease-out', 'cubic-bezier(.2,.7,.4,1)', 'cubic-bezier(.6,0,.9,.5)', 'ease-out', MOLE, 'linear'],
        }, { duration: 760, delay: atraso });
        const brilhar = (atraso = 0) => parte('brilho').animate({ translate: ['0 0', '760px 0'] }, { duration: 750, delay: atraso, easing: 'ease-in-out' });

        // Entrada: três carimbos, a cabeça chega rolando, bate e empurra as letras; GAMES salta e o rabo estala.
        vida.dormindo = true;
        vida.fechar(1);
        ['E', 'N', 'Z'].forEach((id, i) => {
            const t = 80 + i * 170, giro = [-16, 12, -10][i];
            pega(id).animate({ scale: ['2.7 2.7', '1 1'], rotate: [`${giro}deg`, `${giro / 4}deg`], translate: [`${(1 - i) * -70}px -60px`, '0 0'], opacity: [0, 1, 1] },
                { duration: 190, delay: t, fill: 'backwards', easing: 'cubic-bezier(.6,0,1,.7)' });
            pega(id).animate({ scale: ['1.16 .78', '1 1'], rotate: [`${giro / 4}deg`, '0deg'] }, { duration: 700, delay: t + 190, easing: MOLE });
            cena.depois(t + 190, () => {
                bater(D[id].c[0], 140, i % 2 ? '#fff5d1' : '#ffe14d');
                ['E', 'N'].slice(0, i).forEach((v) => empurrar(v, -9));
            });
        });
        const CHEGA = 1150;
        pega('O').animate({ translate: ['460px 0', '0 0'], rotate: ['700deg', '0deg'], opacity: [0, 1, 1, 1, 1, 1] }, { duration: 560, delay: CHEGA - 560, fill: 'backwards', easing: 'cubic-bezier(.35,.2,.75,.85)' });
        pega('O').animate({ scale: ['.76 1.16', '1 1'], translate: ['-14px 0', '0 0'], rotate: ['-9deg', '0deg'] }, { duration: 1000, delay: CHEGA, easing: MOLE });
        cena.depois(CHEGA, () => { bater(470, 140, '#fff', 1.1); empurrar('Z', -26); empurrar('N', -19, 45); empurrar('E', -14, 90); });
        cena.depois(CHEGA + 300, () => { vida.dormindo = false; vida.tonto = performance.now() + 750; vida.abrir(130); });
        GAMES.forEach((id, i) => pega(id).animate({ translate: ['0 -70px', '0 0'], scale: ['.5 0', '1 1'], opacity: [0, 1, 1] },
            { duration: 800, delay: CHEGA + 120 + i * 65, fill: 'backwards', easing: FIRME }));
        parte('rabo').animate({ scale: ['0 0', '1 1'], rotate: ['70deg', '0deg'] }, { duration: 900, delay: CHEGA + 560, fill: 'backwards', easing: MOLE });
        brilhar(CHEGA + 1150);

        // Em repouso: onda, cabeça girando, efeito dominó a partir do rabo e a soneca que o Z interrompe.
        const onda = () => {
            NOME.forEach((id, i) => pular(id, 24, i * 85));
            GAMES.forEach((id, i) => pular(id, 14, 200 + i * 70));
            brilhar(250);
        };
        const girar = () => {
            pega('O').animate({ rotate: ['0deg', '-24deg', '360deg'], offset: [0, 0.2, 1], easing: ['ease-out', mola(1, 5)] }, 1500);
            cena.depois(520, () => { vida.tonto = performance.now() + 900; empurrar('Z', -12); empurrar('N', -7, 50); empurrar('g4', 8, 30); });
        };
        const domino = () => {
            parte('rabo').animate({ rotate: ['0deg', '22deg', '-30deg', '0deg'], offset: [0, 0.3, 0.45, 1], easing: ['ease-out', 'ease-in', MOLE] }, 1100);
            [...GAMES].reverse().forEach((id, i) => empurrar(id, -20 + i * 2, 480 + i * 70));
            ['E', 'N', 'Z'].forEach((id, i) => pular(id, 16, 860 + i * 70));
            cena.depois(1080, () => { pular('O', 22); vida.piscar(); });
        };
        const soneca = () => {
            vida.dormindo = true;
            vida.fechar(700);
            const cochilo = pega('O').animate({ rotate: ['0deg', '13deg'], translate: ['0 0', '4px 8px'] }, { duration: 900, fill: 'forwards', easing: 'ease-in-out' });
            [0, 1, 2].forEach((k) => {
                const z = novo('text', { 'font-size': 30 + k * 9 });
                z.textContent = 'Z';
                parte('sono').append(z);
                z.animate({ translate: ['650px 78px', `${684 + k * 10}px ${48 - k * 5}px`], opacity: [0, 1, 0], rotate: ['-12deg', '14deg'] },
                    { duration: 1300, delay: 700 + k * 480, fill: 'both' }).onfinish = () => z.remove();
            });
            cena.depois(2900, () => pega('Z').animate({ translate: ['0 0', '-16px 0', '20px 0', '0 0'], rotate: ['0deg', '-9deg', '10deg', '0deg'], offset: [0, 0.3, 0.42, 1], easing: ['ease-out', 'ease-in', MOLE] }, 1000));
            cena.depois(3320, () => {
                cochilo.cancel();
                bater(480, 130, '#ffe14d', 0.9);
                vida.dormindo = false;
                vida.abrir(60);
                vida.tonto = performance.now() + 450;
                pega('O').animate({ rotate: ['20deg', '0deg'], translate: ['22px -14px', '0 0'], scale: ['.88 1.1', '1 1'] }, { duration: 1100, easing: MOLE });
            });
        };
        cena.brincadeiras = { onda, girar, domino, soneca };
        cena.depois(3200, () => cena.brincar(5000, 8500, Object.values(cena.brincadeiras)));

        // Mouse: as letras fogem do cursor e voltam como mola.
        const soltas = [...NOME, ...GAMES].map((id) => {
            const miuda = id[0] === 'g', [x, y] = id === 'O' ? centroO : [D[id].c[0], D[id].c[1] - (miuda ? 42 : 90)];
            return { g: pega(id).firstElementChild, x, y, raio: miuda ? 80 : 130, dx: 0, dy: 0, vx: 0, vy: 0 };
        });
        let m = null;
        cena.mouse((ev) => { m = ev; });
        cena.quadro(() => {
            let mexeu = false;
            for (const s of soltas) {
                let ax = 0, ay = 0;
                if (m) {
                    const x = s.x - m.x, y = s.y - m.y, longe = Math.hypot(x, y) || 1;
                    if (longe < s.raio) { const f = (1 - longe / s.raio) * 20; ax = x / longe * f; ay = y / longe * f - 4; }
                }
                s.vx = (s.vx + (ax - s.dx) * 0.14) * 0.78; s.vy = (s.vy + (ay - s.dy) * 0.14) * 0.78;
                if (Math.abs(s.vx) + Math.abs(s.vy) < 0.005) {
                    if (Math.abs(ax - s.dx) + Math.abs(ay - s.dy) < 0.02) {
                        if (s.dx !== ax || s.dy !== ay) {
                            s.dx = ax; s.dy = ay; s.vx = s.vy = 0;
                            s.g.style.transform = ax || ay ? `translate(${ax.toFixed(2)}px,${ay.toFixed(2)}px) rotate(${(ax * 0.35).toFixed(2)}deg)` : '';
                        }
                        continue;
                    }
                }
                s.dx += s.vx; s.dy += s.vy;
                s.g.style.transform = `translate(${s.dx.toFixed(2)}px,${s.dy.toFixed(2)}px) rotate(${(s.dx * 0.35).toFixed(2)}deg)`;
                mexeu = true;
            }
            return mexeu;
        });
    }

    /* ============================================================ 2. macarronada (js/logo-macarrao.js) */
    const macarrao = (el, img, cena) => window.LogoMacarrao(el, img, cena, parado)
        .catch((erro) => { console.warn('Logo macarronada indisponível:', erro.message); montar(el.parentElement, 'capa'); });

    /* ============================================================ 3. fliperama (190 x 88 pixels de verdade) */
    const BLOCOS = {
        E: ['11111', '11000', '11110', '11000', '11000', '11111'], N: ['11001', '11101', '11111', '11111', '11011', '11001'],
        Z: ['11111', '00011', '00110', '01100', '11000', '11111'], O: ['01110', '11011', '11011', '11011', '11011', '01110'],
    };
    const MIUDAS = {
        G: ['01111', '10000', '10011', '10001', '01111'], A: ['01110', '10001', '11111', '10001', '10001'], M: ['10001', '11011', '10101', '10001', '10001'],
        E: ['11111', '10000', '11110', '10000', '11111'], S: ['01111', '10000', '01110', '00001', '11110'],
    };
    const BONECO = [
        '...kk......kk...', '..kook....kook..', '..koookkkkoook..', '.kookooooookook.', '.kooooooooooook.', '.kkkkkkkkkkkkkk.', '.kkwwkwkkwwkwkk.', '.kkwwwwkkwwwwkk.',
        '.kokkkkppkkkkok.', '.kyyyyykkyyyyyk.', '.kkkkykkkkykkkk.', '..kkkkkkkkkkkk..', '...kooooooook...', '..kokoyyyyokok..', '...koyyyyyyok...'];
    const PES = { parado: ['...kookkkkook...', '...kkk....kkk...'], salto: ['..kook....kook..', '..kk........kk..'] };
    const TINTAS = { k: '#111111', o: '#ff9a0a', w: '#ffffff', p: '#ff8f9c', y: '#ffe48a' };
    const LINHAS = ['#fff06a', '#ffdc3a', '#ffc21e', '#ffa40e', '#ff8608', '#f96a06'];
    const PECAS = ['#39d5ff', '#ffe14d', '#b36bff', '#5fe05a', '#ff4d4d', '#ff9a0a', '#4d7dff'];

    const MIUDAS_PTS = [...'GAMES'].map((ch) => {
        const pts = [];
        MIUDAS[ch].forEach((linha, b) => { for (let a = 0; a < linha.length; a++) if (linha[a] === '1') pts.push(a * 3, b * 3, b); });
        return pts;
    });
    const spritesHeroi = (() => {
        const fazer = (pes, piscando) => {
            const cv = document.createElement('canvas');
            cv.width = 16; cv.height = 17;
            const g = cv.getContext('2d');
            const linhas = [...BONECO, ...pes];
            for (let b = 0; b < linhas.length; b++) {
                const linha = linhas[b];
                for (let a = 0; a < linha.length; a++) {
                    const v = linha[a];
                    if (v !== '.') { g.fillStyle = TINTAS[piscando && v === 'w' ? 'o' : v]; g.fillRect(a, b, 1, 1); }
                }
            }
            return cv;
        };
        return { p0: fazer(PES.parado, false), p1: fazer(PES.parado, true), s0: fazer(PES.salto, false), s1: fazer(PES.salto, true) };
    })();

    function fliperama(el, img, cena) {
        const w = 190, h = 88, BX = 7, BY = 6, X0 = 20, Y0 = 26, VAO = 38;
        el.innerHTML = `<canvas class="logo-pixel" width="${w}" height="${h}" aria-hidden="true"></canvas>`;
        const c = el.firstElementChild.getContext('2d');
        const ret = (g, x, y, a, b, cor) => { g.fillStyle = cor; g.fillRect(Math.round(x), Math.round(y), a, b); };

        // Cada letra é cortada em peças de até 4 blocos vizinhos, como no Tetris; as de baixo caem primeiro.
        const letras = [...'ENZO'].map((ch, n) => ({ ch, x: X0 + n * VAO, y: 0, vy: 0 }));
        const pecas = letras.flatMap(({ ch }, n) => {
            const livre = new Set(), lista = [];
            BLOCOS[ch].forEach((linha, y) => [...linha].forEach((v, x) => { if (v === '1') livre.add(`${x},${y}`); }));
            while (livre.size) {
                const grupo = [[...livre].reduce((a, b) => (b.split(',')[1] > a.split(',')[1] ? b : a))];
                livre.delete(grupo[0]);
                for (let i = 0; i < grupo.length; i++) {
                    const [x, y] = grupo[i].split(',').map(Number);
                    for (const v of [`${x + 1},${y}`, `${x},${y - 1}`, `${x - 1},${y}`]) if (grupo.length < 4 && livre.delete(v)) grupo.push(v);
                }
                lista.push({ n, cel: grupo.map((g) => g.split(',').map(Number)), cor: PECAS[(n * 2 + lista.length) % PECAS.length], cai: n * 130 + lista.length * 190, brilho: 0 });
            }
            return lista;
        });
        const MONTADO = Math.max(...pecas.map((p) => p.cai)) + 420;
        const t0 = performance.now(), heroi = { x: -24, y: 60, pulo: null, dir: 1, onde: -1 };
        const moedas = [], faiscas = [];
        let clarao = 0, ondaEm = -9999, mouseEm = -1, plano = [], pronto = false;
        let cacheLetras = null, dormeTimer = 0;
        const acordarFliperama = () => { clearTimeout(dormeTimer); dormeTimer = 0; cena.acordar(); };
        cena.aoEncerrar(() => clearTimeout(dormeTimer));

        const faiscar = (x, y, cor, n) => { for (let i = 0; i < n; i++) faiscas.push({ x, y, vx: sorteio(-1.1, 1.1), vy: sorteio(-1.8, -0.3), cor, vida: sorteio(14, 28) }); };
        const centroDe = (n) => X0 + n * VAO + 9.5;
        const topoDe = (n) => Y0 - 17 + letras[n].y;
        const saltar = (n, t, altura = 13) => {
            heroi.dir = centroDe(n) >= heroi.x ? 1 : -1;
            heroi.pulo = { x: heroi.x, y: heroi.y, t, altura, n };
            acordarFliperama();
        };
        const pousar = (n) => {
            heroi.onde = n;
            letras[n].vy = 1.5;
            moedas.push({ x: centroDe(n) + 8, y: Y0 - 10, vy: -1.5, vida: 34 });
            faiscar(centroDe(n) + 8, Y0, '#fff5d1', 5);
        };
        /** Meia-volta de seno entre `de` e `de + dura`: 0, sobe a 1 e volta a 0. */
        const arco = (t, de, dura) => Math.sin(limitar((t - de) / dura, 0, 1) * Math.PI);

        function pintarLetrasEm(g, t, dt) {
            const cubos = [], miudos = [];
            for (const p of pecas) {
                if (dt < p.cai) continue;
                const k = limitar((dt - p.cai) / 330, 0, 1), l = letras[p.n];
                if (k === 1 && !p.brilho) { p.brilho = t + 90; if (!parado) l.vy += 0.8; }
                const dy = -(1 - k * k) * 100 + l.y - 6 * arco(t, ondaEm + p.n * 90, 380) - (mouseEm === p.n ? 2 : 0);
                for (const [x, y] of p.cel) cubos.push({ x: l.x + x * BX, y: Math.round(Y0 + y * BY + dy), cor: !parado && t < p.brilho ? '#fff' : dt > MONTADO ? LINHAS[y] : p.cor, linha: y });
            }
            for (let i = 0; i < 5; i++) {
                const tempo = dt - MONTADO - 150 - i * 80;
                if (tempo < 0) continue;
                const y = Math.round(69 - 10 * Math.exp(-tempo / 120) * Math.cos(tempo / 60) - 3 * arco(t, ondaEm + 250 + i * 60, 320));
                const pts = MIUDAS_PTS[i], x0 = 52 + i * 18;
                for (let j = 0; j < pts.length; j += 3) {
                    miudos.push({ x: x0 + pts[j], y: y + pts[j + 1], cor: tempo < 70 ? '#39d5ff' : pts[j + 2] > 2 ? '#ffe08a' : '#fff8df' });
                }
            }
            for (const q of cubos) ret(g, q.x - 2, q.y - 2, BX + 4, BY + 8, '#111');
            for (const q of cubos) ret(g, q.x, q.y + BY, BX, 4, '#8a2600');
            const luz = (t - clarao) / 4 - 20;
            for (const q of cubos) {
                ret(g, q.x, q.y, BX, BY, q.cor);
                ret(g, q.x, q.y, BX, 1, 'rgba(255,255,255,.6)'); ret(g, q.x, q.y, 1, BY, 'rgba(255,255,255,.35)');
                ret(g, q.x, q.y + BY - 1, BX, 1, 'rgba(120,30,0,.35)'); ret(g, q.x + BX - 1, q.y, 1, BY, 'rgba(120,30,0,.35)');
                if (clarao && Math.abs(q.x - luz - q.linha * 3) < 6) ret(g, q.x, q.y, BX, BY, 'rgba(255,255,255,.75)');
            }
            for (const q of miudos) ret(g, q.x - 1, q.y - 1, 5, 7, '#111');
            for (const q of miudos) ret(g, q.x, q.y + 3, 3, 2, '#8a2600');
            for (const q of miudos) ret(g, q.x, q.y, 3, 3, q.cor);
        }
        function pintarBoneco(t) {
            const p = heroi.pulo;
            if (p) {
                const k = limitar((t - p.t) / 400, 0, 1);
                heroi.x = p.x + (centroDe(p.n) - p.x) * k;
                heroi.y = p.y + (topoDe(p.n) - p.y) * k - Math.sin(k * Math.PI) * p.altura;
                if (k === 1) { heroi.pulo = null; pousar(p.n); }
            } else if (heroi.onde >= 0) heroi.y = topoDe(heroi.onde) + (t % 1100 < 550 ? 0 : 1);
            else return;
            const x = Math.round(heroi.x), y = Math.max(0, Math.round(heroi.y)), piscando = t % 3100 < 130;
            const sp = heroi.pulo ? (piscando ? spritesHeroi.s1 : spritesHeroi.s0) : (piscando ? spritesHeroi.p1 : spritesHeroi.p0);
            if (heroi.dir > 0) c.drawImage(sp, x, y);
            else { c.save(); c.translate(x + 16, y); c.scale(-1, 1); c.drawImage(sp, 0, 0); c.restore(); }
        }
        function pintarMoedas() {
            for (let i = moedas.length - 1; i >= 0; i--) {
                const q = moedas[i], larg = [5, 3, 1, 3][Math.floor(q.vida / 3) % 4];
                q.y += q.vy; q.vy += 0.09;
                const x = Math.round(q.x - larg / 2), y = Math.max(1, Math.round(q.y - 8));
                ret(c, x - 1, y, larg + 2, 6, '#111'); ret(c, x, y - 1, larg, 8, '#111'); ret(c, x, y, larg, 6, '#ffd23f');
                if (larg > 3) ret(c, x + 1, y + 1, 1, 4, '#fff8c0');
                if (--q.vida < 0) { faiscar(q.x, q.y - 6, '#ffe14d', 4); moedas.splice(i, 1); }
            }
            for (let i = faiscas.length - 1; i >= 0; i--) {
                const f = faiscas[i];
                f.x += f.vx; f.y += f.vy; f.vy += 0.09;
                ret(c, f.x, f.y, 1, 1, f.cor);
                if (--f.vida < 0) faiscas.splice(i, 1);
            }
        }
        function letrasQuietas(t, dt) {
            if (!pronto || dt < MONTADO + 900 || mouseEm >= 0) return false;
            if ((clarao && t - clarao < 950) || t - ondaEm < 900) return false;
            for (const l of letras) if (Math.abs(l.y) > 0.05 || Math.abs(l.vy) > 0.05) return false;
            return true;
        }
        function pintar(t, dt, quietas) {
            c.clearRect(0, 0, w, h);
            if (quietas) {
                for (const l of letras) l.y = l.vy = 0;
                if (!cacheLetras) {
                    cacheLetras = document.createElement('canvas');
                    cacheLetras.width = w; cacheLetras.height = h;
                    pintarLetrasEm(cacheLetras.getContext('2d'), t, dt);
                }
                c.drawImage(cacheLetras, 0, 0);
            } else {
                for (const l of letras) { l.vy = (l.vy - l.y * 0.22) * 0.8; l.y += l.vy; }
                pintarLetrasEm(c, t, dt);
            }
            pintarBoneco(t); pintarMoedas();
        }
        if (parado) { heroi.onde = 3; heroi.x = centroDe(3); pintar(200, 1e6, false); return; }

        let ultimo = 0;
        cena.quadro((t) => {
            if (t - ultimo < 15) return true;
            ultimo = t;
            const dt = t - t0;
            if (!pronto && dt > MONTADO) {
                pronto = true; clarao = t;
                faiscar(95, 40, '#fff', 14);
                plano = [0, 1, 2, 3].map((n) => ({ n, t: t + 850 + n * 520 }));
            }
            if (plano.length && t >= plano[0].t && !heroi.pulo) saltar(plano.shift().n, t);
            const quietas = letrasQuietas(t, dt);
            pintar(t, dt, quietas);
            // Tudo parado: dorme o laço e acorda só na próxima batida de respiro ou piscada do Enzo.
            if (quietas && !heroi.pulo && !plano.length && !moedas.length && !faiscas.length && heroi.onde >= 0) {
                const modB = t % 1100, modP = t % 3100;
                const proxB = modB < 550 ? 550 - modB : 1100 - modB;
                const proxP = modP < 130 ? 130 - modP : 3100 - modP;
                clearTimeout(dormeTimer);
                dormeTimer = setTimeout(acordarFliperama, Math.max(16, Math.min(proxB, proxP)));
                return false;
            }
            return true;
        });
        // Mouse: a letra sob o cursor levanta e o Enzo pula até ela.
        cena.mouse((m) => {
            const n = m.y > 90 && m.y < 270 ? Math.floor((m.x / 4 - X0) / VAO) : -1;
            if (n !== mouseEm && n >= 0 && n < 4 && heroi.onde >= 0 && heroi.onde !== n && !heroi.pulo && !plano.length) saltar(n, performance.now(), 16);
            if (n !== mouseEm) { mouseEm = n; acordarFliperama(); }
        });
        // Em repouso: passeio pelas letras pegando moeda e onda com brilho.
        const passeio = () => {
            const t = performance.now(), ida = heroi.onde >= 2 ? [3, 2, 1, 0] : [0, 1, 2, 3];
            plano = ida.slice(ida.indexOf(heroi.onde) + 1).map((n, i) => ({ n, t: t + i * 480 }));
            acordarFliperama();
        };
        const onda = () => { ondaEm = clarao = performance.now(); acordarFliperama(); };
        cena.brincadeiras = { passeio, onda };
        cena.depois(7000, () => cena.brincar(4500, 7500, [passeio, onda]));
    }

    /* ------------------------------------------------------------ montagem */
    const VERSOES = { capa, macarrao, fliperama };
    const montados = new WeakMap();
    const sortear = () => Object.keys(VERSOES)[Math.floor(Math.random() * 3)];
    function montar(el, versao = sortear()) {
        const antes = montados.get(el), foto = el.querySelector('img'), img = antes?.img || foto.currentSrc || foto.src;
        antes?.cena.encerrar();
        el.querySelector('img, .logo-palco').remove();
        const palco = document.createElement('span');
        palco.className = 'logo-palco';
        el.append(palco);
        const cena = criarCena(palco);
        montados.set(el, { img, cena });
        el.dataset.logo = versao;
        el.logoClique = null;
        VERSOES[versao](palco, img, cena);
        return cena;
    }
    /** Guarda as versões já clicadas neste navegador; com as três, libera a conquista. */
    const CHAVE = 'enzo-logos-clicados';
    const clicados = new Set();
    try { (JSON.parse(localStorage.getItem(CHAVE)) || []).forEach((v) => clicados.add(v)); } catch { /* sem armazenamento */ }
    async function contarClique(versao) {
        clicados.add(versao);
        try { localStorage.setItem(CHAVE, JSON.stringify([...clicados])); } catch { /* vale só nesta visita */ }
        const conta = window.EnzoConta;
        if (!conta || !Object.keys(VERSOES).every((v) => clicados.has(v))) return;
        await conta.pronto?.catch(() => {});
        if (await conta.conquista('tres-logos')) conta.anunciarConquista('tres-logos');
    }
    for (const el of document.querySelectorAll('[data-logo]')) {
        montar(el);
        if (el.closest('a')) continue;   // dentro de um link, o clique navega
        // O clique sorteia o próximo logo. A macarronada come tudo antes; se sair ela de novo, serve outro prato.
        const proximo = () => {
            const versao = sortear();
            if (versao === 'macarrao' && el.dataset.logo === 'macarrao' && el.logoClique) return false;
            montar(el, versao);
            return true;
        };
        el.addEventListener('click', () => {
            contarClique(el.dataset.logo);
            if (el.logoClique) el.logoClique(proximo);
            else proximo();
        });
    }
    window.EnzoLogo = { montar };
})();
