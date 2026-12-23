// ============================================================================
// Feedback: qualquer elemento com [data-feedback] abre uma janelinha com um campo de texto. Junto do texto vai
// sozinho o que ajuda a consertar: endereço, hora, aparelho, o que estava na tela, últimos cliques e erros
// (api/feedback.js monta o relatório; no painel, programa Feedback). Nada do que a pessoa digitou em outros campos entra.
// Funciona sozinho em qualquer página ou jogo do site: basta <script src=".../js/feedback.js" defer>.
//   EnzoFeedback.abrir()
//   EnzoFeedback.erro(texto)               erro que só o jogo viu
//   window.EnzoEstado = { nome: () => ({ onde: 'Página 3 de 20', ... }) }   o que a página sabe de si
//   eventos no document: 'feedback:abriu' e 'feedback:fechou' (para o jogo pausar)
// ============================================================================
(() => {
    'use strict';
    if (window.EnzoFeedback) return;
    const FOLHA = new URL('../css/feedback.css', document.currentScript.src).href;
    const LIMITE = 11000;          // letras do estado (a API recusa corpo acima de 16 mil)
    const curto = (t, max = 80) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

    // ------------------------------------------------------------ o que a pessoa fez e o que quebrou
    const acoes = [], erros = [];
    const guardar = (lista, item, max) => { lista.push(item); if (lista.length > max) lista.shift(); };
    const nosso = (alvo) => alvo.closest?.('.fb, .fb-apontar, [data-feedback]');

    function seletor(alvo) {
        const partes = [];
        for (let e = alvo; e && e !== document.body && partes.length < 4; e = e.parentElement) {
            if (e.id) { partes.unshift(`#${e.id}`); break; }
            const classes = [...e.classList].slice(0, 2).map((c) => `.${c}`).join('');
            const irmaos = e.parentElement ? [...e.parentElement.children].filter((i) => i.tagName === e.tagName) : [];
            partes.unshift(e.tagName.toLowerCase() + classes + (irmaos.length > 1 ? `:nth-of-type(${irmaos.indexOf(e) + 1})` : ''));
        }
        return partes.join(' > ') || 'body';
    }
    function descrever(alvo) {
        const caixa = alvo.getBoundingClientRect();
        const campo = alvo.matches('input, textarea, select');
        const imagem = alvo.matches('img') ? alvo : null;
        return {
            seletor: seletor(alvo),
            texto: curto(alvo.getAttribute('aria-label') || alvo.getAttribute('alt') || alvo.title || (campo || alvo.matches('canvas') ? '' : alvo.innerText)) || undefined,
            imagem: imagem ? curto(imagem.dataset.original || imagem.currentSrc.replace(location.origin, ''), 160) : undefined,
            caixa: [caixa.left, caixa.top, caixa.width, caixa.height].map(Math.round).join(' '),
        };
    }

    document.addEventListener('click', (e) => {
        const alvo = e.target.closest?.('a, button, summary, select, input, [role="button"], canvas, img') || e.target;
        if (!alvo?.closest || nosso(alvo)) return;
        const d = descrever(alvo), ultima = acoes.at(-1);
        if (ultima?.seletor === d.seletor) { ultima.vezes++; ultima.em = Date.now(); return; }
        guardar(acoes, { em: Date.now(), vezes: 1, seletor: d.seletor, texto: d.texto }, 12);
    }, true);
    const erro = (texto) => {
        const t = curto(texto, 500);
        if (t && !erros.some((x) => x.texto === t)) guardar(erros, { em: Date.now(), texto: t }, 8);
    };
    addEventListener('error', (e) => {
        if (e.target instanceof Element) erro(`não carregou: ${(e.target.src || e.target.href || '').replace(location.origin, '')}`);
        else if (e.message) erro(`${e.message} (${(e.filename || '').replace(location.origin, '')}:${e.lineno}:${e.colno}) ${e.error?.stack || ''}`.replaceAll(location.origin, ''));
    }, true);
    addEventListener('unhandledrejection', (e) => { if (e.reason?.name !== 'AbortError') erro(`promessa: ${e.reason?.stack || e.reason}`.replaceAll(location.origin, '')); });

    // ------------------------------------------------------------ retrato da página
    /** O que está em cinco pontos da tela: diz o que a pessoa via. */
    function naTela() {
        const vistos = new Map();
        for (const [x, y] of [[0.5, 0.5], [0.5, 0.2], [0.5, 0.8], [0.2, 0.5], [0.8, 0.5]]) {
            const alvo = document.elementsFromPoint(innerWidth * x, innerHeight * y).find((e) => !nosso(e));
            if (alvo && alvo !== document.documentElement && alvo !== document.body) vistos.set(seletor(alvo), descrever(alvo));
        }
        return [...vistos.values()];
    }
    /** O título de seção mais perto acima do meio da tela. */
    function secao() {
        const titulos = [...document.querySelectorAll('h1, h2, h3')].filter((t) => t.checkVisibility?.() !== false && t.innerText?.trim() && t.getBoundingClientRect().top < innerHeight / 2);
        return curto(titulos.at(-1)?.innerText);
    }
    function daPagina() {
        const tudo = {};
        for (const [nome, ler] of Object.entries(window.EnzoEstado || {})) {
            try { tudo[nome] = ler(); } catch (e) { tudo[nome] = `não deu para ler: ${e.message}`; }
        }
        return tudo;
    }
    function retrato() {
        const agora = Date.now();
        const rolavel = document.getElementById('reader-viewport') || document.scrollingElement;
        const passou = ({ em, ...resto }) => ({ ha: Math.round((agora - em) / 1000), ...resto });
        const pagina = daPagina();
        const r = {
            endereco: curto(location.pathname + location.search + location.hash, 300),
            titulo: curto(document.title, 120),
            onde: curto(Object.values(pagina).map((p) => p?.onde).filter(Boolean).join(' · '), 160) || undefined,
            hora: new Date(agora).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }),
            fuso: Intl.DateTimeFormat().resolvedOptions().timeZone,
            abertaHa: Math.round(performance.now() / 1000),
            janela: `${innerWidth}×${innerHeight}`, densidade: Math.round(devicePixelRatio * 100) / 100,
            toque: matchMedia('(pointer: coarse)').matches, telaCheia: !!document.fullscreenElement,
            navegador: curto(navigator.userAgent, 220), idioma: navigator.language,
            rede: navigator.onLine ? navigator.connection?.effectiveType || 'ligada' : 'sem internet',
            animacoes: !matchMedia('(prefers-reduced-motion: reduce)').matches,
            rolagem: rolavel ? `${Math.round(rolavel.scrollTop)} de ${Math.max(0, rolavel.scrollHeight - rolavel.clientHeight)}` : undefined,
            secao: secao() || undefined,
            janelaAberta: curto([...document.querySelectorAll('dialog[open]')].map((d) => d.getAttribute('aria-label') || d.className).join(', ')) || undefined,
            naTela: naTela(), acoes: acoes.map(passou), erros: erros.map(passou),
            falhas: performance.getEntriesByType('resource').filter((x) => x.responseStatus >= 400).slice(-8).map((x) => `${x.responseStatus} ${curto(x.name.replace(location.origin, ''), 160)}`),
            pagina,
        };
        while (JSON.stringify(r).length > LIMITE) {
            if (r.acoes.length > 4) r.acoes.shift();
            else if (r.naTela.length) r.naTela.pop();
            else if (r.erros.length > 1) r.erros.shift();
            else { r.pagina = 'grande demais'; break; }
        }
        return r;
    }

    // ------------------------------------------------------------ janela
    const TIPOS = [['bug', 'Algo quebrou'], ['ideia', 'Tenho uma ideia'], ['elogio', 'Gostei']];
    let dialogo = null, estado = null, alvo = null, estilo = null;
    const parte = (nome) => dialogo.querySelector(`.fb-${nome}`);

    function carregarEstilo() {
        estilo ??= new Promise((pronto) => {
            const folha = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: FOLHA });
            folha.onload = folha.onerror = pronto;
            document.head.append(folha);
        });
        return estilo;
    }
    function criar() {
        dialogo = document.createElement('dialog');
        dialogo.className = 'fb';
        dialogo.setAttribute('aria-labelledby', 'fb-titulo');
        dialogo.innerHTML = `
            <form class="fb-form">
                <h2 id="fb-titulo">Conta pra gente</h2>
                <div class="fb-tipos">${TIPOS.map(([id, nome], i) => `<label><input type="radio" name="fb-tipo" value="${id}"${i ? '' : ' checked'}><span>${nome}</span></label>`).join('')}</div>
                <textarea class="fb-texto" maxlength="1000" rows="3" aria-label="O que aconteceu" placeholder="Escreva do seu jeito. Uma frase já ajuda."></textarea>
                <button type="button" class="fb-mira">Apontar na tela</button>
                <p class="fb-nota">Vai junto: em que página você está, a hora, o aparelho e seus últimos cliques aqui.</p>
                <p class="fb-aviso" role="status"></p>
                <div class="fb-botoes"><button type="button" class="fb-cancelar">Cancelar</button><button type="submit" class="fb-enviar">Enviar</button></div>
            </form>
            <div class="fb-obrigado" hidden><h2>Recebido!</h2><p>Valeu pela ajuda.</p><button type="button" class="fb-cancelar">Fechar</button></div>`;
        document.body.append(dialogo);
        // O jogo ou a página embaixo não ouve o que se digita e clica aqui.
        for (const tipo of ['keydown', 'keyup', 'keypress', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'wheel', 'touchstart', 'touchmove', 'touchend']) dialogo.addEventListener(tipo, (e) => e.stopPropagation(), { passive: true });
        dialogo.addEventListener('close', () => { if (!apontando) document.dispatchEvent(new Event('feedback:fechou')); });
        for (const b of dialogo.querySelectorAll('.fb-cancelar')) b.addEventListener('click', () => dialogo.close());
        parte('mira').addEventListener('click', apontar);
        parte('form').addEventListener('submit', enviar);
    }
    async function abrir() {
        if (dialogo?.open || apontando) return;
        document.exitPointerLock?.();
        estado = retrato();        // antes da janela, para guardar a tela como ela estava
        alvo = null;
        document.dispatchEvent(new Event('feedback:abriu'));
        await carregarEstilo();
        if (!dialogo) criar();
        if (!dialogo.isConnected) document.body.append(dialogo);
        parte('form').hidden = false;
        parte('obrigado').hidden = true;
        parte('aviso').textContent = '';
        parte('mira').textContent = 'Apontar na tela';
        dialogo.showModal();
        parte('texto').focus();
    }

    // ------------------------------------------------------------ apontar na tela
    let apontando = false;
    function apontar() {
        apontando = true;
        dialogo.close();
        const camada = document.createElement('div');
        camada.className = 'fb-apontar';
        camada.popover = 'manual';
        camada.innerHTML = '<i></i><p>Toque no que está com problema <button type="button">Cancelar</button></p>';
        document.body.append(camada);
        camada.showPopover();      // por cima até das janelas do site e da tela cheia
        const moldura = camada.querySelector('i');
        const em = (e) => document.elementsFromPoint(e.clientX, e.clientY).find((x) => !nosso(x)) || document.body;
        const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); terminar(); } };
        const terminar = (escolhido) => {
            apontando = false;
            removeEventListener('keydown', esc, true);
            camada.remove();
            if (escolhido) { alvo = escolhido; parte('mira').textContent = `Apontado: ${curto(escolhido.texto || escolhido.seletor, 40)}`; }
            dialogo.showModal();
            parte('texto').focus();
        };
        camada.addEventListener('pointermove', (e) => {
            const c = em(e).getBoundingClientRect();
            Object.assign(moldura.style, { left: `${c.left}px`, top: `${c.top}px`, width: `${c.width}px`, height: `${c.height}px` });
        });
        camada.addEventListener('click', (e) => {
            e.stopPropagation();
            if (e.target.closest('button')) return terminar();
            const no = em(e), c = no.getBoundingClientRect();
            terminar({ ...descrever(no), clique: `${Math.round(e.clientX)} ${Math.round(e.clientY)}`, noElemento: `${Math.round(((e.clientX - c.left) / c.width) * 100)}% da largura, ${Math.round(((e.clientY - c.top) / c.height) * 100)}% da altura` });
        });
        addEventListener('keydown', esc, true);
    }

    // ------------------------------------------------------------ enviar
    async function enviar(e) {
        e.preventDefault();
        const texto = parte('texto').value.trim();
        if (!texto && !alvo) { parte('aviso').textContent = 'Escreva uma frase ou aponte na tela.'; parte('texto').focus(); return; }
        const botao = parte('enviar');
        botao.disabled = true;
        parte('aviso').textContent = 'Enviando…';
        let visitante = null;
        try { visitante = localStorage.getItem('enzo-aparelho'); } catch { /* sem armazenamento */ }
        try {
            const r = await fetch('/api/feedback', {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tipo: dialogo.querySelector('[name="fb-tipo"]:checked').value, texto, visitante, estado: { ...estado, apontou: alvo || undefined } }),
            });
            if (!r.ok) throw new Error(r.status === 429 ? 'Você já mandou bastante hoje. Tente amanhã.' : 'Não enviou. Tente de novo.');
            parte('texto').value = '';
            parte('form').hidden = true;
            parte('obrigado').hidden = false;
            parte('obrigado').querySelector('button').focus();
        } catch (falha) {
            parte('aviso').textContent = falha instanceof TypeError ? 'Sem conexão. Tente de novo.' : falha.message;
        } finally {
            botao.disabled = false;
        }
    }

    document.addEventListener('click', (e) => {
        if (!e.target.closest?.('[data-feedback]')) return;
        e.preventDefault();
        abrir();
    });
    window.EnzoFeedback = { abrir, erro, retrato };
})();
