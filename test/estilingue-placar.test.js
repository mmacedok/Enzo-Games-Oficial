// Placar do Estilingue Torado: cada fase é uma partida; o ranking é a soma do melhor de cada uma.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApi } = require('../api/handler.js');
const { createLocalDb } = require('../api/db-local.js');
const TETOS = require('../estilingue/tetos.json');

async function montar(t) {
    const relogio = { agora: 1_700_000_000_000 };
    const db = createLocalDb(null);
    t.after(() => db.close());
    const api = createApi({
        db, agora: () => relogio.agora,
        env: { GOOGLE_CLIENT_ID: 'teste.apps.googleusercontent.com', SESSION_SECRET: 'x'.repeat(40) },
        verificarGoogle: async () => ({ sub: 'jogador', name: 'Zé Estilingue', email: 'ze@exemplo.com' }),
    });
    let cookie = '';
    const chamar = async (metodo, caminho, corpo) => {
        const headers = cookie ? { cookie } : {};
        if (corpo) Object.assign(headers, { 'content-type': 'application/json', origin: 'http://localhost' });
        const r = await api(new Request(`http://localhost${caminho}`, { method: metodo, headers, body: corpo && JSON.stringify(corpo) }));
        if (r.headers.getSetCookie().length) cookie = r.headers.getSetCookie()[0].split(';')[0];
        return { status: r.status, dados: await r.json() };
    };
    await chamar('POST', '/api/auth/google', { credential: 'x'.repeat(40) });
    const jogar = async (gameId, score, segundos = 20) => {
        const { dados } = await chamar('POST', '/api/games/session/start', { gameId });
        relogio.agora += segundos * 1000;
        return chamar('POST', '/api/games/session/submit', { runToken: dados.runToken, score });
    };
    return { chamar, jogar };
}

test('o total soma o melhor de cada fase e é ele que vai para o ranking', async (t) => {
    const { chamar, jogar } = await montar(t);
    assert.equal((await jogar('estilingue-torado-1', 50000)).dados.total, 50000);
    assert.equal((await jogar('estilingue-torado-2', 30000)).dados.total, 80000);
    // Placar pior na fase 1 não muda o total; melhor, muda só a diferença.
    assert.equal((await jogar('estilingue-torado-1', 20000)).dados.total, 80000);
    const { dados } = await jogar('estilingue-torado-1', 60000);
    assert.equal(dados.total, 90000);
    assert.equal(dados.position, 1);
    assert.equal(dados.credits, 0, 'o Estilingue não dá créditos do Baralho');

    const ranking = (await chamar('GET', '/api/games/leaderboard/estilingue-torado')).dados;
    assert.deepEqual(ranking.top.map((l) => l.score), [90000]);
    const conta = (await chamar('GET', '/api/user/sync')).dados.records;
    assert.equal(conta['estilingue-torado'].verifiedBest, 90000);
    assert.equal(conta['estilingue-torado-1'].verifiedBest, 60000);
});

test('placar impossível é recusado: acima do teto, rápido demais ou total enviado direto', async (t) => {
    const { chamar, jogar } = await montar(t);
    assert.equal((await jogar('estilingue-torado-1', TETOS[0] + 100)).status, 422);
    assert.equal((await jogar('estilingue-torado-1', 50000, 1)).status, 422);
    assert.equal((await jogar('estilingue-torado', 900000, 3600)).status, 422);
    assert.deepEqual((await chamar('GET', '/api/games/leaderboard/estilingue-torado')).dados.top, []);
});
