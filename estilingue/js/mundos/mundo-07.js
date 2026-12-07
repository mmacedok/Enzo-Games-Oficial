(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, vilao, tnt, mola, pendulo } = ET.B;

  ET.MUNDOS.push({
    nome: 'QUARTA-FEIRA DA MOLA',
    resumo: 'É quarta-feira. E o piso da Toradolândia está cheio de molas impossíveis. Use as molas para acertar atrás das paredes.',
    fundo: 'fundos/mundo-07.jpg',
    ceu: ['#46707a', '#d9c08a'],
    chao: ['#8d5aa8', '#4d2f66'],
    piso: 'chao/mundo-07',
    musica: { escala: 'menor', bpm: 126, tom: 277, semente: 19 },
    zombador: 'coach',
    intro: [
      { quem: 'enzo', fala: 'Quarta-feira. Eu odeio quartas-feiras.' },
      { quem: 'italo', fala: 'FOI A PARTIDA!' },
      { quem: 'coach', fala: 'Quarta é o segundo dia mais produtivo! Qual é o seu porquê?' },
      { quem: 'degustador', fala: 'BOA NOITE' },
    ],
    final: [
      { quem: 'italo', fala: 'Trégua?' },
      { quem: 'enzo', fala: 'Paz. Mas eu continuo odiando quartas-feiras.' },
    ],
    fase: ET.fase('A Palestra Quântica', 'enzo italo robozao hatsune superkid degustador', [
      mola(10.4, 0, 2),
      // ponte de cogumelos
      obj('cogumelo', 12.8), obj('cogumelo', 16), vilao('boneco', 14.4),
      obj('osso', 14.4, 1.7), vilao('golpista', 14.4, 2.25),
      // escritório
      obj('arquivo', 17.55), obj('arquivo', 19.85), vilao('popup', 18.7),
      obj('osso', 18.7, 2), obj('computador', 18.7, 2.55), vilao('rato', 18.7, 3.95),
      // palco do Coach, com a moeda por cima
      obj('arquivo', 21.2), bloco('madeira', 21.2, 2, 0.9, 0.9), obj('arquivo', 25), bloco('madeira', 25, 2, 0.9, 0.9),
      vilao('coach', 23.1), bloco('pedra', 23.1, 2.9, 4.8, 0.4),
      vilao('golpista', 21.4, 3.3), obj('cranio', 23.1, 3.3), vilao('feiticeira', 24.9, 3.3),
      pendulo(obj('moeda', 20.6, 7), 4.5),
      tnt(26.1), mola(27.8, 0, 2),
    ]),
  });
})();
