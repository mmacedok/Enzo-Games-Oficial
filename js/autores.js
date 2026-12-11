// ============================================================================
// Quem fez o capítulo: quadro de destaque logo depois da última página (js/reader.core.js).
// Os créditos vêm de GET /api/site/autores (api/autores.js); sem autor cadastrado, o quadro nem aparece.
// ============================================================================
(() => {
    'use strict';
    const el = (tag, classe, texto) => {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto) e.textContent = texto;
        return e;
    };

    function cartao(a) {
        const conta = window.EnzoConta;
        const b = el('button', 'autor-cartao');
        b.type = 'button';
        b.setAttribute('aria-label', `Ver a ficha de ${a.name}`);
        b.addEventListener('click', () => conta?.abrirFicha(a.isMe ? 'minha' : { leitorId: a.id }));
        const nome = el('span', 'autor-nome', a.name);
        // Com crédito aqui, o selo de Autor aparece mesmo que a pessoa não tenha mais a função.
        const linha = el('span', 'autor-linha');
        linha.append(window.siteSelos(['autor', ...a.selos.filter((s) => s !== 'autor')]), ...(a.papel ? [el('span', 'autor-papel', a.papel)] : []));
        const texto = el('span', 'autor-texto');
        texto.append(nome, linha);
        if (a.fala) texto.append(el('span', 'autor-fala', a.fala));
        b.append(conta ? conta.avatar({ firstName: a.name, avatarUrl: a.avatarUrl }, 'autor-retrato') : el('span', 'autor-retrato', a.name[0]), texto);
        return b;
    }

    /** Devolve o quadro já (escondido) e o mostra quando os créditos chegam. */
    function criar(comicId, chapterId) {
        const quadro = el('section', 'autores');
        quadro.hidden = true;
        quadro.setAttribute('aria-label', 'Quem fez este capítulo');
        window.EnzoApi.pedir(`/api/site/autores?${new URLSearchParams({ comic: comicId, capitulo: chapterId })}`).then(({ ok, dados }) => {
            if (!ok || !dados.autores.length) return;
            const lista = el('div', 'autores-lista');
            lista.append(...dados.autores.map(cartao));
            quadro.append(el('p', 'autores-manchete', 'Quem fez este capítulo'), lista);
            quadro.hidden = false;
        }).catch(() => { /* sem API: o gibi continua normal */ });
        return quadro;
    }

    window.EnzoAutores = { criar };
})();
