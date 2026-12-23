// ============================================================================
// Login com Google e sessões.
// - O navegador manda o ID Token do Google Identity Services; o servidor
//   confere assinatura, validade e audiência (GOOGLE_CLIENT_ID).
// - A sessão é um token aleatório de 32 bytes num cookie HttpOnly `sid`.
//   No banco fica só o HMAC-SHA256 dele (chave: SESSION_SECRET).
// ============================================================================
const crypto = require('node:crypto');
const { HttpError, montarCookie } = require('./http.js');
const { ehAdmin, ehAutor, cargoDe, selosDe } = require('./cargos.js');

const COOKIE = 'sid';
const DIA = 24 * 60 * 60 * 1000;
const DURACAO_SESSAO = 30 * DIA;
/** A chave do aparelho (localStorage) vale 90 dias e troca a cada uso. */
const DURACAO_LEMBRAR = 90 * DIA;
/** Depois de usada, a chave antiga ainda vale 2 min (duas abas abrindo juntas não se derrubam). */
const CARENCIA_LEMBRAR = 2 * 60 * 1000;
/** Sessão usada há mais de 1 dia desde a última renovação ganha 30 dias novos (o cookie sempre fica "fresco"). */
const RENOVAR_ABAIXO_DE = DURACAO_SESSAO - DIA;

const hashDoToken = (token, segredo) => crypto.createHmac('sha256', segredo).update(token).digest('hex');

/** Verificador real do Google (a biblioteca só é carregada quando alguém faz login). */
function verificadorGoogle(clientId) {
    let cliente;
    return async (idToken) => {
        const { OAuth2Client } = require('google-auth-library');
        cliente ??= new OAuth2Client(clientId);
        const ticket = await cliente.verifyIdToken({ idToken, audience: clientId });
        return ticket.getPayload();
    };
}

/** "Henrique Macedo Silva" -> "Henrique S." (ranking é público: sem sobrenome inteiro). */
function nomePublico(nome) {
    const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return 'Jogador';
    return partes.length > 1 ? `${partes[0]} ${partes[partes.length - 1][0].toUpperCase()}.` : partes[0];
}

const primeiroNome = (nome) => String(nome || '').trim().split(/\s+/)[0] || 'Jogador';

/** O que o navegador pode saber do usuário logado (sem e-mail, sem ids do Google). */
function usuarioPublico(usuario) {
    return {
        id: usuario.id,
        name: usuario.display_name,
        firstName: primeiroNome(usuario.display_name),
        avatarUrl: usuario.avatar_url || null,
        fala: usuario.fala || null,
        censuraLiberada: usuario.censura_liberada === true,
        deVerdade: usuario.de_verdade === true,
    };
}

/** Funções da conta na equipe (abre o link do painel; a API confere de novo em cada rota). */
const daEquipe = (config, usuario) => ({ admin: ehAdmin(config, usuario), cargo: cargoDe(config, usuario), autor: ehAutor(usuario), selos: selosDe(config, usuario) });

function cookieDaSessao(ctx, token, maxAge) {
    ctx.headers.append('Set-Cookie', montarCookie(COOKIE, token, { maxAge: maxAge / 1000, secure: ctx.cookieSeguro }));
}

/** Lê o cookie e carrega ctx.usuario / ctx.sessaoId. Sessão vencida ou de banido = deslogado. */
async function carregarSessao(ctx) {
    const token = ctx.cookies[COOKIE];
    if (!token || !ctx.config.loginAtivo || token.length > 128) return;
    const id = hashDoToken(token, ctx.config.sessionSecret);
    const agora = ctx.agora();
    const [linha] = await ctx.db.query(
        `SELECT s.id AS sessao_id, s.expires_at, u.*
           FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.id = $1 AND NOT s.lembrar`, [id]);
    if (!linha) return;
    if (Number(linha.expires_at) <= agora || linha.role === 'banned') {
        await ctx.db.query('DELETE FROM sessions WHERE id = $1', [id]);
        return;
    }
    ctx.sessaoId = id;
    ctx.usuario = linha;
    if (Number(linha.expires_at) - agora < RENOVAR_ABAIXO_DE) {
        await ctx.db.query('UPDATE sessions SET expires_at = $2 WHERE id = $1', [id, agora + DURACAO_SESSAO]);
        cookieDaSessao(ctx, token, DURACAO_SESSAO);
    }
}

async function criarSessao(ctx, usuarioId) {
    const agora = ctx.agora();
    const token = crypto.randomBytes(32).toString('base64url');
    // Faxina barata: sessões vencidas de todo mundo saem a cada login.
    await ctx.db.query('DELETE FROM sessions WHERE expires_at <= $1', [agora]);
    await ctx.db.query('INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES ($1, $2, $3, $4)',
        [hashDoToken(token, ctx.config.sessionSecret), usuarioId, agora + DURACAO_SESSAO, agora]);
    cookieDaSessao(ctx, token, DURACAO_SESSAO);
}

/** Cria a chave do aparelho (linha em sessions com lembrar = true) e devolve o token cru para o navegador guardar. */
async function criarLembrete(ctx, usuarioId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const agora = ctx.agora();
    await ctx.db.query('INSERT INTO sessions (id, user_id, expires_at, created_at, lembrar) VALUES ($1, $2, $3, $4, TRUE)',
        [hashDoToken(token, ctx.config.sessionSecret), usuarioId, agora + DURACAO_LEMBRAR, agora]);
    return token;
}

// ------------------------------------------------------------------ rotas
const rotas = [
    {
        metodo: 'GET', caminho: '/api/auth/config',
        executar: (ctx) => ({ enabled: ctx.config.loginAtivo, clientId: ctx.config.loginAtivo ? ctx.config.clientId : null }),
    },
    {
        metodo: 'POST', caminho: '/api/auth/google',
        async executar(ctx) {
            if (!ctx.config.loginAtivo) throw new HttpError(503, 'login com Google não configurado');
            const { credential } = await ctx.corpo();
            if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) {
                throw new HttpError(400, 'credencial do Google ausente');
            }
            let dados;
            try { dados = await ctx.verificarGoogle(credential); } catch { throw new HttpError(401, 'credencial do Google inválida'); }
            if (!dados?.sub) throw new HttpError(401, 'credencial do Google inválida');

            const agora = ctx.agora();
            const avatar = /^https:\/\//.test(dados.picture || '') ? dados.picture.slice(0, 500) : null;
            const nome = String(dados.name || dados.given_name || String(dados.email || '').split('@')[0] || 'Jogador').slice(0, 80);
            const [usuario] = await ctx.db.query(
                `INSERT INTO users (id, google_id, email, display_name, avatar_url, created_at, last_login_at)
                 VALUES ($1, $2, $3, $4, $5, $6, $6)
                 ON CONFLICT (google_id) DO UPDATE SET email = EXCLUDED.email, nome_google = EXCLUDED.display_name,
                     display_name = CASE WHEN users.nome_editado THEN users.display_name ELSE EXCLUDED.display_name END,
                     avatar_url = EXCLUDED.avatar_url, last_login_at = EXCLUDED.last_login_at
                 RETURNING *`,
                [crypto.randomUUID(), String(dados.sub), String(dados.email || ''), nome, avatar, agora]);
            if (usuario.role === 'banned') throw new HttpError(403, 'conta bloqueada');

            // Login novo troca a sessão antiga (evita fixação de sessão).
            if (ctx.sessaoId) await ctx.db.query('DELETE FROM sessions WHERE id = $1', [ctx.sessaoId]);
            await criarSessao(ctx, usuario.id);
            ctx.acessoUsuario = usuario.id; // para o registro de acessos (api/acessos.js)
            return {
                loggedIn: true, firstLogin: Number(usuario.created_at) === agora, user: usuarioPublico(usuario),
                lembrar: await criarLembrete(ctx, usuario.id),
                ...daEquipe(ctx.config, usuario),
            };
        },
    },
    {
        metodo: 'GET', caminho: '/api/auth/me',
        executar: (ctx) => (ctx.usuario
            ? { loggedIn: true, user: usuarioPublico(ctx.usuario), ...daEquipe(ctx.config, ctx.usuario) }
            : { loggedIn: false }),
    },
    {
        // Cookie sumiu (Safari do iPhone, app embutido...) mas o aparelho ainda tem a chave: troca por uma sessão nova e uma chave nova.
        metodo: 'POST', caminho: '/api/auth/restaurar',
        async executar(ctx) {
            if (!ctx.config.loginAtivo) throw new HttpError(503, 'login com Google não configurado');
            const { token } = await ctx.corpo();
            if (typeof token !== 'string' || token.length < 20 || token.length > 128) throw new HttpError(401, 'chave inválida');
            const id = hashDoToken(token, ctx.config.sessionSecret);
            const agora = ctx.agora();
            const [linha] = await ctx.db.query(
                `SELECT s.id AS sessao_id, s.expires_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id
                  WHERE s.id = $1 AND s.lembrar AND s.expires_at > $2`, [id, agora]);
            if (!linha) throw new HttpError(401, 'chave vencida');
            if (linha.role === 'banned') {
                await ctx.db.query('DELETE FROM sessions WHERE id = $1', [id]);
                throw new HttpError(403, 'conta bloqueada');
            }
            // a chave usada ainda serve por 2 min; depois some
            await ctx.db.query('UPDATE sessions SET expires_at = LEAST(expires_at, $2) WHERE id = $1', [id, agora + CARENCIA_LEMBRAR]);
            await criarSessao(ctx, linha.id);
            ctx.acessoUsuario = linha.id;
            return {
                loggedIn: true, user: usuarioPublico(linha), lembrar: await criarLembrete(ctx, linha.id),
                ...daEquipe(ctx.config, linha),
            };
        },
    },
    {
        metodo: 'POST', caminho: '/api/auth/logout',
        async executar(ctx) {
            // sair neste aparelho também apaga a chave dele
            const { token } = await ctx.corpo().catch(() => ({}));
            if (typeof token === 'string' && token.length >= 20 && token.length <= 128) {
                await ctx.db.query('DELETE FROM sessions WHERE id = $1 AND lembrar', [hashDoToken(token, ctx.config.sessionSecret)]);
            }
            if (ctx.sessaoId) await ctx.db.query('DELETE FROM sessions WHERE id = $1', [ctx.sessaoId]);
            ctx.headers.append('Set-Cookie', montarCookie(COOKIE, '', { maxAge: 0, secure: ctx.cookieSeguro }));
            return { loggedIn: false };
        },
    },
];

module.exports = { rotas, carregarSessao, verificadorGoogle, nomePublico, primeiroNome, usuarioPublico, hashDoToken, COOKIE, DURACAO_SESSAO };
