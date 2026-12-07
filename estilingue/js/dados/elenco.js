// Materiais, heróis (os "pássaros") e vilões. Sem DOM: o teste roda isto no Node.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});

  ET.MATERIAIS = {
    vidro: { densidade: 0.7, resistencia: 9, atrito: 0.5, pontos: 300, cor: '#9fdcf2', traco: '#2f6f8f', som: 'vidro', grito: 'CRÁS!' },
    madeira: { densidade: 0.9, resistencia: 24, atrito: 0.7, pontos: 500, cor: '#c8884a', traco: '#5a3417', som: 'madeira', grito: 'CRÉC!' },
    pedra: { densidade: 2.0, resistencia: 62, atrito: 0.8, pontos: 900, cor: '#a9a6a0', traco: '#4a4742', som: 'pedra', grito: 'CABRUM!' },
    aco: { densidade: 2.8, resistencia: 150, atrito: 0.6, pontos: 1500, cor: '#7d8ea3', traco: '#27313f', som: 'metal', grito: 'TÓIM!' },
    queijo: { densidade: 0.8, resistencia: 16, atrito: 0.9, pontos: 400, cor: '#ffd54a', traco: '#8a5a00', som: 'macio', grito: 'PLOFT!' },
    borracha: { densidade: 1.0, resistencia: 60, atrito: 0.9, quique: 0.55, pontos: 600, cor: '#3b3b45', traco: '#15151a', som: 'macio', grito: 'BÓING!' },
    almondega: { densidade: 1.8, resistencia: 90, atrito: 0.6, pontos: 800, cor: '#8d4a2b', traco: '#3c1d0e', som: 'macio', grito: 'SPLAT!' },
  };

  // bonus: multiplicador de dano de impacto por material.
  ET.HEROIS = {
    enzo: {
      nome: 'Enzo Games', poder: 'PODER DO AUTISMO!', raio: 0.62, densidade: 2.4, cor: '#ff8c00', bonus: {},
      dica: 'Toque durante o voo: o Enzo explode em aura e manda tudo pelos ares.',
    },
    italo: {
      nome: 'ItaloLOL', poder: 'AUUUURA!', raio: 0.55, densidade: 2.3, cor: '#fdd835', bonus: { vidro: 2.5 },
      dica: 'Toque: um latido sônico empurra tudo que está na frente. Estraçalha vidro.',
    },
    degustador: {
      nome: 'Degustador da Noite', poder: 'VOCE TA ME HUMILHANDO', raio: 0.6, densidade: 2.3, cor: '#2e7d32', bonus: {},
      dica: 'Toque num alvo: rajada da MP5K laranja exatamente onde você tocou.',
    },
    superkid: {
      nome: 'SuperKid', poder: 'FARMANDO AURA!', raio: 0.56, densidade: 2.5, cor: '#ffca28', bonus: { madeira: 1.8 },
      dica: 'Toque num alvo: vira um raio dourado que atravessa tudo em linha reta.',
    },
    hatsune: {
      nome: 'Hatsune Neves', poder: 'EU INVOCO!', raio: 0.58, densidade: 2.2, cor: '#00e5ff', bonus: {},
      dica: 'Toque num lugar: uma criatura do Magic despenca do céu bem ali.',
    },
    robozao: {
      nome: 'Felipe Robozão', poder: 'GUERREIRO NO ASFALTO!', raio: 0.68, densidade: 2.8, cor: '#7d8ea3', bonus: { pedra: 1.7, aco: 1.8 },
      dica: 'Toque: mergulha, vira roda e passa moendo a base das construções.',
    },
    torado: {
      nome: 'Torado', poder: 'TORADOS DELIVERY!', raio: 0.62, densidade: 2.3, cor: '#4fc3f7', bonus: {},
      dica: 'Toque: larga três encomendas explosivas enquanto segue voando.',
    },
    agente101: {
      nome: 'Agente 101', poder: 'KIT FULTON!', raio: 0.55, densidade: 2.3, cor: '#90a4ae', bonus: {},
      dica: 'Toque num lugar: tudo por perto ganha balões, sobe e despenca.',
    },
    enzoultimate: {
      nome: 'Enzo Ultimate', poder: 'OLHO DE SANS!', raio: 0.66, densidade: 2.8, cor: '#ff5722', bonus: { pedra: 1.5, aco: 1.5 },
      dica: 'Toque num lugar: uma almôndega cósmica suga tudo e depois explode.',
    },
  };

  // sprite: caminho sem extensão dentro de assets/ (a versão machucada é <sprite>-dano).
  // chefe: barra de vida e comportamento.
  ET.VILOES = {
    rian1: { nome: 'Rian', raio: 0.62, vida: 7, pontos: 5000, sprite: 'inimigos/rian1', falas: ['OLIVIO DE NOVO?!', 'ESSA IRELIA!'] },
    rian2: { nome: 'Rian', raio: 0.62, vida: 7, pontos: 5000, sprite: 'inimigos/rian2', falas: ['PIX CRÉDITO?!', 'UBER MOTO NÃO!'] },
    rian3: { nome: 'Rian', raio: 0.7, vida: 10, pontos: 5000, sprite: 'inimigos/rian3', falas: ['OLIVIO DE NOVO?!', 'PIX CRÉDITO?!'] },
    capanga: { nome: 'Capanga', raio: 0.65, vida: 11, pontos: 5000, sprite: 'inimigos/capanga', falas: ['PEGA ELE!', 'CHEFIA!'] },
    troll: { nome: 'Troll', raio: 0.55, vida: 6, pontos: 5000, sprite: 'inimigos/troll', falas: ['RATIO!', 'KKKKK'] },
    rato: { nome: 'Rato de Bueiro', raio: 0.55, vida: 4, pontos: 3000, sprite: 'inimigos/rato', falas: ['QUI QUI!'] },
    popup: { nome: 'Pop-up', raio: 0.55, vida: 4, pontos: 3000, sprite: 'inimigos/popup', falas: ['CLIQUE AQUI!'] },
    emoji: { nome: 'Emoji Bravo', raio: 0.55, vida: 4, pontos: 3000, sprite: 'inimigos/emoji', falas: ['GRRR!'] },
    moderador: { nome: 'Moderador', raio: 0.66, vida: 22, pontos: 7000, sprite: 'inimigos/moderador', falas: ['BANIDO!'] },
    golpista: { nome: 'Golpista', raio: 0.6, vida: 8, pontos: 5000, sprite: 'inimigos/golpista', falas: ['É SÓ UM PIX!'] },
    feiticeira: { nome: 'Feiticeira', raio: 0.62, vida: 10, pontos: 6000, sprite: 'inimigos/feiticeira', falas: ['HIHIHI!'] },
    drone: { nome: 'Drone', raio: 0.55, vida: 8, pontos: 5000, sprite: 'inimigos/drone', falas: ['BIP BIP'] },
    boneco: { nome: 'Boneco de Posto', raio: 0.7, vida: 9, pontos: 5000, sprite: 'inimigos/boneco', falas: ['OLHA A OFERTA!'] },
    modroxo: { nome: 'Mod de Roxo', raio: 0.7, vida: 14, pontos: 6000, sprite: 'inimigos/modroxo', falas: ['REGRA 4!'] },
    modcinza: { nome: 'Mod Barbudo', raio: 0.66, vida: 12, pontos: 6000, sprite: 'inimigos/modcinza', falas: ['MOD É MOD!'] },
    modbone: { nome: 'Comparsa', raio: 0.62, vida: 9, pontos: 5000, sprite: 'inimigos/modbone', falas: ['SUJOU!'] },

    // Chefes: ao cair abaixo da metade da vida, o chefe usa o truque uma vez.
    degustadorChefe: { nome: 'Degustador (antes da aliança)', raio: 1.05, vida: 40, pontos: 20000, sprite: 'inimigos/degustadorChefe', chefe: true, truque: 'escudo', falas: ['VOCE TA ME HUMILHANDO'] },
    ratao: { nome: 'Ratão do Estacionamento', raio: 1.3, vida: 48, pontos: 20000, sprite: 'inimigos/ratao', chefe: true, truque: 'invoca', cria: 'rato', falas: ['QUIIII!'] },
    dronemae: { nome: 'Drone-Mãe', raio: 1.2, vida: 65, pontos: 25000, sprite: 'inimigos/dronemae', chefe: true, truque: 'invoca', cria: 'drone', falas: ['BIP BIP BIP!', 'INTRUSO DETECTADO!'] },
    inominavel: { nome: 'O Inominável', raio: 1.1, vida: 70, pontos: 30000, sprite: 'inimigos/inominavel', chefe: true, truque: 'teleporta', falas: ['SIM, ENZO GAMES... É FICÇÃO...', 'VOU FALAR BESTEIRA NO DISCORD!', 'QUEM É O CULPADO?'] },
    capangamor: { nome: 'Capanga-Mor', raio: 1.2, vida: 90, pontos: 25000, sprite: 'inimigos/capangamor', chefe: true, truque: 'escudo', falas: ['VAI LEVAR MARRETADA!'] },
    coach: { nome: 'Coach Quântico', raio: 1.15, vida: 80, pontos: 25000, sprite: 'inimigos/coach', chefe: true, truque: 'invoca', cria: 'golpista', falas: ['QUAL É O SEU PORQUÊ?'] },
    chorao: { nome: 'Chorão', raio: 1.35, vida: 100, pontos: 30000, sprite: 'inimigos/chorao', chefe: true, truque: 'invoca', cria: 'rian1', falas: ['BUÁÁÁÁ!'] },
    scrapeira: { nome: 'Rainha do Scrap', raio: 1.2, vida: 85, pontos: 25000, sprite: 'inimigos/scrapeira', chefe: true, truque: 'teleporta', falas: ['RESPONDE MEU SCRAP!'] },
    espia: { nome: 'Espiã Ruiva', raio: 1.0, vida: 70, pontos: 25000, sprite: 'inimigos/espia', chefe: true, truque: 'teleporta', falas: ['QUEM TÁ ABRINDO O COFRE SOU EU.', 'CALA A BOCA.'] },
    entidade: { nome: 'Entidade Glitch', raio: 1.4, vida: 150, pontos: 60000, sprite: 'inimigos/entidade', chefe: true, truque: 'invoca', cria: 'popup', falas: ['ERRO... ERRO...'] },
  };
})();
