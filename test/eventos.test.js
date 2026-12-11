// Monitor: conta todo mundo, sem IP, e separa a equipe.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { montar } = require('./ajuda-api.js');

const CAP = { comicId: 'degustador', chapterId: '2' };
const DIA = 24 * 3600000;
const lote = (eventos, visitante = crypto.randomUUID()) => ({ visitante, sessao: crypto.randomUUID(), aparelho: 'celular · Chrome', origem: 'instagram.com', eventos });

test('monitor: resumo, capítulos e página a página', async (t) => {
    const { db, gente: { dono, leitor, visitante }, passar } = await montar();
    t.after(() => db.close());
    const v = crypto.randomUUID();
    const mandar = (quem, l) => quem.chamar('POST', '/api/eventos', l);
    await mandar(visitante, lote([{ tipo: 'capitulo', ...CAP }], v));
    passar(2 * DIA);
    await mandar(visitante, lote([{ tipo: 'pagina', pagina: '/reader.html' }, { tipo: 'capitulo', ...CAP }, { tipo: 'folha', n: 0, ...CAP }, { tipo: 'folha', n: 1, ...CAP }, { tipo: 'tempo', valor: 40, ...CAP }], v));
    await mandar(leitor, lote([{ tipo: 'capitulo', ...CAP }, { tipo: 'folha', n: 0, ...CAP }, { tipo: 'fim', ...CAP }]));
    await mandar(dono, lote([{ tipo: 'capitulo', ...CAP }]));
    const ler = async (rota) => (await dono.chamar('GET', `/api/admin/monitor/${rota}`)).dados;

    const r = await ler('resumo?dias=1&semEquipe=1');
    assert.equal(r.atual.visitantes, 2);
    assert.equal(r.atual.capitulos, 2);
    assert.equal(r.atual.segundos, 40);
    assert.equal(r.serie.length, 24);
    assert.equal(r.serie.reduce((s, p) => s + p.capitulos, 0), 2);
    assert.equal(r.origens[0].nome, 'instagram.com');
    assert.equal((await ler('resumo?dias=1')).atual.capitulos, 3, 'com a equipe');
    const semana = await ler('resumo?dias=7&semEquipe=1');
    assert.equal(semana.atual.visitantes, 2, 'o mesmo aparelho conta uma vez');
    assert.equal(semana.atual.capitulos, 3);

    const [g] = (await ler('gibis?dias=1&semEquipe=1')).capitulos;
    assert.deepEqual([g.aberturas, g.visitantes, g.terminaram, g.sempre], [2, 2, 1, 4]);
    const c = await ler('capitulo?comic=degustador&capitulo=2&dias=1&semEquipe=1');
    assert.deepEqual(c.folhas, [{ n: 0, visitantes: 2 }, { n: 1, visitantes: 1 }]);
    const vivo = await ler('aovivo');
    assert.ok(vivo.online === 3 && vivo.eventos[0].id > vivo.eventos.at(-1).id);
    assert.equal((await ler(`aovivo?depois=${vivo.eventos[0].id}`)).eventos.length, 0);
    const acoes = await ler('acoes?dias=30&semEquipe=1');
    assert.ok(acoes.tipos.some((x) => x.tipo === 'capitulo' && x.n === 3));
    assert.ok(acoes.servidor.length > 0);
    assert.deepEqual((await ler('erros?dias=30')).erros, []);
    assert.equal((await leitor.chamar('GET', '/api/admin/monitor/resumo')).status, 404);
});

test('monitor: compara com o período anterior do mesmo tamanho', async (t) => {
    const { db, gente: { dono, visitante }, passar } = await montar();
    t.after(() => db.close());
    for (let i = 0; i < 3; i++) await visitante.chamar('POST', '/api/eventos', lote([{ tipo: 'pagina', pagina: '/' }]));
    passar(DIA);
    await visitante.chamar('POST', '/api/eventos', lote([{ tipo: 'pagina', pagina: '/' }]));
    const r = (await dono.chamar('GET', '/api/admin/monitor/resumo?dias=1')).dados;
    assert.deepEqual([r.atual.visitantes, r.antes.visitantes], [1, 3]);
});

test('monitor: lixo cai fora sem derrubar o lote, e nada de IP', async (t) => {
    const { db, gente: { visitante } } = await montar();
    t.after(() => db.close());
    const r = await visitante.chamar('POST', '/api/eventos', lote([{ tipo: 'xxx' }, null, { tipo: 'folha', n: 1 }, { tipo: 'clique', alvo: 'a'.repeat(500), userId: 'falso', pagina: 'https://x' }]), { 'cf-connecting-ip': '9.9.9.9' });
    assert.equal(r.dados.gravados, 1);
    const [l] = await db.query('SELECT * FROM eventos');
    assert.equal(l.alvo.length, 120);
    assert.equal(l.user_id, null);
    assert.equal(l.pagina, null);
    assert.ok(!Object.values(l).some((v) => String(v).includes('9.9.9.9')));
    assert.equal((await visitante.chamar('POST', '/api/eventos', { visitante: 'x', sessao: 'y', eventos: [] })).status, 400);
});

test('monitor: o bruto some depois de 90 dias e a contagem por dia fica', async (t) => {
    const { db, gente: { visitante }, passar } = await montar();
    t.after(() => db.close());
    await visitante.chamar('POST', '/api/eventos', lote([{ tipo: 'capitulo', ...CAP }]));
    passar(91 * DIA);
    await visitante.chamar('POST', '/api/eventos', lote([{ tipo: 'capitulo', ...CAP }]));
    assert.equal(Number((await db.query('SELECT COUNT(*) AS n FROM eventos'))[0].n), 1);
    assert.equal(Number((await db.query('SELECT SUM(total) AS n FROM eventos_dia'))[0].n), 2);
});
