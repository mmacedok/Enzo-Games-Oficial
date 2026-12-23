// Jogos da home: cartões com a capa e o nome de cada jogo (antes eles ficavam na tela do fliperama 3D).
(() => {
    const grade = document.getElementById('jogos-grade');
    if (!grade) return;

    // 'flappy' e 'ronda' são os nomes que o js/main.js (window.EnzoJogos) conhece.
    const JOGOS = [
        { nome: 'Flappy Enzo', capa: 'flappy.webp', abrir: () => window.EnzoJogos?.abrir('flappy') },
        { nome: 'Caçada ao Inominável', capa: 'cacada.webp', abrir: () => window.EnzoJogos?.abrir('ronda') },
        { nome: 'Batalha dos Torados', capa: 'batalha.webp', abrir: () => { location.href = 'batalha.html'; } },
        { nome: "Italo's Surfer", capa: 'italos-surfer-v2.png', abrir: () => { location.href = 'italos-surfer.html'; } },
        { nome: 'Estilingue Torado', capa: 'estilingue.webp', abrir: () => { location.href = 'estilingue/'; } },
        { nome: 'Enzo 64', capa: 'enzo64.webp', beta: true, teclado: true, abrir: () => { location.href = 'enzo64/'; } },
        { nome: 'Degustador de Patos', capa: 'degustador-patos.webp', beta: true, teclado: true, abrir: () => { location.href = 'degustador-de-patos/'; } },
        { nome: 'Degustação Noturna', capa: 'degustacao.webp', breve: true },
    ];

    // Jogos com `teclado` não têm controles de toque: no celular o cartão avisa em vez de abrir.
    const semTeclado = () => !matchMedia('(any-pointer: fine)').matches && !navigator.getGamepads?.().some(Boolean);
    const selo = (classe, texto) => {
        const s = document.createElement('span');
        s.className = `jogo-cartao__${classe}`;
        s.textContent = texto;
        return s;
    };

    for (const jogo of JOGOS) {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.className = 'jogo-cartao';
        botao.setAttribute('aria-label', `${jogo.nome}${jogo.breve ? ' (em breve)' : jogo.beta ? ' (beta)' : ''}`);
        const img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        applySiteImage(img, `assets/fliperama-3d/jogos/${jogo.capa}`, '(max-width: 600px) 45vw, 260px');
        const nome = document.createElement('span');
        nome.className = 'jogo-cartao__nome';
        nome.textContent = jogo.nome;
        botao.append(img, nome);
        if (jogo.breve) {
            botao.disabled = true;
            botao.append(selo('breve', 'Em breve'));
        } else {
            if (jogo.beta) botao.append(selo('beta', 'Beta'));
            botao.addEventListener('click', () => {
                if (jogo.teclado && semTeclado()) window.siteToast({ id: 'jogo-teclado', icon: ['controle', '⌨️'], label: jogo.nome, text: 'Por enquanto só no computador, com teclado e mouse.' });
                else jogo.abrir();
            });
        }
        grade.append(botao);
    }

    const placar = document.createElement('button');
    placar.type = 'button';
    placar.className = 'ficha-ranking jogos-placar';
    placar.textContent = '🏆 Placar global';
    placar.addEventListener('click', () => window.EnzoConta?.abrirRanking('estilingue-torado'));
    grade.after(placar);
})();
