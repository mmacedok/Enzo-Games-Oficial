// ============================================================================
// Áreas interativas no leitor: caixas (normalmente invisíveis) em cima das páginas que tocam som, mostram imagem,
// mudam de capítulo... Feitas no painel (js/os-areas.js), guardadas no banco (api/areas.js, docs/PAINEL-90.md).
// Se a API não responder, o gibi abre normalmente, só sem as áreas.
//
//   EnzoAreas.abrir(comicId, chapterId, container, viewport)   chamado a cada capítulo (js/reader.core.js)
//   EnzoAreas.montar(paginas, areas, { previa })               paginas: Map(nº da página -> elemento)
//   EnzoAreas.executar(area, elemento, { previa })             roda as ações (o "Testar" do painel usa previa)
//   EnzoAreas.parar()                                          para sons e fecha o que estiver aberto
// ============================================================================
(() => {
    'use strict';

    let vez = 0;                  // muda a cada capítulo: ações atrasadas do anterior não rodam no novo
    let palco = null;             // { container, viewport, paginas, porId }
    let observador = null;
    let trilha = null;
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
    const url = (caminho) => api.enderecoDe(caminho);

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
                setTimeout(() => caixa.remove(), calmo() ? 0 : 160);
                if (foco && antes?.isConnected) antes.focus({ preventScroll: true });
                ok(valor);
            };
            abertos.push(fechar);
            caixa.fechar = fechar;
            if (cliqueFecha) caixa.addEventListener('click', (e) => { if (!e.target.closest('video, iframe, input, a')) fechar(); });
            if (duracao) relogio = setTimeout(fechar, duracao);
            camada().append(caixa);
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
        const passo = audio.volume / 12;
        const t = setInterval(() => {
            if (audio.volume <= passo) { clearInterval(t); audio.pause(); } else audio.volume -= passo;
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
        if (trilha && !trilha.paused && trilha.arquivo === arquivo) return;
        window.EnzoMusicas?.parar();
        sumir(trilha);
        trilha = new Audio(arquivo);
        trilha.arquivo = arquivo;
        trilha.loop = a.repetir;
        trilha.volume = a.volume;
        tocar(trilha);
    }
    // Abriu uma música do gibi (botão ou discografia): a trilha da área dá lugar.
    window.EnzoMusicas?.audio.addEventListener('play', () => { sumir(trilha); trilha = null; });

    function pararSons() {
        sons.forEach(calar);
        sons.clear();
        sumir(trilha);
        trilha = null;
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
        const alvo = ctx.palco || palco?.container || document.body;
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
            const alvo = (ctx.porId || palco?.porId)?.get(a.area);
            if (!alvo) { if (ctx.previa) aviso('Aqui aparece a outra área.'); return; }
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
            if (ctx.previa && SO_AVISA[a.tipo]) { aviso(SO_AVISA[a.tipo](a)); continue; }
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

    async function executar(area, elemento, { previa = false, palco: onde = null, porId = null } = {}) {
        if (rodando.has(area.id) || (!previa && jaFoi(area))) return;
        rodando.add(area.id);
        if (!previa) {
            marcar(area);
            window.EnzoRastro?.registrar('area', { comicId: area.comicId, chapterId: area.chapterId, n: area.pagina, alvo: area.id });
        }
        const minha = vez;
        try { await rodar(area.acoes, { area, elemento, previa, palco: onde, porId, base: 0, vez }); } finally { if (minha === vez) rodando.delete(area.id); }
    }

    function criar(area, opcoes) {
        const b = el('button', `area-interativa area-interativa--${area.visual} area-cursor--${area.cursor}`);
        b.type = 'button';
        b.dataset.area = area.id;
        b.hidden = area.oculta;
        b.setAttribute('aria-label', area.rotulo || 'Algo escondido na página');
        if (area.rotulo) b.title = area.rotulo;
        const { x, y, l, a } = area.caixa;
        Object.assign(b.style, { left: `${x}%`, top: `${y}%`, width: `${l}%`, height: `${a}%`, borderRadius: area.forma === 'elipse' ? '50%' : '' });
        const agir = () => executar(area, b, opcoes);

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
    function montar(paginas, areas, opcoes = {}) {
        observador?.disconnect();
        observador = new IntersectionObserver((vistos) => { for (const v of vistos) if (v.isIntersecting) v.target.agir(); }, { threshold: 0.35 });
        const porId = new Map();
        for (const area of areas) {
            const pagina = paginas.get(area.pagina);
            if (!pagina) continue;
            const b = criar(area, { ...opcoes, porId });
            porId.set(area.id, b);
            pagina.append(b);
        }
        return porId;
    }

    function parar() {
        vez++;
        rodando.clear();
        pararSons();
        for (const fechar of [...abertos]) fechar();
        document.getElementById('areas-camada')?.replaceChildren();
        document.querySelectorAll('.area-na-pagina').forEach((n) => n.remove());
        observador?.disconnect();
    }

    async function abrir(comicId, chapterId, container, viewport) {
        parar();
        const minha = vez;
        const paginas = new Map([...container.querySelectorAll('.page-wrapper:not(.cover-wrapper)')].map((p, i) => [i, p]));
        const capa = container.querySelector('.cover-wrapper');
        if (capa) paginas.set(-1, capa);
        palco = { container, viewport, paginas, porId: new Map() };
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

    const api = { abrir, montar, executar, parar, enderecoDe: (caminho) => caminho };
    window.EnzoAreas = api;
})();
