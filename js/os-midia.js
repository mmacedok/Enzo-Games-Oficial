// ============================================================================
// Programa "Sons e imagens" do Enzo OS: a biblioteca de arquivos usados pelas áreas interativas (api/midia.js).
//   OsMidia.programa(corpo, jan)   a janela
//   OsMidia.escolher(tipo)         caixa para escolher (ou enviar) um arquivo -> caminho, ou null
//   OsMidia.enviar(tipo, dizer, arquivo)   envia um do computador (abre a caixa do sistema se não vier `arquivo`) -> caminho, ou null
//   OsMidia.url(caminho)           endereço que funciona já: arquivo recém-enviado só entra no site no próximo deploy
// ============================================================================
(() => {
    'use strict';
    const U = () => window.EnzoOS.util;
    const TIPOS = { imagem: { nome: 'Imagens', aceita: 'image/png,image/jpeg,image/webp,image/gif' }, som: { nome: 'Sons', aceita: 'audio/*' }, video: { nome: 'Vídeos', aceita: 'video/mp4,video/webm' } };
    const TUDO = Object.values(TIPOS).map((t) => t.aceita).join(',');
    const locais = new Map();   // caminho -> blob: do arquivo enviado nesta visita
    const url = (caminho) => locais.get(caminho) || encodeURI(caminho || '');

    const tipoDe = (p) => (/\.(mp3|ogg|wav|m4a)$/.test(p) ? 'som' : /\.(mp4|webm)$/.test(p) ? 'video' : 'imagem');

    let tocando = null;
    const calar = () => { tocando?.pause(); tocando = null; };

    /** Envia os arquivos e publica num commit só. Devolve os caminhos. */
    async function enviarTodos(arquivos, dizer) {
        const prontos = [];
        for (const [i, f] of arquivos.entries()) {
            dizer(`Enviando ${i + 1} de ${arquivos.length}: ${f.name}`);
            if (f.size > 15 * 1024 * 1024) throw new Error(`"${f.name}" passa de 15 MB.`);
            const r = await fetch('/api/admin/midia/arquivo', { method: 'POST', headers: { 'X-Enzo-Upload': '1' }, body: f, credentials: 'same-origin' });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(`${f.name}: ${d.error || r.status}`);
            prontos.push({ sha: d.sha, ext: d.ext, nome: f.name });
        }
        dizer('Guardando na biblioteca…');
        const r = await U().api('/api/admin/midia/publicar', { arquivos: prontos });
        r.paths.forEach((p, i) => locais.set(p, URL.createObjectURL(arquivos[i])));
        dizer(r.modo === 'github' ? 'Enviado. No site, o arquivo aparece em cerca de 2 minutos.' : 'Guardado na pasta do projeto.');
        return r.paths;
    }

    /** Monta a biblioteca em `corpo`. Com `escolher`, cada arquivo ganha o botão Usar. */
    async function biblioteca(corpo, { tipo = null, dizer, escolher = null }) {
        const { el, botao, api, n, busca, confirmar, alertar, falhou } = U();
        let filtro = tipo, q = '', dados = { arquivos: [], configurado: true };
        const grade = el('div', 'midia-grade');
        const entrada = Object.assign(el('input'), { type: 'file', multiple: !escolher, hidden: true, accept: tipo ? TIPOS[tipo].aceita : TUDO });
        const bEnviar = botao('Enviar do computador…', () => entrada.click(), 'btn principal');
        const filtros = tipo ? [] : [[null, 'Tudo'], ...Object.entries(TIPOS).map(([id, t]) => [id, t.nome])].map(([id, nome]) => { const b = botao(nome, () => { filtro = id; desenhar(); }); b.dataset.filtro = id ?? ''; return b; });
        const ferr = el('div', 'ferramentas', [bEnviar, entrada, ...filtros, busca('Buscar pelo nome…', (t) => { q = t.toLowerCase(); desenhar(); })]);
        corpo.replaceChildren(ferr, grade);

        function amostra(a) {
            if (a.tipo === 'imagem') return Object.assign(el('img'), { src: url(a.path), alt: '', loading: 'lazy' });
            if (a.tipo === 'video') return Object.assign(el('video'), { src: url(a.path), preload: 'metadata', muted: true, controls: true });
            const b = botao('Ouvir', () => {
                const ligado = b.getAttribute('aria-pressed') === 'true';
                calar();
                grade.querySelectorAll('.midia-ouvir').forEach((o) => { o.setAttribute('aria-pressed', 'false'); o.textContent = 'Ouvir'; });
                if (ligado) return;
                tocando = new Audio(url(a.path));
                b.setAttribute('aria-pressed', 'true'); b.textContent = 'Parar';
                tocando.addEventListener('ended', () => { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Ouvir'; });
                tocando.play().catch(() => { b.setAttribute('aria-pressed', 'false'); b.textContent = 'Não abriu'; });
            }, 'btn midia-ouvir');
            return b;
        }
        function desenhar() {
            for (const b of ferr.querySelectorAll('[data-filtro]')) b.setAttribute('aria-pressed', String(b.dataset.filtro === (filtro ?? '')));
            const lista = dados.arquivos.filter((a) => (!filtro || a.tipo === filtro) && a.nome.toLowerCase().includes(q));
            grade.replaceChildren(...(lista.length ? lista.map((a) => el('div', 'midia-item', [
                el('div', 'midia-amostra', amostra(a)),
                Object.assign(el('span', 'midia-nome', a.nome.replace(/-[0-9a-f]{8}(\.\w+)$/, '$1')), { title: a.path }),
                el('span', 'suave', a.emUso ? `usado ${n(a.emUso)} ${a.emUso === 1 ? 'vez' : 'vezes'}` : a.podeApagar ? 'sem uso' : 'música do site'),
                escolher ? botao('Usar este', () => escolher(a.path), 'btn principal') : a.podeApagar ? botao('Apagar', async () => {
                    if (!await confirmar(`Apagar "${a.nome}" da biblioteca?`, 'Apagar')) return;
                    try { await api('/api/admin/midia/apagar', { path: a.path }); carregar(); } catch (x) { alertar(x.message); }
                }, 'btn perigo') : '',
            ])) : [el('p', 'vazio', q ? 'Nada com esse nome.' : 'Nada aqui ainda. Envie o primeiro arquivo ou solte-o nesta janela.')]));
        }
        async function carregar() {
            try {
                dados = await api('/api/admin/midia');
                // O commit pode demorar a aparecer na listagem: o que acabou de subir entra na mão.
                for (const p of locais.keys()) if (!dados.arquivos.some((a) => a.path === p)) dados.arquivos.push({ path: p, nome: p.split('/').pop(), tipo: tipoDe(p), emUso: 0, podeApagar: true });
                dados.arquivos.sort((a, b) => locais.has(b.path) - locais.has(a.path) || b.podeApagar - a.podeApagar || a.nome.localeCompare(b.nome, 'pt-BR'));
                bEnviar.disabled = !dados.configurado;
                dizer(dados.configurado ? `${n(dados.arquivos.length)} arquivos` : 'Envio desligado: falta o segredo GITHUB_TOKEN na Cloudflare (docs/UPLOAD.md).');
                desenhar();
            } catch (x) { falhou(grade, x); }
        }
        async function receber(arquivos) {
            if (!arquivos.length || bEnviar.disabled) return;
            bEnviar.disabled = true;
            try {
                const paths = await enviarTodos(arquivos, dizer);
                if (escolher && paths.length === 1) { escolher(paths[0]); return; }
                await carregar();
            } catch (x) { dizer(x.message); alertar(x.message); } finally { bEnviar.disabled = false; }
        }
        entrada.addEventListener('change', () => { receber([...entrada.files]); entrada.value = ''; });
        corpo.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); grade.classList.add('sobre'); } });
        corpo.addEventListener('dragleave', () => grade.classList.remove('sobre'));
        corpo.addEventListener('drop', (e) => { e.preventDefault(); grade.classList.remove('sobre'); receber([...e.dataTransfer.files]); });
        await carregar();
    }

    async function programa(corpo, jan) {
        jan.aoFechar(calar);
        const dentro = U().el('div', 'midia-dentro');
        corpo.replaceChildren(dentro);
        await biblioteca(dentro, { dizer: (t) => jan.status(t) });
    }

    async function escolher(tipo) {
        const { el, dialogo } = U();
        const corpo = el('div'), estado = el('p', 'suave');
        const resposta = dialogo({ titulo: { imagem: 'Escolher imagem', som: 'Escolher som ou música', video: 'Escolher vídeo' }[tipo], conteudo: el('div', '', [corpo, estado]), larga: true, botoes: [{ texto: 'Cancelar', valor: null }] });
        const caixa = corpo.closest('dialog');
        biblioteca(corpo, { tipo, dizer: (t) => { estado.textContent = t; }, escolher: (p) => caixa.fechar(p) });
        const p = await resposta;
        calar();
        return p;
    }

    async function enviar(tipo, dizer, arquivo = null) {
        const f = arquivo || await new Promise((ok) => {
            const i = Object.assign(document.createElement('input'), { type: 'file', accept: TIPOS[tipo].aceita });
            i.addEventListener('change', () => ok(i.files[0] || null));
            i.addEventListener('cancel', () => ok(null));
            i.click();
        });
        if (!f) return null;
        const [caminho] = await enviarTodos([f], dizer);
        if (tipoDe(caminho) !== tipo) throw new Error(`"${f.name}" não serve aqui: escolha ${{ imagem: 'uma imagem', som: 'um som', video: 'um vídeo' }[tipo]}.`);
        return caminho;
    }

    window.OsMidia = { programa, escolher, enviar, url };
})();
