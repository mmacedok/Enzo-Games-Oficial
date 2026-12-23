// Feedback: chega de qualquer um, guarda o retrato da página e vira um relatório para a IA.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { montar } = require('./ajuda-api.js');

const estado = {
    endereco: '/reader.html?comic=capitulo-3', titulo: 'Leitor', onde: 'Capítulo 3, página 7 de 24', hora: '23/12/2026, 14:03:10', fuso: 'America/Fortaleza', abertaHa: 95,
    janela: '390×844', densidade: 3, toque: true, navegador: 'Chrome', rede: '4g',
    acoes: [{ ha: 12, vezes: 3, seletor: '#zoom-in-btn', texto: 'Aumentar zoom' }], erros: [{ ha: 2, texto: 'x is not defined (/js/reader.core.js:10:2)' }], falhas: ['404 /assets/web/a.webp'],
    naTela: [{ seletor: 'img.webtoon-image', imagem: 'assets/Capitulo 3/7.png' }], pagina: { leitor: { gibi: 'capitulo-3', zoom: 1.25 } },
    apontou: { seletor: 'img.webtoon-image', clique: '100 200', noElemento: '25% da largura, 40% da altura', caixa: '0 0 390 500' },
};

test('feedback: visitante manda, a equipe lê, resolve e apaga', async (t) => {
    const { db, gente: { dono, leitor, visitante } } = await montar();
    t.after(() => db.close());
    assert.equal((await visitante.chamar('POST', '/api/feedback', { tipo: 'bug', texto: 'a página\nficou preta', visitante: crypto.randomUUID(), estado })).status, 200);
    assert.equal((await leitor.chamar('POST', '/api/feedback', { tipo: 'ideia', texto: 'modo noturno', estado: { endereco: '/enzo64/', titulo: 'Enzo 64' } })).status, 200);
    for (const quem of [leitor, visitante]) assert.equal((await quem.chamar('GET', '/api/admin/feedback')).status, 404, 'só a equipe lê');

    const { dados } = await dono.chamar('GET', '/api/admin/feedback');
    assert.equal(dados.abertos, 2);
    const bug = dados.feedbacks.find((f) => f.tipo === 'Algo quebrou'), ideia = dados.feedbacks.find((f) => f.tipo === 'Ideia');
    for (const trecho of ['em Leitor', '> a página\n> ficou preta', 'Capítulo 3, página 7 de 24', 'js/reader.core.js', '25% da largura', 'x is not defined', '404 /assets/web/a.webp', '(3 vezes)', '"zoom": 1.25', 'visitante sem conta']) {
        assert.ok(bug.relatorio.includes(trecho), `falta "${trecho}" em:\n${bug.relatorio}`);
    }
    assert.ok(ideia.relatorio.includes('Mundinho Butico') && ideia.quem);

    await dono.chamar('POST', '/api/admin/feedback/situacao', { id: bug.id, situacao: 'feito' });
    assert.deepEqual((await dono.chamar('GET', '/api/admin/feedback?situacao=feito')).dados.feedbacks.map((f) => f.id), [bug.id]);
    await dono.chamar('POST', '/api/admin/feedback/apagar', { id: ideia.id });
    assert.equal((await dono.chamar('GET', '/api/admin/feedback')).dados.abertos, 0);
    assert.equal((await dono.chamar('POST', '/api/admin/feedback/apagar', { id: 'x' })).status, 404);
});

test('feedback: vazio não entra, lixo é aparado e há limite por dia', async (t) => {
    const { db, gente: { dono, visitante }, passar } = await montar();
    t.after(() => db.close());
    const eu = crypto.randomUUID();
    const mandar = (extra) => visitante.chamar('POST', '/api/feedback', { texto: 'oi', visitante: eu, estado: {}, ...extra });
    assert.equal((await mandar({ texto: '  ' })).status, 400);
    assert.equal((await mandar({ tipo: 'constructor', estado: { endereco: '/\u202e```', pagina: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } }, erros: 'x', naTela: [null, {}] } })).status, 200);
    const [f] = (await dono.chamar('GET', '/api/admin/feedback')).dados.feedbacks;
    assert.equal(f.tipo, 'Algo quebrou');
    assert.ok(!f.relatorio.includes('\u202e') && !f.relatorio.includes('/ ```'));
    for (let i = 1; i < 20; i++) assert.equal((await mandar()).status, 200);
    assert.equal((await mandar()).status, 429);
    passar(25 * 3600000);
    assert.equal((await mandar()).status, 200, 'no outro dia volta');
});
