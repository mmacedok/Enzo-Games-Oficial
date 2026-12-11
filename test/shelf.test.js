const test = require('node:test');
const assert = require('node:assert');
const { columnsFor, repartir, acomodar, montarTabuas } = require('../js/shelf.js');

test('estante: quantos gibis cabem por prateleira', () => {
    // Desktop largo: 1120px úteis, gibi de 150px e vão de 38px -> 6 por prateleira.
    assert.strictEqual(columnsFor(1120, 150, 38), 6);
    // Celular: 307px úteis, gibi de 84px e vão de 14px -> 3 por prateleira.
    assert.strictEqual(columnsFor(307, 84, 14), 3);
    // Nunca menos que 1, mesmo com medidas inválidas.
    assert.strictEqual(columnsFor(0, 150, 38), 1);
    assert.strictEqual(columnsFor(100, 0, 10), 1);
    assert.strictEqual(columnsFor(60, 150, 38), 1);
});

test('estante: prateleiras crescem sem perder nem reordenar gibis', () => {
    const comics = Array.from({ length: 18 }, (_, i) => i + 1);
    for (const columns of [1, 3, 4, 6, 7]) {
        const rows = repartir(comics, columns);
        assert.strictEqual(rows.length, Math.ceil(18 / columns));
        assert.ok(rows.every(row => row.length <= columns && row.length > 0));
        assert.deepStrictEqual(rows.flat(), comics);
    }
    assert.deepStrictEqual(repartir([], 6), []);
    assert.deepStrictEqual(repartir([1, 2], 0), [[1], [2]]);
});

test('estante: gibis de frente e de lado misturados cabem na largura e usam o mínimo de tábuas', () => {
    const medir = (largura) => largura;
    const misturado = [150, 30, 30, 150, 30, 30, 30, 150, 150, 30];
    const tabuas = repartir(misturado, 320, medir);
    assert.deepStrictEqual(tabuas.flat(), misturado);
    assert.ok(tabuas.every((t) => t.reduce((a, b) => a + b, 0) <= 320));
    assert.strictEqual(tabuas.length, 4);
    // Todos de lado: 10 lombadas cabem numa tábua só.
    assert.strictEqual(repartir(Array(10).fill(30), 320, medir).length, 1);
});

test('estante: coleção própria tem tábuas só dela; as pequenas dividem, sem sumir ninguém', () => {
    const grupo = (id, n, proprio = false) => ({ id, nome: id, proprio, itens: Array.from({ length: n }, (_, i) => `${id}-${i + 1}`) });
    const grupos = [grupo('serie', 10, true), grupo('degustador', 9, true), grupo('a', 1), grupo('b', 1), grupo('c', 3), grupo('d', 1), grupo('vazio', 0), grupo('e', 5)];
    for (const cols of [3, 4, 6]) {
        const tabuas = montarTabuas(grupos, (fila) => repartir(fila, cols));
        const itens = tabuas.flatMap((t) => t.trechos.flatMap((trecho) => trecho.itens));
        assert.deepStrictEqual([...itens].sort(), grupos.flatMap((g) => g.itens).sort());
        assert.ok(tabuas.every((t) => t.trechos.reduce((n, trecho) => n + trecho.itens.length, 0) <= cols));
        assert.ok(tabuas.every((t) => t.trechos.every((trecho) => !trecho.grupo.proprio || t.trechos.length === 1)));
        assert.deepStrictEqual(tabuas.map((t) => t.cabecalho?.id).filter(Boolean), ['serie', 'degustador', 'outras']);
    }
});

test('estante: guardar ou mostrar um gibi não mexe nas outras tábuas', () => {
    const casa = [['a1', 'a2', 'a3'], ['b1', 'b2', 'b3'], ['c1', 'c2']];
    const medirCom = (...guardados) => (item) => (guardados.includes(item) ? 30 : 100);
    // Guardar abre espaço, mas ninguém troca de tábua.
    assert.deepStrictEqual(acomodar(casa, 300, medirCom('a1', 'b2', 'b3')), casa);

    // Mostrar sem espaço: só o escolhido sai, para a tábua de baixo se couber...
    const cheia = [['a1', 'a2', 'a3', 'a4'], ['b1', 'b2'], ['c1']];
    assert.deepStrictEqual(acomodar(cheia, 300, medirCom('a4'), 'a1'), [['a2', 'a3', 'a4'], ['a1', 'b1', 'b2'], ['c1']]);
    // ...ou para uma tábua nova, sem empurrar ninguém.
    assert.deepStrictEqual(acomodar([['a1', 'a2', 'a3', 'a4'], ['b1', 'b2', 'b3']], 300, medirCom(), 'a2'), [['a1', 'a3', 'a4'], ['a2'], ['b1', 'b2', 'b3']]);
});
