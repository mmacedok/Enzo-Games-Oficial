(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, pilha, vilao, tnt, pendulo } = ET.B;

  ET.MUNDOS.push({
    nome: 'ESTACIONAMENTO NOTURNO',
    resumo: 'Barulhos estranhos num carro parado de madrugada. Era só o Ítalo jogando LoL, mas os ratos de bueiro aproveitaram a distração.',
    fundo: 'fundos/mundo-02.jpg',
    ceu: ['#141a3a', '#3d3566'],
    chao: ['#55555f', '#2e2e36'],
    piso: 'chao/mundo-02',
    musica: { escala: 'misterio', bpm: 96, tom: 220, semente: 5, timbre: 'triangle' },
    zombador: 'rato',
    intro: [
      { quem: 'enzo', fala: 'Que barulho é esse vindo do carro? Elementar...' },
      { quem: 'italo', fala: 'AU! AU! MEU JUNGLE NÃO FAZ NADA!' },
      { quem: 'ratao', fala: 'QUIIII!' },
      { quem: 'enzo', fala: 'Solta o laptop, Ítalo. Entra no estilingue.' },
    ],
    final: [
      { quem: 'italo', fala: 'Aura.' },
      { quem: 'enzo', fala: 'Zero, quatorze e dois. Nem rato joga tão mal.' },
      { fala: 'No banco do carro, um gibi esquecido com a capa riscada: alguém sem nome anda lendo a história deles...' },
    ],
    fase: ET.fase('O Rei do Estacionamento', 'italo enzo italo enzo enzo enzo', [
      obj('cone', 10), obj('carro', 12.8), vilao('rato', 12.8, 1.4),
      pendulo(obj('tambor', 14.8, 5.4), 4.2),
      // garagem de tambores com um carro em cima
      pilha(16.3, 0, 'tambor', 'tambor'), pilha(19.7, 0, 'tambor', 'tambor'),
      vilao('golpista', 17.4), vilao('troll', 18.6),
      obj('cancela', 18, 2.8), obj('carro', 18, 3.2), vilao('rato', 18, 4.6),
      // toca do Ratão
      bloco('madeira', 21.2, 0, 0.5, 3), bloco('madeira', 24.6, 0, 0.5, 3), vilao('ratao', 22.9),
      obj('cancela', 22.9, 3), obj('cacamba', 22.9, 3.4), vilao('rato', 22.9, 4.9),
      tnt(25.4), obj('pneu', 26.5), obj('cone', 27.6),
    ], { metas: [70000, 78000] }),
  });
})();
