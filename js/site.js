(() => {
    // AVIF (menor que o WebP com a mesma cara) só em navegador que com certeza abre: Chrome/Edge 121+, Firefox 107+ e Safari 17+.
    const AVIF = CSS.supports('contain-intrinsic-size', '1px') && (CSS.supports('scrollbar-width', 'thin') || !window.chrome);
    /** Versões da imagem, da menor para a maior: [{ width, src }]. */
    const versoes = (info) => {
        if (!AVIF || !info.avif) return info.variants;
        const nome = info.nome ? `assets/web/${info.nome}` : info.variants[0].src.replace(/-\d+\.webp$/, '');
        return info.avif.map((width) => ({ width, src: `${nome}-${width}.avif` }));
    };
    window.applySiteImage = (img, source, sizes = '(max-width: 800px) 100vw, 800px') => {
        const info = window.SiteImages?.[source];
        if (!info) { img.src = source; return; }
        img.dataset.original = source;
        img.width = info.width; img.height = info.height;
        img.sizes = sizes;
        const lista = versoes(info);
        // O navegador arredonda a escolha para baixo; com miniaturas, a folga de 20% garante que nunca falte pixel.
        const folga = lista[0].width < 640 ? 0.8 : 1;
        img.srcset = lista.map(v => `${v.src} ${Math.round(v.width * folga)}w`).join(', ');
        img.src = info.variants[0].src;
    };
    /**
     * Catálogo (data/database.json) só com o que os leitores podem ver (regras em js/lancamentos.js): capítulos
     * escondidos ou agendados não aparecem. Quem publica é o admin, na aba "lançamentos" do terminal (admin.html).
     * Se a API não responder, o que tem `hidden` fica escondido. Um admin vê tudo com `?previa=1` no leitor.
     */
    window.carregarCatalogo = async () => {
        const [resposta, dados] = await Promise.all([
            fetch('data/database.json'),
            fetch('/api/site/revelados', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
        if (!resposta.ok) throw new Error(`Erro HTTP: ${resposta.status}`);
        const db = await resposta.json();
        if (!Array.isArray(db?.comics)) return db;
        window.EnzoAvisosLancamento = dados?.avisos || [];
        if (new URLSearchParams(location.search).get('previa') === '1') {
            const eu = await fetch('/api/auth/me', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
            if (eu?.admin || eu?.cargo === 'moderador') return db;   // admin e moderador leem escondidos com ?previa=1
        }
        return window.Lancamentos ? window.Lancamentos.filtrar(db, dados || {}) : db;
    };
    /** Endereço de uma versão. `largura` = px de CSS em que ela aparece (conta a densidade da tela); sem ela, a de 640 px. */
    window.siteImageUrl = (source, largura) => {
        const info = window.SiteImages?.[source];
        if (!info) return source;
        const lista = versoes(info), precisa = largura ? largura * (window.devicePixelRatio || 1) : 640;
        return (lista.find((v) => v.width >= precisa) || lista.at(-1)).src;
    };
    /**
     * Capas fora do formato 9:16 (ex.: 2:3) não podem ser cortadas: entram
     * inteiras e o espaço que sobra é preenchido pela própria capa desfocada.
     * Retorna true quando aplicou esse modo.
     */
    window.fitCover = (wrapper, source) => {
        const info = window.SiteImages?.[source];
        const letterbox = Boolean(info) && Math.abs(info.width / info.height - 9 / 16) > 0.03;
        wrapper.classList.toggle('cover-letterbox', letterbox);
        // Endereço completo: url() dentro de variável CSS seria lido a partir de css/.
        if (letterbox) wrapper.style.setProperty('--cover-bg', `url('${new URL(siteImageUrl(source), document.baseURI).href}')`);
        return letterbox;
    };
    /**
     * Ícone de gibi: usa assets/ui/<nome>.png quando a arte já existe (o build
     * registra em SiteImages); até lá, mostra o emoji. Lista em docs/ICONES-GIBI.md.
     */
    window.siteIcon = (nome, emoji, className = 'ui-icone', largura = 128) => {
        const source = `assets/ui/${nome}.png`;
        if (window.SiteImages?.[source]) {
            const img = document.createElement('img');
            img.className = className;
            img.alt = '';
            img.src = siteImageUrl(source, largura);
            img.decoding = 'async';
            return img;
        }
        const span = document.createElement('span');
        span.className = className;
        span.setAttribute('aria-hidden', 'true');
        span.textContent = emoji;
        return span;
    };

    // Selos da equipe (api/cargos.js): aparecem ao lado do nome em cartas, fichas, rankings e no fim do capítulo.
    const SELOS = {
        admin: ['Administrador', 'M2 14 1 4l4 4 3-6 3 6 4-4-1 10z'],
        moderador: ['Moderador', 'M8 1l6 2v5c0 4-3 6-6 7-3-1-6-3-6-7V3z'],
        autor: ['Autor', 'M1 15l1.5-5L11 1.5 14.5 5 6 13.5zM2.5 10 6 13.5'],
    };
    /** selos: ['admin' | 'moderador', 'autor']. `curto` = só o desenho (listas apertadas). Devolve null se não há selo. */
    window.siteSelos = (selos, curto = false) => {
        const validos = (selos || []).filter((s) => SELOS[s]);
        if (!validos.length) return null;
        const grupo = document.createElement('span');
        grupo.className = 'selos';
        for (const s of validos) {
            const [nome, desenho] = SELOS[s];
            const selo = document.createElement('span');
            selo.className = `selo-equipe selo-equipe--${s}${curto ? ' selo-equipe--curto' : ''}`;
            selo.title = nome;
            selo.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${desenho}"/></svg><span>${nome}</span>`;
            grupo.append(selo);
        }
        return grupo;
    };

    /** Empilha os avisos: cada um sobe acima dos anteriores (--toast-offset no CSS). */
    function stackToasts() {
        let offset = 0;
        for (const node of document.querySelectorAll('.achievement-popup')) {
            node.style.setProperty('--toast-offset', `${offset}px`);
            if (node.classList.contains('show')) offset += node.offsetHeight + 12;
        }
    }

    /**
     * Aviso de rodapé no estilo recordatório de gibi (conquistas, leitura retomada).
     * { id, icon: [nome, emoji], burst: 'CONQUISTA!', label, text }. Mesmo id não repete.
     */
    window.siteToast = ({ id, icon, burst = '', label = '', text = '' }) => {
        if (id && document.getElementById(id)) return;
        const popup = document.createElement('div');
        if (id) popup.id = id;
        popup.className = 'achievement-popup';
        popup.setAttribute('role', 'status');
        if (burst) {
            const estouro = document.createElement('span');
            estouro.className = 'achievement-burst';
            estouro.textContent = burst;
            popup.appendChild(estouro);
        }
        const icone = document.createElement('div');
        icone.className = 'achievement-icon';
        icone.appendChild(window.siteIcon(icon[0], icon[1]));
        const corpo = document.createElement('div');
        const rotulo = document.createElement('div');
        rotulo.className = 'achievement-label';
        rotulo.textContent = label;
        const texto = document.createElement('div');
        texto.className = 'achievement-text';
        texto.textContent = text;
        corpo.append(rotulo, texto);
        popup.append(icone, corpo);
        document.body.appendChild(popup);
        stackToasts();
        void popup.offsetWidth;
        popup.classList.add('show');
        setTimeout(() => {
            popup.classList.remove('show');
            setTimeout(() => { popup.remove(); stackToasts(); }, 600);
        }, 4200);
    };

    const copy = document.querySelector('[data-pix]');
    copy?.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(copy.dataset.pix);
            copy.textContent = 'Código copiado!';
        } catch {
            const text = document.querySelector('#pix-code');
            text.hidden = false; text.value = copy.dataset.pix; text.focus(); text.select();
            copy.textContent = 'Selecione e copie o código abaixo';
        }
    });
})();
