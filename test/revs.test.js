// ============================================================================
// Testes das Revs (api/revs.js): só o admin envia e apaga, o servidor escolhe os caminhos e a versão padrão e o índice ficam em data/revs.json.
// ============================================================================
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { createApi } = require('../api/handler.js');
const { createLocalDb } = require('../api/db-local.js');
const { backendDisco } = require('../api/upload.js');

const ENV = { GOOGLE_CLIENT_ID: 'teste.apps.googleusercontent.com', SESSION_SECRET: 'x'.repeat(40), ADMIN_EMAILS: 'chefe@exemplo.com' };

test('revs: só o admin envia e apaga; arquivos e índice acompanham', async (t) => {
    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'revs-'));
    const db = createLocalDb(null);
    t.after(() => { db.close(); fs.rmSync(raiz, { recursive: true, force: true }); });
    const verificarGoogle = async (c) => { const [, sub, nome] = c.split(':'); return { sub, name: nome, email: `${sub}@exemplo.com` }; };
    let agora = Date.UTC(2026, 11, 23);
    const api = createApi({ db, env: ENV, verificarGoogle, backendUpload: backendDisco(raiz), agora: () => agora++ });
    const navegador = async (sub) => {
        let cookie = '';
        const chamar = async (metodo, caminho, corpo) => {
            const h = cookie ? { cookie } : {};
            let body;
            if (Buffer.isBuffer(corpo)) { body = corpo; h['x-enzo-upload'] = '1'; } else if (corpo !== undefined) { h['content-type'] = 'application/json'; body = JSON.stringify(corpo); }
            const r = await api(new Request(`http://localhost${caminho}`, { method: metodo, headers: h, body }));
            const sc = r.headers.getSetCookie();
            if (sc.length) cookie = sc[0].split(';')[0];
            return { status: r.status, dados: await r.json() };
        };
        await chamar('POST', '/api/auth/google', { credential: `google:${sub}:Nome-${'x'.repeat(20)}` });
        return chamar;
    };
    const chefe = await navegador('chefe');
    const leitor = await navegador('leitor');

    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'red' } }).png().toBuffer();
    const pagina = (await chefe('POST', '/api/admin/upload/arquivo', png)).dados;
    const corpo = { comic: 'capitulo-11', capitulo: 'capitulo-11-unico', nome: ' v01 ', paginas: [pagina, pagina] };

    assert.equal((await leitor('POST', '/api/admin/revs', corpo)).status, 404);
    assert.equal((await chefe('POST', '/api/admin/revs', { ...corpo, comic: '../x' })).status, 400);
    assert.equal((await chefe('POST', '/api/admin/revs', { ...corpo, nome: ' ' })).status, 400);
    assert.equal((await chefe('POST', '/api/admin/revs', { ...corpo, paginas: [] })).status, 400);

    const { rev } = (await chefe('POST', '/api/admin/revs', corpo)).dados;
    assert.equal(rev.nome, 'v01');
    assert.deepEqual(rev.paginas, [1, 2].map((n) => `assets/Revs/capitulo-11/capitulo-11-unico/${rev.id}/PAG${n}.png`));
    assert.ok(rev.paginas.every((p) => fs.existsSync(path.join(raiz, p))));
    const indice = () => JSON.parse(fs.readFileSync(path.join(raiz, 'data/revs.json'), 'utf8'));
    const item = () => indice()['capitulo-11/capitulo-11-unico'];
    const ler = async () => (await chefe('GET', '/api/admin/revs?comic=capitulo-11&capitulo=capitulo-11-unico')).dados;
    assert.deepEqual(item(), { revs: [rev] });
    assert.deepEqual(await ler(), { revs: [rev], padrao: null });   // sem escolha: o leitor usa a última

    const escolha = { comic: 'capitulo-11', capitulo: 'capitulo-11-unico' };
    assert.equal((await leitor('POST', '/api/admin/revs/padrao', { ...escolha, padrao: 'original' })).status, 404);
    assert.equal((await chefe('POST', '/api/admin/revs/padrao', { ...escolha, padrao: 'rnaoexiste' })).status, 400);
    assert.equal((await chefe('POST', '/api/admin/revs/padrao', { ...escolha, padrao: 'original' })).status, 200);
    assert.equal((await ler()).padrao, 'original');
    assert.equal((await chefe('POST', '/api/admin/revs/padrao', { ...escolha, padrao: null })).status, 200);
    assert.equal(item().padrao, undefined);
    assert.equal((await chefe('POST', '/api/admin/revs/padrao', { ...escolha, padrao: rev.id })).status, 200);

    const alvo = { comic: 'capitulo-11', capitulo: 'capitulo-11-unico', id: rev.id };
    assert.equal((await leitor('POST', '/api/admin/revs/apagar', alvo)).status, 404);
    assert.equal((await chefe('POST', '/api/admin/revs/apagar', alvo)).status, 200);
    assert.deepEqual(indice(), {});
    assert.ok(rev.paginas.every((p) => !fs.existsSync(path.join(raiz, p))));
});
