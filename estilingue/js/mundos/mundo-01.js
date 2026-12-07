(function () {
  'use strict';
  const ET = globalThis.ET;
  const { obj, pilha, comodo, vilao, tnt } = ET.B;

  ET.MUNDOS.push({
    nome: 'CASA DO ENZO',
    resumo: 'Invadiram a cozinha bem na hora da macarronada. O Enzo, que não levanta do sofá por qualquer coisa, resolveu levantar.',
    fundo: 'fundos/mundo-01.jpg',
    ceu: ['#6fc2c0', '#ffe3b0'],
    chao: ['#b5763c', '#7a4a24'],
    piso: 'chao/mundo-01',
    musica: { escala: 'maior', bpm: 108, tom: 262, semente: 3 },
    zombador: 'troll',
    intro: [
      { quem: 'enzo', fala: 'Hoje é dia de macarronada com almôndegas. Ninguém me perturbe.' },
      { quem: 'troll', fala: 'Ratio! Agora a panela é nossa!' },
      { quem: 'enzo', fala: 'Mexer comigo, tudo bem. Mexer na macarronada, não.' },
    ],
    final: [
      { quem: 'enzo', fala: 'Minha única fraqueza é levar um tiro.' },
      { quem: 'degustadorChefe', fala: 'VOCE TA ME HUMILHANDO' },
      { fala: 'Mas lá fora, no estacionamento, um barulho estranho vem de dentro de um carro...' },
    ],
    fase: ET.fase('A Cozinha Invadida', 'enzo enzo enzo enzo enzo', [
      // sala: sofá e mesinha da TV
      obj('sofa', 11.5), vilao('troll', 11.5, 1.2),
      comodo(14.7, 0, 2, 1.2), vilao('rato', 14.7), obj('tv', 14.7, 1.6),
      pilha(16.25, 0, 'pote', 'pote'),
      // cozinha de dois andares, com o chefe embaixo
      comodo(19, 0, 4.4, 3, 'madeira'), vilao('degustadorChefe', 19),
      pilha(17.6, 3.4, 'fogao', 'panela'),
      comodo(19.5, 3.4, 2.1, 1.6, 'vidro', 'madeira'), vilao('troll', 19.5, 3.4), vilao('rato', 19.5, 5.4),
      tnt(21.7), obj('geladeira', 23.1), vilao('rian1', 23.1, 2.8),
    ], { dica: 'ARRASTE O ENZO, SOLTE E TOQUE PARA EXPLODIR!' }),
  });
})();
