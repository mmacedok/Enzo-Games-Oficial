// Áreas interativas: o que o painel grava, o que o leitor recebe e o que nunca pode sair do servidor.
const test = require('node:test');
const assert = require('node:assert/strict');
const { montar } = require('./ajuda-api.js');

const base = (extra = {}) => ({
    comicId: 'degustador', chapterId: '2', pagina: 3, caixa: { x: 10, y: 20, l: 30, a: 15 }, nome: 'Porta secreta',
    acoes: [{ tipo: 'texto', texto: 'Oi!' }], ...extra,
});
const PUBLICA = '/api/site/areas?comic=degustador&capitulo=2';

test('áreas: só admin grava; o leitor recebe sem nome e com padrões', async (t) => {
    const { db, gente: { dono, leitor, visitante } } = await montar();
    t.after(() => db.close());
    assert.equal((await leitor.chamar('POST', '/api/admin/areas', base())).status, 404);
    const { status, dados: { area } } = await dono.chamar('POST', '/api/admin/areas', base());
    assert.equal(status, 200);
    assert.deepEqual([area.gatilho, area.visual, area.repeticao], ['clique', 'invisivel', 'sempre']);
    const { areas } = (await visitante.chamar('GET', PUBLICA)).dados;
    assert.equal(areas.length, 1);
    assert.deepEqual(areas[0].caixa, { x: 10, y: 20, l: 30, a: 15 });
    assert.ok(!('nome' in areas[0]));

    const mudou = await dono.chamar('POST', '/api/admin/areas', { ...area, nome: 'Outra', ativo: false });
    assert.equal(mudou.dados.area.id, area.id);
    assert.equal((await visitante.chamar('GET', PUBLICA)).dados.areas.length, 0, 'desligada não sai');
    assert.deepEqual((await dono.chamar('GET', '/api/admin/areas')).dados.resumo, [{ comicId: 'degustador', chapterId: '2', total: 1, ativas: 0 }]);
    assert.equal((await dono.chamar('POST', `/api/admin/areas/${area.id}/apagar`, {})).status, 200);
    assert.equal((await dono.chamar('POST', `/api/admin/areas/${area.id}/apagar`, {})).status, 404);
});

test('áreas: link e arquivo perigosos são recusados; a caixa fica dentro da página', async (t) => {
    const { db, gente: { dono } } = await montar();
    t.after(() => db.close());
    const tentar = async (acao) => (await dono.chamar('POST', '/api/admin/areas', base({ acoes: [acao] }))).status;
    for (const url of ['javascript:alert(1)', '//mal.com', 'http://mal.com', 'data:text/html,x', 'https://a:b@mal.com', '']) assert.equal(await tentar({ tipo: 'link', url }), 400, url);
    assert.equal(await tentar({ tipo: 'link', url: 'https://exemplo.com/x' }), 200);
    assert.equal(await tentar({ tipo: 'link', url: 'personagens.html#enzo' }), 200);
    for (const arquivo of ['https://mal.com/a.mp3', 'assets/../api/x.mp3', 'assets/a.html', 'assets/a.png']) assert.equal(await tentar({ tipo: 'som', arquivo }), 400, arquivo);
    assert.equal(await tentar({ tipo: 'som', arquivo: 'assets/interacoes/susto-1a2b3c4d.mp3' }), 200);
    for (const tipo of ['inventada', 'constructor', '__proto__']) assert.equal(await tentar({ tipo }), 400);
    assert.equal(await tentar({ tipo: 'conquista', conquista: 'nao-existe' }), 400);
    const escolha = (dentro) => ({ tipo: 'escolha', pergunta: 'E aí?', opcoes: [{ texto: 'A', acoes: [dentro] }, { texto: 'B', acoes: [] }] });
    assert.equal(await tentar(escolha({ tipo: 'senha', pergunta: 'x', resposta: 'y' })), 400);
    assert.equal(await tentar(escolha({ tipo: 'vibrar' })), 200);
    const fora = await dono.chamar('POST', '/api/admin/areas', base({ caixa: { x: 95, y: -5, l: 30, a: 200 } }));
    assert.deepEqual(fora.dados.area.caixa, { x: 70, y: 0, l: 30, a: 100 });
});

test('áreas: a resposta da senha e o que vem depois só saem quando o leitor acerta', async (t) => {
    const { db, gente: { dono, visitante } } = await montar();
    t.after(() => db.close());
    const acoes = [
        { tipo: 'vibrar' }, { tipo: 'senha', pergunta: 'Qual é a senha?', resposta: 'Macarrão Frio', erro: 'Errou!' }, { tipo: 'texto', texto: 'SEGREDO-1' },
        { tipo: 'senha', pergunta: 'Outra?', resposta: 'dois' }, { tipo: 'texto', texto: 'SEGREDO-2' },
    ];
    const { area } = (await dono.chamar('POST', '/api/admin/areas', base({ acoes }))).dados;
    const publica = JSON.stringify((await visitante.chamar('GET', PUBLICA)).dados);
    assert.ok(!/Macarr|SEGREDO|dois/.test(publica));
    assert.equal(JSON.parse(publica).areas[0].acoes.at(-1).passo, 1);
    const tentar = (resposta, passo) => visitante.chamar('POST', `/api/site/areas/${area.id}/senha`, { resposta, passo });
    assert.deepEqual((await tentar('sei la', 1)).dados, { certo: false, acoes: [] });
    const certo = (await tentar('  macarrao  FRIO ', 1)).dados;
    assert.equal(certo.certo, true);
    assert.match(JSON.stringify(certo), /SEGREDO-1/);
    assert.ok(!/SEGREDO-2|dois/.test(JSON.stringify(certo)));
    assert.equal(certo.acoes.at(-1).passo, 3);
    assert.match(JSON.stringify((await tentar('dois', 3)).dados), /SEGREDO-2/);
    assert.equal((await tentar('x', 0)).status, 400);
    let ultimo;
    for (let i = 0; i < 22; i++) ultimo = await tentar('chute', 1);
    assert.equal(ultimo.status, 429);
    assert.equal((await tentar('macarrao frio', 1)).status, 429, 'depois do limite nem a certa passa: quem chuta não descobre');
});

test('áreas: data, público e capítulo escondido', async (t) => {
    const { db, gente: { dono, leitor, visitante }, passar, agora } = await montar();
    t.after(() => db.close());
    await dono.chamar('POST', '/api/admin/areas', base({ publico: 'logados' }));
    await dono.chamar('POST', '/api/admin/areas', base({ publico: 'visitantes', inicia: agora() + 1000, termina: agora() + 5000 }));
    const quantas = async (quem) => (await quem.chamar('GET', PUBLICA)).dados.areas.length;
    assert.deepEqual([await quantas(leitor), await quantas(visitante)], [1, 0]);
    passar(2000);
    assert.deepEqual([await quantas(leitor), await quantas(visitante)], [1, 1]);
    passar(4000);
    assert.equal(await quantas(visitante), 0);
    await dono.chamar('POST', '/api/admin/lancamentos', { comic: 'degustador', capitulo: '2', acao: 'esconder' });
    assert.deepEqual([await quantas(leitor), await quantas(dono)], [0, 1]);
    await dono.chamar('POST', '/api/admin/lancamentos/acesso', { comic: 'degustador', capitulo: '2', usuario: leitor.id, dar: true });
    assert.equal(await quantas(leitor), 1);
});

test('áreas: a trilha é da página inteira, vai até a página escolhida e não se mistura', async (t) => {
    const { db, gente: { dono } } = await montar();
    t.after(() => db.close());
    const trilha = { tipo: 'trilha', arquivo: 'assets/interacoes/chuva-1a2b3c4d.mp3', volume: 0.6 };
    const { area } = (await dono.chamar('POST', '/api/admin/areas', base({ gatilho: 'clique', acoes: [{ ...trilha, ate: 5 }] }))).dados;
    assert.deepEqual([area.caixa, area.gatilho], [{ x: 0, y: 0, l: 100, a: 100 }, 'aparecer']);
    assert.deepEqual(area.acoes, [{ ...trilha, atraso: 0, repetir: true, ate: 5 }]);
    assert.equal((await dono.chamar('POST', '/api/admin/areas', base({ acoes: [{ ...trilha, ate: 1 }] }))).dados.area.acoes[0].ate, 3, 'não termina antes de começar');
    assert.equal((await dono.chamar('POST', '/api/admin/areas', { ...base({ acoes: [{ ...trilha, ate: -1 }] }), pagina: -1 })).dados.area.acoes[0].ate, -1, 'só na capa');
    assert.equal((await dono.chamar('POST', '/api/admin/areas', base({ acoes: [trilha, { tipo: 'vibrar' }] }))).status, 400);
    assert.equal((await dono.chamar('POST', '/api/admin/areas', base({ acoes: [{ tipo: 'sorteio', opcoes: [{ acoes: [trilha] }, { acoes: [] }] }] }))).status, 400);
});
