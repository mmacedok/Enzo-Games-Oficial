// Peças para montar fases. Em todas, x é o centro e y é a BASE da peça (chão = 0).
// Cada função devolve uma peça ou uma lista delas; a fase achata tudo.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});

  const bloco = (mat, x, y, w, h) => ({ t: 'bloco', mat, x, y, w, h });
  const bola = (mat, x, y, d) => ({ ...bloco(mat, x, y, d, d), forma: 'circulo' });
  // Objeto de cenário de objetos.js.
  const obj = (id, x, y = 0) => {
    const o = ET.OBJETOS[id];
    return { ...bloco(o.mat, x, y, o.w, o.h), forma: o.forma, arte: id };
  };
  // Objetos empilhados, do chão (y) para cima.
  const pilha = (x, y, ...ids) => ids.map((id) => {
    const peca = obj(id, x, y);
    y += peca.h;
    return peca;
  });
  const vilao = (tipo, x, y = 0) => ({ t: 'vilao', tipo, x, y });
  const tnt = (x, y = 0) => ({ t: 'tnt', x, y });
  const terreno = (x, y, w, h) => ({ t: 'terreno', x, y, w, h });
  const mola = (x, y, w = 2, ang = 0, forca = 15) => ({ t: 'mola', x, y, w, h: 0.4, ang, forca });
  const esteira = (x, y, w, vel) => ({ t: 'esteira', x, y, w, h: 0.5, vel });
  const movel = (x, y, w, h, dx, dy, periodo) => ({ t: 'movel', x, y, w, h, dx, dy, periodo });
  // Peça pendurada: `corda` é a altura do gancho acima da base dela.
  const pendulo = (peca, corda) => ({ t: 'pendulo', peca, corda, x: peca.x, y: peca.y, w: peca.w, h: peca.h });
  const liquido = (x, y, w, h, cor) => ({ t: 'liquido', x, y, w, h, cor });
  const portal = (x, y, bx, by) => ({ t: 'portal', x, y, bx, by });

  // Cômodo: dois pilares e uma laje por cima.
  const comodo = (x, y, larg, alt, pilar = 'madeira', laje = pilar) => [
    bloco(pilar, x - larg / 2 + 0.2, y, 0.4, alt),
    bloco(pilar, x + larg / 2 - 0.2, y, 0.4, alt),
    bloco(laje, x, y + alt, larg, 0.4),
  ];

  ET.B = { bloco, bola, obj, pilha, comodo, vilao, tnt, terreno, mola, esteira, movel, pendulo, liquido, portal };

  // Os mundos se registram aqui, na ordem em que o index.html carrega os arquivos.
  ET.MUNDOS = [];
  ET.fase = (nome, herois, pecas, extra = {}) => ({ nome, herois: herois.split(' '), pecas: pecas.flat(3), ...extra });
})();
