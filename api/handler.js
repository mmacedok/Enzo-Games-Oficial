// ============================================================================
// API do Enzo Games: recebe um Request (padrão da web) e devolve um Response.
// Usada pelo server.js (local) e por netlify/functions/api.mjs (produção).
//
//   const api = createApi({ db, env });   // db = { query(texto, params) -> linhas }
//   const response = await api(request);
//
// Configuração (env): GOOGLE_CLIENT_ID e SESSION_SECRET (>= 32 caracteres).
// ADMIN_EMAILS (opcional): e-mails Google que abrem o painel admin.html.
// Sem eles o site funciona, só que sem login (ranking continua visível).
// ============================================================================
const { HttpError, json, lerJson, checarMesmaOrigem, checarOrigemBruta, lerCookies } = require('./http.js');
const auth = require('./auth.js');
const games = require('./games.js');
const user = require('./user.js');
const leitores = require('./leitores.js');
const admin = require('./admin.js');
const lancamentos = require('./lancamentos.js');
const autores = require('./autores.js');
const comentarios = require('./comentarios.js');
const baralho = require('./baralho.js');
const tcg = require('./tcg.js');
const acessos = require('./acessos.js');
const upload = require('./upload.js');
const leituras = require('./leituras.js');
const areas = require('./areas.js');
const midia = require('./midia.js');
const eventos = require('./eventos.js');
const revs = require('./revs.js');
const feedback = require('./feedback.js');
const SCHEMA = require('./schema.js');

const ROTAS = [...auth.rotas, ...games.rotas, ...user.rotas, ...leitores.rotas, ...admin.rotas, ...lancamentos.rotas, ...comentarios.rotas, ...baralho.rotas, ...tcg.rotas, ...acessos.rotas, ...upload.rotas, ...leituras.rotas, ...autores.rotas, ...areas.rotas, ...midia.rotas, ...eventos.rotas, ...revs.rotas, ...feedback.rotas];

function acharRota(metodo, caminho) {
    let caminhoExiste = false;
    for (const rota of ROTAS) {
        const params = typeof rota.caminho === 'string'
            ? (rota.caminho === caminho ? [] : null)
            : caminho.match(rota.caminho)?.slice(1) ?? null;
        if (!params) continue;
        caminhoExiste = true;
        if (rota.metodo === metodo) return { rota, params };
    }
    return { rota: null, caminhoExiste };
}

function lerConfig(env) {
    const clientId = String(env.GOOGLE_CLIENT_ID || '').trim();
    const sessionSecret = String(env.SESSION_SECRET || '');
    return {
        clientId, sessionSecret,
        loginAtivo: Boolean(clientId) && sessionSecret.length >= 32,
        admins: admin.lerAdmins(env.ADMIN_EMAILS),
    };
}

async function migrar(db) {
    if (typeof db.migrate === 'function') return db.migrate(SCHEMA);
    for (const comando of SCHEMA) await db.query(comando);
}

/**
 * @param {object} opcoes
 * @param {{query: Function}} opcoes.db
 * @param {object} [opcoes.env] variáveis de ambiente (padrão: process.env)
 * @param {Function} [opcoes.verificarGoogle] troca o verificador do Google (testes)
 * @param {Function} [opcoes.agora] relógio em ms (testes)
 * @param {object} [opcoes.backendUpload] onde o upload de capítulos grava (testes); padrão: GitHub ou disco local
 * @param {Function} [opcoes.aleatorio] sorteador do Baralho: (max) -> inteiro em [0, max) (testes)
 */
function createApi({ db, env = process.env, verificarGoogle, agora = Date.now, aleatorio = baralho.aleatorioSeguro, backendUpload } = {}) {
    const config = lerConfig(env);
    const producao = env.NODE_ENV === 'production';
    verificarGoogle ??= auth.verificadorGoogle(config.clientId);
    let pronto = null;
    const raizSite = env.NODE_ENV === 'production' ? null : require('node:path').join(__dirname, '..');
    const destinoUpload = backendUpload === undefined ? upload.criarBackend(env, raizSite) : backendUpload;

    return async function api(request) {
        const url = new URL(request.url);
        const { rota, params, caminhoExiste } = acharRota(request.method, url.pathname);
        if (!rota) return json(caminhoExiste ? 405 : 404, { error: caminhoExiste ? 'método não permitido' : 'rota não encontrada' });

        const ctx = {
            request, url, params, db, config, agora, verificarGoogle, aleatorio, upload: destinoUpload,
            headers: new Headers(),
            cookies: lerCookies(request),
            cookieSeguro: producao || url.protocol === 'https:',
            usuario: null,
            sessaoId: null,
            corpo: () => lerJson(request),
        };
        try {
            if (request.method !== 'GET' && request.method !== 'HEAD') (rota.bruto ? checarOrigemBruta : checarMesmaOrigem)(request);
            // Configuração pública e visitante sem sessão não precisam esperar o banco.
            const sid = ctx.cookies.sid;
            if (url.pathname === '/api/auth/config' ||
                (url.pathname === '/api/auth/me' && (!sid || sid.length > 128 || !config.loginAtivo))) {
                return json(200, await rota.executar(ctx), ctx.headers);
            }
            // Esquema criado uma vez por processo; se falhar, a próxima requisição tenta de novo.
            pronto ??= migrar(db).catch((erro) => { pronto = null; throw erro; });
            await pronto;
            await auth.carregarSessao(ctx);
            if (rota.login && !ctx.usuario) throw new HttpError(401, 'faça login para continuar');
            // Rotas da equipe não existem para quem não é da equipe.
            // `moderador` e `autor` abrem a rota também para essas funções (o admin entra em todas).
            if ((rota.admin || rota.moderador || rota.autor) && !admin.ehAdmin(config, ctx.usuario)
                && !(rota.moderador && admin.ehModerador(config, ctx.usuario)) && !(rota.autor && admin.ehAutor(ctx.usuario))) throw new HttpError(404, 'rota não encontrada');
            const dados = await rota.executar(ctx);
            await acessos.registrarAcesso(ctx);
            return json(200, dados, ctx.headers);
        } catch (erro) {
            if (erro instanceof HttpError) return json(erro.status, { error: erro.message, ...erro.extra }, ctx.headers);
            console.error('[api]', request.method, url.pathname, erro);
            return json(500, { error: 'erro interno' }, ctx.headers);
        }
    };
}

module.exports = { createApi, migrar, lerConfig };
