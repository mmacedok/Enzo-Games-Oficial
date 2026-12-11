// Destaque da home: o lançamento aberto como um gibi de verdade. Páginas 1 e 2 nítidas;
// a folha da 2 está sendo virada e deixa ver a 3, fora de foco. Estilo em css/destaque.css.
(() => {
    'use strict';
    const TIRAS = 14;   // a folha que vira é feita de tiras coladas: cada uma dobra mais um pouco
    const dobra = (i) => (i === 0 ? 26 : 1.5 + 11 * Math.pow(i / (TIRAS - 1), 2.2));

    const div = (classe, pai) => {
        const no = document.createElement('div');
        no.className = classe;
        pai?.appendChild(no);
        return no;
    };

    /** Põe a página `fonte` como fundo, preenchendo 9:16 a partir do topo (variáveis lidas pelo CSS). */
    function vestir(no, fonte) {
        const info = window.SiteImages?.[fonte];
        const proporcao = info ? info.width / info.height : 9 / 16;
        const sobra = proporcao / (9 / 16);
        no.style.setProperty('--arte', `url("${new URL(info?.variants[0].src || fonte, document.baseURI).href}")`);
        no.style.setProperty('--arte-l', String(Math.max(1, sobra)));
        no.style.setProperty('--arte-a', String(Math.max(1, 1 / sobra)));
    }

    /** `paginas` = caminhos do capítulo; com menos de 3, a capa entra na frente. */
    function livro(paginas, capa, nome) {
        const [um, dois, tres] = paginas.length > 2 ? paginas : [capa, ...paginas];
        const palco = div('destaque-palco');
        palco.setAttribute('role', 'img');
        palco.setAttribute('aria-label', `${nome} aberto nas primeiras páginas`);
        const gibi = div('destaque-livro', palco);
        div('destaque-sombra', gibi);
        div('destaque-capa', gibi);

        const esquerda = div('destaque-pagina destaque-pagina--1', gibi);
        vestir(div('destaque-arte', esquerda), um);
        if (tres) {
            const fundo = div('destaque-pagina destaque-pagina--3', gibi);
            vestir(div('destaque-arte', fundo), tres);
        }
        const folha = div('destaque-pagina destaque-pagina--2', gibi);
        if (dois) vestir(folha, dois);
        folha.classList.toggle('vira', Boolean(tres));
        let pai = folha;
        for (let i = 0; i < TIRAS; i++) {
            pai = div('destaque-tira', pai);
            pai.style.setProperty('--i', String(i));
            pai.style.setProperty('--dobra', `${-dobra(i).toFixed(2)}deg`);
            const face = div('destaque-arte', pai);
            face.style.setProperty('--luz', (0.5 * Math.pow(i / (TIRAS - 1), 2)).toFixed(3));
        }
        palco.style.setProperty('--tiras', String(TIRAS));

        // O gibi acompanha o mouse de leve.
        if (matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
            const inclinar = (x, y) => {
                gibi.style.setProperty('--mx', x.toFixed(3));
                gibi.style.setProperty('--my', y.toFixed(3));
            };
            palco.addEventListener('pointermove', (e) => {
                const r = palco.getBoundingClientRect();
                inclinar((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
            });
            palco.addEventListener('pointerleave', () => inclinar(0, 0));
        }
        return palco;
    }

    window.EnzoDestaque = { livro };
})();
