(function () {
  'use strict';
  const ET = globalThis.ET;
  const { bloco, obj, pilha, vilao, pendulo, liquido } = ET.B;
  const MOLHO = '#c62828';

  ET.MUNDOS.push({
    nome: 'FÁBRICA DE MACARRONADA',
    resumo: 'Invasão na madrugada! Enquanto o Enzo salva a Fábrica Mundial de Macarronada, o Agente 101 pega os planos na festa e invade a mansão para resgatar os reféns.',
    fundo: 'fundos/mundo-09.jpg',
    ceu: ['#2b1330', '#a8503a'],
    chao: ['#8d6e63', '#4e342e'],
    piso: 'chao/mundo-09',
    musica: { escala: 'epica', bpm: 140, tom: 220, semente: 29 },
    zombador: 'modroxo',
    intro: [
      { quem: 'inominavel', fala: 'Você vai salvar os seus amigos ou a Fábrica Mundial de Macarronada?' },
      { quem: 'enzo', fala: 'Eu gosto muito de macarronada, mas eu não sou nada sem meus amigos.' },
      { quem: 'agente101', fala: 'Ok, estou indo. Deixa os reféns comigo.' },
      { quem: 'modroxo', fala: 'Regra 4! Proibido salvar a macarronada!' },
    ],
    final: [
      { quem: 'agente101', fala: 'Kits Fulton lançados. Reféns a salvo.' },
      { quem: 'espia', fala: 'Não tem a gente. Quem tá abrindo o cofre sou eu.' },
      { quem: 'agente101', fala: 'Esse foi o melhor primeiro encontro da minha vida.' },
      { fala: 'A mansão explode. O Enzo ainda acha que perdeu todo mundo... e agora ele está FURIOSO.' },
    ],
    fase: ET.fase('O Cofre do Molho', 'agente101 torado robozao agente101 hatsune enzo', [
      // torre de espaguete
      obj('pacote', 11.1), obj('pacote', 12.9), bloco('madeira', 12, 2.2, 2.4, 0.4), vilao('rato', 12),
      obj('pacote', 11.35, 2.6), obj('pacote', 12.65, 2.6), bloco('madeira', 12, 4.8, 2, 0.4), vilao('emoji', 12, 5.2),
      // passarela sobre o molho
      liquido(16, 0, 3.4, 1, '#c62828'), obj('lata', 15.1), obj('lata', 16.9), obj('cano', 16, 1.5), vilao('rian1', 16, 2.1),
      pendulo(obj('engrenagem', 17.4, 6.5), 4.5),
      // cofre da Espiã
      bloco('aco', 19, 0, 0.4, 2.4), bloco('aco', 22.2, 0, 0.4, 2.4), vilao('espia', 20.6),
      bloco('pedra', 20.6, 2.4, 4.2, 0.4),
      obj('lata', 19, 2.8), obj('panelao', 20.9, 2.8), vilao('golpista', 20.9, 4.8),
      vilao('rian3', 23.3), obj('queijao', 24.8), pilha(26.3, 0, 'lata', 'lata'), vilao('capanga', 26.3, 3),
    ]),
  });
})();
