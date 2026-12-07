(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, pilha, comodo, vilao, pendulo, portal } = ET.B;

  ET.MUNDOS.push({
    nome: 'SERVIDOR DO DISCORD',
    resumo: 'O Inominável abriu portais dentro do Discord de falar besteira. O que entra pelo portal roxo sai pelo laranja.',
    fundo: 'fundos/mundo-04.jpg',
    ceu: ['#2a1b57', '#7b4fbf'],
    chao: ['#5865f2', '#2c2f6b'],
    piso: 'chao/mundo-04',
    musica: { escala: 'misterio', bpm: 120, tom: 294, semente: 11 },
    zombador: 'modcinza',
    intro: [
      { quem: 'superkid', fala: 'Quanto mais besteira falam, mais aura eu farmo.' },
      { quem: 'modroxo', fala: 'Regra 4! Proibido estilingue no chat geral!' },
      { quem: 'inominavel', fala: 'Sim, Enzo Games... é ficção...' },
      { quem: 'degustador', fala: 'MODERA ISSO AQUI' },
    ],
    final: [
      { quem: 'superkid', fala: 'Farmei aura suficiente para o mês.' },
      { quem: 'inominavel', fala: 'Podem comemorar. Mandei um amigo meu no torneio de cartas.' },
      { quem: 'enzo', fala: 'Torneio? De Yu-Gi-Oh!? Aí não.' },
    ],
    fase: ET.fase('Cargo de Moderador', 'superkid italo superkid degustador enzo', [
      obj('cubo', 10.6), obj('cubo', 12.4), obj('teclado', 11.5, 1.1), vilao('modbone', 11.5, 1.55),
      obj('notificacao', 13.8),
      // torre de janelas
      comodo(16, 0, 2.8, 1.7, 'vidro', 'madeira'), vilao('modroxo', 16),
      obj('janela', 16, 2.1), vilao('popup', 16, 3.7),
      pendulo(obj('fone', 17.6, 7), 4),
      // sala dos servidores
      obj('servidor', 18.9), obj('servidor', 22.5), vilao('inominavel', 20.7),
      bloco('pedra', 20.7, 2.8, 4.8, 0.4),
      comodo(20.7, 3.2, 2.8, 1.6, 'vidro', 'madeira'), vilao('modcinza', 20.7, 3.2), vilao('emoji', 20.7, 5.2),
      pilha(24.2, 0, 'cubo', 'cubo'), vilao('emoji', 24.2, 2.2),
      portal(12.5, 7, 21.8, 8.5),
    ]),
  });
})();
