// Carregamento de imagens de assets/. Uma imagem que falta vira desenho de reserva.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const cache = new Map();

  function pegar(nome) {
    let item = cache.get(nome);
    if (!item) {
      const img = new Image();
      item = { img, pronta: false, falhou: false, espera: null };
      item.espera = new Promise((ok) => {
        img.onload = () => {
          item.pronta = true;
          ok();
        };
        img.onerror = () => {
          item.falhou = true;
          ok();
        };
      });
      img.src = 'assets/' + (/\.(png|jpg|webp)$/.test(nome) ? nome : nome + '.png');
      cache.set(nome, item);
    }
    return item;
  }

  ET.img = (nome) => {
    const item = pegar(nome);
    return item.pronta ? item.img : null;
  };
  ET.carregar = (nomes) => Promise.all(nomes.map((n) => pegar(n).espera));
})();
