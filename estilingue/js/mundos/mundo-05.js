(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, pilha, vilao, terreno, liquido } = ET.B;
  const LAGRIMA = '#4fb3ff';

  ET.MUNDOS.push({
    nome: 'TORNEIO ALAGADO',
    resumo: 'O Chorão invadiu o torneio de cartas e chorou até alagar o centro de convenções. Quem cai nas lágrimas boia, menos pedra e aço.',
    fundo: 'fundos/mundo-05.jpg',
    ceu: ['#5d7fa8', '#c9dcef'],
    chao: ['#c0392b', '#6e1f17'],
    piso: 'chao/mundo-05',
    musica: { escala: 'menor', bpm: 118, tom: 233, semente: 13 },
    zombador: 'rian1',
    intro: [
      { quem: 'chorao', fala: 'BUÁÁÁÁ! Ninguém quis jogar comigo!' },
      { quem: 'rian1', fala: 'Olivio de novo?!' },
      { quem: 'hatsune', fala: 'O mundo é meu palco! E eu vim jogar presencial.' },
      { quem: 'enzo', fala: 'Alguém avisa o gordinho que carta não pode molhar.' },
    ],
    final: [
      { quem: 'hatsune', fala: 'Santa Maria da COGIPI!' },
      { quem: 'rian2', fala: 'Tu nunca mais vai jogar de Irelia aqui!' },
      { quem: 'degustador', fala: 'ESSA FOI SO A PONTA DO ICEBERG' },
    ],
    fase: ET.fase('A Final do Torneio', 'hatsune superkid enzo hatsune degustador italo', [
      // castelo de cartas
      obj('carta', 11), obj('carta', 13), obj('mesacartas', 12, 2.4), vilao('rian1', 12),
      obj('carta', 11.2, 2.85), obj('carta', 12.8, 2.85), bloco('madeira', 12, 5.25, 2.2, 0.35),
      vilao('rato', 12, 2.85), obj('trofeu', 12, 5.6),
      // ilha no choro
      liquido(16, 0, 3.4, 0.9, '#5ec8f2'), obj('booster', 16), vilao('rian2', 16, 1.6),
      // palco do Chorão
      terreno(21.2, 0, 5.4, 1), pilha(19.2, 1, 'booster', 'booster'), pilha(23.2, 1, 'booster', 'booster'),
      vilao('chorao', 21.2, 1), bloco('madeira', 21.2, 4.2, 5.2, 0.4),
      obj('balde', 19.3, 4.6), vilao('rian3', 21.2, 4.6), obj('balde', 23.1, 4.6),
      pilha(25, 0, 'baralho', 'baralho', 'trofeu'), vilao('emoji', 26.3),
    ]),
  });
})();
