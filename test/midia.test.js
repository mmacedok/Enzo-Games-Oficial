// Biblioteca de mídia: tipo pelos bytes, um commit só, e não apaga o que está em uso.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { montar } = require('./ajuda-api.js');
const { backendDisco } = require('../api/upload.js');
const { tipoDe } = require('../api/midia.js');

test('mídia: envia, lista, recusa apagar em uso e apaga', async (t) => {
    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'midia-'));
    const { db, gente: { dono, leitor } } = await montar(undefined, { backendUpload: backendDisco(raiz) });
    t.after(() => { db.close(); fs.rmSync(raiz, { recursive: true, force: true }); });
    const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(40, 1)]);
    assert.equal((await leitor.chamar('POST', '/api/admin/midia/arquivo', mp3)).status, 404);
    assert.equal((await dono.chamar('POST', '/api/admin/midia/arquivo', Buffer.from('<html>oi oi oi</html>'))).status, 415);
    const r = (await dono.chamar('POST', '/api/admin/midia/arquivo', mp3)).dados;
    assert.equal(r.tipo, 'som');
    const { paths: [som] } = (await dono.chamar('POST', '/api/admin/midia/publicar', { arquivos: [{ sha: r.sha, ext: r.ext, nome: 'Grito do Ítalo!.MP3' }] })).dados;
    assert.match(som, /^assets\/interacoes\/grito-do-italo-[0-9a-f]{8}\.mp3$/);
    assert.ok(fs.existsSync(path.join(raiz, som)));
    const { area } = (await dono.chamar('POST', '/api/admin/areas', { comicId: 'a', chapterId: '1', pagina: 0, caixa: { x: 0, y: 0, l: 10, a: 10 }, acoes: [{ tipo: 'som', arquivo: som }] })).dados;
    assert.deepEqual((await dono.chamar('GET', '/api/admin/midia')).dados.arquivos, [{ path: som, tipo: 'som', nome: som.split('/').pop(), emUso: 1, podeApagar: true }]);
    const apagar = async (p) => (await dono.chamar('POST', '/api/admin/midia/apagar', { path: p })).status;
    assert.equal(await apagar(som), 409);
    await dono.chamar('POST', `/api/admin/areas/${area.id}/apagar`, {});
    assert.equal(await apagar('assets/interacoes/../x.mp3'), 400);
    assert.equal(await apagar(som), 200);
    assert.ok(!fs.existsSync(path.join(raiz, som)));
});

test('mídia: tipos pelos primeiros bytes', () => {
    const com = (s, i = 0) => { const b = Buffer.alloc(16); b.write(s, i, 'latin1'); return b; };
    assert.equal(tipoDe(com('OggS')), 'ogg');
    assert.equal(tipoDe(com('ftypisom', 4)), 'mp4');
    assert.equal(tipoDe(com('ftypM4A ', 4)), 'm4a');
    assert.equal(tipoDe(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), 'webm');
    assert.equal(tipoDe(Buffer.from([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0, 0, 0, 0, 0])), 'mp3');
    assert.equal(tipoDe(com('GIF89a')), 'gif');
    assert.equal(tipoDe(com('MZ')), null);
});
