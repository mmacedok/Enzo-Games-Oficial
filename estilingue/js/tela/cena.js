// Cutscenes: barras de cinema, um quadro desenhado por fala (com câmera) e o texto embaixo.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});

  function personagem(quem) {
    const h = ET.HEROIS[quem];
    return h ? { nome: h.nome, cor: h.cor, voz: 'voz' } : { nome: ET.VILOES[quem].nome, cor: '#ff5a4f', voz: 'vozGrave' };
  }

  // Quase tudo em maiúsculas = grito: a tela treme.
  const grito = (txt) => {
    const letras = txt.match(/\p{L}/gu) || [];
    return letras.length > 3 && letras.filter((l) => l === l.toUpperCase()).length / letras.length > 0.8;
  };

  // quadros: prefixo das imagens (assets/cenas/<quadros>-<n>.jpg); enquanto não chega inteira, fica o fundo da fase.
  // depois: chamada quando a cena acaba ou é pulada.
  function tocar({ mundo, chapeu, falas, quadros, depois }) {
    const artes = falas.map((_, i) => Object.assign(new Image(), { src: `assets/cenas/${quadros}-${i + 1}.jpg` }));
    const pronta = (i) => artes[i].complete && artes[i].naturalWidth > 0;
    const imagem = (i) => `url('${pronta(i) ? artes[i].src : `assets/${mundo.fundo}`}')`;
    const tela = document.getElementById('tela');
    tela.className = 'cena';
    tela.removeAttribute('style');
    tela.innerHTML = `
      <div class="cena-palco">
        <div class="cena-barra cima"><span class="cena-pontos">${falas.map(() => '<i></i>').join('')}</span><button class="pequeno" type="button">PULAR ⏭</button></div>
        <div class="cena-quadro"><div class="cena-fundo" style="background-image:${imagem(0)}"></div></div>
        <div class="cena-barra baixo"><b></b><p></p><small>toque para continuar ▶</small></div>
        <div class="cena-capa"><small>${chapeu}</small><b>${mundo.nome}</b></div>
      </div>`;

    const palco = tela.firstElementChild;
    const $ = (s) => palco.querySelector(s);
    const fundo = $('.cena-fundo');
    const nome = $('.cena-barra.baixo b');
    const texto = $('.cena-barra.baixo p');
    let indice = -1;
    let escrevendo = null;
    let espera = setTimeout(avancar, 2200);
    artes.forEach((arte, i) => {
      arte.onload = () => {
        if (i === Math.max(indice, 0)) fundo.style.backgroundImage = imagem(i);
      };
    });

    function completar() {
      clearInterval(escrevendo);
      escrevendo = null;
      texto.textContent = falas[indice].fala;
      palco.classList.add('pronta');
    }

    function escrever(fala, voz) {
      let n = 0;
      texto.textContent = '';
      escrevendo = setInterval(() => {
        if (!palco.isConnected) return clearInterval(escrevendo);
        texto.textContent = fala.slice(0, ++n);
        if (voz && n % 3 === 1) ET.som.tocar(voz);
        if (n >= fala.length) completar();
      }, 28);
    }

    function avancar() {
      clearTimeout(espera);
      if (!palco.isConnected) return window.removeEventListener('keydown', tecla);
      if (escrevendo) return completar();
      if (++indice >= falas.length) return encerrar();
      const { quem, fala } = falas[indice];
      palco.classList.add('rodando');
      palco.classList.remove('pronta', 'treme');
      palco.querySelectorAll('.cena-pontos i').forEach((i, k) => i.classList.toggle('cheio', k <= indice));
      const p = quem && personagem(quem);
      palco.classList.toggle('narracao', !quem);
      // Troca o quadro e reinicia o movimento de câmera, alternando o lado.
      fundo.classList.remove('esq', 'dir');
      fundo.style.backgroundImage = imagem(indice);
      void fundo.offsetWidth;
      fundo.classList.add(indice % 2 ? 'dir' : 'esq');
      nome.textContent = p ? p.nome : '';
      nome.style.color = p ? p.cor : '';
      if (grito(fala)) {
        void palco.offsetWidth;
        palco.classList.add('treme');
      }
      escrever(fala, p && p.voz);
    }

    function encerrar() {
      clearInterval(escrevendo);
      clearTimeout(espera);
      window.removeEventListener('keydown', tecla);
      if (palco.isConnected) depois();
    }

    function tecla(ev) {
      if (!palco.isConnected) return window.removeEventListener('keydown', tecla);
      if (ev.code === 'Escape') encerrar();
      else if (ev.code === 'Space' || ev.code === 'Enter') {
        ev.preventDefault();
        avancar();
      }
    }

    window.addEventListener('keydown', tecla);
    palco.addEventListener('click', (ev) => {
      ev.stopPropagation();
      ET.som.acordar();
      if (ev.target.closest('button')) encerrar();
      else avancar();
    });
  }

  ET.cena = { tocar };
})();
