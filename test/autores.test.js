// Funções da equipe (Autor, Moderador, Administrador): quem entra em quê, o crédito do capítulo e os selos públicos.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { montar } = require('./ajuda-api.js');
const { backendDisco } = require('../api/upload.js');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const area = (comicId, chapterId) => ({ comicId, chapterId, pagina: 0, caixa: { x: 10, y: 10, l: 20, a: 20 }, nome: 'Porta', acoes: [{ tipo: 'texto', texto: 'oi' }] });

async function cenario(t) {
    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'enzo-autores-'));
    fs.mkdirSync(path.join(raiz, 'data'), { recursive: true });
    fs.writeFileSync(path.join(raiz, 'data/comics.manifest.json'), JSON.stringify({ comics: { 'degustador-da-noite': { id: 'degustador', title: 'Degustador da Noite', featured: false, chapters: { 1: { title: 'Um' } } } } }));
    for (const n of [1, 2]) {
        fs.mkdirSync(path.join(raiz, `assets/Spin Offs/Degustador da noite/Capitulo ${n}/Paginas`), { recursive: true });
        fs.writeFileSync(path.join(raiz, `assets/Spin Offs/Degustador da noite/Capitulo ${n}/Paginas/PAG1.png`), PNG);
    }
    const m = await montar(['dono', 'ana', 'mod', 'leitor'], { backendUpload: backendDisco(raiz) });
    t.after(async () => { await m.db.close(); fs.rmSync(raiz, { recursive: true, force: true }); });
    const { dono, ana, mod } = m.gente;
    assert.equal((await dono.chamar('POST', `/api/admin/users/${ana.id}/autor`, { autor: true })).status, 200);
    assert.equal((await dono.chamar('POST', `/api/admin/users/${mod.id}/cargo`, { cargo: 'moderador' })).status, 200);
    const creditar = (capitulo, autores, comic = 'degustador') => dono.chamar('POST', '/api/admin/autores', { comic, capitulo, autores });
    return { ...m, ...m.gente, creditar };
}

test('crédito: só quem tem a função Autor entra; a lista é pública, com selo e o que a pessoa fez', async (t) => {
    const { dono, ana, leitor, visitante, creditar } = await cenario(t);
    assert.equal((await creditar('1', [{ id: leitor.id }])).status, 400, 'leitor comum não vira autor sem a função');
    assert.equal((await ana.chamar('POST', '/api/admin/autores', { comic: 'degustador', capitulo: '1', autores: [{ id: ana.id }] })).status, 404, 'autor não se credita sozinho');
    assert.equal((await dono.chamar('POST', `/api/admin/users/${dono.id}/autor`, { autor: true })).status, 200, 'o dono também pode ser autor');
    assert.equal((await creditar('1', [{ id: ana.id, papel: ' Roteiro  e arte ' }, { id: dono.id }])).status, 200);
    let r = (await visitante.chamar('GET', '/api/site/autores?comic=degustador&capitulo=1')).dados.autores;
    assert.deepEqual(r.map((a) => [a.id, a.papel, a.selos]), [[ana.id, 'Roteiro e arte', ['autor']], [dono.id, null, ['admin', 'autor']]]);
    assert.ok(!JSON.stringify(r).includes('@'), 'sem e-mail');
    await creditar('1', [{ id: dono.id }]);
    r = (await visitante.chamar('GET', '/api/site/autores?comic=degustador&capitulo=1')).dados.autores;
    assert.deepEqual(r.map((a) => a.id), [dono.id]);
});

test('autor: mexe só nos capítulos dele', async (t) => {
    const { dono, ana, leitor, creditar } = await cenario(t);
    await creditar('1', [{ id: ana.id }]);
    const a = (caminho, corpo) => ana.chamar(corpo === undefined ? 'GET' : 'POST', caminho, corpo).then((r) => r.status);

    await dono.chamar('POST', `/api/admin/users/${dono.id}/autor`, { autor: true });
    await creditar('2', [{ id: dono.id }]);
    const lista = (await ana.chamar('GET', '/api/admin/autores')).dados;
    assert.deepEqual([lista.creditos.map((c) => c.c), lista.pessoas], [['degustador/1'], []], 'só os créditos dela');
    assert.equal(await a('/api/admin/areas', area('degustador', '1')), 200);
    assert.equal(await a('/api/admin/areas', area('degustador', '2')), 403);
    const doDono = (await dono.chamar('POST', '/api/admin/areas', area('degustador', '2'))).dados.area;
    assert.equal(await a('/api/admin/areas', { ...area('degustador', '1'), id: doDono.id }), 403, 'não puxa a área de outro capítulo para o seu');
    assert.equal(await a(`/api/admin/areas/${doDono.id}/apagar`, {}), 403);
    assert.equal(await a('/api/admin/areas?comic=degustador&capitulo=2'), 403, 'nem lê (tem senha dentro)');
    assert.deepEqual((await ana.chamar('GET', '/api/admin/areas')).dados.resumo.map((r) => r.chapterId), ['1']);

    const lanc = (capitulo) => ({ comic: 'degustador', capitulo, acao: 'esconder' });
    assert.equal(await a('/api/admin/lancamentos', lanc('1')), 200);
    assert.equal(await a('/api/admin/lancamentos', lanc('2')), 403);
    assert.deepEqual((await ana.chamar('GET', '/api/site/revelados')).dados.meus, ['degustador/1'], 'lê o próprio capítulo escondido');
    assert.deepEqual((await leitor.chamar('GET', '/api/site/autores?comic=degustador&capitulo=1')).dados.autores, [], 'capítulo escondido não conta de quem é');

    assert.equal(await a('/api/admin/monitor/capitulo?comic=degustador&capitulo=1'), 200);
    assert.equal(await a('/api/admin/monitor/capitulo?comic=degustador&capitulo=2'), 403);
    assert.deepEqual((await ana.chamar('GET', '/api/admin/monitor/gibis')).dados.capitulos.map((c) => c.chapterId), ['1']);

    const { sha, ext } = (await ana.chamar('POST', '/api/admin/upload/arquivo', PNG)).dados;
    const troca = (n) => ({ trocas: [{ path: `assets/Spin Offs/Degustador da noite/Capitulo ${n}/Paginas/PAG1.png`, sha, ext }] });
    assert.equal(await a('/api/admin/gibis/trocar', troca(1)), 200);
    assert.equal(await a('/api/admin/gibis/trocar', troca(2)), 403);

    for (const c of ['/api/admin/users', '/api/admin/cartas', '/api/admin/log', '/api/admin/overview', '/api/admin/equipe', '/api/admin/leituras', '/api/admin/monitor/resumo', '/api/admin/monitor/aovivo']) assert.equal(await a(c), 404, c);
    assert.equal(await a(`/api/admin/users/${ana.id}/cargo`, { cargo: 'admin' }), 404);
    assert.equal(await a('/api/admin/midia'), 200);

    await dono.chamar('POST', `/api/admin/users/${ana.id}/autor`, { autor: false });
    assert.equal(await a('/api/admin/areas', area('degustador', '1')), 404, 'sem a função, perde o acesso');
});

test('autor: publica gibi novo (e já sai creditado); não entra no gibi dos outros', async (t) => {
    const { ana, visitante, creditar } = await cenario(t);
    const img = (({ sha, ext }) => ({ sha, ext }))((await ana.chamar('POST', '/api/admin/upload/arquivo', PNG)).dados);
    const item = (extra) => ({ lote: [{ tipo: 'spin', capa: img, paginas: [img], ...extra }] });
    const publicar = async (extra) => (await ana.chamar('POST', '/api/admin/upload/publicar', item(extra))).status;
    assert.equal(await publicar({ gibi: 'Gata Nova', titulo: 'Gata Nova', capitulo: 1 }), 200);
    const r = (await visitante.chamar('GET', '/api/site/autores?comic=gata-nova&capitulo=1')).dados.autores;
    assert.deepEqual(r.map((x) => x.id), [ana.id]);
    assert.equal(await publicar({ gibi: 'Gata Nova', capitulo: 2 }), 200, 'capítulo novo do próprio gibi');
    assert.equal(await publicar({ gibi: 'degustador', capitulo: 3 }), 403, 'gibi dos outros');
    assert.equal(await publicar({ gibi: 'nao-existe', titulo: 'Degustador da Noite', capitulo: 1, substituir: true }), 403, 'nem dando o nome de um gibi que já existe');
    assert.equal(await publicar({ gibi: 'capitulo-7', titulo: 'Capítulo 7', capitulo: 1 }), 400, 'nem o nome de um capítulo da série');
    assert.equal(await publicar({ tipo: 'serie', capitulo: 99 }), 403, 'série principal');
    await creditar('1', [{ id: ana.id }]);
    assert.equal(await publicar({ gibi: 'degustador', capitulo: 3 }), 200, 'já é autora do gibi');
    assert.equal(await publicar({ gibi: 'degustador', capitulo: 2, substituir: true }), 403, 'não troca capítulo alheio');
    assert.equal(await publicar({ gibi: 'degustador', capitulo: 1, substituir: true }), 200);
});

test('moderador: cuida das cartas, menos a de administrador; selos aparecem para todos', async (t) => {
    const { dono, mod, ana, leitor, visitante } = await cenario(t);
    const carta = async (p, texto) => (await p.chamar('POST', '/api/comments', { comicId: 'degustador', chapterId: '1', texto })).dados.comment.id;
    const doLeitor = await carta(leitor, 'primeira carta'), doDono = await carta(dono, 'carta do dono');
    await carta(ana, 'carta da ana'); await carta(mod, 'carta do mod');
    assert.equal((await mod.chamar('GET', '/api/admin/cartas')).status, 200);
    assert.equal((await mod.chamar('POST', `/api/admin/comments/${doLeitor}/censor`, { trechos: [[0, 8]] })).status, 200);
    assert.equal((await mod.chamar('POST', `/api/admin/comments/${doDono}/censor`, { trechos: [[0, 5]] })).status, 403);
    assert.equal((await mod.chamar('POST', `/api/comments/${doDono}/delete`, {})).status, 403);
    const banir = async (quem, alvo, role = 'banned') => (await quem.chamar('POST', `/api/admin/users/${alvo.id}/role`, { role })).status;
    assert.equal(await banir(ana, leitor), 404, 'autor não bane');
    assert.deepEqual([await banir(mod, ana), await banir(mod, dono), await banir(mod, mod)], [403, 400, 400], 'ninguém da equipe');
    const naLista = async () => (await mod.chamar('GET', '/api/admin/cartas')).dados.cartas.map((c) => [c.autor.id, c.podeMexer, c.podeBanir, c.banido]);
    assert.equal(await banir(mod, leitor), 200);
    assert.deepEqual((await naLista()).sort(), [[leitor.id, true, true, true], [mod.id, true, false, false], [ana.id, true, false, false], [dono.id, false, false, false]].sort());
    assert.equal(await banir(mod, leitor, 'player'), 200);
    assert.ok((await mod.chamar('GET', '/api/admin/log')).dados.log.some((l) => l.acao === 'ban' || l.action === 'ban'));
    assert.equal((await mod.chamar('POST', `/api/comments/${doLeitor}/delete`, {})).status, 200);
    const selos = Object.fromEntries((await visitante.chamar('GET', '/api/comments?comic=degustador&chapter=1')).dados.comments.map((c) => [c.autor.id, c.autor.selos]));
    assert.deepEqual(selos, { [dono.id]: ['admin'], [ana.id]: ['autor'], [mod.id]: ['moderador'] });
    const leitores = Object.fromEntries((await visitante.chamar('GET', '/api/readers')).dados.readers.map((l) => [l.id, l.selos]));
    assert.deepEqual(leitores[leitor.id], []); assert.deepEqual(leitores[mod.id], ['moderador']);
    assert.deepEqual((await visitante.chamar('GET', `/api/readers/${ana.id}`)).dados.selos, ['autor']);
    const eu = (await ana.chamar('GET', '/api/auth/me')).dados;
    assert.deepEqual([eu.admin, eu.cargo, eu.autor, eu.selos], [false, null, true, ['autor']]);
});

test('crédito em vários de uma vez: soma no fim, sem repetir nem tirar quem já estava', async (t) => {
    const { dono, ana, leitor, visitante, creditar } = await cenario(t);
    await dono.chamar('POST', `/api/admin/users/${dono.id}/autor`, { autor: true });
    await creditar('1', [{ id: dono.id, papel: 'Cores' }]);
    const varios = (quem, corpo) => quem.chamar('POST', '/api/admin/autores/varios', corpo);
    const capitulos = ['degustador/1', 'degustador/2', 'torado/1', 'degustador/1'];
    assert.deepEqual((await varios(dono, { usuario: ana.id, papel: 'Arte', capitulos })).dados, { creditados: 3 });
    assert.deepEqual((await varios(dono, { usuario: ana.id, papel: 'Outra', capitulos })).dados, { creditados: 0 });
    const r = (await visitante.chamar('GET', '/api/site/autores?comic=degustador&capitulo=1')).dados.autores;
    assert.deepEqual(r.map((a) => [a.id, a.papel]), [[dono.id, 'Cores'], [ana.id, 'Arte']]);
    assert.equal((await varios(ana, { usuario: ana.id, capitulos })).status, 404, 'autor não se credita sozinho');
    assert.equal((await varios(dono, { usuario: leitor.id, capitulos })).status, 400);
    assert.equal((await varios(dono, { usuario: ana.id, capitulos: ['degustador'] })).status, 400);
});
