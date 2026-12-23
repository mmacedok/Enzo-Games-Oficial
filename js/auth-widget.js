// ============================================================================
// Conta Enzo Games: login com Google, recordes na nuvem e ranking global.
// - Preenche os espaços [data-conta] das páginas (cabeçalho e barra do leitor).
// - window.EnzoConta é a porta para os outros scripts (jogos, leitor, fichas).
// - O script do Google só é baixado quando a pessoa clica em "Entrar".
// - Sem backend (ou sem GOOGLE_CLIENT_ID/SESSION_SECRET) nada aparece: o site
//   segue como antes, com recordes só no localStorage.
// A sessão é um cookie HttpOnly: este arquivo nunca vê token nenhum.
// ============================================================================
(() => {
    'use strict';

    const JOGOS = { 'flappy-enzo': 'Flappy Enzo', 'estilingue-torado': 'Estilingue Torado', 'ronda-noturna': 'Degustação Noturna' };
    const RECORDES_LOCAIS = { 'flappy-enzo': 'flappyenzo-recorde', 'ronda-noturna': 'ronda-recorde' };
    const CONQUISTAS_LOCAIS = 'enzo-conquistas';
    const MEDALHAS = { 1: '🥇', 2: '🥈', 3: '🥉' };

    const estado = { disponivel: false, loginAtivo: false, clientId: null, usuario: null, admin: false, moderador: false, autor: false, selos: [], dados: null };
    const ouvintes = new Set();
    const avisar = () => { for (const fn of ouvintes) { try { fn(api); } catch (erro) { console.error(erro); } } };

    // ---------------------------------------------------------------- servidor
    const pedir = window.EnzoApi.pedir;

    const lerLocal = (chave) => { try { return localStorage.getItem(chave); } catch { return null; } };
    const gravarLocal = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch { /* modo privado */ } };
    const conquistasLocais = () => { try { return JSON.parse(lerLocal(CONQUISTAS_LOCAIS)) || []; } catch { return []; } };

    /** Dados do convidado (localStorage) que sobem para a conta no login. */
    function dadosDoConvidado() {
        const records = {};
        for (const [jogo, chave] of Object.entries(RECORDES_LOCAIS)) {
            const valor = Number.parseInt(lerLocal(chave), 10);
            if (valor > 0) records[jogo] = valor;
        }
        const comicId = lerLocal('currentComicId');
        const chapterId = lerLocal('currentChapterId');
        return { records, achievements: conquistasLocais(), lastRead: comicId && chapterId ? { comicId, chapterId } : null };
    }

    /** Visitante sem login: avisa o servidor (no máximo 1x a cada 30 min por navegador) para o registro de acessos do admin. */
    function avisarVisita() {
        const agora = Date.now();
        // Já tinha entrado neste aparelho mas a sessão não voltou: conta ao servidor (1x por dia) para o admin ver o aparelho.
        const perdida = lerLocal('enzoJaLogou') === '1';
        if (perdida && agora - (Number.parseInt(lerLocal('enzoPerdida'), 10) || 0) > 24 * 60 * 60 * 1000) {
            gravarLocal('enzoPerdida', String(agora));
            pedir('/api/visita', { pagina: location.pathname, perdida: true }).catch(() => {});
            return;
        }
        if (agora - (Number.parseInt(lerLocal('enzoVisita'), 10) || 0) < 30 * 60 * 1000) return;
        gravarLocal('enzoVisita', String(agora));
        pedir('/api/visita', { pagina: location.pathname }).catch(() => {});
    }

    /** Cookie sumiu mas o aparelho guarda a chave: pede uma sessão nova (a chave também é trocada). */
    async function restaurarSessao() {
        const chave = lerLocal('enzoLembrar');
        if (!chave) return null;
        const r = await pedir('/api/auth/restaurar', { token: chave }).catch(() => null);
        if (r?.ok && r.dados?.loggedIn) {
            if (r.dados.lembrar) gravarLocal('enzoLembrar', r.dados.lembrar);
            gravarLocal('enzoJaLogou', '1');
            return r.dados;
        }
        // 401/403: chave vencida ou conta bloqueada. Só apaga se nenhuma outra aba trocou a chave nesse meio tempo.
        if (r && (r.status === 401 || r.status === 403) && lerLocal('enzoLembrar') === chave) gravarLocal('enzoLembrar', '');
        return null;
    }

    /** Guarda as funções da conta na equipe (resposta do login ou do /api/auth/me; null = saiu). */
    function funcoes(d) {
        Object.assign(estado, { admin: d?.admin === true, moderador: d?.cargo === 'moderador', autor: d?.autor === true, selos: d?.selos || [] });
    }

    async function carregarConta(euPedido) {
        let eu = await (euPedido || pedir('/api/auth/me'));
        if (!eu.dados?.loggedIn) {
            const volta = await restaurarSessao();
            if (volta) eu = { dados: { loggedIn: true, ...volta } };
        }
        if (!eu.dados?.loggedIn) { avisarVisita(); estado.usuario = null; funcoes(null); estado.dados = null; return; }
        estado.usuario = eu.dados.user;
        funcoes(eu.dados);
        gravarLocal('enzoJaLogou', '1');
        const sync = await pedir('/api/user/sync');
        estado.dados = sync.ok ? sync.dados : null;
    }

    const pronto = (async () => {
        try {
            const euPedido = pedir('/api/auth/me'); // em paralelo com a config: tira 1 ida e volta do caminho
            const euSeguro = euPedido.catch(() => ({ ok: false, dados: null })); // rede caiu: segue como convidado e ainda convida
            const config = await pedir('/api/auth/config');
            if (!config.ok) return api;
            estado.disponivel = true;
            estado.loginAtivo = Boolean(config.dados?.enabled && config.dados.clientId);
            estado.clientId = config.dados?.clientId || null;
            if (estado.loginAtivo) await carregarConta(euSeguro);
            // O gibi da chegada (js/main.js) sai da frente antes do convite.
            if (estado.loginAtivo && !estado.usuario) { await window.EnzoIntro?.pronto; convidarNaChegada(); }
        } catch { /* sem API (site estático): segue como convidado */ }
        return api;
    })();

    // ---------------------------------------------------------------- login
    let googlePronto = null;
    function carregarGoogle() {
        googlePronto ??= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://accounts.google.com/gsi/client';
            script.async = true;
            script.onload = () => {
                window.google.accounts.id.initialize({
                    client_id: estado.clientId,
                    callback: aoReceberCredencial,
                    auto_select: false,
                    cancel_on_tap_outside: true,
                    use_fedcm_for_button: true,
                });
                resolve(window.google);
            };
            script.onerror = () => { googlePronto = null; reject(new Error('Não foi possível falar com o Google.')); };
            document.head.appendChild(script);
        });
        return googlePronto;
    }

    async function aoReceberCredencial({ credential }) {
        mostrarErroLogin('');
        const login = await pedir('/api/auth/google', { credential });
        if (!login.ok) { mostrarErroLogin(login.dados?.error || 'Não deu para entrar agora. Tente de novo.'); return; }
        estado.usuario = login.dados.user;
        funcoes(login.dados);
        gravarLocal('enzoJaLogou', '1');
        if (login.dados.lembrar) gravarLocal('enzoLembrar', login.dados.lembrar);
        const sync = await pedir('/api/user/sync-guest', dadosDoConvidado());
        estado.dados = sync.ok ? sync.dados : null;
        fecharConvite();
        renderizar();
        avisar();
        carregarCatalogo().then(verificarColecoes).catch(() => {});
    }

    async function sairDaConta() {
        await pedir('/api/auth/logout', { token: lerLocal('enzoLembrar') || undefined }).catch(() => {});
        gravarLocal('enzoJaLogou', '0');
        gravarLocal('enzoLembrar', '');
        window.google?.accounts.id.disableAutoSelect();
        estado.usuario = null;
        funcoes(null);
        estado.dados = null;
        numeroProprio = null;
        batalhaProprio = null;
        renderizar();
        avisar();
    }

    // ---------------------------------------------------------------- widget
    // Visual de gibi: botão do topo = medalhão com faixa de nome; entrar = balão de
    // fala; conta = "Ficha do Leitor", uma página de HQ com quadros (abre como <dialog>).
    const el = (tag, classe, texto) => {
        const e = document.createElement(tag);
        if (classe) e.className = classe;
        if (texto !== undefined) e.textContent = texto;
        return e;
    };
    const botaoEl = (classe, ...filhos) => {
        const b = el('button', classe);
        b.type = 'button';
        b.append(...filhos);
        return b;
    };
    const icone = (nome, emoji, classe) => window.siteIcon(nome, emoji, classe);

    // Deslogado: convite no meio da tela com tudo o que o login libera e o botão do Google.
    // Abre sozinho na 1ª página da visita e de novo pelo botão Entrar (ou por pedirLogin).
    // Outras partes do site somam itens em window.EnzoVantagensExtras ([[ícone, emoji], título, texto]).
    const VANTAGENS = [
        [['convite-cacada', '🎮'], 'Caçada ao Inominável', 'o jogo do Degustador só abre para quem entrou'],
        [['trofeu', '🏆'], 'Ranking', 'seus recordes do Flappy Enzo no placar de todo mundo'],
        [['medalha-1', '🥇'], 'Conquistas', 'e o álbum dos Enzos secretos escondidos nas páginas'],
        [['marcador', '📖'], 'Continuar de onde parou', 'o gibi lembra a sua página em qualquer aparelho'],
        [['carta-leitor', '✉️'], 'Cartas dos leitores', 'comente os capítulos'],
        [['ficha-leitor', '🪪'], 'Ficha do Leitor', 'seu perfil no site, com foto e a sua fala'],
    ];
    const CONVITE_VISTO = 'enzo-convite-visto';
    let convite = null;
    function fecharConvite() {
        if (convite?.open) convite.close();
    }
    function mostrarErroLogin(texto) {
        const erro = convite?.querySelector('.conta-erro');
        if (erro) { erro.textContent = texto; erro.hidden = !texto; }
    }

    function abrirConvite() {
        if (estado.usuario || !estado.loginAtivo) return;
        if (!convite) {
            convite = el('dialog', 'pagina-gibi conta-convite');
            convite.setAttribute('aria-labelledby', 'conta-convite-titulo');
            const titulo = el('h2', 'conta-convite-titulo', 'Entre e libere o site todo!');
            titulo.id = 'conta-convite-titulo';
            const lista = el('ul', 'conta-convite-lista');
            for (const [simbolo, nome, texto] of [...VANTAGENS, ...(window.EnzoVantagensExtras || [])]) {
                const item = el('li');
                const descricao = el('span');
                descricao.append(el('strong', '', nome), ` ${texto}`);
                const marca = Array.isArray(simbolo) ? icone(simbolo[0], simbolo[1], 'ui-icone conta-convite-emoji') : el('span', 'conta-convite-emoji', simbolo);
                item.append(marca, descricao);
                lista.appendChild(item);
            }
            const alvo = el('div', 'conta-google');
            const erro = el('p', 'conta-erro');
            erro.hidden = true;
            erro.setAttribute('role', 'alert');
            const depois = botaoEl('conta-convite-depois', 'Agora não');
            depois.addEventListener('click', fecharConvite);
            convite.append(el('span', 'conta-balao-estouro', 'PSST!'), titulo, lista, alvo, erro, depois);
            convite.addEventListener('click', (e) => { if (e.target === convite) fecharConvite(); });
            document.body.appendChild(convite);
            carregarGoogle().then((google) => {
                google.accounts.id.renderButton(alvo, { theme: 'filled_black', size: 'large', shape: 'rectangular', text: 'signin_with', locale: 'pt-BR', width: 250 });
            }).catch((falha) => mostrarErroLogin(falha.message));
        }
        mostrarErroLogin('');
        try { sessionStorage.setItem(CONVITE_VISTO, '1'); } catch { /* sem sessionStorage */ }
        if (!convite.open) convite.showModal();
    }

    /** Na chegada: quem não entrou vê o convite uma vez por visita (não abre por cima de outra janela). */
    function convidarNaChegada() {
        let visto = false;
        try { visto = sessionStorage.getItem(CONVITE_VISTO) === '1'; } catch { /* sem sessionStorage */ }
        if (visto || !document.querySelector('[data-conta]') || document.querySelector('dialog[open]')) return;
        // O baralho (js/baralho.js) mostra os pacotes grátis do visitante; se mostrou, o convite fica quieto.
        if (window.EnzoBaralhoUI?.chegadaVisitante?.()) return;
        abrirConvite();
    }

    function avatar(usuario, classe = 'conta-avatar') {
        const caixa = el('span', classe);
        caixa.appendChild(el('span', 'conta-inicial', (usuario.firstName || '?')[0].toUpperCase()));
        if (usuario.avatarUrl) {
            const img = el('img');
            img.alt = '';
            img.referrerPolicy = 'no-referrer';   // fotos do Google recusam alguns referrers
            img.src = usuario.avatarUrl;
            img.addEventListener('error', () => img.remove());
            caixa.appendChild(img);
        }
        return caixa;
    }

    // ---------------------------------------------------------------- ficha do leitor
    // A Ficha é uma página de gibi com duas abas: "Minha ficha" (fala editável) e
    // "Leitores do site" (todos os leitores; clicar abre a ficha pública, só leitura).
    // Perfil = { id, name, fala, numero, achievements[], records {jogo: pontos},
    //            progress?, avatarUrl?, proprio } — o mesmo desenho serve para os dois.
    const FALAS = [
        'BORA LER MAIS UMA EDIÇÃO?',
        'ODEIO QUARTAS-FEIRAS... MAS GOSTO DE VOCÊ AQUI!',
        'CADÊ A MINHA MACARRONADA?',
        'TEM ENZO ESCONDIDO NAS PÁGINAS... ACHA ELE!',
        'RECORDE BOM É RECORDE BATIDO!',
    ];
    const FALA_MAX = 80;
    const falaDoEnzo = () => FALAS[Math.floor(Math.random() * FALAS.length)];

    /** Quadro de gibi com recordatório amarelo no canto. */
    function quadro(classe, recordatorio, ...conteudo) {
        const secao = el('section', `quadro ${classe}`);
        if (recordatorio) secao.appendChild(el('p', 'quadro-recordatorio', recordatorio));
        secao.append(...conteudo);
        return secao;
    }

    function perfilProprio() {
        return {
            id: estado.usuario.id,
            name: estado.usuario.name,
            firstName: estado.usuario.firstName,
            avatarUrl: estado.usuario.avatarUrl,
            selos: estado.selos,
            fala: estado.usuario.fala,
            numero: numeroProprio,
            achievements: estado.dados?.achievements || [],
            records: Object.fromEntries(Object.keys(JOGOS).map((jogo) => [jogo, melhorRecorde(jogo)])),
            progress: estado.dados?.progress,
            batalha: batalhaProprio,
            proprio: true,
        };
    }
    let numeroProprio = null;
    let batalhaProprio = null;   // placar da Batalha dos Torados (vem do perfil público)

    /** Balão de fala do leitor; na própria ficha vira um campo para editar e salvar. */
    function balaoDaFala(perfil) {
        const caixa = el('div', 'ficha-fala');
        const mostrar = () => {
            const texto = el('p', 'ficha-fala-texto', perfil.fala || falaDoEnzo());
            caixa.replaceChildren(texto);
            caixa.classList.toggle('ficha-fala--enzo', !perfil.fala);
            if (!perfil.proprio) return;
            const editar = botaoEl('ficha-fala-editar', 'Mudar fala');
            editar.setAttribute('aria-label', 'Mudar a fala do seu balão');
            editar.addEventListener('click', editarFala);
            caixa.appendChild(editar);
        };
        const editarFala = () => {
            const campo = el('textarea', 'ficha-fala-campo');
            campo.maxLength = FALA_MAX;
            campo.rows = 2;
            campo.value = perfil.fala || '';
            campo.placeholder = 'Escreva o que você diria no gibi...';
            campo.setAttribute('aria-label', `Sua fala (até ${FALA_MAX} letras). Todos os leitores veem.`);
            const conta = el('span', 'ficha-fala-conta', `${campo.value.length}/${FALA_MAX}`);
            const erro = el('p', 'conta-erro');
            erro.hidden = true;
            const salvar = botaoEl('ficha-fala-salvar', 'Salvar');
            const cancelar = botaoEl('ficha-fala-cancelar', 'Cancelar');
            const acoes = el('div', 'ficha-fala-acoes');
            acoes.append(conta, cancelar, salvar);
            caixa.replaceChildren(campo, acoes, erro);
            caixa.classList.remove('ficha-fala--enzo');
            campo.focus();
            campo.addEventListener('input', () => { conta.textContent = `${campo.value.length}/${FALA_MAX}`; });
            const gravar = async () => {
                salvar.disabled = true;
                const { ok, dados } = await pedir('/api/user/profile', { fala: campo.value }).catch(() => ({ ok: false, dados: null }));
                salvar.disabled = false;
                if (!ok) { erro.textContent = dados?.error || 'Não deu para salvar agora.'; erro.hidden = false; return; }
                perfil.fala = dados.fala;
                estado.usuario.fala = dados.fala;
                mostrar();
            };
            salvar.addEventListener('click', gravar);
            cancelar.addEventListener('click', mostrar);
            campo.addEventListener('keydown', (evento) => {
                if (evento.key === 'Enter' && !evento.shiftKey) { evento.preventDefault(); gravar(); }
                // Esc cancela a edição em vez de fechar a ficha inteira.
                if (evento.key === 'Escape') { evento.preventDefault(); evento.stopPropagation(); mostrar(); }
            });
        };
        mostrar();
        return caixa;
    }

    function quadroDoLeitor(perfil) {
        const retrato = avatar({ firstName: perfil.firstName || perfil.name, avatarUrl: perfil.avatarUrl }, 'ficha-retrato');
        const selos = window.siteSelos(perfil.selos);
        return quadro('quadro--leitor', '', retrato, balaoDaFala(perfil), el('p', 'ficha-nome', perfil.name), ...(selos ? [selos] : []));
    }

    function quadroDeRecordes(perfil) {
        const lista = el('div', 'ficha-recordes');
        for (const [jogo, titulo] of Object.entries(JOGOS)) {
            const item = el('div', 'ficha-recorde');
            item.append(el('span', 'ficha-recorde-jogo', titulo), el('strong', 'ficha-estouro', (perfil.records[jogo] || 0).toLocaleString('pt-BR')));
            lista.appendChild(item);
        }
        const ranking = botaoEl('ficha-ranking', icone('trofeu', '🏆'), el('span', '', 'Placar global'));
        ranking.addEventListener('click', () => { ficha.close(); abrirRanking(); });
        return quadro('quadro--recordes', perfil.proprio ? 'Recordes' : 'Recordes no placar', lista, ranking);
    }

    function quadroDeConquistas(perfil) {
        const C = window.EnzoConquistas;
        const tem = (id) => perfil.achievements.includes(id);
        const feitas = C.LISTA.filter((def) => tem(def.id)).length;
        const album = el('ul', 'figurinhas');
        const barras = [];
        C.LISTA.forEach((def, i) => {
            const feita = tem(def.id);
            const card = el('li', `figurinha${feita ? ' figurinha--feita' : ''}`);
            card.style.setProperty('--giro', `${i % 2 ? 1.2 : -1.2}deg`);
            const arte = el('div', 'figurinha-arte');
            arte.appendChild(feita ? icone(def.imagem, def.icone, 'figurinha-icone') : icone('cadeado', '🔒', 'figurinha-icone'));
            const texto = el('div', 'figurinha-texto');
            texto.append(el('strong', 'figurinha-titulo', def.titulo), el('span', 'figurinha-descricao', def.descricao));
            // Progresso de leitura é privado: barra só na própria ficha.
            if (def.colecao && !feita && perfil.progress) {
                const barra = el('span', 'figurinha-barra');
                barra.appendChild(el('span'));
                const conta = el('span', 'figurinha-conta', '...');
                texto.append(barra, conta);
                barras.push({ def, barra, conta });
            }
            card.append(arte, texto);
            card.setAttribute('aria-label', `${def.titulo}: ${feita ? 'desbloqueada' : 'bloqueada'}. ${def.descricao}`);
            album.appendChild(card);
        });
        if (barras.length) {
            carregarCatalogo().then((catalogo) => {
                for (const { def, barra, conta } of barras) {
                    const { lidos, total } = C.progressoDaColecao(catalogo, def.colecao, perfil.progress);
                    barra.firstChild.style.width = `${total ? Math.round((lidos / total) * 100) : 0}%`;
                    conta.textContent = `${lidos} de ${total} edições`;
                }
            }).catch(() => { for (const { conta } of barras) conta.textContent = ''; });
        }
        return quadro('quadro--conquistas', `Álbum de conquistas · ${feitas}/${C.LISTA.length}`, album);
    }

    function quadroDeSecretos(perfil) {
        const C = window.EnzoConquistas;
        const grade = el('ol', 'album-secretos');
        let achados = 0;
        for (let n = 1; n <= C.SECRETOS; n++) {
            const achado = perfil.achievements.includes(C.idSecreto(n));
            if (achado) achados++;
            const vaga = el('li', `album-vaga${achado ? ' album-vaga--achada' : ''}`);
            if (achado) vaga.appendChild(icone('enzo-secreto', '🐱', 'album-icone'));
            vaga.appendChild(el('span', 'album-numero', String(n)));
            vaga.title = achado ? `Enzo secreto nº ${n}` : `Nº ${n}: ainda escondido`;
            grade.appendChild(vaga);
        }
        const texto = perfil.proprio ? 'Enzos escondidos nas páginas das HQs. Clique neles para colar no álbum!' : 'Enzos secretos que este leitor já achou nas HQs.';
        return quadro('quadro--secretos', `Enzos secretos · ${achados}/${C.SECRETOS}`, el('p', 'quadro-texto', texto), grade);
    }

    /** Ficha de outro leitor: as cartas do Baralho Enzo que ele já tem. */
    function quadroDeCartas(perfil) {
        const B = window.EnzoBaralho;
        const tem = new Set(perfil.cartas);
        const fileira = el('ul', 'ficha-cartas');
        for (const def of B.CARTAS) {
            const vaga = el('li', 'ficha-cartas-vaga');
            vaga.appendChild(tem.has(def.id) ? window.EnzoBaralhoUI.carta(def.id) : window.EnzoBaralhoUI.verso(`#${String(def.numero).padStart(3, '0')}`));
            if (!tem.has(def.id)) vaga.classList.add('ficha-cartas-vaga--falta');
            fileira.appendChild(vaga);
        }
        return quadro('quadro--cartas', `Baralho Enzo · ${tem.size}/${B.CARTAS.length}`, fileira);
    }

    /** Placar da Batalha dos Torados (só partidas online). Na própria ficha carrega junto com o número de leitor. */
    function quadroDaBatalha(perfil) {
        const b = perfil.batalha;
        const lista = el('div', 'ficha-recordes');
        for (const [chave, titulo] of [['vitorias', 'Vitórias'], ['derrotas', 'Derrotas'], ['empates', 'Empates']]) {
            const item = el('div', 'ficha-recorde');
            item.append(el('span', 'ficha-recorde-jogo', titulo), el('strong', 'ficha-estouro', b ? String(b[chave]) : '...'));
            lista.appendChild(item);
        }
        const jogou = b && b.vitorias + b.derrotas + b.empates > 0;
        const nota = !b ? 'Carregando o placar...'
            : jogou ? `${b.posicao}º lugar no placar. Só partidas online contam.`
                : (perfil.proprio ? 'Você ainda não jogou online. Só partidas online contam.' : 'Ainda não jogou online.');
        return quadro('quadro--batalha', 'Batalha dos Torados', lista, el('p', 'quadro-texto', nota));
    }

    function gradeDoPerfil(perfil) {
        const grade = el('div', 'ficha-grade');
        grade.append(quadroDoLeitor(perfil), quadroDeRecordes(perfil));
        if (window.EnzoConquistas) grade.append(quadroDeConquistas(perfil), quadroDeSecretos(perfil));
        grade.appendChild(quadroDaBatalha(perfil));
        if (!perfil.proprio && Array.isArray(perfil.cartas) && window.EnzoBaralhoUI) grade.appendChild(quadroDeCartas(perfil));
        return grade;
    }

    /** Aba "Leitores do site": cada leitor é um quadrinho; clicar abre a ficha dele. */
    function listaDeLeitores(aoContar) {
        const C = window.EnzoConquistas;
        const area = el('div', 'leitores');
        const lista = el('ul', 'leitores-lista');
        const mais = botaoEl('ficha-ranking leitores-mais', el('span', '', 'Mais leitores'));
        mais.hidden = true;
        const aviso = el('p', 'quadro-texto leitores-aviso', 'Carregando os leitores...');
        area.append(el('p', 'quadro-texto', 'Todo mundo que já entrou no site. Clique num leitor para ver a ficha dele.'), aviso, lista, mais);
        let pagina = 0;
        const carregar = async () => {
            mais.disabled = true;
            const { ok, dados } = await pedir(`/api/readers?pagina=${pagina}`).catch(() => ({ ok: false }));
            mais.disabled = false;
            if (!ok) { aviso.textContent = 'Não deu para carregar os leitores agora.'; return; }
            aviso.hidden = true;
            dados.readers.forEach((leitor, i) => {
                const card = botaoEl(`leitor-card${leitor.isMe ? ' leitor-card--eu' : ''}`);
                card.style.setProperty('--giro', `${(pagina * 60 + i) % 3 - 1}deg`);
                const selo = el('span', 'leitor-selo');
                selo.append(el('span', '', 'Nº'), el('strong', '', String(leitor.numero)));
                const topo = el('span', 'leitor-topo');
                topo.append(avatar({ firstName: leitor.name, avatarUrl: leitor.avatarUrl }, 'leitor-medalhao'), el('span', 'leitor-nome', leitor.isMe ? `${leitor.name} (você)` : leitor.name), selo);
                const fala = el('span', `leitor-fala${leitor.fala ? '' : ' leitor-fala--vazia'}`, leitor.fala || '...');
                const numeros = el('span', 'leitor-numeros');
                const conquistas = el('span', '');
                conquistas.append(icone('trofeu', '🏆'), ` ${leitor.conquistas}/${C?.LISTA.length ?? 0}`);
                const secretos = el('span', '');
                secretos.append(icone('enzo-secreto', '🐱'), ` ${leitor.secretos}/${C?.SECRETOS ?? 0}`);
                numeros.append(conquistas, secretos);
                const daEquipe = window.siteSelos(leitor.selos);
                card.append(topo, ...(daEquipe ? [daEquipe] : []), fala, numeros);
                card.setAttribute('aria-label', `Ver a ficha de ${leitor.name}`);
                card.addEventListener('click', () => mostrarVista({ leitorId: leitor.id }));
                const item = el('li');
                item.appendChild(card);
                lista.appendChild(item);
            });
            mais.hidden = !dados.maisPaginas;
            pagina++;
            aoContar?.(lista.children.length, dados.maisPaginas);
        };
        mais.addEventListener('click', carregar);
        carregar();
        return area;
    }

    let ficha = null;
    let vistaAtual = 'minha';

    /** vista: 'minha' | 'baralho' | 'leitores' | { leitorId } */
    async function mostrarVista(vista) {
        vistaAtual = vista;
        const deOutro = typeof vista === 'object';
        const fechar = botaoEl('pagina-fechar', '×');
        fechar.setAttribute('aria-label', 'Fechar a ficha');
        fechar.addEventListener('click', () => ficha.close());
        const selo = el('div', 'pagina-selo');
        const titulo = el('div', 'pagina-titulo');
        const manchete = el('h2', 'pagina-manchete', vista === 'leitores' ? 'Leitores do site' : vista === 'baralho' ? 'Baralho Enzo' : 'Ficha do Leitor');
        titulo.append(el('p', 'pagina-sobre', 'Enzo Games apresenta'), manchete);
        const topo = el('header', 'pagina-topo');
        topo.append(selo, titulo, fechar);
        const setSelo = (numero) => {
            // "Nº" em fonte de texto: a Bangers não tem o "º" (sai "NO").
            selo.replaceChildren(el('span', '', 'Nº'), el('span', 'pagina-selo-numero', numero ? String(numero) : '?'), el('span', '', vista === 'leitores' ? 'Leitores' : 'Leitor do site'));
        };
        setSelo(vista === 'minha' || vista === 'baralho' ? numeroProprio : null);

        // Abas de papel no topo da página (como marcadores de um fichário).
        const abas = el('nav', 'pagina-abas');
        abas.setAttribute('aria-label', 'Páginas da ficha');
        for (const [id, rotulo] of [['minha', 'Minha ficha'], ['baralho', 'Baralho'], ['leitores', 'Leitores do site']]) {
            if ((id === 'minha' || id === 'baralho') && !estado.usuario) continue;
            if (id === 'baralho' && !window.EnzoBaralhoUI) continue;
            const aba = botaoEl('pagina-aba', rotulo);
            const ativa = vista === id || (id === 'leitores' && deOutro);
            if (ativa) aba.setAttribute('aria-current', 'page');
            aba.addEventListener('click', () => mostrarVista(id));
            abas.appendChild(aba);
        }

        const corpo = el('div', 'pagina-corpo');
        const rodape = el('footer', 'pagina-rodape');
        const feedback = botaoEl('feedback-botao', 'Feedback');
        feedback.dataset.feedback = '';
        rodape.append(feedback);
        if (vista === 'minha') {
            corpo.appendChild(gradeDoPerfil(perfilProprio()));
            const sair = botaoEl('ficha-sair', 'Sair da conta');
            sair.addEventListener('click', () => { ficha.close(); sair.disabled = true; sairDaConta(); });
            rodape.append(el('p', 'pagina-continua', 'Continua na próxima edição...'), sair);
            // Só a equipe vê o atalho; o painel confere de novo no servidor.
            if (estado.admin || estado.moderador || estado.autor) {
                const terminal = el('a', 'ficha-terminal', 'Painel da equipe');
                terminal.href = 'admin.html';
                rodape.appendChild(terminal);
            }
            // Número de leitor e placar da Batalha vêm do perfil público (o placar muda a cada partida: busca sempre).
            pedir(`/api/readers/${estado.usuario.id}`).then(({ ok, dados }) => {
                if (!ok || vistaAtual !== 'minha') return;
                numeroProprio = dados.numero;
                batalhaProprio = dados.batalha || null;
                setSelo(numeroProprio);
                corpo.querySelector('.quadro--batalha')?.replaceWith(quadroDaBatalha(perfilProprio()));
            }).catch(() => {});
        } else if (vista === 'baralho') {
            // Aba do Baralho Enzo (js/baralho.js): carteira, pacotes, fichário.
            corpo.appendChild(window.EnzoBaralhoUI.aba());
            rodape.appendChild(el('p', 'pagina-continua', 'Tem que pegar todas!'));
        } else if (vista === 'leitores') {
            corpo.appendChild(listaDeLeitores((total, mais) => { if (vistaAtual === 'leitores') setSelo(mais ? `${total}+` : total); }));
            rodape.appendChild(el('p', 'pagina-continua', 'Todos os leitores, numa edição só!'));
        } else {
            const voltar = botaoEl('pagina-voltar', '← Voltar aos leitores');
            voltar.addEventListener('click', () => mostrarVista('leitores'));
            corpo.append(voltar, el('p', 'quadro-texto leitores-aviso', 'Abrindo a ficha...'));
            rodape.appendChild(el('p', 'pagina-continua', 'Continua na próxima edição...'));
        }
        ficha.replaceChildren(topo, abas, corpo, rodape);
        if (!ficha.open) ficha.showModal();
        ficha.scrollTop = 0;
        fechar.focus();

        if (deOutro) {
            const { ok, dados } = await pedir(`/api/readers/${encodeURIComponent(vista.leitorId)}`).catch(() => ({ ok: false }));
            if (vistaAtual !== vista) return;   // já trocou de página
            if (!ok) { corpo.lastChild.textContent = 'Não achamos esse leitor.'; return; }
            if (dados.isMe) { mostrarVista('minha'); return; }
            setSelo(dados.numero);
            manchete.textContent = `Ficha de ${dados.name}`;
            corpo.lastChild.replaceWith(gradeDoPerfil({ ...dados, proprio: false }));
        }
    }

    function abrirFicha(vista = 'minha') {
        fecharConvite();
        if (!ficha) {
            ficha = el('dialog', 'ficha pagina-gibi');
            ficha.setAttribute('aria-label', 'Ficha do leitor');
            ficha.addEventListener('click', (evento) => { if (evento.target === ficha) ficha.close(); });
            document.body.appendChild(ficha);
        }
        // Sem login dá para ver fichas de outros leitores (vindo do placar), mas não "Minha ficha".
        if (!estado.usuario && typeof vista !== 'object') return;
        if (vista === 'baralho' && !window.EnzoBaralhoUI) vista = 'minha';
        mostrarVista(vista);
    }

    function renderizar() {
        for (const slot of document.querySelectorAll('[data-conta]')) {
            slot.replaceChildren();
            slot.hidden = !estado.loginAtivo;
            if (!estado.loginAtivo) continue;
            const botao = el('button', 'conta-botao');
            botao.type = 'button';
            botao.setAttribute('aria-haspopup', 'dialog');
            if (estado.usuario) {
                botao.classList.add('conta-botao--logado');
                botao.append(avatar(estado.usuario), el('span', 'conta-nome', estado.usuario.firstName));
                botao.setAttribute('aria-label', `Ficha do leitor ${estado.usuario.firstName}: recordes, conquistas e sair`);
                botao.addEventListener('click', () => abrirFicha());
            } else {
                botao.append(icone('chave', '🔑', 'conta-chave'), el('span', 'conta-nome', 'Entrar'));
                botao.setAttribute('aria-label', 'Entrar com Google');
                botao.addEventListener('click', abrirConvite);
            }
            slot.appendChild(botao);
        }
    }

    // ---------------------------------------------------------------- ranking
    let dialogoRanking = null;
    function criarDialogoRanking() {
        const dialogo = el('dialog', 'ranking-dialog pagina-gibi');
        dialogo.setAttribute('aria-label', 'Ranking global');
        dialogo.innerHTML = `
            <div class="ranking-topo">
                <h2 class="ranking-titulo">Placar global</h2>
                <button type="button" class="pagina-fechar ranking-fechar" aria-label="Fechar ranking">×</button>
            </div>
            <div class="ranking-abas" role="tablist"></div>
            <div class="ranking-corpo" aria-live="polite"></div>`;
        const abas = dialogo.querySelector('.ranking-abas');
        for (const [jogo, titulo] of Object.entries(JOGOS)) {
            const aba = el('button', 'ranking-aba', titulo);
            aba.type = 'button';
            aba.setAttribute('role', 'tab');
            aba.dataset.jogo = jogo;
            aba.addEventListener('click', () => mostrarRanking(jogo));
            abas.appendChild(aba);
        }
        dialogo.querySelector('.ranking-titulo').prepend(icone('trofeu', '🏆', 'ranking-trofeu'));
        dialogo.querySelector('.ranking-fechar').addEventListener('click', () => dialogo.close());
        dialogo.addEventListener('click', (evento) => { if (evento.target === dialogo) dialogo.close(); });
        document.body.appendChild(dialogo);
        return dialogo;
    }

    function linhaRanking(item, classe = '') {
        const linha = el('li', `ranking-linha ${classe}${item.isMe ? ' ranking-linha--eu' : ''}`);
        const posicao = el('span', 'ranking-pos');
        // Pódio com medalha (arte em assets/ui quando existir); o resto só o número.
        if (MEDALHAS[item.position]) posicao.appendChild(icone(`medalha-${item.position}`, MEDALHAS[item.position], 'ranking-medalha'));
        else posicao.textContent = `${item.position}.`;
        // Nome abre a ficha do leitor (conquistas e recordes dele).
        const nome = botaoEl('ranking-nome', item.isMe ? `${item.name} (você)` : item.name);
        nome.title = `Ver a ficha de ${item.name}`;
        nome.addEventListener('click', () => { dialogoRanking.close(); abrirFicha(item.isMe ? 'minha' : { leitorId: item.id }); });
        const quem = el('span', 'ranking-quem'), selos = window.siteSelos(item.selos, true);
        quem.append(nome, ...(selos ? [selos] : []));
        linha.append(posicao, quem, el('strong', 'ranking-pontos', item.score.toLocaleString('pt-BR')));
        return linha;
    }

    let rankingPedido = 0;
    async function mostrarRanking(jogo) {
        const pedido = ++rankingPedido;
        for (const aba of dialogoRanking.querySelectorAll('.ranking-aba')) aba.setAttribute('aria-selected', String(aba.dataset.jogo === jogo));
        const corpo = dialogoRanking.querySelector('.ranking-corpo');
        corpo.replaceChildren(el('p', 'ranking-vazio', 'Carregando...'));
        const { ok, dados } = await pedir(`/api/games/leaderboard/${jogo}`).catch(() => ({ ok: false, dados: null }));
        if (pedido !== rankingPedido) return;
        if (!ok) { corpo.replaceChildren(el('p', 'ranking-vazio', 'Ranking indisponível agora.')); return; }
        const partes = [];
        if (!dados.top.length) partes.push(el('p', 'ranking-vazio', 'Ninguém no ranking ainda. Seja o primeiro!'));
        const podio = el('ol', 'ranking-podio');
        for (const item of dados.top.slice(0, 3)) podio.appendChild(linhaRanking(item, `ranking-linha--${item.position}`));
        if (dados.top.length) partes.push(podio);
        if (dados.top.length > 3) {
            const lista = el('ol', 'ranking-lista');
            lista.start = 4;
            for (const item of dados.top.slice(3)) lista.appendChild(linhaRanking(item));
            partes.push(lista);
        }
        if (dados.me && dados.me.position > dados.top.length) {
            const minha = el('ol', 'ranking-lista ranking-lista--eu');
            minha.appendChild(linhaRanking(dados.me));
            partes.push(minha);
        }
        if (!estado.usuario && estado.loginAtivo) {
            const aviso = el('p', 'ranking-convite', ' Entre com Google (botão Entrar no topo da página) para aparecer aqui.');
            aviso.prepend(icone('chave', '🔑'));
            partes.push(aviso);
        }
        corpo.replaceChildren(...partes);
    }

    function abrirRanking(jogo = 'flappy-enzo') {
        dialogoRanking ??= criarDialogoRanking();
        if (!dialogoRanking.open) dialogoRanking.showModal();
        mostrarRanking(JOGOS[jogo] ? jogo : 'flappy-enzo');
    }

    // ---------------------------------------------------------------- partidas
    /**
     * Começa uma partida monitorada (só com login): o relógio do servidor começa a
     * contar agora. Devolve { jogo, token: Promise<runToken|null> } ou null (convidado).
     */
    function iniciarPartida(jogo) {
        if (!estado.usuario || !JOGOS[jogo]) return null;
        const token = pedir('/api/games/session/start', { gameId: jogo }).then((r) => (r.ok ? r.dados.runToken : null)).catch(() => null);
        return { jogo, token };
    }

    /**
     * Envia o placar de uma partida de iniciarPartida. Resolve com
     * { accepted, best, newRecord, position } ou { accepted: false, error };
     * null quando não há partida (convidado).
     */
    async function enviarPartida(partida, pontos, metadata = {}) {
        const runToken = await partida?.token;
        if (!runToken) return null;
        try {
            const { ok, dados } = await pedir('/api/games/session/submit', { runToken, score: pontos, metadata });
            if (ok && estado.dados) {
                const atual = estado.dados.records[partida.jogo] || { best: 0 };
                estado.dados.records[partida.jogo] = { best: Math.max(atual.best, dados.best) };
            }
            return ok ? dados : { accepted: false, error: dados?.error || 'não foi possível salvar' };
        } catch {
            return { accepted: false, error: 'sem conexão' };
        }
    }

    function melhorRecorde(jogo) {
        const nuvem = estado.dados?.records?.[jogo]?.best || 0;
        return Math.max(nuvem, Number.parseInt(lerLocal(RECORDES_LOCAIS[jogo]), 10) || 0);
    }

    // ---------------------------------------------------------------- leitor e conquistas
    /** Logado: conquistas da conta. Convidado: as guardadas no aparelho (sobem no login). */
    const temConquista = (id) => (estado.usuario
        ? Boolean(estado.dados?.achievements?.includes(id))
        : conquistasLocais().includes(id));

    /**
     * Registra uma conquista: na conta se logado; no aparelho (para migrar depois) se não.
     * Resolve true quando ela é nova (para o chamador comemorar).
     */
    async function conquista(id) {
        if (temConquista(id)) return false;
        if (!estado.usuario) {
            gravarLocal(CONQUISTAS_LOCAIS, JSON.stringify([...conquistasLocais(), id]));
            return true;
        }
        // Marca já, para dois cliques seguidos não contarem duas vezes.
        if (estado.dados) estado.dados.achievements = [...(estado.dados.achievements || []), id];
        const { ok, dados } = await pedir('/api/user/achievement', { id }).catch(() => ({ ok: false }));
        if (estado.dados) {
            // Servidor recusou (ou sem rede): desfaz, para a tela não mostrar o que não foi salvo.
            estado.dados.achievements = ok ? dados.achievements : estado.dados.achievements.filter((a) => a !== id);
        }
        avisar();
        return ok;
    }

    const secretosAchados = () => {
        const C = window.EnzoConquistas;
        return C ? Array.from({ length: C.SECRETOS }, (_, i) => temConquista(C.idSecreto(i + 1))).filter(Boolean).length : 0;
    };

    /** Balão "Conquista desbloqueada" no rodapé (mesmo visual da macarronada do leitor). */
    function anunciarConquista(id) {
        const C = window.EnzoConquistas;
        const numero = C?.numeroSecreto(id);
        const def = C?.definicao(id);
        if (!def && !numero) return;
        window.siteToast(numero
            ? { icon: ['enzo-secreto', '🐱'], burst: 'PARABÉNS!', label: 'Conquista desbloqueada', text: `VOCÊ ACHOU ${secretosAchados()} DE ${C.SECRETOS} ENZOS SECRETOS!` }
            : { icon: [def.imagem, def.icone], burst: 'CONQUISTA!', label: def.titulo, text: def.descricao });
    }

    /**
     * Confere as conquistas de coleção ("ler todas as edições de X") com o
     * progresso da conta e libera as que ficaram completas. Precisa do catálogo.
     */
    async function verificarColecoes(catalogo) {
        const C = window.EnzoConquistas;
        if (!C || !estado.usuario || !estado.dados) return;
        for (const def of C.LISTA) {
            if (!def.colecao || temConquista(def.id)) continue;
            const { lidos, total } = C.progressoDaColecao(catalogo, def.colecao, estado.dados.progress);
            if (total > 0 && lidos === total && await conquista(def.id)) anunciarConquista(def.id);
        }
    }

    let catalogoPronto = null;
    function carregarCatalogo() {
        if (typeof window.carregarCatalogo !== 'function') return Promise.reject(new Error('catálogo indisponível'));
        catalogoPronto ??= window.carregarCatalogo().catch((erro) => { catalogoPronto = null; throw erro; });
        return catalogoPronto;
    }

    /** Progresso do leitor na nuvem (só logado). `saindo` usa keepalive para sobreviver ao fechar a aba. */
    function salvarLeitura({ comicId, chapterId, page, zoom = 1, completed = false }, saindo = false) {
        if (!estado.usuario) return;
        // Terminar um capítulo vale para sempre, mesmo relendo do começo (igual ao servidor).
        const anterior = progressoDe(comicId, chapterId);
        const registro = { comicId, chapterId, page, zoom, completed: completed || Boolean(anterior?.completed), updatedAt: Date.now() };
        if (estado.dados) {
            estado.dados.progress = [registro, ...(estado.dados.progress || []).filter((p) => p.comicId !== comicId || p.chapterId !== chapterId)];
            estado.dados.lastRead = registro;
        }
        pedir('/api/reader/progress', { comicId, chapterId, page, zoom, completed }, saindo ? { keepalive: true } : {}).catch(() => {});
    }

    /** Conta uma visualização do capítulo (só a equipe vê). Uma vez por capítulo a cada carregamento da página; o servidor limita a 1 a cada 10 min. */
    const vistos = new Set();
    function registrarVisualizacao(comicId, chapterId) {
        const chave = `${comicId}/${chapterId}`;
        if (!estado.usuario || vistos.has(chave)) return;
        vistos.add(chave);
        pedir('/api/reader/view', { comicId, chapterId }).catch(() => {});
    }

    const progressoDe = (comicId, chapterId) =>
        estado.dados?.progress?.find((p) => p.comicId === comicId && p.chapterId === chapterId) || null;

    // ---------------------------------------------------------------- API pública
    const api = {
        pronto,
        get disponivel() { return estado.disponivel; },
        get loginAtivo() { return estado.loginAtivo; },
        get usuario() { return estado.usuario; },
        get dados() { return estado.dados; },
        get admin() { return estado.admin; },
        get moderador() { return estado.moderador; },
        /** Abre o convite "Entrar com Google" no meio da tela. */
        pedirLogin() { abrirConvite(); },
        abrirFicha,
        fecharFicha() { if (ficha?.open) ficha.close(); },
        avatar,
        aoMudar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
        abrirRanking,
        iniciarPartida,
        enviarPartida,
        melhorRecorde,
        temConquista,
        /** A censura só some para quem o admin liberou no terminal (`censura on`); sem login, sempre censurado. */
        censuraLiberada: () => estado.usuario?.censuraLiberada === true,
        /** Tag "os de verdade" (o admin liga na ficha): mostra as Revs no leitor. */
        deVerdade: () => estado.usuario?.deVerdade === true,
        conquista,
        anunciarConquista,
        verificarColecoes,
        salvarLeitura,
        registrarVisualizacao,
        progressoDe,
    };
    window.EnzoConta = api;

    pronto.then(() => {
        renderizar();
        avisar();
        // Coleções completas em qualquer página (ex.: leu tudo antes da conquista existir).
        if (estado.usuario) carregarCatalogo().then(verificarColecoes).catch(() => {});
    });
})();
