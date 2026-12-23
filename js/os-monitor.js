// ============================================================================
// Programa "Monitor" do Enzo OS: tudo o que as pessoas fazem no site (api/eventos.js; a coleta é js/rastro.js).
// Abas: Resumo, Gibis (e cada capítulo página a página), Ações, Ao vivo e Erros.
// ============================================================================
(() => {
    'use strict';
    const U = () => window.EnzoOS.util;
    const SVG = 'http://www.w3.org/2000/svg';
    const PERIODOS = [[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [90, '90 dias']];
    const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
    const PAGINAS = { '/': 'Início', '/index.html': 'Início', '/quarto/': 'Quarto do Enzo Games', '/reader.html': 'Leitor', '/reader': 'Leitor', '/degustador.html': 'Degustador', '/personagens.html': 'Personagens', '/zezoverso.html': 'ZeZoVerso', '/batalha.html': 'Batalha dos Torados', '/enzo64/': 'Enzo 64', '/degustador-de-patos/': 'Degustador de Patos', '/estilingue/': 'Estilingue Torado', '/italos-surfer.html': "Italo's Surfer" };
    const TIPOS = {
        pagina: 'Páginas abertas', capitulo: 'Capítulos abertos', folha: 'Páginas de gibi vistas', fim: 'Capítulos terminados', area: 'Áreas interativas', clique: 'Cliques em botões e links',
        jogo: 'Partidas começadas', musica: 'Músicas e vídeos tocados', busca: 'Buscas', compartilhar: 'Compartilhamentos', saida: 'Links para fora', erro: 'Erros', tempo: 'Medições de tempo', outro: 'Outros',
    };
    const nomePagina = (p) => PAGINAS[p] || (p && PAGINAS[`${p}.html`]) || p || '?';
    const opcoes = { dias: 7, semEquipe: true };

    const duracao = (s) => (s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
    const porcento = (parte, todo) => (todo ? `${Math.round((parte / todo) * 100)}%` : '—');

    // ------------------------------------------------------------ gráficos
    function svg(tag, atributos, ...filhos) {
        const e = document.createElementNS(SVG, tag);
        for (const [k, v] of Object.entries(atributos || {})) e.setAttribute(k, v);
        e.append(...filhos);
        return e;
    }
    /** Teto redondo do eixo: 1, 2, 5, 10, 20, 50... */
    function teto(maximo) {
        const p = 10 ** Math.floor(Math.log10(Math.max(1, maximo)));
        return [1, 2, 4, 5, 10].map((m) => m * p).find((v) => v >= maximo && (v >= 4 || maximo <= v)) || 10 * p;
    }

    /** Linha de uma série só. pontos: [{ rotulo, valor }]. A dica segue o mouse, o dedo e as setas do teclado. */
    function linha(titulo, pontos) {
        const { el, n } = U();
        const L = 520, A = 170, esq = 38, baixo = 22, topo = 10, dir = 18;
        const max = Math.max(4, teto(Math.max(...pontos.map((p) => p.valor))));
        const x = (i) => esq + (pontos.length < 2 ? 0 : (i / (pontos.length - 1)) * (L - esq - dir));
        const y = (v) => topo + (1 - v / max) * (A - topo - baixo);
        const desenho = svg('svg', { viewBox: `0 0 ${L} ${A}`, role: 'img', tabindex: 0, 'aria-label': `${titulo}. Use as setas para ver cada ponto.` });
        for (const v of [0, max / 2, max]) {
            desenho.append(svg('line', { x1: esq, x2: L - dir, y1: y(v), y2: y(v), class: 'mon-grade' }), svg('text', { x: esq - 6, y: y(v) + 4, 'text-anchor': 'end' }, n(v)));
        }
        const passo = Math.max(1, Math.ceil(pontos.length / 7));
        pontos.forEach((p, i) => { if (i % passo === 0) desenho.append(svg('text', { x: x(i), y: A - 5, 'text-anchor': i ? 'middle' : 'start' }, p.rotulo)); });
        const caminho = pontos.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.valor).toFixed(1)}`).join('');
        desenho.append(svg('path', { d: `${caminho}L${x(pontos.length - 1)} ${y(0)}L${x(0)} ${y(0)}Z`, class: 'mon-area' }), svg('path', { d: caminho, class: 'mon-linha' }));
        const fio = svg('line', { y1: topo, y2: y(0), class: 'mon-fio', visibility: 'hidden' }), ponto = svg('circle', { r: 4, class: 'mon-ponto', visibility: 'hidden' });
        desenho.append(fio, ponto);
        const dica = el('div', 'mon-dica');
        dica.hidden = true;
        const palco = el('div', 'mon-palco', [desenho, dica]);
        let atual = pontos.length - 1;
        const marcar = (i) => {
            atual = Math.max(0, Math.min(pontos.length - 1, i));
            const p = pontos[atual], px = x(atual), py = y(p.valor);
            fio.setAttribute('x1', px); fio.setAttribute('x2', px);
            ponto.setAttribute('cx', px); ponto.setAttribute('cy', py);
            for (const m of [fio, ponto]) m.setAttribute('visibility', 'visible');
            dica.replaceChildren(el('b', '', n(p.valor)), ` ${p.longo || p.rotulo}`);
            dica.hidden = false;
            dica.style.left = `${(px / L) * 100}%`;
            dica.classList.toggle('mon-dica--direita', px > L * 0.65);
        };
        const apagar = () => { dica.hidden = true; for (const m of [fio, ponto]) m.setAttribute('visibility', 'hidden'); };
        palco.addEventListener('pointermove', (e) => { const r = desenho.getBoundingClientRect(); marcar(Math.round((((e.clientX - r.left) / r.width) * L - esq) / (L - esq - dir) * (pontos.length - 1))); });
        palco.addEventListener('pointerleave', apagar);
        desenho.addEventListener('focus', () => marcar(atual));
        desenho.addEventListener('blur', apagar);
        desenho.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); marcar(atual + d); } });
        return U().cartao(titulo, palco);
    }

    /** Barras deitadas com o número ao lado. itens: [{ nome, n, extra? }] */
    function barras(titulo, itens, vazio = 'Nada ainda neste período.') {
        const { el, n, cartao } = U();
        if (!itens.length) return cartao(titulo, el('p', 'vazio', vazio));
        const max = Math.max(...itens.map((i) => i.n), 1);
        return cartao(titulo, el('div', 'mon-barras', itens.map((i) => {
            const b = el('i');
            b.style.width = `${(i.n / max) * 100}%`;
            const l = el('div', 'mon-barra', [el('span', 'mon-barra-nome', i.nome), el('span', 'mon-barra-trilho', b), el('b', '', n(i.n))]);
            l.title = `${i.nome}: ${n(i.n)}${i.extra ? ` (${i.extra})` : ''}`;
            return l;
        })));
    }

    /** Mapa de calor: dia da semana × hora. */
    function mapaHoras(horas) {
        const { el, n, cartao } = U();
        const max = Math.max(1, ...horas.map((h) => h.n));
        const valor = new Map(horas.map((h) => [`${h.semana}/${h.hora}`, h.n]));
        const t = el('table', 'mon-horas');
        t.append(el('tr', '', [el('th'), ...Array.from({ length: 24 }, (_, h) => el('th', '', h % 3 ? '' : `${h}h`))]));
        SEMANA.forEach((dia, s) => t.append(el('tr', '', [el('th', '', dia), ...Array.from({ length: 24 }, (_, h) => {
            const v = valor.get(`${s}/${h}`) || 0;
            const c = el('td');
            c.style.setProperty('--forca', `${v ? 18 + (v / max) * 82 : 0}%`);
            c.title = `${dia}, ${h}h: ${n(v)} ${v === 1 ? 'visita' : 'visitas'}`;
            c.setAttribute('aria-label', c.title);
            return c;
        })])));
        return cartao('Quando as pessoas entram', el('div', 'mon-horas-rolo', t), el('p', 'suave mon-legenda', [el('span', 'mon-escala'), `de 0 a ${n(max)} visitas na mesma hora (horário de Fortaleza)`]));
    }

    const dia = (ms) => new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Fortaleza' });
    const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', timeZone: 'America/Fortaleza' }).replace(/\D/g, '');
    const pontosDe = (serie, campo, dias) => serie.map((p) => ({ valor: p[campo], rotulo: dias === 1 ? `${hora(p.em)}h` : dia(p.em), longo: dias === 1 ? `às ${hora(p.em)}h` : `em ${dia(p.em)}` }));

    // ------------------------------------------------------------ programa
    async function render(corpo, ctx, jan, estado) {
        const { el, botao, api, n, tabela, cartao, carregando, falhou, quando, catalogo, nomeCapitulo, abas } = U();
        const base = await catalogo().catch(() => null);
        const nomeCap = (l) => nomeCapitulo(base, l.comicId, l.chapterId);
        const soMeus = !estado.admin && !estado.mod;   // autor: só os capítulos dele, sem o resto do site
        let aba = ctx?.capitulo || soMeus ? 'gibis' : ctx?.aba || 'resumo', capitulo = ctx?.capitulo || null, painel = null, pedido = 0, relogio = 0, planilha = null;
        jan.aoFechar(() => { pedido++; clearInterval(relogio); });

        const ler = (rota, extra = {}) => api(`/api/admin/monitor/${rota}?${new URLSearchParams({ dias: opcoes.dias, ...(opcoes.semEquipe ? { semEquipe: 1 } : {}), ...extra })}`);
        const csv = (nome, colunas, linhas) => { planilha = () => window.OsProgramas.baixarCsv(nome, colunas, linhas); bCsv.disabled = !linhas.length; };

        // --- barra de cima: período, equipe, planilha
        const bPeriodos = PERIODOS.map(([d, nome]) => { const b = botao(nome, () => { opcoes.dias = d; mostrar(); }); b.dataset.dias = d; return b; });
        const equipe = el('input');
        Object.assign(equipe, { type: 'checkbox', checked: opcoes.semEquipe });
        equipe.addEventListener('change', () => { opcoes.semEquipe = equipe.checked; mostrar(); });
        const bCsv = botao('Salvar planilha (CSV)', () => planilha?.());
        const barra = el('div', 'ferramentas', [...bPeriodos, el('label', 'up-check', [equipe, 'Sem contar a equipe']), bCsv]);

        // --- abas
        async function resumo() {
            const d = await ler('resumo');
            const a = d.atual, p = d.antes;
            const visor = (valor, rotulo, agora, antes) => {
                const v = U().numeroCartao(valor, rotulo);
                if (antes) {
                    const dif = Math.round(((agora - antes) / antes) * 100);
                    v.append(el('div', `mon-dif ${dif > 0 ? 'sobe' : dif < 0 ? 'desce' : ''}`, dif ? `${dif > 0 ? '▲' : '▼'} ${Math.abs(dif)}% que ${d.dias === 1 ? 'ontem' : 'no período anterior'}` : 'igual ao período anterior'));
                }
                return v;
            };
            jan.status(`${n(d.online)} no site agora`, `${n(a.visitantes)} visitantes no período`);
            csv('resumo', [['Quando', (l) => new Date(l.em).toLocaleString('pt-BR')], ['Visitantes', (l) => l.visitantes], ['Capítulos abertos', (l) => l.capitulos], ['Páginas abertas', (l) => l.paginas]], d.serie);
            return [
                el('div', 'grade', [
                    visor(a.visitantes, 'visitantes', a.visitantes, p.visitantes), visor(a.capitulos, 'capítulos abertos', a.capitulos, p.capitulos),
                    visor(a.fins, 'capítulos terminados', a.fins, p.fins), visor(a.paginas, 'páginas do site abertas', a.paginas, p.paginas),
                    visor(duracao(a.sessoes ? a.segundos / a.sessoes : 0), 'tempo por visita', a.sessoes ? a.segundos / a.sessoes : 0, p.sessoes ? p.segundos / p.sessoes : 0),
                    visor(a.contas, 'com conta'), visor(a.areas, 'áreas interativas acionadas', a.areas, p.areas), visor(a.jogos, 'partidas começadas', a.jogos, p.jogos),
                ]),
                el('div', 'duas', [linha('Visitantes', pontosDe(d.serie, 'visitantes', d.dias)), linha('Capítulos abertos', pontosDe(d.serie, 'capitulos', d.dias))]),
                el('div', 'duas', [barras('Páginas do site', d.paginas.map((l) => ({ nome: nomePagina(l.pagina), n: l.n, extra: `${n(l.visitantes)} visitantes` }))), mapaHoras(d.horas)]),
                el('div', 'duas', [barras('De onde vieram', d.origens), barras('Aparelhos', d.aparelhos)]),
            ];
        }

        async function gibis() {
            const [d, meus] = await Promise.all([ler('gibis'), window.EnzoOS.meusCapitulos({ moderador: true })]);
            // Entra o catálogo inteiro (ou só os capítulos do Autor): capítulo que ninguém abriu também aparece, zerado.
            const dados = new Map(d.capitulos.map((c) => [`${c.comicId}/${c.chapterId}`, c]));
            const zero = { aberturas: 0, visitantes: 0, contas: 0, terminaram: 0, cliquesAreas: 0, segundos: 0, ultima: 0, sempre: 0, comLogin: 0, areas: 0 };
            for (const c of base?.comics || []) for (const k of c.chapters || []) { const id = `${c.id}/${k.id}`; if (!dados.has(id) && (!meus || meus.has(id))) dados.set(id, { comicId: c.id, chapterId: String(k.id), ...zero }); }
            const linhas = [...dados.values()].sort((a, b) => b.aberturas - a.aberturas || b.sempre + b.comLogin - a.sempre - a.comLogin);
            const soma = (k) => linhas.reduce((s, l) => s + l[k], 0);
            jan.status(`${n(linhas.length)} capítulos`, `${n(soma('aberturas'))} aberturas`, `${n(soma('terminaram'))} terminaram`);
            const tempo = (l) => (l.visitantes ? l.segundos / l.visitantes : 0);
            csv('gibis', [['Capítulo', nomeCap], ['Aberturas', (l) => l.aberturas], ['Visitantes', (l) => l.visitantes], ['Com conta', (l) => l.contas], ['Terminaram', (l) => l.terminaram], ['Segundos por leitor', (l) => Math.round(tempo(l))], ['Áreas acionadas', (l) => l.cliquesAreas], ['Aberturas desde o início', (l) => l.sempre], ['Contagem antiga (só contas)', (l) => l.comLogin]], linhas);
            return [tabela([
                { t: 'Capítulo', v: nomeCap, ordem: nomeCap },
                { t: 'Aberturas', num: true, v: (l) => n(l.aberturas), ordem: (l) => l.aberturas },
                { t: 'Visitantes', num: true, v: (l) => n(l.visitantes), ordem: (l) => l.visitantes },
                { t: 'Terminaram', num: true, v: (l) => (l.visitantes ? `${n(l.terminaram)} (${porcento(l.terminaram, l.visitantes)})` : '—'), ordem: (l) => l.terminaram },
                { t: 'Tempo', num: true, some: true, v: (l) => (l.visitantes ? duracao(tempo(l)) : '—'), ordem: tempo },
                { t: 'Áreas', num: true, some: true, v: (l) => (l.areas || l.cliquesAreas ? `${n(l.cliquesAreas)} em ${n(l.areas)}` : '—'), ordem: (l) => l.cliquesAreas },
                { t: 'Desde o início', num: true, some: true, v: (l) => n(l.sempre), ordem: (l) => l.sempre },
                { t: 'Só contas (antiga)', num: true, some: true, v: (l) => n(l.comLogin), ordem: (l) => l.comLogin },
                { t: 'Última vez', some: true, v: (l) => quando(l.ultima), ordem: (l) => l.ultima },
            ], linhas, (l) => { capitulo = l; mostrar(); }),
            el('p', 'suave', 'Clique num capítulo para ver página a página. A contagem de todo mundo começou com este painel; "só contas" é a contagem antiga, que só via quem estava logado.')];
        }

        async function umCapitulo() {
            const d = await ler('capitulo', { comic: capitulo.comicId, capitulo: capitulo.chapterId });
            const t = d.totais;
            const paginas = base?.comics.find((c) => c.id === capitulo.comicId)?.chapters?.find((k) => String(k.id) === String(capitulo.chapterId))?.pages?.length || 0;
            const vistas = new Map(d.folhas.map((f) => [f.n, f.visitantes]));
            const total = Math.max(paginas, ...d.folhas.map((f) => f.n + 1), 0);
            const folhas = Array.from({ length: total }, (_, i) => ({ n: i, visitantes: vistas.get(i) || 0 }));
            const max = Math.max(1, ...folhas.map((f) => f.visitantes));
            // Onde mais gente parou: a maior queda de uma página para a seguinte.
            const queda = folhas.slice(1).map((f, i) => ({ n: i, perda: folhas[i].visitantes - f.visitantes })).sort((a, b) => b.perda - a.perda)[0];
            jan.status(nomeCap(capitulo), `${n(t.aberturas)} aberturas`);
            csv('capitulo', [['Página', (f) => f.n + 1], ['Visitantes', (f) => f.visitantes]], folhas);
            const funil = el('div', 'mon-funil', folhas.map((f) => {
                const b = el('i');
                b.style.height = `${(f.visitantes / max) * 100}%`;
                const c = el('div', 'mon-folha', [el('span', 'mon-folha-n', f.visitantes ? n(f.visitantes) : ''), el('span', 'mon-folha-barra', b), el('span', '', String(f.n + 1))]);
                c.title = `Página ${f.n + 1}: ${n(f.visitantes)} visitantes (${porcento(f.visitantes, max)} de quem começou)`;
                return c;
            }));
            return [
                el('div', 'ferramentas', [botao('‹ Todos os capítulos', () => { capitulo = null; mostrar(); }), el('b', '', nomeCap(capitulo))]),
                el('div', 'grade', [U().numeroCartao(t.aberturas, 'aberturas'), U().numeroCartao(t.visitantes, 'visitantes'), U().numeroCartao(porcento(t.terminaram, t.visitantes), `terminaram (${n(t.terminaram)})`), U().numeroCartao(duracao(t.visitantes ? t.segundos / t.visitantes : 0), 'tempo por leitor')]),
                cartao('Quantas pessoas viram cada página', folhas.some((f) => f.visitantes) ? el('div', '', [funil, queda?.perda > 0 ? el('p', 'suave', `A maior queda é depois da página ${queda.n + 1}: ${n(queda.perda)} ${queda.perda === 1 ? 'pessoa parou' : 'pessoas pararam'} ali.`) : '']) : el('p', 'vazio', 'Ninguém leu neste período.')),
                opcoes.dias > 1 ? linha('Aberturas por dia', d.serie.map((p) => ({ valor: p.n, rotulo: dia(p.em), longo: `em ${dia(p.em)}` }))) : '',
                cartao('Áreas interativas', d.areas.length ? tabela([
                    { t: 'Área', v: (a) => a.nome }, { t: 'Página', num: true, v: (a) => (a.pagina < 0 ? 'capa' : String(a.pagina + 1)) },
                    { t: 'Acionada', num: true, v: (a) => n(a.cliques), ordem: (a) => a.cliques },
                    { t: 'Pessoas que acharam', num: true, v: (a) => `${n(a.visitantes)} (${porcento(a.visitantes, vistas.get(a.pagina) || t.visitantes)})`, ordem: (a) => a.visitantes },
                    { t: '', some: true, v: (a) => (a.ativo ? '' : 'desligada') },
                ], d.areas) : el('p', 'vazio', 'Este capítulo não tem áreas.')),
            ];
        }

        async function acoes() {
            const d = await ler('acoes');
            jan.status(`${n(d.tipos.reduce((s, t) => s + t.n, 0))} registros no período`);
            csv('acoes', [['Tipo', (l) => TIPOS[l.tipo] || l.tipo], ['Vezes', (l) => l.n], ['Visitantes', (l) => l.visitantes]], d.tipos);
            const lista = (itens) => itens.slice(0, 15).map((i) => ({ nome: i.nome, n: i.n, extra: `${n(i.visitantes)} visitantes` }));
            return [
                cartao('Tudo o que fizeram', tabela([
                    { t: 'Ação', v: (l) => TIPOS[l.tipo] || l.tipo }, { t: 'Vezes', num: true, v: (l) => n(l.n), ordem: (l) => l.n }, { t: 'Visitantes', num: true, v: (l) => n(l.visitantes), ordem: (l) => l.visitantes },
                ], d.tipos.filter((t) => t.tipo !== 'tempo'))),
                el('div', 'duas', [barras('Botões e links mais clicados', lista(d.cliques)), barras('Áreas interativas mais acionadas', d.areas.map((a) => ({ nome: `${a.nome} (${nomeCap(a)})`, n: a.n, extra: `${n(a.visitantes)} visitantes` })))]),
                el('div', 'duas', [barras('Jogos', lista(d.jogos)), barras('Músicas e vídeos', lista(d.musicas))]),
                el('div', 'duas', [barras('Links para fora do site', lista(d.saidas)), barras('Com conta: o que fizeram', d.servidor.map((s) => ({ nome: s.nome, n: s.n, extra: `${n(s.contas)} contas` })))]),
            ];
        }

        // --- ao vivo
        function frase(e) {
            const cap = e.chapterId ? nomeCap(e) : '';
            return {
                pagina: `abriu ${nomePagina(e.pagina)}`, capitulo: `abriu ${cap}`, folha: `está na página ${e.n + 1} de ${cap}`, fim: `terminou ${cap}`, area: `acionou a área "${e.alvo}" em ${cap}`,
                clique: `clicou em "${e.alvo}"${cap ? ` (${cap})` : ''}`, jogo: `começou a jogar ${e.alvo || ''}`, musica: `tocou ${e.alvo || 'uma música'}`, busca: 'fez uma busca', compartilhar: 'compartilhou', saida: `saiu para ${e.alvo}`, erro: `teve um erro: ${e.alvo}`,
            }[e.tipo] || e.tipo;
        }
        async function aovivo() {
            csv('', [], []);
            const lista = el('ol', 'mon-vivo fundo');
            let ultimo = 0, ocupado = false;
            const novos = async () => {
                if (ocupado || !jan.visivel()) return;
                ocupado = true;
                try {
                    const d = await api(`/api/admin/monitor/aovivo?depois=${ultimo}`);
                    jan.status('Atualiza sozinho a cada 5 segundos', `${n(d.online)} no site agora`);
                    if (d.eventos.length) {
                        lista.querySelector('.vazio')?.remove();
                        lista.prepend(...d.eventos.map((e) => el('li', `mon-vivo--${e.tipo}`, [
                            el('time', '', new Date(e.em).toLocaleTimeString('pt-BR')), el('span', '', [el('b', '', e.quem || `visitante ${e.visitante}`), ` ${frase(e)}`]), el('span', 'suave', e.aparelho || ''),
                        ])));
                        while (lista.children.length > 300) lista.lastChild.remove();
                        ultimo = d.eventos[0].id;
                    } else if (!lista.children.length) lista.append(el('li', 'vazio', 'Ninguém fez nada ainda. Deixe aberto: aparece aqui na hora.'));
                } catch (x) { jan.status(`Sem conexão: ${x.message}`); } finally { ocupado = false; }
            };
            const meu = pedido;
            await novos();
            if (meu === pedido) relogio = setInterval(novos, 5000);   // trocou de aba ou fechou enquanto carregava
            return [lista];
        }

        async function erros() {
            const d = await ler('erros');
            jan.status(d.erros.length ? `${n(d.erros.length)} erros diferentes` : 'Nenhum erro');
            csv('erros', [['Erro', (l) => l.mensagem], ['Página', (l) => l.pagina], ['Vezes', (l) => l.n], ['Visitantes', (l) => l.visitantes]], d.erros);
            return [d.erros.length ? tabela([
                { t: 'Erro', v: (l) => l.mensagem }, { t: 'Página', v: (l) => nomePagina(l.pagina) }, { t: 'Vezes', num: true, v: (l) => n(l.n), ordem: (l) => l.n },
                { t: 'Visitantes', num: true, some: true, v: (l) => n(l.visitantes) }, { t: 'Último', some: true, v: (l) => `${quando(l.ultima)} · ${l.aparelho || '?'}` },
            ], d.erros) : el('p', 'vazio', 'Nenhum erro de JavaScript neste período.')];
        }

        const ABAS = { resumo, gibis: () => (capitulo ? umCapitulo() : gibis()), acoes, aovivo, erros };
        async function mostrar() {
            const meu = ++pedido;
            clearInterval(relogio);
            bPeriodos.forEach((b) => { b.setAttribute('aria-pressed', String(Number(b.dataset.dias) === opcoes.dias)); b.disabled = aba === 'aovivo'; });
            equipe.disabled = aba === 'aovivo';
            carregando(painel);
            try {
                const nos = await ABAS[aba]();
                if (meu === pedido) painel.replaceChildren(...nos);
            } catch (x) { if (meu === pedido) falhou(painel, x); }
        }
        const a = abas([{ id: 'resumo', nome: 'Resumo' }, { id: 'gibis', nome: 'Gibis' }, { id: 'acoes', nome: 'Ações' }, { id: 'aovivo', nome: 'Ao vivo' }, { id: 'erros', nome: 'Erros' }].filter((x) => !soMeus || x.id === 'gibis'),
            (id, p) => { if (aba !== id) capitulo = null; aba = id; painel = p; mostrar(); });
        corpo.replaceChildren(barra, a.no);
        a.ir(aba);
    }

    window.OsMonitor = { render };
})();
