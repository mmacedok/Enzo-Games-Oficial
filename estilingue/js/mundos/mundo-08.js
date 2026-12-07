(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, bola, obj, vilao, pendulo } = ET.B;

  ET.MUNDOS.push({
    nome: 'BASE LUNAR TORADOS',
    resumo: 'A Torados Delivery fica na Lua, e a Rainha do Scrap resolveu extraviar todas as encomendas. Gravidade baixa: puxe menos o elástico.',
    fundo: 'fundos/mundo-08.jpg',
    ceu: ['#05060f', '#1c2340'],
    chao: ['#b9bcc4', '#6e717c'],
    piso: 'chao/mundo-08',
    gravidade: 4.5,
    musica: { escala: 'epica', bpm: 92, tom: 196, semente: 23, timbre: 'triangle' },
    zombador: 'drone',
    intro: [
      { quem: 'torado', fala: 'Torados Delivery, entregamos até na Lua. Principalmente na Lua.' },
      { quem: 'scrapeira', fala: 'Responde meu scrap!' },
      { quem: 'enzo', fala: 'Cadê meu pedido de macarronada?' },
      { quem: 'torado', fala: 'Ficou retido. Vamos buscar.' },
    ],
    final: [
      { quem: 'torado', fala: 'Entrega confirmada.' },
      { quem: 'enzo', fala: 'Chegou fria. Mas chegou.' },
      { fala: 'Lá na Terra, o telefone do Ítalo toca no meio da madrugada...' },
    ],
    fase: ET.fase('Entrega na Lua', 'torado superkid torado degustador enzo', [
      obj('rocha', 9.8),
      // pilha de encomendas
      obj('encomenda', 11), obj('encomenda', 12.15), obj('encomenda', 13.3),
      obj('encomenda', 11.57, 1.1), obj('encomenda', 12.73, 1.1), obj('encomenda', 12.15, 2.2),
      vilao('rato', 12.15, 3.3),
      // usina solar
      obj('oxigenio', 15.85), obj('oxigenio', 18.15), vilao('drone', 17), obj('painelsolar', 17, 2),
      obj('oxigenio', 15.95, 2.4), obj('oxigenio', 18.05, 2.4), vilao('popup', 17, 2.4),
      obj('painelsolar', 17, 4.4), vilao('emoji', 17, 4.8),
      pendulo(bola('almondega', 19.6, 8, 1.6), 5),
      // domo da Rainha do Scrap
      bloco('pedra', 20.8, 0, 0.6, 3), bloco('pedra', 24.8, 0, 0.6, 3), vilao('scrapeira', 22.8),
      bloco('madeira', 22.8, 3, 4.6, 0.4),
      obj('capsula', 21.4, 3.4), vilao('drone', 22.9, 3.4), obj('capsula', 24.4, 3.4),
      obj('encomendona', 27), vilao('rian2', 27, 1.6),
    ]),
  });
})();
