// Monta a API em memória com logins falsos, para os testes do painel.
const { createApi } = require('../api/handler.js');
const { createLocalDb } = require('../api/db-local.js');

const ENV = { GOOGLE_CLIENT_ID: 'teste.apps.googleusercontent.com', SESSION_SECRET: 'x'.repeat(40), ADMIN_EMAILS: 'dono@exemplo.com' };

async function montar(nomes = ['dono', 'leitor'], opcoes = {}) {
    const db = createLocalDb(null);
    let agora = 1_764_687_600_000;   // 2025-12-02, 12:00 em Fortaleza
    const verificarGoogle = async (c) => { const [, sub, nome] = c.split(':'); return { sub, name: nome, email: `${sub}@exemplo.com` }; };
    const api = createApi({ db, env: ENV, verificarGoogle, agora: () => agora, ...opcoes });
    const navegador = () => {
        let cookie = '';
        return async (metodo, caminho, corpo, extra = {}) => {
            const h = { ...extra };
            if (cookie) h.cookie = cookie;
            let body;
            if (Buffer.isBuffer(corpo)) { body = corpo; h['x-enzo-upload'] ??= '1'; } else if (corpo !== undefined) { h['content-type'] = 'application/json'; h.origin = 'http://localhost'; body = JSON.stringify(corpo); }
            const r = await api(new Request(`http://localhost${caminho}`, { method: metodo, headers: h, body }));
            const sc = r.headers.getSetCookie();
            if (sc.length) cookie = sc[0].split(';')[0];
            return { status: r.status, dados: await r.json() };
        };
    };
    const gente = { visitante: { chamar: navegador() } };
    for (const nome of nomes) {
        const chamar = navegador();
        const login = await chamar('POST', '/api/auth/google', { credential: `google:${nome}:${nome}-${'x'.repeat(20)}` });
        gente[nome] = { chamar, id: login.dados.user.id };
    }
    return { db, gente, passar: (ms) => { agora += ms; }, agora: () => agora };
}

module.exports = { montar };
