// ============================================================================
// Contagem de uso do site para o Monitor do painel (api/eventos.js, docs/PAINEL-90.md).
// Junta o que a pessoa fez e manda em lotes. O aparelho é um número aleatório: não vai nome, e-mail, IP
// nem nada que a pessoa digitou. Quem pede para não ser rastreado (Do Not Track / GPC) não é contado.
//   EnzoRastro.registrar(tipo, { comicId, chapterId, n, alvo, valor })
// ============================================================================
(() => {
    'use strict';

    const proibido = navigator.webdriver || navigator.globalPrivacyControl || navigator.doNotTrack === '1'
        || new URLSearchParams(location.search).has('previa');   // "ver como leitor" do painel
    if (proibido) { window.EnzoRastro = { registrar() {} }; return; }

    const uuid = () => crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    function lembrado(onde, chave) {
        try {
            const guarda = window[onde];
            let v = guarda.getItem(chave);
            if (!v) { v = uuid(); guarda.setItem(chave, v); }
            return v;
        } catch { return uuid(); }
    }
    const visitante = lembrado('localStorage', 'enzo-aparelho');
    const sessao = lembrado('sessionStorage', 'enzo-sessao');

    const ua = navigator.userAgent;
    const navegador = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
        : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'outro';
    const tipoAparelho = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'tablet' : /Mobi|iPhone|Android/.test(ua) ? 'celular' : 'computador';
    // De onde veio: vale para a visita inteira, não só para a primeira página.
    const origem = (() => {
        let de = '';
        try { const h = new URL(document.referrer).hostname; if (h && h !== location.hostname) de = h.replace(/^www\./, ''); } catch { /* entrou direto */ }
        de = new URLSearchParams(location.search).get('utm_source')?.slice(0, 40) || de;
        try { de = sessionStorage.getItem('enzo-origem') ?? de; sessionStorage.setItem('enzo-origem', de); } catch { /* sem armazenamento */ }
        return de;
    })();

    // ------------------------------------------------------------ fila
    const fila = [];
    let falhas = 0;

    function registrar(tipo, extra = {}) {
        fila.push({ tipo, pagina: location.pathname, em: Date.now(), ...extra });
        if (fila.length > 200) fila.splice(0, fila.length - 200);
    }

    async function enviar(saindo = false) {
        if (!fila.length || falhas > 4) return;   // API fora do ar: para de insistir até a próxima página
        const lote = fila.splice(0, 30);
        const agora = Date.now();
        const corpo = JSON.stringify({ visitante, sessao, origem, aparelho: `${tipoAparelho} · ${navegador}`, eventos: lote.map(({ em, ...e }) => ({ ...e, ha: agora - em })) });
        try {
            const r = await fetch('/api/eventos', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: corpo, keepalive: saindo });
            if (!r.ok) throw new Error(String(r.status));
            falhas = 0;
        } catch {
            falhas++;
            if (!saindo) fila.unshift(...lote);
        }
    }
    setInterval(() => { if (!document.hidden) enviar(); }, 10000);

    // ------------------------------------------------------------ onde a pessoa está
    const naLeitura = /\/reader(\.html)?$/.test(location.pathname);
    let atual = null;              // { comicId, chapterId } aberto no leitor
    const folhasVistas = new Set();

    function capituloAberto() {
        if (!naLeitura) return null;
        const q = new URLSearchParams(location.search);
        const comicId = q.get('comic'), chapterId = q.get('chapter');
        return comicId && chapterId ? { comicId, chapterId } : null;
    }

    /** Página parada mais de 1 s na tela conta como vista; a última conta também como "terminou". */
    const naTela = new Map();
    const olho = new IntersectionObserver((vistos) => {
        for (const v of vistos) {
            clearTimeout(naTela.get(v.target));
            naTela.delete(v.target);
            // Página alta pode nunca caber inteira: vale ocupar metade da tela ou aparecer pela metade.
            if (v.isIntersecting && (v.intersectionRatio >= 0.5 || v.intersectionRect.height >= innerHeight * 0.5)) naTela.set(v.target, setTimeout(() => folhaVista(v.target), 1000));
        }
    }, { threshold: [0, 0.1, 0.25, 0.5, 0.75] });

    function folhaVista(alvo) {
        if (!alvo.isConnected || document.hidden || !atual) return;
        olho.unobserve(alvo);
        const { n, ultima, cap } = alvo.rastro;
        const chave = `${cap.comicId}/${cap.chapterId}/${n}`;
        if (folhasVistas.has(chave)) return;
        folhasVistas.add(chave);
        registrar('folha', { ...cap, n });
        if (ultima) registrar('fim', { ...cap, n });
    }

    /** O leitor troca de capítulo sem recarregar: olha o endereço e as páginas de tempos em tempos. */
    function conferirLeitor() {
        const cap = capituloAberto();
        if (!cap) return;
        const paginas = document.querySelectorAll('#image-container .page-wrapper:not(.cover-wrapper)');
        if (!paginas.length || paginas[0].rastro) return;
        olho.disconnect();
        atual = cap;
        registrar('capitulo', cap);
        paginas.forEach((p, n) => { p.rastro = { n, ultima: n === paginas.length - 1, cap }; olho.observe(p); });
    }

    // ------------------------------------------------------------ tempo ativo (aba visível e gente mexendo)
    let ultimoSinal = Date.now(), ativos = 0;
    for (const t of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'touchmove']) addEventListener(t, () => { ultimoSinal = Date.now(); }, { passive: true, capture: true });
    const guardarTempo = () => { if (ativos >= 5) { registrar('tempo', { valor: ativos, ...(atual || {}) }); ativos = 0; } };
    setInterval(() => {
        if (naLeitura) conferirLeitor();
        if (!document.hidden && Date.now() - ultimoSinal < 60000) ativos++;
        if (ativos >= 30) guardarTempo();
    }, 1000);

    // ------------------------------------------------------------ cliques, jogos, links de fora
    const limpo = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    document.addEventListener('click', (e) => {
        const alvo = e.target.closest?.('a[href], button, summary, [role="button"]');
        if (!alvo || alvo.closest('.area-interativa, .areas-camada')) return;   // as áreas contam sozinhas
        const rotulo = limpo(alvo.dataset.rastro || alvo.getAttribute('aria-label') || alvo.title || alvo.innerText || alvo.querySelector('img')?.alt || alvo.id);
        if (!rotulo) return;
        const lugar = { alvo: rotulo, ...(atual || {}) };
        if (alvo.matches('a[href^="http"]') && alvo.hostname !== location.hostname) registrar('saida', { ...lugar, alvo: `${alvo.hostname.replace(/^www\./, '')} (${rotulo})` });
        else registrar('clique', lugar);
    }, true);

    let buscou = 0;
    document.addEventListener('input', (e) => {
        if (!e.target.matches?.('input[type="search"], [role="searchbox"]')) return;
        clearTimeout(buscou);
        buscou = setTimeout(() => registrar('busca', { valor: e.target.value.length }), 1500);   // só o tamanho, nunca o texto
    }, true);
    document.addEventListener('play', (e) => {
        if (!e.target.matches?.('audio, video')) return;
        registrar('musica', { alvo: limpo(decodeURIComponent((e.target.currentSrc || '').split('/').pop() || 'mídia')), ...(atual || {}) });
    }, true);
    // A música do site toca num Audio fora da página, que não avisa o document.
    const ligarMusica = () => window.EnzoMusicas?.audio.addEventListener('play', (e) => {
        registrar('musica', { alvo: limpo(decodeURIComponent(e.target.src.split('/').pop() || 'música')), ...(atual || {}) });
    });

    // ------------------------------------------------------------ erros
    let erros = 0;
    const erro = (mensagem, onde) => { if (erros++ < 5) registrar('erro', { alvo: limpo(`${mensagem}${onde ? ` (${onde})` : ''}`).slice(0, 120) }); };
    addEventListener('error', (e) => { if (e.message && e.message !== 'Script error.') erro(e.message, e.filename ? `${e.filename.split('/').pop().split('?')[0]}:${e.lineno}` : ''); });
    addEventListener('unhandledrejection', (e) => { if (e.reason instanceof Error && e.reason.name !== 'AbortError') erro(e.reason.message); });

    // ------------------------------------------------------------ começo e fim
    registrar('pagina');
    if (document.readyState === 'complete') ligarMusica(); else addEventListener('load', ligarMusica);
    setTimeout(enviar, 2500);
    const sair = () => { guardarTempo(); enviar(true); };
    addEventListener('pagehide', sair);
    document.addEventListener('visibilitychange', () => { if (document.hidden) sair(); });
    addEventListener('pageshow', (e) => { if (e.persisted) registrar('pagina'); });

    window.EnzoRastro = { registrar };
})();
