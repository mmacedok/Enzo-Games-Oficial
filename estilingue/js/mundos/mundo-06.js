(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, pilha, vilao, tnt, esteira } = ET.B;

  ET.MUNDOS.push({
    nome: 'FUGA NA RODOVIA',
    resumo: 'Fuga no Onix Hatch rumo à Toradolândia, com a Legião do Mal montando barricadas na estrada. Cuidado com as esteiras de pedágio.',
    fundo: 'fundos/mundo-06.jpg',
    ceu: ['#ff9e57', '#ffe3a8'],
    chao: ['#4a4a52', '#26262c'],
    piso: 'chao/mundo-06',
    musica: { escala: 'maior', bpm: 144, tom: 294, semente: 17 },
    zombador: 'capanga',
    intro: [
      { quem: 'degustador', fala: 'ENTRA NO ONIX HATCH AGORA' },
      { quem: 'enzo', fala: 'Hatch. Nunca sedã.' },
      { quem: 'robozao', fala: 'GUERREIRO NO ASFALTO! Deixa a barricada comigo.' },
      { quem: 'capanga', fala: 'Aqui ninguém passa, chefia mandou!' },
    ],
    final: [
      { quem: 'robozao', fala: 'OK, eu serei a arma de vocês.' },
      { quem: 'degustador', fala: 'BEM-VINDO A TORADOLANDIA' },
      { fala: 'Mansão falsa na frente, barraco de verdade atrás. E embaixo do barraco, a maior base que o Butico já viu.' },
    ],
    fase: ET.fase('O Pedágio do Capanga', 'robozao hatsune robozao superkid enzo', [
      obj('barreira', 8.2), obj('mureta', 9.75), esteira(12.2, 0, 4, -1.2),
      obj('barril', 12.5, 0.5), obj('barril', 13.6, 0.5), vilao('rato', 13.6, 1.9),
      // cabine do pedágio
      obj('guarita', 15.2), obj('guarita', 18.2), vilao('capanga', 16.7),
      obj('placa', 16.7, 2.2), vilao('golpista', 16.7, 3.4),
      tnt(19.7),
      // carreta do Capanga-Mor
      bloco('aco', 22.6, 0, 4.4, 1.2), pilha(20.8, 1.2, 'mureta', 'mureta'), pilha(24.4, 1.2, 'mureta', 'mureta'),
      vilao('capangamor', 22.6, 1.2), bloco('madeira', 22.6, 4.4, 4.4, 0.4),
      obj('barril', 21.1, 4.8), vilao('modbone', 22.6, 4.8), obj('barril', 24.1, 4.8),
      obj('conteiner', 26.9), vilao('boneco', 26.9, 1.6),
    ]),
  });
})();
