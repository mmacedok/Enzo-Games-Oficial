// ============================================================================
// Áreas interativas no leitor: caixas (normalmente invisíveis) em cima das páginas que tocam som, mostram imagem,
// mudam de capítulo... Feitas no painel (js/os-areas.js), guardadas no banco (api/areas.js, docs/PAINEL-90.md).
// Se a API não responder, o gibi abre normalmente, só sem as áreas.
//
//   EnzoAreas.abrir(comicId, chapterId, container, viewport, teste)   chamado a cada capítulo (js/reader.core.js)
//     teste = { areas, inicio, enderecoDe } quando é o "Testar no leitor" do painel: nada é contado nem gravado
//   EnzoAreas.parar()                                                 para sons e fecha o que estiver aberto
// ============================================================================
(() => {
    'use strict';

    let vez = 0;                  // muda a cada capítulo: ações atrasadas do anterior não rodam no novo
    let palco = null;             // { container, viewport, paginas, porId }
    let observador = null;
    let fundo = null;             // música de fundo (ação `musica`), uma por vez
    let enderecoDe = (caminho) => caminho;
    const sons = new Map();       // "área/passo" -> Audio tocando
    const abertos = [];           // o que está na tela; o último é o que o Esc fecha

    // ------------------------------------------------------------ ajudas
    const el = (tag, classe, ...filhos) => {
        const n = document.createElement(tag);
        if (classe) n.className = classe;
        n.append(...filhos.filter((f) => f !== null && f !== undefined));
        return n;
    };
    const esperar = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
    const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const url = (caminho) => enderecoDe(caminho);

    function camada() {
        let c = document.getElementById('areas-camada');
        if (!c) { c = el('div', 'areas-camada'); c.id = 'areas-camada'; document.body.append(c); }
        return c;
    }

    function aviso(texto) {
        const n = el('div', 'area-aviso', texto);
        n.setAttribute('role', 'status');
        camada().append(n);
        setTimeout(() => n.remove(), 3500);
    }

    /** Põe algo na camada e devolve uma promessa que termina quando fechar (clique, Esc, botão ou tempo). */
    function mostrar(caixa, { duracao = 0, cliqueFecha = true, foco = null } = {}) {
        return new Promise((ok) => {
            const antes = document.activeElement;
            let relogio = 0;
            const fechar = (valor) => {
                const i = abertos.indexOf(fechar);
                if (i < 0) return;
                abertos.splice(i, 1);
                clearTimeout(relogio);
                caixa.querySelectorAll('video, iframe').forEach((m) => { m.pause?.(); m.removeAttribute('src'); });
                caixa.classList.add('area-saindo');
                setTimeout(() => { caixa.remove(); acordar(); }, calmo() ? 0 : 160);
                if (foco && antes?.isConnected) antes.focus({ preventScroll: true });
                ok(valor);
            };
            abertos.push(fechar);
            caixa.fechar = fechar;
            if (cliqueFecha) caixa.addEventListener('click', (e) => { if (!e.target.closest('video, iframe, input, a')) fechar(); });
            if (duracao) relogio = setTimeout(fechar, duracao);
            camada().append(caixa);
            acordar();
            foco?.focus({ preventScroll: true });
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && abertos.length) { e.preventDefault(); e.stopPropagation(); abertos.at(-1)(); }
    }, true);

    /** Janela com fundo escuro (imagem, vídeo, senha, escolha). */
    function janela(conteudo, classe, opcoes = {}) {
        const fechar = el('button', 'area-fechar', '×');
        fechar.type = 'button';
        fechar.setAttribute('aria-label', 'Fechar');
        const fundo = el('div', `area-fundo ${classe}`, el('div', 'area-janela', conteudo, fechar));
        fundo.setAttribute('role', 'dialog');
        fundo.setAttribute('aria-modal', 'true');
        if (opcoes.rotulo) fundo.setAttribute('aria-label', opcoes.rotulo);
        // Tab fica dentro da janela.
        fundo.addEventListener('keydown', (e) => {
            if (e.key !== 'Tab') return;
            const itens = [...fundo.querySelectorAll('button, input, a[href], video')];
            const i = itens.indexOf(document.activeElement);
            e.preventDefault();
            itens[(i + (e.shiftKey ? -1 : 1) + itens.length) % itens.length]?.focus();
        });
        const fim = mostrar(fundo, { ...opcoes, foco: opcoes.foco || fechar });
        fechar.addEventListener('click', () => fundo.fechar());
        return { fundo, fim };
    }

    // ------------------------------------------------------------ som
    /** Toca; se o navegador barrar (ninguém tocou na tela ainda), tenta de novo no próximo toque. */
    function tocar(audio) {
        audio.play().catch((erro) => {
            if (erro?.name !== 'NotAllowedError') return;
            const tentar = () => {
                for (const t of ['pointerup', 'keydown']) document.removeEventListener(t, tentar, true);
                if (!audio.desistiu) audio.play().catch(() => {});
            };
            for (const t of ['pointerup', 'keydown']) document.addEventListener(t, tentar, true);
        });
    }
    function calar(audio) { if (audio) { audio.desistiu = true; audio.pause(); } }

    function sumir(audio) {
        if (!audio) return;
        audio.desistiu = true;
        const cheio = audio.volume;
        let restam = 12;   // conta os passos: no iPhone o volume não muda, mas o som para do mesmo jeito
        const t = setInterval(() => {
            if (--restam <= 0) { clearInterval(t); audio.pause(); acordar(); } else audio.volume = (cheio * restam) / 12;
        }, 40);
    }

    function som(a, ctx) {
        const chave = `${ctx.area.id}/${ctx.passo}`;
        const antes = sons.get(chave);
        if (antes && !antes.paused && !antes.ended) {
            if (a.aoRepetir === 'parar') { calar(antes); sons.delete(chave); return null; }
            if (a.aoRepetir === 'reiniciar') calar(antes);
        }
        const audio = new Audio(url(a.arquivo));
        audio.volume = a.volume;
        audio.loop = a.repetir;
        sons.set(a.aoRepetir === 'sobrepor' ? `${chave}/${Math.random()}` : chave, audio);
        const fim = new Promise((ok) => { for (const t of ['ended', 'pause', 'error']) audio.addEventListener(t, () => ok(), { once: true }); });
        tocar(audio);
        return a.esperar && !a.repetir ? fim : null;
    }

    function musica(a) {
        const arquivo = url(a.arquivo);
        if (fundo && !fundo.paused && fundo.arquivo === arquivo) return;
        window.EnzoMusicas?.parar();
        sumir(fundo);
        fundo = new Audio(arquivo);
        fundo.arquivo = arquivo;
        fundo.loop = a.repetir;
        fundo.volume = a.volume;
        tocar(fundo);
        acordar();
    }
    // Abriu uma música do gibi (botão ou discografia): a música de fundo dá lugar.
    window.EnzoMusicas?.audio.addEventListener('play', () => { sumir(fundo); fundo = null; acordar(); });
    window.EnzoMusicas?.audio.addEventListener('pause', () => acordar());
    window.EnzoMusicas?.audio.addEventListener('ended', () => acordar());

    function pararSons() {
        sons.forEach(calar);
        sons.clear();
        sumir(fundo);
        fundo = null;
        for (const t of trilhas) t.calada = true;   // volta quando a página sair da tela e aparecer de novo
        acordar();
    }

    // ------------------------------------------------------------ trilha das páginas
    // O som fica grudado na página: começa quando ela aparece e, conforme ela sai da tela, fica mais baixo, abafado e,
    // pela distância que cresce (um atraso variável), com o tom do efeito Doppler. Web Audio porque o iPhone não deixa
    // a página mudar o volume de um <audio>.
    const DISTANCIA = 0.07;       // segundos de atraso com a página quase fora da tela: quanto maior, mais o tom muda
    let trilhas = [];             // { area, acao, primeira, ultima, audio, atraso, filtro, ganho, perto, parou, calada, acabou, presa }
    let mesa = null;              // AudioContext
    let quadro = 0;
    let pausaTimer = 0;
    let obsTamanho = null;
    let botaoSom = null;
    let mudo = false;
    try { mudo = localStorage.getItem('enzo-trilha-muda') === '1'; } catch { /* sem armazenamento: com som */ }

    const limitar = (v) => Math.min(1, Math.max(0, v));
    const outraMusica = () => Boolean((fundo && !fundo.paused) || (window.EnzoMusicas && !window.EnzoMusicas.audio.paused)
        || document.querySelector('#areas-camada :is(video, iframe)'));
    /** Começa a tocar. Barrado pelo navegador: espera um toque (`presa`); arquivo que não abre: desiste até a página voltar. */
    function iniciar(t) {
        t.abrindo = true;
        t.audio.play().then(() => {
            t.presa = false;
            if (t.longe > 0) { t.audio.pause(); t.audio.currentTime = 0; }   // só foi liberada: começa quando a página chegar
        }, (erro) => {
            if (erro.name === 'NotAllowedError') t.presa = true;
            else if (erro.name !== 'AbortError') { t.acabou = true; t.presa = false; }
        }).finally(() => { t.abrindo = false; acordar(); });
    }
    const acordar = () => { if (trilhas.length) quadro ||= requestAnimationFrame(ouvir); };

    function criarTrilha(area, paginas) {
        const acao = area.acoes[0];
        const cobertas = [...paginas].filter(([n]) => n >= area.pagina && n <= acao.ate).sort((x, y) => x[0] - y[0]);
        if (!cobertas.length) return;
        mesa ??= new (window.AudioContext || window.webkitAudioContext)();
        mesa.onstatechange = acordar;
        const audio = new Audio();
        audio.preload = 'none';
        audio.src = url(acao.arquivo);
        audio.loop = acao.repetir;
        const atraso = mesa.createDelay(0.5), filtro = mesa.createBiquadFilter(), ganho = mesa.createGain();
        filtro.type = 'lowpass';
        ganho.gain.value = 0;
        mesa.createMediaElementSource(audio).connect(atraso).connect(filtro).connect(ganho).connect(mesa.destination);
        const t = { area, acao, primeira: cobertas[0][1], ultima: cobertas.at(-1)[1], audio, atraso, filtro, ganho, perto: -1 };
        audio.addEventListener('ended', () => { t.acabou = true; });
        trilhas.push(t);
    }

    /** Quanto a página ocupa do que poderia ocupar da tela: 1 = à vista (com uma folga de 20%), 0 = fora. */
    function presenca(t, tela) {
        const topo = t.primeira.getBoundingClientRect().top, base = t.ultima.getBoundingClientRect().bottom;
        t.longe = Math.max(topo - tela.bottom, tela.top - base);
        return limitar((Math.min(base, tela.bottom) - Math.max(topo, tela.top)) / (0.8 * Math.min(tela.height, base - topo || 1)));
    }

    function ouvir() {
        quadro = 0;
        clearTimeout(pausaTimer);
        pausaTimer = 0;
        if (!palco || !trilhas.length) return;
        const tela = palco.viewport.getBoundingClientRect(), calar = mudo || document.hidden || outraMusica();
        const agoraMs = performance.now();
        let maior = 0, esperaPausa = 0;
        for (const t of trilhas) {
            const perto = presenca(t, tela), { audio } = t;
            if (!perto) t.calada = t.acabou = false;
            else if (t.calada || t.acabou) { /* espera a página sair e voltar */ } else maior = Math.max(maior, perto);
            if (t.longe < tela.height * 2 && audio.preload === 'none') audio.preload = 'auto';
            const toca = perto > 0 && !calar && !t.calada && !t.acabou && !t.presa && mesa.state === 'running';
            if (toca && audio.paused && !t.abrindo) iniciar(t);
            const alvo = toca ? perto : 0;
            if (Math.abs(alvo - t.perto) > 0.003 || (alvo === 0) !== (t.perto === 0)) {
                const agora = mesa.currentTime;
                t.ganho.gain.setTargetAtTime(t.acao.volume * alvo ** 1.6, agora, 0.08);
                t.filtro.frequency.setTargetAtTime(450 * 44 ** alvo, agora, 0.08);
                t.atraso.delayTime.setTargetAtTime(DISTANCIA * (1 - perto), agora, 0.2);
                t.perto = alvo;
            }
            if (toca) { t.parou = 0; if (!audio.paused) contar(t); }
            else if (!audio.paused && !t.abrindo) {
                t.parou ||= agoraMs;
                const falta = 500 - (agoraMs - t.parou);
                if (falta <= 0) audio.pause();   // o volume já chegou a zero
                else esperaPausa = esperaPausa ? Math.min(esperaPausa, falta) : falta;
            }
        }
        mostrarSom(maior);
        if (esperaPausa > 0) pausaTimer = setTimeout(acordar, Math.max(40, esperaPausa + 15));
    }

    function contar(t) {
        if (t.contada || palco.teste) return;
        t.contada = true;
        window.EnzoRastro?.registrar('area', { comicId: t.area.comicId, chapterId: t.area.chapterId, n: t.area.pagina, alvo: t.area.id });
    }

    /** O navegador só deixa tocar depois de um toque; no Safari (todo iPhone) cada <audio> precisa começar dentro dele. */
    const SAFARI = /Apple/.test(navigator.vendor);
    let liberadoEm = 0;
    function liberar(e) {
        if (!trilhas.length || (mesa.state === 'running' && !trilhas.some((t) => t.presa))) return;
        if (mudo && !botaoSom?.contains(e.target)) return;
        if (!mudo) liberadoEm = e.timeStamp;
        mesa.resume().then(acordar, () => {});
        for (const t of trilhas) if (t.audio.paused && !t.abrindo && (SAFARI || t.presa || !(t.longe > 0))) iniciar(t);
    }
    for (const t of ['pointerup', 'touchend', 'click', 'keydown']) document.addEventListener(t, liberar, true);
    document.addEventListener('scroll', acordar, { capture: true, passive: true });
    window.addEventListener('resize', acordar);
    document.addEventListener('visibilitychange', () => { if (document.hidden) for (const t of trilhas) t.audio.pause(); else acordar(); });

    /** Botão de ligar e desligar a trilha: só aparece com uma página que tem trilha na tela. */
    function mostrarSom(perto) {
        if (!perto) { if (botaoSom) botaoSom.hidden = true; return; }
        if (!botaoSom) {
            botaoSom = el('button', 'area-som', el('i', 'area-som-icone'), el('span'));
            botaoSom.id = 'area-som';
            botaoSom.type = 'button';
            botaoSom.addEventListener('click', (e) => {
                if (e.timeStamp - liberadoEm < 600) return;   // este toque foi o que liberou o som
                mudo = !mudo;
                try { localStorage.setItem('enzo-trilha-muda', mudo ? '1' : '0'); } catch { /* vale só agora */ }
                acordar();
            });
            document.body.append(botaoSom);
        }
        const estado = mudo ? 'mudo' : mesa.state === 'running' && !trilhas.some((t) => t.presa) ? 'ligado' : 'espera';
        const texto = { mudo: 'Trilha desligada', espera: 'Toque para ouvir a trilha', ligado: palco.teste ? `Trilha: ${Math.round(perto * 100)}%` : 'Trilha ligada' }[estado];
        botaoSom.hidden = false;
        if (botaoSom.dataset.estado !== estado) botaoSom.dataset.estado = estado;
        if (botaoSom.lastChild.textContent !== texto) botaoSom.lastChild.textContent = texto;
    }

    function largarTrilhas() {
        cancelAnimationFrame(quadro);
        quadro = 0;
        clearTimeout(pausaTimer);
        pausaTimer = 0;
        obsTamanho?.disconnect();
        obsTamanho = null;
        for (const t of trilhas) { t.audio.pause(); t.audio.removeAttribute('src'); t.audio.load(); t.ganho.disconnect(); }
        trilhas = [];
        if (botaoSom) botaoSom.hidden = true;
    }

    // ------------------------------------------------------------ coisas que aparecem
    function imagem(a, ctx) {
        const img = el('img', `area-img area-img--${a.entrada}`);
        img.src = url(a.arquivo);
        img.alt = a.legenda || '';
        const legenda = a.legenda ? el('p', 'area-legenda', a.legenda) : null;
        if (a.modo === 'na-area' && ctx.elemento) {
            // Fica presa na página: rola junto e some com um clique.
            return new Promise((ok) => {
                const caixa = el('div', 'area-na-pagina', img, legenda);
                for (const p of ['left', 'top', 'width', 'height']) caixa.style[p] = ctx.elemento.style[p];
                const fim = () => { caixa.remove(); ok(); };
                caixa.addEventListener('click', (e) => { e.stopPropagation(); fim(); });
                ctx.elemento.parentElement.append(caixa);
                if (a.duracao) setTimeout(fim, a.duracao);
            });
        }
        return janela(el('figure', 'area-figura', img, legenda), a.modo === 'tela-cheia' ? 'area-fundo--cheia' : '', { duracao: a.duracao, rotulo: a.legenda || 'Imagem' }).fim;
    }

    function video(a) {
        let v;
        if (a.youtube) {
            v = el('iframe', 'area-video');
            v.src = `https://www.youtube-nocookie.com/embed/${a.youtube}?autoplay=1&rel=0`;
            v.allow = 'autoplay; encrypted-media; fullscreen';
            v.title = 'Vídeo';
        } else {
            v = el('video', 'area-video');
            Object.assign(v, { src: url(a.arquivo), controls: true, autoplay: true, playsInline: true });
        }
        const j = janela(v, a.modo === 'tela-cheia' ? 'area-fundo--cheia' : '', { rotulo: 'Vídeo' });
        v.addEventListener('ended', () => j.fundo.fechar());
        return j.fim;
    }

    function texto(a, ctx) {
        const corpo = el('div', 'area-texto-corpo', a.texto);
        if (a.estilo === 'erro-95') {
            const ok = el('button', 'area-95-botao', 'OK');
            ok.type = 'button';
            const caixa = el('div', 'area-95', el('div', 'area-95-titulo', a.titulo || 'Erro'), el('div', 'area-95-corpo', el('span', 'area-95-icone', '×'), corpo), ok);
            caixa.setAttribute('role', 'alertdialog');
            const fim = mostrar(caixa, { duracao: a.duracao, cliqueFecha: false, foco: ok });
            ok.addEventListener('click', () => caixa.fechar());
            return fim;
        }
        const caixa = el('div', `area-texto area-texto--${a.estilo}`, a.titulo ? el('strong', 'area-texto-titulo', a.titulo) : null, corpo);
        caixa.setAttribute('role', 'status');
        const fim = mostrar(caixa, { duracao: a.duracao });
        const ref = ctx.elemento?.getBoundingClientRect();
        if (a.estilo === 'balao' && ref) {
            // Balão em cima da área; embaixo dela se não couber.
            const largura = caixa.offsetWidth, altura = caixa.offsetHeight, meio = ref.left + ref.width / 2;
            const x = Math.min(innerWidth - largura - 10, Math.max(10, meio - largura / 2));
            const cabe = ref.top - altura - 22 > 10;
            const y = cabe ? ref.top - altura - 22 : Math.min(innerHeight - altura - 10, Math.max(10, ref.bottom + 22));
            Object.assign(caixa.style, { left: `${x}px`, top: `${y}px`, transform: 'none' });
            caixa.classList.toggle('area-texto--embaixo', !cabe);
            caixa.style.setProperty('--ponta', `${Math.min(largura - 32, Math.max(32, meio - x))}px`);
        }
        return fim;
    }

    // ------------------------------------------------------------ perguntas
    const igual = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

    /** Pede a senha; devolve as ações liberadas, ou undefined se a pessoa desistiu. */
    function senha(a, ctx) {
        const campo = el('input', 'area-campo');
        Object.assign(campo, { type: 'text', autocomplete: 'off', maxLength: 80 });
        campo.setAttribute('aria-label', a.pergunta);
        const erro = el('p', 'area-erro');
        erro.setAttribute('role', 'alert');
        const enviar = el('button', 'area-botao', 'Responder');
        const form = el('form', 'area-pergunta', el('p', 'area-pergunta-texto', a.pergunta), campo, erro, enviar);
        const { fundo, fim } = janela(form, '', { cliqueFecha: false, foco: campo, rotulo: a.pergunta });
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (!campo.value.trim() || enviar.disabled) return;
            enviar.disabled = true;
            erro.textContent = '';
            try {
                // Na prévia do painel a resposta está aqui mesmo; no site só o servidor sabe.
                const r = ctx.previa
                    ? { certo: igual(campo.value) === igual(a.resposta), acoes: [] }
                    : await window.EnzoApi.exigir(`/api/site/areas/${ctx.area.id}/senha`, { resposta: campo.value, passo: a.passo });
                if (r.certo) { fundo.fechar(r.acoes); return; }
                erro.textContent = a.erro || 'Não é isso. Tente de novo!';
                form.classList.remove('area-errou');
                void form.offsetWidth;
                form.classList.add('area-errou');
                campo.select();
            } catch (falha) {
                erro.textContent = falha.message;
            } finally { enviar.disabled = false; }
        });
        return fim;
    }

    function escolha(a) {
        const botoes = a.opcoes.map((o, i) => {
            const b = el('button', 'area-botao', o.texto);
            b.type = 'button';
            b.addEventListener('click', () => fundo.fechar(i));
            return b;
        });
        const { fundo, fim } = janela(el('div', 'area-pergunta', el('p', 'area-pergunta-texto', a.pergunta), el('div', 'area-opcoes', ...botoes)), '', { cliqueFecha: false, foco: botoes[0], rotulo: a.pergunta });
        return fim;
    }

    // ------------------------------------------------------------ efeitos
    const PARTICULAS = { confete: 70, macarrao: 46, neve: 60 };
    const CORES = ['#ffd600', '#e65100', '#1084d0', '#2e9e4f', '#d7263d'];

    function efeito(a, ctx) {
        const duracao = a.duracao || 1500;
        if (calmo() && a.efeito !== 'escuro') return;
        const quantas = PARTICULAS[a.efeito] || 0;
        if (quantas || a.efeito === 'flash' || a.efeito === 'escuro') {
            const no = el('div', `area-efeito area-efeito--${a.efeito}`);
            no.style.setProperty('--duracao', `${duracao}ms`);
            for (let i = 0; i < quantas; i++) {
                const p = el('i');
                p.style.left = `${Math.random() * 100}%`;
                const vars = {
                    cor: CORES[i % CORES.length], giro: `${Math.round(Math.random() * 900 - 450)}deg`, vento: `${Math.round(Math.random() * 160 - 80)}px`,
                    t: `${(0.55 + Math.random() * 0.45) * duracao}ms`, espera: `${Math.random() * 0.35 * duracao}ms`, tam: 0.7 + Math.random() * 0.8,
                };
                for (const [k, v] of Object.entries(vars)) p.style.setProperty(`--${k}`, v);
                no.append(p);
            }
            camada().append(no);
            setTimeout(() => no.remove(), quantas ? duracao * 1.4 : duracao);
            return;
        }
        const alvo = palco.container;
        const classe = `area-treme--${a.efeito}`;
        alvo.style.setProperty('--duracao', `${duracao}ms`);
        if (a.efeito === 'zoom' && ctx.elemento) {
            const r = ctx.elemento.getBoundingClientRect(), b = alvo.getBoundingClientRect();
            alvo.style.transformOrigin = `${r.left + r.width / 2 - b.left}px ${r.top + r.height / 2 - b.top}px`;
        }
        alvo.classList.remove(classe);
        void alvo.offsetWidth;
        alvo.classList.add(classe);
        setTimeout(() => { alvo.classList.remove(classe); alvo.style.transformOrigin = ''; }, duracao);
    }

    // ------------------------------------------------------------ andar pelo site
    function irPagina(n, suave = true) {
        const alvo = palco?.paginas.get(n);
        if (!alvo) return;
        const v = palco.viewport;
        v.dispatchEvent(new Event('wheel'));   // conta como "o leitor mexeu": não pula para a página salva na conta
        const topo = alvo.getBoundingClientRect().top - v.getBoundingClientRect().top + v.scrollTop - (parseFloat(getComputedStyle(v).paddingTop) || 0);
        v.scrollTo({ top: topo, behavior: suave && !calmo() ? 'smooth' : 'auto' });
    }

    function abrirLink(a) {
        if (!a.novaAba) { location.href = a.url; return; }
        // Sem toque recente o navegador bloqueia a aba nova: oferece um botão.
        if (navigator.userActivation && !navigator.userActivation.isActive) {
            const ir = el('a', 'area-botao', 'Abrir');
            Object.assign(ir, { href: a.url, target: '_blank', rel: 'noopener' });
            const { fundo } = janela(el('div', 'area-pergunta', el('p', 'area-pergunta-texto', 'Tem um link aqui. Quer abrir?'), ir), '', { foco: ir, rotulo: 'Abrir link' });
            ir.addEventListener('click', () => fundo.fechar());
            return;
        }
        window.open(a.url, '_blank', 'noopener');
    }

    /** O que sairia da página ou gravaria algo: na prévia só avisa. */
    const SO_AVISA = {
        'ir-pagina': (a) => `Aqui o leitor vai para ${a.pagina < 0 ? 'a capa' : `a página ${a.pagina + 1}`}.`,
        'ir-capitulo': (a) => `Aqui o leitor abre outro capítulo (${a.comicId}, ${a.chapterId}).`,
        link: (a) => `Aqui abre: ${a.url}`,
        conquista: (a) => `Aqui o leitor ganha a conquista "${window.EnzoConquistas?.definicao(a.conquista)?.titulo || a.conquista}".`,
    };

    const ACOES = {
        som, musica, imagem, video, texto, efeito,
        'parar-som': pararSons,
        vibrar: (a) => { navigator.vibrate?.(a.duracao); },
        'ir-pagina': (a) => irPagina(a.pagina),
        'ir-capitulo': (a) => {
            const q = new URLSearchParams({ comic: a.comicId, chapter: a.chapterId });
            if (Number.isInteger(a.pagina)) q.set('pagina', a.pagina);
            location.href = `reader.html?${q}`;
        },
        link: abrirLink,
        conquista: async (a) => {
            const conta = window.EnzoConta;
            if (conta && await conta.conquista(a.conquista)) conta.anunciarConquista(a.conquista);
        },
        copiar: async (a) => {
            try { await navigator.clipboard.writeText(a.texto); aviso(a.aviso || 'Copiado!'); } catch { aviso('Não deu para copiar neste navegador.'); }
        },
        'mostrar-area': (a, ctx) => {
            const alvo = palco.porId.get(a.area);
            if (!alvo) { if (ctx.previa) aviso('Aqui aparece uma área que não está neste teste.'); return; }
            alvo.hidden = false;
            alvo.classList.add('area-revelada');
        },
        senha: async (a, ctx) => {
            const resto = await senha(a, ctx);
            return resto ? rodar(resto, { ...ctx, base: (a.passo ?? 0) + 1 }) : 'parar';
        },
        escolha: async (a, ctx) => {
            const i = await escolha(a);
            return i === undefined ? 'parar' : rodar(a.opcoes[i].acoes, { ...ctx, base: 0, antes: `${ctx.passo}.${i}.` });
        },
        sorteio: (a, ctx) => {
            const i = Math.floor(Math.random() * a.opcoes.length);
            return rodar(a.opcoes[i].acoes, { ...ctx, base: 0, antes: `${ctx.passo}.${i}.` });
        },
    };
    const SEMPRE_ESPERA = new Set(['senha', 'escolha', 'sorteio', 'conquista', 'copiar']);

    async function rodar(acoes, ctx) {
        for (const [i, a] of acoes.entries()) {
            if (a.atraso) await esperar(a.atraso);
            if (ctx.vez !== vez) return 'parar';
            if (ctx.previa && SO_AVISA[a.tipo] && !(a.tipo === 'ir-pagina' && palco.paginas.has(a.pagina))) { aviso(SO_AVISA[a.tipo](a)); continue; }
            try {
                const fim = ACOES[a.tipo]?.(a, { ...ctx, passo: `${ctx.antes || ''}${ctx.base + i}` });
                if ((SEMPRE_ESPERA.has(a.tipo) || a.esperar) && await fim === 'parar') return 'parar';
            } catch (erro) { console.warn('Área interativa:', a.tipo, erro); }   // uma ação quebrada não derruba as outras
        }
        return null;
    }

    // ------------------------------------------------------------ gatilhos
    const rodando = new Set();
    const memoria = (a) => (a.repeticao === 'sessao' ? window.sessionStorage : window.localStorage);
    const jaFoi = (a) => {
        if (a.repeticao === 'sempre') return false;
        try { return memoria(a).getItem(`enzo-area:${a.id}`) === '1'; } catch { return false; }
    };
    const marcar = (a) => {
        if (a.repeticao === 'sempre') return;
        try { memoria(a).setItem(`enzo-area:${a.id}`, '1'); } catch { /* sem armazenamento: repete */ }
    };

    async function executar(area, elemento) {
        const previa = palco.teste;
        if (rodando.has(area.id) || (!previa && jaFoi(area))) return;
        rodando.add(area.id);
        if (!previa) {
            marcar(area);
            window.EnzoRastro?.registrar('area', { comicId: area.comicId, chapterId: area.chapterId, n: area.pagina, alvo: area.id });
        }
        const minha = vez;
        try { await rodar(area.acoes, { area, elemento, previa, base: 0, vez }); } finally { if (minha === vez) rodando.delete(area.id); }
    }

    function criar(area) {
        const b = el('button', `area-interativa area-interativa--${area.visual} area-cursor--${area.cursor}`);
        b.type = 'button';
        b.dataset.area = area.id;
        b.hidden = area.oculta;
        b.setAttribute('aria-label', area.rotulo || 'Algo escondido na página');
        if (area.rotulo) b.title = area.rotulo;
        const { x, y, l, a } = area.caixa;
        Object.assign(b.style, { left: `${x}%`, top: `${y}%`, width: `${l}%`, height: `${a}%`, borderRadius: area.forma === 'elipse' ? '50%' : '' });
        const agir = () => executar(area, b);

        if (area.gatilho === 'aparecer') {
            b.tabIndex = -1;
            b.setAttribute('aria-hidden', 'true');
            b.classList.add('area-interativa--passa');   // não rouba o toque da página
            b.agir = agir;
            observador.observe(b);
            return b;
        }
        let ultimo = 0, relogio = 0, inicio = null, toque = false;
        const largar = () => { clearTimeout(relogio); inicio = null; b.classList.remove('area-segurando'); };
        b.addEventListener('click', (e) => {
            e.stopPropagation();   // clique na página esconde os controles do leitor
            if (e.detail === 0 || area.gatilho === 'clique' || (area.gatilho === 'passar' && toque)) agir();   // detail 0 = teclado
            else if (area.gatilho === 'duplo') {
                if (e.timeStamp - ultimo < 450) { ultimo = 0; agir(); } else ultimo = e.timeStamp;
            }
        });
        b.addEventListener('pointerdown', (e) => {
            toque = e.pointerType !== 'mouse';
            if (area.gatilho !== 'segurar') return;
            largar();
            inicio = e;
            b.classList.add('area-segurando');
            relogio = setTimeout(() => { largar(); agir(); }, 600);
        });
        if (area.gatilho === 'segurar') {
            for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, largar);
            b.addEventListener('pointermove', (e) => { if (inicio && Math.hypot(e.clientX - inicio.clientX, e.clientY - inicio.clientY) > 12) largar(); });
            b.addEventListener('contextmenu', (e) => { if (toque) e.preventDefault(); });
        }
        if (area.gatilho === 'passar') {
            let antes = -Infinity;
            b.addEventListener('pointerenter', (e) => {
                if (e.pointerType !== 'mouse' || e.timeStamp - antes < 1200) return;
                antes = e.timeStamp;
                agir();
            });
        }
        return b;
    }

    /** Cria os botões das áreas em cima das páginas e devolve Map(id -> botão). */
    function montar(paginas, areas) {
        observador?.disconnect();
        observador = new IntersectionObserver((vistos) => { for (const v of vistos) if (v.isIntersecting) v.target.agir(); }, { threshold: 0.35 });
        const porId = new Map();
        for (const area of areas) {
            if (area.acoes[0]?.tipo === 'trilha') { criarTrilha(area, paginas); continue; }
            const pagina = paginas.get(area.pagina);
            if (!pagina) continue;
            const b = criar(area);
            porId.set(area.id, b);
            pagina.append(b);
        }
        if (trilhas.length && palco?.container && typeof ResizeObserver === 'function') {
            obsTamanho = new ResizeObserver(acordar);
            obsTamanho.observe(palco.container);
        }
        acordar();
        return porId;
    }

    function parar() {
        vez++;
        rodando.clear();
        pararSons();
        largarTrilhas();
        for (const fechar of [...abertos]) fechar();
        document.getElementById('areas-camada')?.replaceChildren();
        document.querySelectorAll('.area-na-pagina').forEach((n) => n.remove());
        observador?.disconnect();
    }

    async function abrir(comicId, chapterId, container, viewport, teste = null) {
        parar();
        const minha = vez;
        const paginas = new Map([...container.querySelectorAll('[data-pagina]')].map((p) => [Number(p.dataset.pagina), p]));
        palco = { container, viewport, paginas, porId: new Map(), teste: Boolean(teste) };
        if (teste) {
            enderecoDe = teste.enderecoDe;
            // As imagens dão a altura das páginas: só depois delas dá para ir à página do teste.
            await Promise.all([...container.querySelectorAll('.webtoon-image')].map((i) => { i.loading = 'eager'; return i.complete || new Promise((ok) => { i.onload = i.onerror = ok; }); }));
            irPagina(teste.inicio, false);
            palco.porId = montar(paginas, teste.areas);
            return;
        }
        // Chegou por uma ação "ir para o capítulo" com página marcada.
        const endereco = new URL(location.href);
        const pedida = endereco.searchParams.get('pagina');
        if (pedida !== null) {
            endereco.searchParams.delete('pagina');
            history.replaceState(history.state, '', endereco);
            requestAnimationFrame(() => { if (minha === vez) irPagina(Number(pedida), false); });
        }
        try {
            const r = await window.EnzoApi.pedir(`/api/site/areas?${new URLSearchParams({ comic: comicId, capitulo: chapterId })}`);
            if (minha === vez && r.ok && r.dados?.areas?.length) palco.porId = montar(paginas, r.dados.areas);
        } catch { /* sem API: gibi normal */ }
    }

    window.EnzoAreas = { abrir, parar };
})();
