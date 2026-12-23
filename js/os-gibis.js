// ============================================================================
// Programa "Gibis" do Enzo OS: a estante de todos os gibis e capítulos, com troca de páginas e capas UMA A UMA
// (ou várias de uma vez, de um jeito que vira um commit só). API: POST /api/admin/gibis/trocar (api/upload.js).
// Escolha a imagem nova (ou arraste o arquivo em cima da página), confira lado a lado e publique.
// Também carrega o programa Upload (js/admin-upload.js) com o visual do sistema.
// ============================================================================
(() => {
    'use strict';
    const EXT = /\.(png|jpe?g|webp|gif)$/i;

    let imagens = null;   // data/images.json: caminho original -> variantes webp (miniaturas leves)
    const miniUrl = (caminho) => {
        if (!caminho) return '';
        const v = imagens?.[caminho]?.variants;
        const src = v?.length ? v[0].src : caminho;
        return encodeURI(src);
    };

    async function enviarArquivo(file) {
        if (file._enzo) return file._enzo;
        const r = await fetch('/api/admin/upload/arquivo', { method: 'POST', headers: { 'X-Enzo-Upload': '1' }, body: file, credentials: 'same-origin' });
        const dados = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`${file.name}: ${dados.error || r.status}`);
        file._enzo = { sha: dados.sha, ext: dados.ext };
        return file._enzo;
    }

    // ---------------------------------------------------------------- Gibis
    /** Quadro "Autores" de um capítulo: o crédito que aparece para os leitores no fim do gibi. Só o administrador muda. */
    function quadroAutores(c, k, dados, admin) {
        const { el, botao, api, cartao, alertar } = window.EnzoOS.util;
        const chave = `${c.id}/${k.id}`;
        const linhas = el('div', 'creditos');
        const estado = el('span', 'suave');
        let lista = [...(dados.creditos.find((x) => x.c === chave)?.autores || [])];
        const guardar = async () => {
            estado.textContent = 'Salvando…';
            try {
                await api('/api/admin/autores', { comic: c.id, capitulo: String(k.id), autores: lista.map(({ id, papel }) => ({ id, papel })) });
                dados.creditos = [...dados.creditos.filter((x) => x.c !== chave), { c: chave, autores: lista }];
                estado.textContent = 'Salvo. Já aparece no fim do capítulo.';
            } catch (x) { estado.textContent = ''; alertar(x.message); }
        };
        function desenhar() {
            linhas.replaceChildren(...(lista.length ? lista.map((a) => {
                if (!admin) return el('div', 'credito', [el('b', '', a.name), el('span', 'suave', a.papel)]);
                const papel = Object.assign(el('input', 'campo'), { value: a.papel || '', maxLength: 40, placeholder: 'O que fez (Roteiro, Arte…)' });
                papel.setAttribute('aria-label', `O que ${a.name} fez`);
                papel.addEventListener('change', () => { lista = lista.map((x) => (x.id === a.id ? { ...x, papel: papel.value.trim() } : x)); guardar(); });
                return el('div', 'credito', [el('b', '', a.name), papel, botao('Tirar', () => { lista = lista.filter((x) => x.id !== a.id); desenhar(); guardar(); })]);
            }) : [el('p', 'suave', 'Ninguém creditado: o fim do capítulo sai sem autor.')]));
            if (!admin) return;
            const fora = dados.pessoas.filter((p) => !lista.some((a) => a.id === p.id));
            if (!dados.pessoas.length) linhas.append(el('p', 'suave', 'Para creditar alguém, abra o perfil da pessoa em Contas e clique em "Tornar autor".'));
            if (!fora.length) return;
            const mais = el('select', 'campo');
            mais.setAttribute('aria-label', 'Adicionar autor');
            mais.append(new Option('Adicionar autor…', ''), ...fora.map((p) => new Option(p.name, p.id)));
            mais.addEventListener('change', () => { lista = [...lista, { ...fora.find((p) => p.id === mais.value), papel: '' }]; desenhar(); guardar(); });
            linhas.append(el('div', 'credito', mais));
        }
        desenhar();
        return cartao('Autores', linhas, estado);
    }

    /** Soma uma pessoa em vários gibis de uma vez. A série principal conta como um gibi só. */
    function quadroVarios(comics, dados, aoMudar) {
        const { el, botao, api, alertar, n } = window.EnzoOS.util;
        const de = (c) => (c.chapters || []).map((k) => `${c.id}/${k.id}`);
        const serie = comics.filter((c) => c.featured);
        const grupos = [...(serie.length ? [{ nome: 'Enzo Games (série principal)', caps: serie.flatMap(de) }] : []), ...comics.filter((c) => !c.featured).map((c) => ({ nome: c.title, caps: de(c) }))];
        const autoresDe = new Map(dados.creditos.map((x) => [x.c, x.autores]));
        const caixas = grupos.map((g) => {
            const i = Object.assign(el('input'), { type: 'checkbox' });
            const nomes = [...new Set(g.caps.flatMap((c) => (autoresDe.get(c) || []).map((a) => a.name)))];
            const sem = g.caps.filter((c) => !autoresDe.get(c)?.length).length;
            return { ...g, i, sem, no: el('label', 'up-check', [i, el('span', '', [el('b', '', g.nome), ' ', el('span', 'suave', [nomes.join(', '), sem ? `${n(sem)} sem autor` : ''].filter(Boolean).join(' · '))])]) };
        });
        const quem = el('select', 'campo'), papel = Object.assign(el('input', 'campo'), { maxLength: 40, placeholder: 'O que fez (opcional)' });
        quem.setAttribute('aria-label', 'Autor');
        papel.setAttribute('aria-label', 'O que fez');
        quem.append(new Option('Quem fez…', ''), ...dados.pessoas.map((p) => new Option(p.name, p.id)));
        const bDar = botao('Dar crédito', async () => {
            const capitulos = caixas.filter((x) => x.i.checked).flatMap((x) => x.caps);
            if (!quem.value || !capitulos.length) { alertar('Escolha a pessoa e marque pelo menos um gibi.'); return; }
            bDar.disabled = true;
            try { await api('/api/admin/autores/varios', { usuario: quem.value, papel: papel.value, capitulos }); await aoMudar(); } catch (x) { alertar(x.message); } finally { bDar.disabled = false; }
        }, 'btn principal');
        const quadro = el('details', 'grupo', [el('summary', '', 'Dar crédito em vários gibis de uma vez'),
            dados.pessoas.length ? '' : el('p', 'suave', 'Primeiro, abra o perfil da pessoa em Contas e clique em "Tornar autor".'),
            el('div', 'creditos-varios', caixas.map((x) => x.no)),
            el('div', 'ferramentas', [botao('Marcar os sem autor', () => caixas.forEach((x) => { x.i.checked = x.sem > 0; })), quem, papel, bDar])]);
        return quadro;
    }

    /** Rascunho vai em WebP com até 1080 px de largura: não passa pelo build que gera as variantes e pesa pouco. */
    async function encolher(file) {
        const bitmap = await createImageBitmap(file);
        const largura = Math.min(1080, bitmap.width);
        const tela = document.createElement('canvas');
        tela.width = largura;
        tela.height = Math.round(bitmap.height * largura / bitmap.width);
        tela.getContext('2d').drawImage(bitmap, 0, 0, tela.width, tela.height);
        bitmap.close();
        const blob = await new Promise((resolve) => tela.toBlob(resolve, 'image/webp', 0.88));
        return new File([blob], file.name, { type: blob.type });
    }

    /** Quadro "Revs" de um capítulo (só admin): versões novas e qual delas todo mundo lê. API: api/revs.js. */
    function quadroRevs(c, k) {
        const { el, botao, api, confirmar } = window.EnzoOS.util;
        const alvo = { comic: c.id, capitulo: String(k.id) };
        const lista = el('div', 'creditos');
        const estado = el('span', 'suave');
        const nome = el('input', 'campo-texto'); nome.placeholder = 'Nome (ex.: v01, primeiro rascunho)'; nome.maxLength = 60;
        const nota = el('input', 'campo-texto'); nota.placeholder = 'Nota para quem lê (opcional)'; nota.maxLength = 200;
        const escolha = el('input'); escolha.type = 'file'; escolha.multiple = true; escolha.accept = 'image/*';
        const padraoSel = el('select');
        padraoSel.setAttribute('aria-label', 'Versão que todo mundo lê');
        const linhaPadrao = el('div', 'ferramentas', [el('span', 'suave', 'Todo mundo lê'), padraoSel]);
        linhaPadrao.hidden = true;
        padraoSel.addEventListener('change', async () => {
            try {
                const r = await api('/api/admin/revs/padrao', { ...alvo, padrao: padraoSel.value || null });
                estado.textContent = r.modo === 'github' ? 'Padrão salvo! Vale no site em cerca de 2 minutos.' : 'Padrão salvo na pasta do projeto.';
            } catch (x) { estado.textContent = x.message; await carregar(); }
        });

        async function carregar() {
            try {
                const { revs, padrao } = await api(`/api/admin/revs?${new URLSearchParams(alvo)}`);
                linhaPadrao.hidden = !revs.length;
                padraoSel.replaceChildren(...[['', 'a última Rev enviada'], ['original', 'o original (antes das Revs)'], ...revs.map((r) => [r.id, `sempre a Rev "${r.nome}"`])].map(([v, t]) => { const o = el('option', '', t); o.value = v; return o; }));
                padraoSel.value = padrao || '';
                lista.replaceChildren(...(revs.length ? revs.map((r) => el('div', 'ferramentas', [el('b', '', r.nome), el('span', 'suave', `${r.paginas.length} pág. · ${new Date(r.criadaEm).toLocaleDateString('pt-BR')}`), botao('apagar', () => apagar(r))])) : [el('p', 'suave', 'Nenhuma Rev neste capítulo.')]));
            } catch (x) { estado.textContent = x.message; }
        }
        async function apagar(rev) {
            if (!await confirmar(`Apagar a Rev "${rev.nome}"?`, 'Apagar')) return;
            try { await api('/api/admin/revs/apagar', { ...alvo, id: rev.id }); await carregar(); } catch (x) { estado.textContent = x.message; }
        }
        const bEnviar = botao('Enviar Rev', async () => {
            const arquivos = [...escolha.files].filter((f) => EXT.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
            if (!nome.value.trim() || !arquivos.length) { estado.textContent = 'Dê um nome e escolha as páginas.'; return; }
            bEnviar.disabled = true;
            try {
                const paginas = [];
                for (const file of arquivos) {
                    estado.textContent = `Enviando páginas… ${paginas.length}/${arquivos.length}`;
                    paginas.push(await enviarArquivo(await encolher(file)));
                }
                estado.textContent = 'Publicando…';
                const r = await api('/api/admin/revs', { ...alvo, nome: nome.value, nota: nota.value, paginas });
                nome.value = ''; nota.value = ''; escolha.value = '';
                estado.textContent = r.modo === 'github' ? 'Rev enviada! Aparece no site em cerca de 2 minutos.' : 'Rev gravada na pasta do projeto.';
                await carregar();
            } catch (x) { estado.textContent = `Não deu: ${x.message || 'o envio falhou'}`; }
            bEnviar.disabled = false;
        }, 'btn on');

        const quadro = el('details', 'cartao', [el('summary', '', 'Revs (versões novas do capítulo)'), linhaPadrao, lista,
            el('p', 'suave', 'Uma Rev é o capítulo inteiro numa versão nova: escolha todas as páginas de uma vez, a ordem segue o nome dos arquivos. Os de verdade podem ler as versões anteriores.'),
            el('div', 'ferramentas', [nome, nota]), el('div', 'ferramentas', [escolha, bEnviar, estado])]);
        quadro.addEventListener('toggle', () => { if (quadro.open) carregar(); }, { once: true });
        return quadro;
    }

    /** admin = também muda o crédito. O Autor só vê os capítulos dele. */
    async function gibis(corpo, admin) {
        const U = window.EnzoOS.util;
        const { el, botao, api } = U;
        const [estadoApi, base, imgs, autores, meus] = await Promise.all([
            api('/api/admin/upload/estado'),
            fetch('data/database.json', { cache: 'no-store' }).then((r) => r.json()),
            fetch('data/images.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
            api('/api/admin/autores'), window.EnzoOS.meusCapitulos(),
        ]);
        imagens = imgs;
        const comics = base.comics.map((c) => (meus ? { ...c, chapters: (c.chapters || []).filter((k) => meus.has(`${c.id}/${k.id}`)) } : c)).filter((c) => !meus || c.chapters.length).sort((a, b) => (b.featured === a.featured ? (a.order || 0) - (b.order || 0) : a.featured ? -1 : 1));
        const msg = el('div', 'msg');
        const palco = el('div');
        corpo.replaceChildren(msg, palco);
        const aviso = (texto, tipo = '') => { msg.className = `msg ${tipo}`; msg.textContent = texto; msg.hidden = !texto; };
        aviso('');
        if (!estadoApi.configurado) aviso('Troca de imagens desligada no site de verdade: falta o segredo GITHUB_TOKEN na Cloudflare (passo a passo em docs/UPLOAD.md).', 'ruim');

        // ---- nível 1: a estante
        function estante() {
            const grade = el('div', 'estante');
            comics.forEach((c) => {
                const capsDoGibi = c.chapters || [];
                const total = capsDoGibi.reduce((s, k) => s + (k.pages || []).length, 0);
                const card = el('button', 'gibi-card');
                card.type = 'button';
                const capa = el('div', 'gibi-capa');
                const capUrl = miniUrl(c.cover);
                if (capUrl) capa.style.backgroundImage = `url("${capUrl}")`;
                card.append(capa, el('b', '', c.title), el('span', 'suave', c.featured ? `série principal · ${total} páginas` : `spin-off · ${capsDoGibi.length} cap. · ${total} pág.`));
                card.addEventListener('click', () => { if (c.featured || capsDoGibi.length === 1) capitulo(c, capsDoGibi[0]); else capitulos(c); });
                grade.append(card);
            });
            palco.replaceChildren(el('p', 'suave', comics.length ? `Escolha um gibi para ver as páginas e trocar imagens${admin ? ', e para dizer quem fez' : ''}.` : 'Você ainda não é autor de nenhum capítulo. Publique um, ou peça a um administrador para te creditar.'), admin ? quadroVarios(comics, autores, async () => { Object.assign(autores, await api('/api/admin/autores')); estante(); palco.querySelector('details').open = true; }) : '', grade);
        }

        // ---- nível 2: capítulos de um spin-off
        function capitulos(c) {
            const grade = el('div', 'estante');
            c.chapters.forEach((k) => {
                const card = el('button', 'gibi-card');
                card.type = 'button';
                const capa = el('div', 'gibi-capa');
                const capUrl = miniUrl(k.cover || c.cover);
                if (capUrl) capa.style.backgroundImage = `url("${capUrl}")`;
                card.append(capa, el('b', '', `Capítulo ${k.id}`), el('span', 'suave', `${k.title || ''} · ${(k.pages || []).length} pág.`));
                card.addEventListener('click', () => capitulo(c, k));
                grade.append(card);
            });
            palco.replaceChildren(el('div', 'ferramentas', [botao('← Estante', estante), el('b', '', c.title)]), grade);
        }

        // ---- nível 3: as páginas de um capítulo
        function capitulo(c, k) {
            const voltar = c.featured || c.chapters.length === 1 ? estante : () => capitulos(c);
            const itens = [];
            const capaPath = k.cover || (c.featured ? c.cover : null);
            if (capaPath) itens.push({ path: capaPath, rotulo: 'CAPA' });
            (k.pages || []).forEach((p, i) => itens.push({ path: p, rotulo: `Pág. ${i + 1}`, n: i + 1 }));
            const areasPor = new Map();   // nº da página (-1 = capa) -> quantas áreas interativas
            const abrirAreas = (pagina) => window.EnzoOS.abrir('areas', { comicId: c.id, chapterId: String(k.id), pagina });
            api(`/api/admin/areas?${new URLSearchParams({ comic: c.id, capitulo: k.id })}`).then(({ areas }) => {
                areas.forEach((a) => areasPor.set(a.pagina, (areasPor.get(a.pagina) || 0) + 1));
                if (areas.length) desenhar();
            }).catch(() => { /* sem a contagem, o botão continua */ });
            const trocas = new Map();   // path -> File
            const enviadas = new Map(); // path -> blob url (já publicada)
            const bPublicar = botao('', publicar, 'btn on');
            const bLimpar = botao('Descartar trocas', () => { trocas.clear(); desenhar(); });
            const zona = el('div', 'zona-solta', 'Solte aqui vários arquivos de uma vez: o número no nome decide a página (PAG3.png troca a página 3; "capa" troca a capa).');
            const grade = el('div', 'paginas');
            const topo = el('div', 'ferramentas', [botao('← Voltar', voltar), el('b', '', `${c.title}${c.featured ? '' : ` · capítulo ${k.id}`}`), el('span', 'suave', `${itens.length} imagens`)]);
            const barra = el('div', 'ferramentas', [bPublicar, bLimpar]);
            palco.replaceChildren(topo, quadroAutores(c, k, autores, admin), admin ? quadroRevs(c, k) : '', barra, zona, grade);

            const urlDe = (file) => (file._url ??= URL.createObjectURL(file));
            function propor(item, file) {
                if (!file || !EXT.test(file.name)) { aviso(`"${file?.name || 'arquivo'}" não é imagem (png, jpg, webp ou gif).`, 'ruim'); return; }
                trocas.set(item.path, file); desenhar();
            }
            function escolher(item) {
                const i = el('input'); i.type = 'file'; i.accept = 'image/*';
                i.addEventListener('change', () => propor(item, i.files[0]));
                i.click();
            }
            function desenhar() {
                bPublicar.textContent = trocas.size ? `Publicar ${trocas.size} troca${trocas.size > 1 ? 's' : ''}` : 'Nenhuma troca ainda';
                bPublicar.disabled = !trocas.size || !estadoApi.configurado;
                bLimpar.disabled = !trocas.size;
                grade.replaceChildren(...itens.map((item) => {
                    const nArea = item.n ? item.n - 1 : -1;
                    const nova = trocas.get(item.path);
                    const publicada = enviadas.get(item.path);
                    const t = el('figure', `pag${nova ? ' pag--nova' : ''}${publicada ? ' pag--ok' : ''}${item.n ? '' : ' pag--capa'}`);
                    const im = el('img'); im.loading = 'lazy'; im.alt = item.rotulo; im.src = nova ? urlDe(nova) : publicada || miniUrl(item.path);
                    im.addEventListener('click', () => ampliar(item));
                    const leg = el('figcaption', '', [el('b', '', item.rotulo), nova ? el('span', 'tag', 'NOVA') : publicada ? el('span', 'tag ok', 'enviada') : '']);
                    const acoes = el('div', 'pag-acoes', [botao(nova ? 'outra…' : 'trocar…', () => escolher(item)), nova ? botao('desfazer', () => { trocas.delete(item.path); desenhar(); }) : '', botao(areasPor.get(nArea) ? `áreas (${areasPor.get(nArea)})` : 'áreas', () => abrirAreas(nArea))]);
                    t.append(im, leg, acoes);
                    ['dragenter', 'dragover'].forEach((ev) => t.addEventListener(ev, (e) => { e.preventDefault(); t.classList.add('sobre'); }));
                    ['dragleave', 'drop'].forEach((ev) => t.addEventListener(ev, () => t.classList.remove('sobre')));
                    t.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); propor(item, e.dataTransfer.files[0]); });
                    return t;
                }));
            }

            // vários de uma vez: o número no nome diz a página
            ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('sobre'); }));
            ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove('sobre')));
            zona.addEventListener('drop', (e) => {
                e.preventDefault();
                const naoCasou = [];
                [...e.dataTransfer.files].filter((f) => EXT.test(f.name)).forEach((f) => {
                    const base = f.name.replace(EXT, '');
                    const num = (base.match(/(\d+)\D*$/) || [])[1];
                    const alvo = /capa|cover/i.test(base) ? itens.find((x) => !x.n) : itens.find((x) => x.n === Number(num));
                    if (alvo) trocas.set(alvo.path, f); else naoCasou.push(f.name);
                });
                desenhar();
                aviso(naoCasou.length ? `Não achei a página de: ${naoCasou.join(', ')}` : '', naoCasou.length ? 'ruim' : '');
            });

            // ver grande: a atual e (se houver) a nova lado a lado
            function ampliar(item) {
                const fundo = el('div', 'up-modal');
                const nova = trocas.get(item.path);
                const par = el('div', 'comparar');
                const lado = (rotulo, src) => { const f = el('figure'); const i = el('img'); i.src = src; f.append(i, el('figcaption', '', rotulo)); return f; };
                par.append(lado(`${item.rotulo} (atual)`, encodeURI(item.path)));
                if (nova) par.append(lado('nova', urlDe(nova)));
                const fechar = botao('fechar', () => fundo.remove());
                fundo.append(par, el('div', 'up-modal-barra', [botao('trocar…', () => { fundo.remove(); escolher(item); }), fechar]));
                fundo.addEventListener('click', (e) => { if (e.target === fundo) fundo.remove(); });
                document.body.append(fundo);
                // a imagem original pode não estar no ar (só as webp): cai para a miniatura
                par.querySelector('img').addEventListener('error', (e) => { e.target.src = miniUrl(item.path); }, { once: true });
            }

            async function publicar() {
                bPublicar.disabled = true;
                try {
                    const lista = [...trocas.entries()];
                    const pronta = [];
                    let feitas = 0;
                    for (const [path, file] of lista) {
                        aviso(`Enviando imagens… ${feitas}/${lista.length}`);
                        const r = await enviarArquivo(file);
                        pronta.push({ path, ...r });
                        feitas++;
                    }
                    aviso('Publicando…');
                    const r = await api('/api/admin/gibis/trocar', { trocas: pronta });
                    lista.forEach(([path, file]) => enviadas.set(path, urlDe(file)));
                    trocas.clear();
                    aviso(r.modo === 'github'
                        ? `Pronto! ${r.trocadas} imagem(ns) trocada(s). O site atualiza sozinho em cerca de 2 minutos (deploy da Cloudflare).`
                        : `Gravado na pasta do projeto (${r.trocadas}). Falta rodar "npm run build" e o push.`, 'ok');
                    desenhar();
                } catch (x) {
                    aviso(`Não deu: ${x.message || 'o envio falhou'}. As imagens que já subiram não se perdem: é só publicar de novo.`, 'ruim');
                    desenhar();
                }
            }
            desenhar();
        }

        estante();
    }

    // ---------------------------------------------------------------- Upload (js/admin-upload.js com o visual do sistema)
    function carregarScript(src) {
        return new Promise((resolve, reject) => {
            if (window.AdminUpload) { resolve(); return; }
            const s = document.createElement('script'); s.src = src;
            s.onload = resolve; s.onerror = () => reject(new Error('não consegui carregar o upload'));
            document.head.append(s);
        });
    }
    async function upload(corpo) {
        const { el, api } = window.EnzoOS.util;
        await carregarScript('js/admin-upload.js?v=2');
        const msg = el('div', 'msg'); msg.hidden = true;
        const dica = el('p', 'suave');
        const palco = el('div');
        corpo.replaceChildren(msg, dica, palco);
        const dizer = (texto, tipo) => { msg.className = `msg ${tipo}`; msg.textContent = texto; msg.hidden = false; msg.scrollIntoView({ block: 'nearest' }); };
        await window.AdminUpload.montar({
            el, pedir: api,
            imprimir: (no) => palco.append(no),
            ok: (t) => dizer(t, 'ok'), erro: (t) => dizer(t, 'ruim'),
            apagado: (t) => { dica.textContent = t; },
            abrirAreas: async (alvo) => {
                // O Autor ganha o crédito (e o acesso às áreas) quando o capítulo é publicado.
                const meus = await window.EnzoOS.meusCapitulos();
                if (meus && !meus.has(`${alvo.comicId}/${alvo.chapterId}`)) { dizer('Publique o capítulo primeiro (pode marcar como escondido): as áreas abrem assim que ele tiver o seu nome.', 'ruim'); return; }
                window.EnzoOS.abrir('areas', alvo);
            },
        });
    }

    window.OsGibis = { gibis, upload };
})();
