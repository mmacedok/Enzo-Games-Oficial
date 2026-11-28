/**
 * Personagens em vetor (SVG), redesenhados a partir das fichas canônicas
 * (assets/Personagens/*Ficha.png). As coordenadas são as da própria ficha,
 * para dar para sobrepor o desenho à ficha e conferir.
 *
 * Funciona no navegador (window.Personagens) e no Node (module.exports).
 */
(function (raiz) {
    'use strict';

    const TRACO = '#120806';

    const COR = {
        laranja: '#f4951f',
        laranjaSombra: '#dc7a1c',
        laranjaLuz: '#ffad3d',
        listra: '#2a0c02',
        creme: '#fde88d',
        cremeSombra: '#f2c95e',
        nariz: '#e8998c',
        branco: '#ffffff',
        relogio: '#1d1d22',
        tela: '#2c2c33',
        tatuagem: '#3b1a06',
    };

    // Pseudoaleatório determinístico (mesmo desenho sempre).
    function sorteador(semente) {
        let s = semente >>> 0;
        return () => {
            s = (s + 0x6d2b79f5) >>> 0;
            let t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    const f = (n) => Math.round(n * 10) / 10;

    /** Traço afilado (listra de pelo): base larga em (x,y), ponta em (x2,y2). */
    function listra(x, y, x2, y2, larg, cor = COR.listra) {
        const dx = x2 - x, dy = y2 - y;
        const L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L * larg / 2, ny = dx / L * larg / 2;
        const mx = x + dx * 0.45, my = y + dy * 0.45;
        return `<path d="M${f(x + nx)},${f(y + ny)} Q${f(mx + nx * 0.9)},${f(my + ny * 0.9)} ${f(x2)},${f(y2)} Q${f(mx - nx * 0.9)},${f(my - ny * 0.9)} ${f(x - nx)},${f(y - ny)} Z" fill="${cor}"/>`;
    }

    /** Espelha uma lista de pontos em torno de x = cx. */
    const espelhar = (cx) => (x) => 2 * cx - x;

    // ------------------------------------------------------------------
    // ENZO GAMES — vista de frente. Centro da cabeça em x = 853.
    // ------------------------------------------------------------------
    const CX = 853;

    function enzoCabeca() {
        const m = espelhar(CX);
        let s = '';

        // Silhueta da cabeça com as orelhas (contorno grosso por baixo).
        const cabeca = `M${CX},352
            C838,334 812,316 782,317 C752,318 738,344 741,384
            C708,408 686,452 686,508 C686,560 700,596 724,622
            L${m(724)},622
            C${m(700)},596 ${m(686)},560 ${m(686)},508 C${m(686)},452 ${m(708)},408 ${m(741)},384
            C${m(738)},344 ${m(752)},318 ${m(782)},317 C${m(812)},316 ${m(838)},334 ${CX},352 Z`;
        s += `<path d="${cabeca}" fill="${COR.laranja}" stroke="${TRACO}" stroke-width="7" stroke-linejoin="round"/>`;

        // Sombra das bordas (cel shading), recortada na cabeça.
        s += `<clipPath id="enzoClipCabeca"><path d="${cabeca}"/></clipPath>`;
        s += `<g clip-path="url(#enzoClipCabeca)">`;
        s += `<path d="M686,470 C700,420 730,395 760,392 C725,420 708,470 712,540 C716,580 740,610 760,630 L690,640 Z" fill="${COR.laranjaSombra}" opacity="0.85"/>`;
        s += `<path d="M${m(686)},470 C${m(700)},420 ${m(730)},395 ${m(760)},392 C${m(725)},420 ${m(708)},470 ${m(712)},540 C${m(716)},580 ${m(740)},610 ${m(760)},630 L${m(690)},640 Z" fill="${COR.laranjaSombra}" opacity="0.85"/>`;
        s += `</g>`;

        // Orelhas: listras escuras que descem da borda.
        const orelha = [
            [750, 334, 766, 380, 15], [764, 324, 782, 374, 15], [782, 320, 796, 366, 13],
            [800, 324, 810, 360, 11], [817, 333, 822, 356, 8], [744, 356, 756, 392, 10],
        ];
        for (const [x, y, x2, y2, l] of orelha) {
            s += listra(x, y, x2, y2, l);
            s += listra(m(x), y, m(x2), y2, l);
        }

        // Listras laterais da cabeça.
        // (pinceladas curtas e curvas encostadas no contorno, como na ficha)
        const lados = [
            [696, 436, 716, 452, 8], [690, 458, 714, 470, 8], [688, 520, 710, 516, 7],
            [692, 544, 714, 536, 7], [698, 566, 718, 552, 7], [708, 414, 726, 432, 7],
            [702, 490, 716, 494, 6],
        ];
        for (const [x, y, x2, y2, l] of lados) {
            s += listra(x, y, x2, y2, l);
            s += listra(m(x), y, m(x2), y2, l);
        }

        // Focinho creme (bochechas + faixa abaixo dos olhos).
        const focinho = `M757,470 C730,461 711,474 711,494 C711,513 724,524 739,522
            C754,558 794,586 ${CX},586 C${m(794)},586 ${m(754)},558 ${m(739)},522
            C${m(724)},524 ${m(711)},513 ${m(711)},494 C${m(711)},474 ${m(730)},461 ${m(757)},470 Z`;
        s += `<path d="${focinho}" fill="${COR.creme}" stroke="${TRACO}" stroke-width="6" stroke-linejoin="round"/>`;
        // sombra suave na parte de baixo do focinho
        s += `<path d="M752,540 C780,574 820,582 ${CX},582 C${m(820)},582 ${m(780)},574 ${m(752)},540 C${m(790)},566 ${m(820)},570 ${CX},570 C820,570 790,566 752,540 Z" fill="${COR.cremeSombra}"/>`;

        // Pintinhas da bochecha e o cantinho da boca.
        for (const [x, y] of [[726, 486], [739, 481], [741, 497]]) {
            s += `<circle cx="${x}" cy="${y}" r="3.6" fill="${TRACO}"/><circle cx="${m(x)}" cy="${y}" r="3.6" fill="${TRACO}"/>`;
        }
        s += `<path d="M742,500 C734,504 734,514 742,515" fill="none" stroke="${TRACO}" stroke-width="4.5" stroke-linecap="round"/>`;
        s += `<path d="M${m(742)},500 C${m(734)},504 ${m(734)},514 ${m(742)},515" fill="none" stroke="${TRACO}" stroke-width="4.5" stroke-linecap="round"/>`;

        // Olhos: duas cúpulas coladas. Parte de cima = pálpebra laranja, de baixo = branco.
        const olhos = `M753,500 L753,442 C753,404 778,386 806,386 C832,386 849,398 ${CX},410
            C${m(849)},398 ${m(832)},386 ${m(806)},386 C${m(778)},386 ${m(753)},404 ${m(753)},442 L${m(753)},500
            C${m(754)},528 ${m(784)},548 ${m(816)},548 C${m(836)},548 ${m(846)},545 ${CX},540
            C846,545 836,548 816,548 C784,548 754,528 753,500 Z`;
        s += `<clipPath id="enzoClipOlhos"><path d="${olhos}"/></clipPath>`;
        s += `<path d="${olhos}" fill="${COR.branco}"/>`;
        s += `<g clip-path="url(#enzoClipOlhos)">`;
        // pálpebras (com leve sombra embaixo)
        s += `<rect x="740" y="370" width="230" height="131" fill="${COR.laranja}"/>`;
        s += `<path d="M750,470 C790,488 916,488 956,470 L956,501 L750,501 Z" fill="${COR.laranjaSombra}" opacity="0.55"/>`;
        s += `<path d="M770,420 C772,400 790,392 806,392" fill="none" stroke="${COR.laranjaLuz}" stroke-width="7" stroke-linecap="round" opacity="0.8"/>`;
        s += `<path d="M${m(770)},420 C${m(772)},400 ${m(790)},392 ${m(806)},392" fill="none" stroke="${COR.laranjaLuz}" stroke-width="7" stroke-linecap="round" opacity="0.8"/>`;
        // pupilas: meia-lua pendurada na pálpebra
        s += `<g id="enzoPupilas"><path d="M801,500 A14,13 0 0 0 829,500 Z" fill="${TRACO}"/>`;
        s += `<path d="M${m(829)},500 A14,13 0 0 0 ${m(801)},500 Z" fill="${TRACO}"/></g>`;
        // pálpebra que desce para piscar (a animação muda a altura)
        s += `<rect id="enzoPiscar" x="740" y="499" width="230" height="0" fill="${COR.laranja}"/>`;
        s += `</g>`;
        s += `<path d="${olhos}" fill="none" stroke="${TRACO}" stroke-width="6.5" stroke-linejoin="round"/>`;
        // linha da pálpebra e linha central
        s += `<path d="M753,501 C800,498 906,498 ${m(753)},501" fill="none" stroke="${TRACO}" stroke-width="6.5" stroke-linecap="round"/>`;
        s += `<path d="M${CX},408 L${CX},530" stroke="${TRACO}" stroke-width="5.5"/>`;

        // Nariz.
        s += `<ellipse cx="${CX}" cy="536" rx="22" ry="12" fill="${COR.nariz}" stroke="${TRACO}" stroke-width="5"/>`;
        s += `<ellipse cx="${CX - 6}" cy="532" rx="8" ry="3.5" fill="#fff" opacity="0.45"/>`;

        s += enzoBarba();

        // Bigodes (fios).
        // (fios afilados: grossos na base, finos na ponta)
        const fios = [[744, 392, 700, 374, 672, 370], [742, 400, 704, 390, 666, 393], [744, 408, 706, 410, 674, 420]];
        for (const [x, y, cx, cy, x2, y2] of fios) {
            for (const g of [(v) => v, m]) {
                const [a, b, c] = [g(x), g(cx), g(x2)];
                s += `<path d="M${a},${y - 3.8} Q${b},${cy - 2.8} ${c},${y2 - 1.4} Q${c + (c > a ? 2.5 : -2.5)},${y2} ${c},${y2 + 1.4} Q${b},${cy + 2.8} ${a},${y + 3.8} Z" fill="${TRACO}"/>`;
            }
        }
        return s;
    }

    /** Barba e bigode pretos, com borda de fios. */
    function enzoBarba() {
        const m = espelhar(CX);
        const rnd = sorteador(7);
        let s = '';
        const barba = `M712,556 C724,600 764,636 808,652 C834,660 872,660 898,652
            C${m(764)},636 ${m(724)},600 ${m(712)},556
            C${m(740)},592 ${m(778)},602 ${m(806)},598 C${m(828)},594 ${m(842)},596 ${CX},588
            C842,596 828,594 806,598 C778,602 740,592 712,556 Z`;
        s += `<clipPath id="enzoClipBarba"><path d="${barba}"/></clipPath>`;
        s += `<path d="${barba}" fill="${TRACO}"/>`;
        // Borda de cima: muitos fios finos subindo (bochecha → bigode → bochecha).
        const topo = (u) => 556 + 44 * Math.sin(Math.PI * u) - 12 * Math.exp(-Math.pow((u - 0.5) / 0.07, 2));
        for (let i = 0; i < 150; i++) {
            const u = rnd();
            const x = 712 + (m(712) - 712) * u, y = topo(u) + 5;
            const lado = x < CX ? -1 : 1;
            const ang = -Math.PI / 2 + lado * (0.15 + rnd() * 0.5) * (Math.abs(u - 0.5) > 0.08 ? 1 : 0.3);
            const L = 8 + rnd() * (Math.abs(u - 0.5) < 0.12 ? 10 : 18);
            s += listra(x, y, x + Math.cos(ang) * L, y + Math.sin(ang) * L, 2.2 + rnd() * 2.4, TRACO);
        }
        // Borda de baixo: fios descendo (a barba se mistura ao peito).
        for (let i = 0; i < 70; i++) {
            const u = 0.12 + rnd() * 0.76;
            const x = 712 + (m(712) - 712) * u;
            const y = 556 + 102 * Math.pow(Math.sin(Math.PI * u), 0.55) - 8;
            const ang = Math.PI / 2 + (x - CX) / 260 + (rnd() - 0.5) * 0.5;
            const L = 6 + rnd() * 10;
            s += listra(x, y, x + Math.cos(ang) * L, y + Math.sin(ang) * L, 2 + rnd() * 2.5, TRACO);
        }
        // Brilho de fios dentro da barba (recortado nela).
        s += `<g clip-path="url(#enzoClipBarba)">`;
        for (let i = 0; i < 70; i++) {
            const x = 730 + rnd() * 246, y = 596 + rnd() * 58;
            s += `<path d="M${f(x)},${f(y)} q${f((rnd() - 0.5) * 4)},4 ${f((x - CX) / 40 + (rnd() - 0.5) * 3)},${f(7 + rnd() * 7)}" fill="none" stroke="#6b5646" stroke-width="1.3" stroke-linecap="round" opacity="0.65"/>`;
        }
        s += `</g>`;
        return s;
    }

    /** Tronco em forma de pera (até a cintura; a mesa cobre o resto). */
    function enzoTronco() {
        const m = espelhar(CX);
        let s = '';
        const tronco = `M738,604 C704,628 676,650 664,700 C652,752 640,820 646,880 C652,950 700,1000 770,1016
            L${m(770)},1016 C${m(700)},1000 ${m(652)},950 ${m(646)},880 C${m(640)},820 ${m(652)},752 ${m(664)},700
            C${m(676)},650 ${m(704)},628 ${m(738)},604 Z`;
        s += `<path d="${tronco}" fill="${COR.laranja}" stroke="${TRACO}" stroke-width="9" stroke-linejoin="round"/>`;
        s += `<clipPath id="enzoClipTronco"><path d="${tronco}"/></clipPath><g clip-path="url(#enzoClipTronco)">`;
        // sombra das laterais, da barriga e embaixo da barba
        s += `<path d="M640,660 C700,720 704,860 720,1030 L620,1030 Z" fill="${COR.laranjaSombra}"/>`;
        s += `<path d="M${m(640)},660 C${m(700)},720 ${m(704)},860 ${m(720)},1030 L${m(620)},1030 Z" fill="${COR.laranjaSombra}"/>`;
        s += `<path d="M720,630 C790,684 916,684 ${m(720)},630 L${m(720)},600 L720,600 Z" fill="${COR.laranjaSombra}" opacity="0.85"/>`;
        s += `<path d="M680,930 C760,990 946,990 ${m(680)},930 L${m(680)},1030 L680,1030 Z" fill="${COR.laranjaSombra}" opacity="0.7"/>`;
        s += `</g>`;
        // peito e barriga (linhas finas da ficha)
        s += `<path d="M822,700 C826,716 832,728 842,734" fill="none" stroke="${TRACO}" stroke-width="3.5" stroke-linecap="round" opacity="0.8"/>`;
        s += `<path d="M772,762 C812,752 892,752 936,764" fill="none" stroke="${TRACO}" stroke-width="3.5" stroke-linecap="round" opacity="0.75"/>`;
        s += `<path d="M${CX - 8},912 C${CX - 2},920 ${CX + 8},918 ${CX + 10},910" fill="none" stroke="${TRACO}" stroke-width="3.5" stroke-linecap="round"/>`;
        // listras nas laterais do corpo
        const listras = [[662, 720, 690, 730, 9], [656, 760, 686, 764, 9], [652, 800, 684, 798, 8], [652, 840, 682, 832, 8], [656, 880, 684, 870, 7]];
        for (const [x, y, x2, y2, l] of listras) {
            s += listra(x, y, x2, y2, l);
            s += listra(m(x), y, m(x2), y2, l);
        }
        return s;
    }

    /** Tatuagem maori (faixas) num retângulo local; recortada depois no contorno do braço. */
    function tatuagemMaori(x0, y0, x1, y1) {
        let s = '';
        const c = COR.tatuagem;
        const larg = x1 - x0;
        let y = y0;
        let k = 0;
        while (y < y1) {
            s += `<rect x="${f(x0)}" y="${f(y)}" width="${f(larg)}" height="3" fill="${c}"/>`;
            if (k % 3 === 0) {
                for (let x = x0; x < x1; x += 14) s += `<path d="M${f(x)},${f(y + 4)} l7,11 l7,-11 Z" fill="${c}"/>`;
                y += 18;
            } else if (k % 3 === 1) {
                for (let x = x0 + 14; x < x1; x += 30) {
                    s += `<path d="M${f(x)},${f(y + 16)} a9,9 0 1 1 9,9 a5,5 0 1 1 -5,-5" fill="none" stroke="${c}" stroke-width="2.6"/>`;
                }
                y += 32;
            } else {
                for (let i = 0; i < 3; i++) s += `<rect x="${f(x0)}" y="${f(y + 5 + i * 5)}" width="${f(larg)}" height="1.6" fill="${c}"/>`;
                y += 22;
            }
            k++;
        }
        return s;
    }

    // Braço: ombro → cotovelo → pulso, com cinemática inversa (dois ossos).
    const BRACO = 165, ANTEBRACO = 150;
    const MEIA = { ombro: 54, cotovelo: 45, pulso: 37 };

    /** Cotovelo para um pulso-alvo. dobra = +1 ou -1 escolhe o lado em que o cotovelo dobra. */
    function ik(S, W, dobra) {
        let dx = W[0] - S[0], dy = W[1] - S[1];
        let d = Math.hypot(dx, dy);
        const max = BRACO + ANTEBRACO - 1;
        if (d > max) { dx *= max / d; dy *= max / d; d = max; }
        const a = Math.atan2(dy, dx);
        const cos = (BRACO * BRACO + d * d - ANTEBRACO * ANTEBRACO) / (2 * BRACO * d);
        const b = Math.acos(Math.max(-1, Math.min(1, cos)));
        const E = [S[0] + Math.cos(a + dobra * b) * BRACO, S[1] + Math.sin(a + dobra * b) * BRACO];
        const Wf = [S[0] + dx, S[1] + dy];
        return { E, W: Wf };
    }

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const norm = (v) => { const L = Math.hypot(v[0], v[1]) || 1; return [v[0] / L, v[1] / L]; };
    const perp = (v) => [-v[1], v[0]];
    const P = (p) => `${f(p[0])},${f(p[1])}`;

    /** Contorno liso do braço (ombro arredondado, cotovelo, pulso). */
    function contornoBraco(S, E, W) {
        const u1 = norm(sub(E, S)), u2 = norm(sub(W, E));
        const n1 = perp(u1), n2 = perp(u2);
        const nE = norm([n1[0] + n2[0], n1[1] + n2[1]]);
        const off = (p, n, r) => [p[0] + n[0] * r, p[1] + n[1] * r];
        const A = off(S, n1, MEIA.ombro), B = off(E, nE, MEIA.cotovelo), C = off(W, n2, MEIA.pulso);
        const C2 = off(W, n2, -MEIA.pulso), B2 = off(E, nE, -MEIA.cotovelo), A2 = off(S, n1, -MEIA.ombro);
        // lados como curvas quadráticas suaves passando perto do cotovelo
        const topo = off(S, [-u1[0], -u1[1]], MEIA.ombro);
        return `M${P(A)} Q${P(B)} ${P(C)} L${P(C2)} Q${P(B2)} ${P(A2)} Q${P(off(A2, [-u1[0], -u1[1]], MEIA.ombro))} ${P(topo)} Q${P(off(A, [-u1[0], -u1[1]], MEIA.ombro))} ${P(A)} Z`;
    }

    /** Transforma um desenho local (eixo y ao longo do osso) para o osso P0→P1. */
    function noOsso(P0, P1) {
        const a = Math.atan2(P1[1] - P0[1], P1[0] - P0[0]) * 180 / Math.PI - 90;
        return `translate(${P(P0)}) rotate(${f(a)})`;
    }

    function garfoSVG() {
        // Em coordenadas da pata: o cabo passa pela mão, os dentes apontam para -y.
        const metal = 'url(#enzoMetal)';
        let s = '';
        s += `<path d="M-7,150 L-5,-110 L5,-110 L7,150 Q0,160 -7,150 Z" fill="${metal}" stroke="${TRACO}" stroke-width="4"/>`;
        s += `<path d="M-22,-108 L22,-108 C24,-130 20,-142 14,-148 L-14,-148 C-20,-142 -24,-130 -22,-108 Z" fill="${metal}" stroke="${TRACO}" stroke-width="4" stroke-linejoin="round"/>`;
        for (const x of [-15, -5, 5, 15]) s += `<path d="M${x - 3.2},-146 L${x - 2.4},-206 Q${x},-212 ${x + 2.4},-206 L${x + 3.2},-146 Z" fill="${metal}" stroke="${TRACO}" stroke-width="3.5" stroke-linejoin="round"/>`;
        return s;
    }

    /** Pata fechada segurando o garfo (em coordenadas locais: pulso em (0,0), dedos para +y). */
    function enzoPata(garfo) {
        let s = '';
        if (garfo) s += `<g transform="translate(4,44) rotate(180)">${garfoSVG()}</g>`;
        s += `<path d="M-40,-4 C-50,26 -46,64 -14,74 C10,80 38,72 48,48 C56,26 50,2 40,-8 Z" fill="${COR.laranja}" stroke="${TRACO}" stroke-width="8" stroke-linejoin="round"/>`;
        s += `<path d="M-42,40 C-30,64 12,76 44,54 C34,72 -8,80 -34,62 Z" fill="${COR.laranjaSombra}"/>`;
        s += `<path d="M-20,30 C-18,48 -16,58 -12,68 M6,32 C8,50 10,60 12,70 M28,28 C32,40 34,50 34,58" fill="none" stroke="${TRACO}" stroke-width="4.5" stroke-linecap="round"/>`;
        // polegar por cima do cabo
        s += `<path d="M-36,6 C-20,-4 4,0 14,14 C8,24 -18,24 -34,18 Z" fill="${COR.laranja}" stroke="${TRACO}" stroke-width="6" stroke-linejoin="round"/>`;
        return s;
    }

    /**
     * Braço completo. S = ombro, alvo = pulso desejado, dobra = lado do cotovelo,
     * giroPata = graus extras da pata em relação ao antebraço.
     */
    function enzoBraco({ id, S, alvo, dobra = 1, giroPata = 0, garfoAng = null, tatuagem = false, relogio = false, garfo = false }) {
        const { E, W } = ik(S, alvo, dobra);
        const d = contornoBraco(S, E, W);
        let s = `<g class="braco" id="${id}">`;
        s += `<path d="${d}" fill="${COR.laranja}" stroke="${TRACO}" stroke-width="8" stroke-linejoin="round"/>`;
        s += `<clipPath id="${id}Clip"><path d="${d}"/></clipPath><g clip-path="url(#${id}Clip)">`;
        // sombra de um lado do braço (fica embaixo, luz vem de cima-esquerda)
        const lado = dobra;
        s += `<g transform="${noOsso(S, E)}"><rect x="${lado > 0 ? 22 : -60}" y="-60" width="40" height="${BRACO + 80}" fill="${COR.laranjaSombra}"/></g>`;
        s += `<g transform="${noOsso(E, W)}"><rect x="${lado > 0 ? 18 : -54}" y="-10" width="36" height="${ANTEBRACO + 40}" fill="${COR.laranjaSombra}"/></g>`;
        if (tatuagem) {
            s += `<g opacity="0.82"><g transform="${noOsso(S, E)}">${tatuagemMaori(-60, 26, 60, BRACO + 20)}</g>`;
            s += `<g transform="${noOsso(E, W)}">${tatuagemMaori(-50, 8, 50, ANTEBRACO - 30)}</g></g>`;
        }
        s += `</g>`;
        // pelos (listras) na lateral do braço
        s += `<g transform="${noOsso(S, E)}">${listra(-MEIA.ombro + 2, 60, -MEIA.ombro + 24, 68, 8)}${listra(-MEIA.ombro + 4, 100, -MEIA.ombro + 24, 106, 7)}</g>`;
        if (relogio) {
            s += `<g transform="${noOsso(E, W)} translate(0,${ANTEBRACO - 24})">`;
            s += `<rect x="-38" y="-12" width="76" height="24" rx="6" fill="${COR.relogio}" stroke="${TRACO}" stroke-width="4"/>`;
            s += `<rect x="-25" y="-26" width="50" height="52" rx="12" fill="${COR.relogio}" stroke="${TRACO}" stroke-width="4"/>`;
            s += `<rect x="-18" y="-19" width="36" height="38" rx="7" fill="${COR.tela}"/>`;
            // controle de videogame na tela (como na ficha)
            s += `<rect x="-12" y="-6" width="24" height="12" rx="6" fill="#8b8f99"/><path d="M-7,0 h6 M-4,-3 v6" stroke="${COR.tela}" stroke-width="2"/><circle cx="6" cy="-1" r="1.6" fill="${COR.tela}"/><circle cx="9" cy="2" r="1.6" fill="${COR.tela}"/>`;
            s += `<path d="M-16,-17 L-4,-17 L-16,-5 Z" fill="#fff" opacity="0.18"/>`;
            s += `</g>`;
        }
        // pata (orientada pelo antebraço + giro extra)
        const a = garfoAng === null ? Math.atan2(W[1] - E[1], W[0] - E[0]) * 180 / Math.PI - 90 + giroPata : 180 + garfoAng;
        s += `<g transform="translate(${P(W)}) rotate(${f(a)})">${enzoPata(garfo)}</g>`;
        s += `</g>`;
        return s;
    }

    function enzoDefs() {
        return `<defs><linearGradient id="enzoMetal" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stop-color="#8e97a3"/><stop offset="0.35" stop-color="#f4f7fb"/><stop offset="0.6" stop-color="#c3cad3"/><stop offset="1" stop-color="#6d7582"/>
        </linearGradient></defs>`;
    }

    const OMBRO_E = [700, 690], OMBRO_D = [2 * CX - 700, 690];

    /** Parte fixa do Enzo sentado: tronco, braço apoiado e cabeça. */
    function enzoFixo(pataD = [1040, 950]) {
        let s = enzoDefs();
        s += enzoTronco();
        s += enzoBraco({ id: 'enzoBracoD', S: OMBRO_D, alvo: pataD, dobra: 1 });
        s += `<g class="cabeca">${enzoCabeca()}</g>`;
        return s;
    }

    /**
     * Braço do garfo (tatuagem + relógio). pata = [x,y] do pulso;
     * garfoAng = direção dos dentes em graus (0 = para cima, 90 = direita, 180 = baixo).
     */
    function enzoBracoGarfo({ pata = [690, 800], garfoAng = 180 } = {}) {
        return enzoBraco({ id: 'enzoBracoE', S: OMBRO_E, alvo: pata, dobra: -1, garfoAng, tatuagem: true, relogio: true, garfo: true });
    }

    /** Ponto onde a almôndega fica espetada (coordenadas da ficha). */
    function enzoPontaGarfo({ pata = [690, 800], garfoAng = 180 } = {}) {
        const { W } = ik(OMBRO_E, pata, -1);
        const a = (180 + garfoAng) * Math.PI / 180;
        const lx = 4, ly = 44 + 176; // perto da ponta dos dentes
        return [W[0] + lx * Math.cos(a) - ly * Math.sin(a), W[1] + lx * Math.sin(a) + ly * Math.cos(a)];
    }

    function enzoSentado(pose = {}) {
        return `<g class="enzo">${enzoFixo(pose.pataD)}${enzoBracoGarfo(pose)}</g>`;
    }

    function enzoFrente() {
        return `<g class="enzo">${enzoCabeca()}</g>`;
    }

    // ------------------------------------------------------------------
    // DEGUSTADOR DA NOITE — de perfil, virado para a direita (figura em pé da ficha).
    // Coordenadas da ficha "Degustador da noite Ficha.png".
    // ------------------------------------------------------------------
    const DG = {
        pele: '#f1b394',
        peleSombra: '#d9906f',
        barba: '#6b3a1f',
        barbaLuz: '#8d5433',
        capuz: '#3b4557',
        capuzLuz: '#4d5a70',
        roupa: '#8e929b',
        roupaSombra: '#6c707b',
        roupaLuz: '#a9adb5',
        luva: '#3a4150',
        luvaLuz: '#525b6c',
        bota: '#2e333e',
        capa: '#384560',
        capaLuz: '#4f5e7c',
        capaSombra: '#262f44',
        cinto: '#b48749',
        cintoSombra: '#8a6434',
        fita: '#d2bd96',
        chapeu: '#6d7c47',
        chapeuSombra: '#525e35',
        chapeuLuz: '#8a9a5e',
        faixa: '#8e2d2b',
        oculosAro: '#7a2a28',
        lente: '#c3cfe0',
        orelhaDentro: '#a3876a',
        broto: '#6c9239',
        brotoSombra: '#4c6a27',
        arma: '#dd7a2c',
        armaSombra: '#a9541c',
        armaLuz: '#f39a4b',
    };

    const contorno = (w = 6) => `stroke="${TRACO}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

    /** Remendo de fita (retângulo torto com X). */
    function fita(x, y, w, h, giro) {
        return `<g transform="translate(${x},${y}) rotate(${giro})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="2" fill="${DG.fita}" stroke="${TRACO}" stroke-width="3"/>`
            + `<path d="M${-w / 2 + 4},${-h / 2 + 4} L${w / 2 - 4},${h / 2 - 4} M${w / 2 - 4},${-h / 2 + 4} L${-w / 2 + 4},${h / 2 - 4}" stroke="#a88f68" stroke-width="2"/></g>`;
    }

    /** Capa. vento: 0..1 (quanto a capa voa para trás); fase: tempo (ondulação). */
    function degCapa(vento, fase) {
        // borda de trás (esquerda) sobe com o vento; barra rasgada ondula
        const w = (i, amp) => Math.sin(fase * 5 + i * 0.9) * amp;
        const baseX = 300, baseY = 520;
        const bx = (k) => 176 - vento * 110 + k * 26 + w(k, 7 + vento * 6);
        const by = (k) => 1000 - vento * 150 + k * 4 + w(k + 2, 6 + vento * 8);
        const pts = [];
        for (let k = 0; k <= 5; k++) {
            pts.push([bx(k), by(k) + (k % 2 ? -26 : 0)]);
        }
        let d = `M${baseX},${baseY} C${f(250 - vento * 40)},${f(560 - vento * 20)} ${f(220 - vento * 90)},${f(650 - vento * 60)} ${f(205 - vento * 110 + w(9, 6))},${f(770 - vento * 110)}`;
        d += ` C${f(196 - vento * 115)},${f(860 - vento * 130)} ${f(186 - vento * 112)},${f(930 - vento * 140)} ${f(pts[0][0])},${f(pts[0][1])}`;
        for (let k = 1; k < pts.length; k++) d += ` L${f(pts[k][0])},${f(pts[k][1])}`;
        d += ` L${f(318 + w(7, 3))},${f(980 - vento * 40)} C316,860 322,700 336,590 Z`;
        let s = `<path d="${d}" fill="${DG.capa}" ${contorno(6)}/>`;
        // dobras
        s += `<path d="M300,560 C${f(270 - vento * 60)},${f(680 - vento * 60)} ${f(250 - vento * 90)},${f(820 - vento * 110)} ${f(bx(2))},${f(by(2) - 10)}" fill="none" stroke="${DG.capaSombra}" stroke-width="10" stroke-linecap="round" opacity="0.8"/>`;
        s += `<path d="M314,580 C${f(300 - vento * 40)},${f(700 - vento * 50)} ${f(290 - vento * 60)},${f(840 - vento * 90)} ${f(bx(4))},${f(by(4) - 20)}" fill="none" stroke="${DG.capaLuz}" stroke-width="8" stroke-linecap="round" opacity="0.7"/>`;
        return s;
    }

    function degCabeca() {
        let s = '';
        // capuz (atrás do rosto, desce até os ombros)
        s += `<path d="M296,426 C286,470 290,522 316,558 C340,586 384,594 424,582 C444,574 458,562 462,548 C432,542 410,522 402,486 C398,460 396,436 398,414 Z" fill="${DG.capuz}" ${contorno(6)}/>`;
        s += `<path d="M306,450 C304,490 312,530 334,556" fill="none" stroke="${DG.capuzLuz}" stroke-width="8" stroke-linecap="round"/>`;
        // rosto
        s += `<path d="M398,414 L478,406 C484,416 487,428 485,440 C489,450 492,458 500,468 C501,473 495,476 487,476 C489,482 486,488 479,491 C481,502 479,514 475,522 C470,537 462,549 452,553 C430,557 409,540 401,510 C397,482 395,450 398,414 Z" fill="${DG.pele}" ${contorno(5.5)}/>`;
        s += `<path d="M404,418 C404,440 408,460 418,470 C410,450 410,430 412,418 Z" fill="${DG.peleSombra}" opacity="0.7"/>`;
        // barba (costeleta → queixo) e bigode
        s += `<path d="M399,450 C402,492 414,528 436,546 C448,555 464,552 472,540 C479,527 479,512 477,496 C470,494 463,492 458,488 C466,480 476,478 486,479 C481,473 470,471 459,474 C448,477 437,478 428,470 C418,462 408,452 399,446 Z" fill="${DG.barba}" ${contorno(4.5)}/>`;
        s += `<path d="M412,480 l4,14 M424,498 l3,16 M438,510 l2,16 M452,520 l1,14 M430,486 l3,12" stroke="${DG.barbaLuz}" stroke-width="2.4" stroke-linecap="round"/>`;
        // boca (brava) sobre a barba
        s += `<path d="M466,496 C471,493 477,493 481,495" fill="none" stroke="#2a130a" stroke-width="3.5" stroke-linecap="round"/>`;
        // narina
        s += `<path d="M487,466 C491,470 496,470 498,467" fill="none" stroke="${TRACO}" stroke-width="3" stroke-linecap="round"/>`;
        // olho
        s += `<path d="M452,445 C458,437 470,436 478,442 C472,450 460,452 452,445 Z" fill="#fff" ${contorno(2.5)}/>`;
        s += `<circle cx="471" cy="443" r="4.6" fill="${TRACO}"/>`;
        // sobrancelha brava (desce em direção ao nariz)
        s += `<path d="M436,420 L488,428 L486,437 L438,430 Z" fill="${TRACO}"/>`;
        // óculos: lente retangular + haste até a orelha
        s += `<path d="M442,431 L398,428" stroke="${TRACO}" stroke-width="4.5" stroke-linecap="round"/>`;
        s += `<rect x="442" y="428" width="41" height="31" rx="4" fill="#dfe8f5" fill-opacity="0.22" stroke="${TRACO}" stroke-width="5"/>`;
        s += `<path d="M448,434 L458,434" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="0.8"/>`;
        s += degChapeu();
        return s;
    }

    function degChapeu() {
        let s = '';
        // orelhas de gato (atrás da cúpula)
        s += `<path d="M318,336 L332,280 C346,292 360,300 372,304 Z" fill="${DG.chapeu}" ${contorno(5)}/>`;
        s += `<path d="M328,326 L336,294 C344,300 352,305 360,308 Z" fill="${DG.orelhaDentro}"/>`;
        s += `<path d="M436,294 L464,278 C470,292 476,304 480,314 Z" fill="${DG.chapeu}" ${contorno(5)}/>`;
        s += `<path d="M446,298 L462,289 C466,297 469,303 471,309 Z" fill="${DG.orelhaDentro}"/>`;
        // broto (folha) no topo
        s += `<path d="M388,298 C376,282 362,266 350,248 C372,251 392,262 399,280 C401,268 405,259 412,252 C414,271 407,288 394,300 Z" fill="${DG.broto}" ${contorno(4.5)}/>`;
        s += `<path d="M358,256 C372,262 384,274 390,290" fill="none" stroke="${DG.brotoSombra}" stroke-width="3" stroke-linecap="round"/>`;
        s += `<rect x="382" y="294" width="14" height="10" rx="3" fill="${DG.brotoSombra}" ${contorno(3.5)}/>`;
        // cúpula
        const cupula = `M300,416 C302,370 316,332 344,310 C370,291 410,286 440,291 C473,297 498,322 506,360 C509,376 511,388 513,400 Z`;
        s += `<path d="${cupula}" fill="${DG.chapeu}" ${contorno(6)}/>`;
        s += `<clipPath id="degClipCupula"><path d="${cupula}"/></clipPath><g clip-path="url(#degClipCupula)">`;
        s += `<path d="M296,300 C330,330 330,390 320,430 L290,430 Z" fill="${DG.chapeuSombra}"/>`;
        s += `<path d="M372,304 C400,296 430,298 452,312" fill="none" stroke="${DG.chapeuLuz}" stroke-width="10" stroke-linecap="round" opacity="0.8"/>`;
        s += `</g>`;
        // faixa vermelha
        s += `<path d="M301,392 C340,372 420,350 507,352 L511,376 C432,373 352,392 301,416 Z" fill="${DG.faixa}" ${contorno(4.5)}/>`;
        s += `<path d="M306,398 C350,380 420,362 506,362" fill="none" stroke="#b0463f" stroke-width="3" opacity="0.8"/>`;
        // aba (larga, inclinada)
        s += `<path d="M284,452 C300,430 404,404 522,398 C530,402 528,410 518,414 C420,420 332,440 298,458 C288,461 281,457 284,452 Z" fill="${DG.chapeu}" ${contorno(6)}/>`;
        s += `<path d="M296,448 C340,432 420,414 510,408" fill="none" stroke="${DG.chapeuSombra}" stroke-width="4" stroke-linecap="round"/>`;
        // óculos de aviador sobre a faixa
        s += `<ellipse cx="491" cy="356" rx="17" ry="25" fill="${DG.oculosAro}" ${contorno(4.5)}/>`;
        s += `<ellipse cx="493" cy="356" rx="10" ry="17" fill="${DG.lente}" ${contorno(3)}/>`;
        s += `<path d="M462,352 L476,354" stroke="${DG.oculosAro}" stroke-width="7"/>`;
        s += `<circle cx="440" cy="354" r="26" fill="${DG.oculosAro}" ${contorno(4.5)}/>`;
        s += `<circle cx="441" cy="354" r="17" fill="${DG.lente}" ${contorno(3)}/>`;
        s += `<path d="M430,346 C434,340 442,338 448,340" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`;
        return s;
    }

    function degArma() {
        let s = '';
        const c = contorno(4.5);
        // carregador curvo (atrás da mão)
        s += `<path d="M528,664 L557,662 C563,710 573,756 588,797 L563,806 C548,766 536,716 528,664 Z" fill="${DG.arma}" ${c}/>`;
        for (const y of [700, 730, 760]) s += `<path d="M${534 + (y - 664) * 0.18},${y} l24,-2" stroke="${DG.armaSombra}" stroke-width="3"/>`;
        // cano e bocal
        s += `<path d="M638,637 L690,637 L690,652 L638,652 Z" fill="${DG.armaSombra}" ${c}/>`;
        s += `<rect x="686" y="631" width="15" height="27" rx="3" fill="${DG.arma}" ${c}/>`;
        // empunhadura da frente
        s += `<path d="M600,660 L624,660 L628,712 C622,718 610,718 604,712 Z" fill="${DG.armaSombra}" ${c}/>`;
        // corpo (receptor)
        s += `<path d="M446,628 L600,622 L642,630 L642,660 L600,665 L520,668 L502,688 L470,690 L452,672 C446,660 444,644 446,628 Z" fill="${DG.arma}" ${c}/>`;
        s += `<path d="M454,634 L636,630" stroke="${DG.armaLuz}" stroke-width="4" stroke-linecap="round"/>`;
        s += `<path d="M470,662 L630,656" stroke="${DG.armaSombra}" stroke-width="4" stroke-linecap="round"/>`;
        s += `<path d="M540,640 L580,639 L580,650 L540,651 Z" fill="#6b3413"/>`;
        // miras
        s += `<path d="M458,628 L462,610 L478,610 L480,628 Z" fill="${DG.arma}" ${contorno(3.5)}/>`;
        s += `<path d="M622,624 L624,604 L638,604 L640,630 Z" fill="${DG.arma}" ${contorno(3.5)}/>`;
        // alavanca e fita isolante (janky)
        s += `<path d="M610,628 L624,616" stroke="${TRACO}" stroke-width="4" stroke-linecap="round"/>`;
        s += `<path d="M584,621 L596,621 L595,664 L583,665 Z" fill="#2a2a2e" ${contorno(2.5)}/>`;
        // cabo da empunhadura + guarda-mato
        s += `<path d="M476,668 L500,668 C502,700 506,724 512,748 L488,754 C480,726 476,698 476,668 Z" fill="${DG.armaSombra}" ${c}/>`;
        s += `<path d="M502,672 C506,694 522,698 530,684" fill="none" stroke="${TRACO}" stroke-width="4"/>`;
        return s;
    }

    /**
     * Degustador em pé, de perfil. t = tempo (s) para respiração e capa;
     * vento = 0..1.
     */
    function degustador(t = 0, vento = 0) {
        const resp = Math.sin(t * 2.2) * 2;
        let s = '';
        s += degCapa(vento, t);
        // perna de trás
        s += `<path d="M286,772 C278,820 288,868 298,900 C302,918 304,934 304,950 L378,950 C378,920 384,880 388,850 C392,812 386,790 382,772 Z" fill="${DG.roupaSombra}" ${contorno(6)}/>`;
        s += `<path d="M298,946 L380,946 C384,980 392,1010 410,1030 C416,1044 404,1052 390,1052 L294,1052 C288,1020 292,980 298,946 Z" fill="${DG.bota}" ${contorno(6)}/>`;
        // tronco
        s += `<g transform="translate(0,${f(resp * 0.4)})">`;
        s += `<path d="M300,540 C276,590 266,660 268,720 L270,774 L462,778 C472,720 476,650 470,604 C464,570 446,550 418,540 Z" fill="${DG.roupa}" ${contorno(6)}/>`;
        s += `<path d="M284,600 C276,650 276,720 280,772 L300,772 C294,720 294,650 300,600 Z" fill="${DG.roupaSombra}"/>`;
        s += `<path d="M430,560 C452,580 462,620 462,660" fill="none" stroke="${DG.roupaLuz}" stroke-width="8" stroke-linecap="round" opacity="0.8"/>`;
        s += `<path d="M396,624 C414,634 440,634 458,626 M404,664 C420,670 440,670 456,664" fill="none" stroke="${DG.roupaSombra}" stroke-width="3.5" stroke-linecap="round"/>`;
        // morcego no peito
        s += `<path d="M404,600 C412,592 420,590 426,594 L430,584 L434,592 L440,588 C446,592 452,598 458,610 C450,606 444,608 440,614 C434,608 428,608 422,614 C418,608 412,604 404,600 Z" fill="${TRACO}"/>`;
        s += fita(424, 590, 16, 8, -30);
        // remendos de fita no ombro e costas
        s += fita(318, 590, 30, 18, -20) + fita(300, 660, 24, 16, 12);
        s += `</g>`;
        // capuz cobre o pescoço
        // perna da frente
        s += `<path d="M346,772 C336,830 348,880 362,910 C366,926 368,940 368,950 L454,950 C454,920 462,880 466,842 C470,810 468,790 464,772 Z" fill="${DG.roupa}" ${contorno(6)}/>`;
        s += `<path d="M356,800 C352,850 360,890 372,916 L388,914 C378,880 372,840 376,800 Z" fill="${DG.roupaSombra}" opacity="0.8"/>`;
        s += `<path d="M380,902 C396,910 420,910 440,900" fill="none" stroke="${DG.roupaSombra}" stroke-width="4" stroke-linecap="round"/>`;
        s += fita(412, 850, 30, 22, 8);
        s += `<path d="M362,946 L456,946 C462,984 476,1010 498,1024 C508,1034 500,1052 480,1052 L358,1052 C352,1020 354,980 362,946 Z" fill="${DG.bota}" ${contorno(6)}/>`;
        s += `<path d="M364,960 C364,990 366,1020 370,1044" fill="none" stroke="#454c5a" stroke-width="6" stroke-linecap="round"/>`;
        // cinto de utilidades
        s += `<path d="M262,712 C330,724 400,730 470,724 L472,772 C400,780 330,776 264,764 Z" fill="${DG.cinto}" ${contorno(5)}/>`;
        for (const [x, y] of [[282, 722], [322, 728], [364, 732], [406, 732], [444, 730]]) {
            s += `<rect x="${x}" y="${y}" width="32" height="40" rx="5" fill="${DG.cinto}" ${contorno(4)}/>`;
            s += `<path d="M${x + 3},${y + 12} L${x + 29},${y + 12}" stroke="${DG.cintoSombra}" stroke-width="3"/>`;
            s += `<circle cx="${x + 16}" cy="${y + 18}" r="2.6" fill="${DG.cintoSombra}"/>`;
        }
        s += `<g transform="translate(0,${f(resp * 0.4)})">`;
        s += degCabeca();
        s += `</g>`;
        // braço (ombro → cotovelo → mão na empunhadura) + arma
        s += `<g transform="translate(0,${f(resp * 0.3)})">`;
        s += `<path d="M296,566 C266,620 286,704 348,724 L384,676 C352,662 342,622 344,584 Z" fill="${DG.roupa}" ${contorno(6)}/>`;
        s += `<path d="M290,610 C288,650 300,690 330,708" fill="none" stroke="${DG.roupaSombra}" stroke-width="10" stroke-linecap="round"/>`;
        s += fita(318, 632, 26, 18, 30);
        s += `<g transform="rotate(-7 480 720)">`;
        s += degArma();
        // antebraço (luva/manopla) indo até a empunhadura
        s += `<path d="M346,680 C370,700 420,712 470,706 L492,712 L494,742 C460,744 400,742 352,722 Z" fill="${DG.luva}" ${contorno(6)}/>`;
        s += `<path d="M362,694 C390,706 430,712 468,710" fill="none" stroke="${DG.luvaLuz}" stroke-width="6" stroke-linecap="round"/>`;
        // mão fechada na empunhadura
        s += `<path d="M466,694 C486,690 504,698 506,716 C508,734 498,748 480,748 C466,748 458,738 458,722 C458,708 460,698 466,694 Z" fill="${DG.luva}" ${contorno(6)}/>`;
        s += `<path d="M472,712 L500,712 M470,726 L500,726" stroke="${TRACO}" stroke-width="3" stroke-linecap="round"/>`;
        s += `</g>`;
        s += `</g>`;
        return `<g class="degustador">${s}</g>`;
    }

    const api = { COR, TRACO, DG, enzoFrente, enzoCabeca, enzoSentado, enzoFixo, enzoBracoGarfo, enzoPontaGarfo, degustador, listra, sorteador };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else raiz.Personagens = api;
})(typeof window !== 'undefined' ? window : globalThis);
