// Objetos de cenário: peças de física com desenho próprio (assets/objetos/<id>.png).
// w × h em metros; o desenho preenche exatamente essa caixa.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});

  const caixa = (mat, w, h) => ({ mat, w, h });
  const roda = (mat, d) => ({ mat, w: d, h: d, forma: 'circulo' });
  const ponta = (mat, w, h) => ({ mat, w, h, forma: 'triangulo' });

  ET.OBJETOS = {
    // 1. Casa do Enzo
    geladeira: caixa('aco', 1.4, 2.8),
    fogao: caixa('aco', 1.6, 1.4),
    panela: caixa('aco', 1.5, 1.0),
    sofa: caixa('madeira', 3.2, 1.2),
    tv: caixa('vidro', 1.8, 1.3),
    pote: caixa('vidro', 0.8, 1.3),
    // 2. Estacionamento
    carro: caixa('aco', 3.6, 1.4),
    pneu: roda('borracha', 1.2),
    cone: ponta('queijo', 0.9, 1.2),
    tambor: caixa('aco', 1.0, 1.4),
    cancela: caixa('madeira', 4.0, 0.4),
    cacamba: caixa('aco', 3.0, 1.5),
    // 3. Telhados
    caixadagua: caixa('vidro', 1.8, 1.5),
    antena: caixa('aco', 0.5, 2.4),
    telhado: ponta('madeira', 3.2, 1.2),
    chamine: caixa('pedra', 1.0, 1.8),
    arcondicionado: caixa('aco', 1.5, 0.9),
    parabolica: roda('vidro', 1.4),
    // 4. Servidor do Discord
    janela: caixa('vidro', 2.4, 1.6),
    servidor: caixa('aco', 1.2, 2.8),
    fone: roda('madeira', 1.4),
    teclado: caixa('madeira', 2.8, 0.45),
    notificacao: roda('vidro', 0.9),
    cubo: caixa('queijo', 1.1, 1.1),
    // 5. Torneio alagado
    mesacartas: caixa('madeira', 3.2, 0.45),
    booster: caixa('madeira', 1.2, 1.6),
    trofeu: caixa('aco', 1.0, 1.6),
    baralho: caixa('madeira', 1.4, 0.7),
    carta: caixa('vidro', 0.4, 2.4),
    balde: caixa('aco', 1.1, 1.1),
    // 6. Rodovia
    conteiner: caixa('aco', 3.4, 1.6),
    barreira: caixa('pedra', 2.4, 0.9),
    placa: caixa('vidro', 2.6, 1.2),
    barril: caixa('madeira', 1.0, 1.4),
    guarita: caixa('madeira', 1.6, 2.2),
    mureta: caixa('pedra', 0.7, 1.6),
    // 7. Toradolândia
    moeda: roda('aco', 2.4),
    osso: caixa('pedra', 2.8, 0.55),
    computador: caixa('vidro', 1.6, 1.4),
    cogumelo: caixa('queijo', 1.4, 1.7),
    arquivo: caixa('aco', 1.1, 2.0),
    cranio: caixa('pedra', 1.8, 1.4),
    // 8. Base lunar
    encomenda: caixa('madeira', 1.1, 1.1),
    encomendona: caixa('madeira', 2.2, 1.6),
    painelsolar: caixa('vidro', 3.2, 0.4),
    rocha: roda('pedra', 1.4),
    oxigenio: caixa('aco', 0.8, 2.0),
    capsula: caixa('vidro', 1.6, 1.8),
    // 9. Fábrica de Macarronada
    cano: caixa('aco', 3.0, 0.6),
    panelao: caixa('aco', 2.4, 2.0),
    lata: caixa('aco', 1.1, 1.5),
    pacote: caixa('madeira', 0.6, 2.2),
    queijao: roda('queijo', 1.5),
    engrenagem: roda('aco', 1.4),
    // 10. Ruínas da mansão
    colunagotica: caixa('pedra', 0.8, 3.0),
    arco: caixa('pedra', 3.6, 0.7),
    vitral: caixa('vidro', 1.4, 2.2),
    gargula: caixa('pedra', 1.2, 1.4),
    lapide: caixa('pedra', 1.0, 1.4),
    lustre: roda('aco', 1.4),
  };

  ET.OBJETOS_DO_MUNDO = [
    ['geladeira', 'fogao', 'panela', 'sofa', 'tv', 'pote'],
    ['carro', 'pneu', 'cone', 'tambor', 'cancela', 'cacamba'],
    ['caixadagua', 'antena', 'telhado', 'chamine', 'arcondicionado', 'parabolica'],
    ['janela', 'servidor', 'fone', 'teclado', 'notificacao', 'cubo'],
    ['mesacartas', 'booster', 'trofeu', 'baralho', 'carta', 'balde'],
    ['conteiner', 'barreira', 'placa', 'barril', 'guarita', 'mureta'],
    ['moeda', 'osso', 'computador', 'cogumelo', 'arquivo', 'cranio'],
    ['encomenda', 'encomendona', 'painelsolar', 'rocha', 'oxigenio', 'capsula'],
    ['cano', 'panelao', 'lata', 'pacote', 'queijao', 'engrenagem'],
    ['colunagotica', 'arco', 'vitral', 'gargula', 'lapide', 'lustre'],
  ];
})();
