(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, comodo, vilao, tnt, pendulo } = ET.B;

  ET.MUNDOS.push({
    nome: 'QUARTA-FEIRA DE CINZAS',
    resumo: 'A mansão virou escombros e a bala BLASFÊMIA derrubou o Duster numa cratera de macarronada. É a batalha final contra o Inominável e a entidade roxa que fala por ele.',
    fundo: 'fundos/mundo-10.jpg',
    ceu: ['#0d0a1f', '#4b2a5e'],
    chao: ['#5d4a6e', '#2a2036'],
    piso: 'chao/mundo-10',
    musica: { escala: 'menor', bpm: 152, tom: 196, semente: 31 },
    zombador: 'inominavel',
    intro: [
      { fala: 'Quarta-feira de cinzas. O Inominável carregou uma bala dourada e atirou no Duster azul...' },
      { quem: 'agente101', fala: 'Não, Enzo Games... Eu só tinha uma missão. Você.' },
      { quem: 'inominavel', fala: 'BLASFÊMIA!' },
      { quem: 'enzoultimate', fala: 'Tiro é minha única fraqueza. E hoje é quarta. Péssima combinação.' },
    ],
    final: [
      { quem: 'entidade', fala: 'ERRO... ERRO... TUDO É MACARRONADA...' },
      { quem: 'inominavel', fala: 'Sim, Enzo Games... era... ficção...' },
      { quem: 'enzo', fala: 'Ficção nada. Eu tô com fome de verdade.' },
      { fala: 'Tudo. Todos. Macarronada. A turma inteira volta para o sofá. Até a próxima edição!' },
    ],
    fase: ET.fase('A Entidade Roxa', 'enzoultimate robozao torado enzoultimate agente101 superkid enzo', [
      // cemitério
      obj('lapide', 10.4), vilao('modroxo', 11.75), obj('lapide', 13.1),
      // capela
      obj('colunagotica', 14.6), obj('colunagotica', 17.4), vilao('modcinza', 16),
      obj('arco', 16, 3), obj('vitral', 16, 3.7), obj('gargula', 16, 5.9),
      tnt(18.35),
      pendulo(obj('lustre', 18.5, 7), 4),
      // altar da Entidade
      obj('colunagotica', 19.4), obj('colunagotica', 23.8), vilao('entidade', 21.6),
      bloco('pedra', 21.6, 3, 5.2, 0.5),
      obj('gargula', 19.8, 3.5), comodo(21.6, 3.5, 2.2, 1.5, 'vidro', 'pedra'), vilao('popup', 21.6, 3.5),
      obj('gargula', 23.4, 3.5), vilao('feiticeira', 21.6, 5.4),
      obj('vitral', 25.5), vilao('emoji', 25.5, 2.2), obj('lapide', 27),
    ]),
  });
})();
