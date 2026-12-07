// Mapa de fases: cada edição é um lugar de São João do Butico e arredores,
// ligado ao seguinte por um caminho que o Enzo percorre.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const telas = ET.telas;
  const salvo = telas.salvo;

  // x, y em % do desenho (assets/ui/mapa.jpg). curva = desvio do meio do caminho
  // que chega a este lugar; tipo muda o traço (portal do Discord, foguete).
  const LUGARES = [
    { x: 9, y: 78 }, // casa do Enzo
    { x: 22, y: 86, curva: [0, 4] }, // estacionamento ao lado
    { x: 22, y: 61, curva: [5, 0] }, // telhados da cidade
    { x: 10, y: 36, curva: [3, -6], tipo: 'portal' }, // ilha do Discord
    { x: 38, y: 57, curva: [0, -18], tipo: 'portal' }, // centro de convenções
    { x: 48, y: 79, curva: [4, -5] }, // rodovia
    { x: 62, y: 60, curva: [-3, -5] }, // Toradolândia
    { x: 65, y: 32, curva: [-9, 0], tipo: 'foguete' }, // Lua
    { x: 79, y: 76, curva: [9, -12], tipo: 'foguete' }, // fábrica
    { x: 88, y: 46, curva: [5, 3] }, // cratera da mansão
  ];

  // Caminho do lugar i-1 ao i, no viewBox 1600x900.
  function trecho(i) {
    const a = LUGARES[i - 1];
    const b = LUGARES[i];
    const [dx, dy] = b.curva;
    const p = (x, y) => `${x * 16} ${y * 9}`;
    return `M ${p(a.x, a.y)} Q ${p((a.x + b.x) / 2 + dx, (a.y + b.y) / 2 + dy)} ${p(b.x, b.y)}`;
  }

  let sel = 0;
  let passeio = 0; // número do passeio em andamento; um novo cancela o anterior

  // Primeira edição ainda não vencida (ou a última).
  function fronteira() {
    const m = ET.MUNDOS.findIndex((_, i) => !telas.estrelasDe(i));
    return m < 0 ? ET.MUNDOS.length - 1 : m;
  }

  function ficha() {
    const mundo = ET.MUNDOS[sel];
    const aberto = telas.liberada(sel);
    const rec = (salvo.fases[sel + 1] || {}).pontos;
    return `
      <div>
        <b>#${sel + 1} · ${mundo.nome}</b>
        <small>${aberto ? `${telas.estrelasHTML(telas.estrelasDe(sel))}${rec ? ` ${rec.toLocaleString('pt-BR')}` : ''}` : `🔒 vença a edição #${sel} para abrir`}</small>
      </div>
      ${aberto ? `<button class="grande" data-acao="mundo" data-m="${sel}">▶ JOGAR</button>` : ''}`;
  }

  function marcar(m) {
    sel = m;
    for (const no of document.querySelectorAll('.mapa-no')) no.classList.toggle('escolhido', Number(no.dataset.m) === m);
    document.querySelector('.mapa-ficha').innerHTML = ficha();
  }

  const boneco = () => document.querySelector('.mapa-enzo');

  function pousar(x, y) {
    const e = boneco();
    e.style.left = `${x / 16}%`;
    e.style.top = `${y / 9}%`;
  }

  // Leva o Enzo pelo caminho, de um lugar a outro.
  function andar(de, para) {
    const vez = ++passeio;
    const passo = para > de ? 1 : -1;
    const trechos = [];
    for (let i = de; i !== para; i += passo) {
      const el = document.querySelector(`.mapa-trecho[data-i="${passo > 0 ? i + 1 : i}"]`);
      trechos.push({ el, total: el.getTotalLength() });
    }
    if (!trechos.length) return pousar(LUGARES[para].x * 16, LUGARES[para].y * 9);
    const duracao = Math.min(1800, 750 * trechos.length);
    const inicio = performance.now();
    const quadro = (agora) => {
      const e = boneco();
      if (vez !== passeio || !e) return;
      const t = Math.max(0, Math.min(1, (agora - inicio) / duracao)); // o 1º quadro pode vir "antes" do início
      const k = Math.min(trechos.length - 1, Math.floor(t * trechos.length));
      const f = t * trechos.length - k;
      const { el, total } = trechos[k];
      const p = el.getPointAtLength(total * (passo > 0 ? f : 1 - f));
      const antes = parseFloat(e.style.left) * 16;
      if (Math.abs(p.x - antes) > 0.5) e.classList.toggle('virado', p.x < antes);
      e.classList.toggle('andando', t < 1);
      pousar(p.x, p.y);
      if (t < 1) requestAnimationFrame(quadro);
    };
    requestAnimationFrame(quadro);
  }

  telas.mapa = function () {
    const total = ET.MUNDOS.reduce((s, _, m) => s + telas.estrelasDe(m), 0);
    const parado = Math.min(salvo.pos ?? fronteira(), ET.MUNDOS.length - 1);
    // Venceu onde estava e a seguinte é a novidade: o Enzo vai andando até lá.
    const destino = telas.estrelasDe(parado) && fronteira() === parado + 1 ? parado + 1 : parado;

    const caminhos = LUGARES.slice(1)
      .map((l, k) => {
        const i = k + 1;
        const classe = `${l.tipo || 'estrada'} ${telas.liberada(i) ? 'aberto' : ''}`;
        return `<path class="mapa-borda ${classe}" d="${trecho(i)}"/><path class="mapa-trecho ${classe}" data-i="${i}" d="${trecho(i)}"/>`;
      })
      .join('');

    const nos = ET.MUNDOS.map((mundo, m) => {
      const aberto = telas.liberada(m);
      const estrelas = telas.estrelasDe(m);
      const classe = !aberto ? 'trancado' : estrelas ? 'vencido' : 'novo';
      return `<button class="mapa-no ${classe}" data-acao="no" data-m="${m}" style="left:${LUGARES[m].x}%;top:${LUGARES[m].y}%"
        aria-label="Edição ${m + 1}: ${mundo.nome}">
        <b>${aberto ? m + 1 : '🔒'}</b>${estrelas ? `<span>${telas.estrelasHTML(estrelas)}</span>` : ''}
      </button>`;
    }).join('');

    telas.mostrar(
      `<div class="mapa-area">
        <div class="mapa-palco">
          <svg viewBox="0 0 1600 900" aria-hidden="true">${caminhos}</svg>
          ${nos}
          <img class="mapa-enzo" src="assets/herois/enzo-parado.png" alt="">
        </div>
      </div>
      <div class="mapa-topo">
        <button data-acao="titulo">← VOLTAR</button>
        <div class="mapa-ficha"></div>
        <p class="total">★ ${total} / 30</p>
      </div>`,
      'mapa'
    );
    marcar(destino);
    pousar(LUGARES[parado].x * 16, LUGARES[parado].y * 9);
    if (destino !== parado) {
      salvo.pos = destino;
      telas.gravar();
      andar(parado, destino);
    }
  };

  // Toque num lugar: o Enzo vai até lá. Tocar de novo no mesmo lugar pede para jogar.
  telas.tocarLugar = function (m) {
    if (m === sel) return telas.liberada(m);
    const de = sel;
    marcar(m);
    if (telas.liberada(m)) {
      const origem = telas.liberada(de) ? de : (salvo.pos ?? 0);
      salvo.pos = m;
      telas.gravar();
      andar(origem, m);
    }
    return false;
  };

  document.addEventListener('keydown', (ev) => {
    if (!document.querySelector('#tela.mapa')) return;
    const passo = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[ev.key];
    if (passo) {
      const m = sel + passo;
      if (m >= 0 && m < ET.MUNDOS.length) telas.tocarLugar(m);
    } else if (ev.key === 'Enter' && document.activeElement === document.body) {
      document.querySelector('.mapa-ficha [data-acao="mundo"]')?.click();
    }
  });
})();
