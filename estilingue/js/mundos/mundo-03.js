(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, comodo, vilao, tnt, terreno, pendulo } = ET.B;

  ET.MUNDOS.push({
    nome: 'CÉUS DO BUTICO',
    resumo: 'A briga subiu para os telhados de São João do Butico. Aqui em cima o vento empurra os heróis: mire contando com ele.',
    fundo: 'fundos/mundo-03.jpg',
    ceu: ['#3f8fe0', '#ffd9a0'],
    chao: ['#b6523a', '#6f2c22'],
    piso: 'chao/mundo-03',
    musica: { escala: 'epica', bpm: 132, tom: 247, semente: 9 },
    zombador: 'drone',
    intro: [
      { quem: 'degustador', fala: 'EU SOU O DEGUSTADOR DA NOITE E SO EU POSSO BATER NO ENZO GAMES' },
      { quem: 'enzo', fala: 'Usa vírgula, pelo amor.' },
      { quem: 'inominavel', fala: 'Vou falar besteira no Discord de falar besteira! HAHAHAH!' },
      { fala: 'Sniper na mansão, drones no céu e uma bala dourada com um nome gravado: BLASFÊMIA.' },
    ],
    final: [
      { quem: 'degustador', fala: 'PARENTESES DE PROTECAO' },
      { quem: 'enzo', fala: 'Você me salvou?' },
      { fala: 'APERTO DE MÃO ÉPICO! A partir de hoje, Enzo Games e Degustador da Noite estão no mesmo time.' },
    ],
    fase: ET.fase('A Antena Mestra', 'degustador enzo italo degustador enzo enzo', [
      // primeiro prédio: casinha de telhado
      terreno(13, 0, 4, 2), comodo(13, 2, 3.2, 1.6), vilao('troll', 13, 2), obj('telhado', 13, 4),
      tnt(16), pendulo(obj('parabolica', 16, 6.5), 4),
      // prédio alto: torre da caixa d'água
      terreno(19, 0, 4, 4), comodo(18.4, 4, 2.2, 1.5, 'aco', 'madeira'), vilao('drone', 18.4, 4),
      obj('caixadagua', 18.4, 5.9), vilao('popup', 18.4, 7.4), obj('antena', 20.5, 4),
      vilao('rato', 21.65),
      // cobertura da Drone-Mãe
      terreno(25, 0, 5.4, 1.5), bloco('pedra', 23.1, 1.5, 0.4, 2.7), bloco('pedra', 26.7, 1.5, 0.4, 2.7),
      vilao('dronemae', 24.9, 1.5), bloco('madeira', 24.9, 4.2, 4, 0.4),
      obj('arcondicionado', 23.7, 4.6), vilao('drone', 25.1, 4.6), obj('chamine', 26.35, 4.6),
    ], { vento: 1, metas: [72000, 81000] }),
  });
})();
