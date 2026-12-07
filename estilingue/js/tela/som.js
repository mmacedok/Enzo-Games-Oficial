// Efeitos reais (CC0, decodificados de ET.SONS_DADOS no WebAudio) e músicas em loop (<audio>).
// Funciona tanto em http(s):// quanto em file:// (sem fetch local) e desbloqueia no primeiro toque.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});

  const CLIMAS = { maior: 'maior', misterio: 'misterio', epica: 'epica', menor: 'menor' };

  // Ajuste fino de volume relativo e leve variação de tom por efeito.
  const GANHO = {
    clique: 0.55,
    voz: 0.32,
    vozGrave: 0.36,
    elastico: 0.65,
    lancou: 0.78,
    madeira: 0.78,
    vidro: 0.72,
    pedra: 0.85,
    metal: 0.72,
    macio: 0.78,
    vilao: 0.9,
    explosao: 1.0,
    tiro: 0.72,
    latido: 0.9,
    aura: 0.82,
    magia: 0.82,
    motor: 0.8,
    balao: 0.78,
    buraco: 0.85,
    mola: 0.8,
    portal: 0.82,
    estrela: 0.75,
    vitoria: 0.9,
    derrota: 0.9,
  };

  const VARIACAO_TOM = {
    madeira: 0.1,
    vidro: 0.1,
    pedra: 0.08,
    metal: 0.08,
    macio: 0.1,
    vilao: 0.08,
    tiro: 0.08,
    voz: 0.16,
    vozGrave: 0.12,
    elastico: 0.06,
    lancou: 0.07,
  };

  let ac = null;
  let mestre = null;
  let canalEfeitos = null;
  let decodificando = false;
  let desbloqueado = false;
  const bancos = {}; // { nome: AudioBuffer[] }
  const ligado = { efeitos: true, musica: true };
  const ultimos = {};
  const ultimoIndice = {};

  // Música em loop via <audio>: funciona em file:// sem fetch e sem pesar o JS.
  const trilha = new Audio();
  trilha.loop = true;
  trilha.preload = 'auto';
  trilha.volume = 0.72;
  let climaAtual = null;
  let temaAtual = null;

  function base64ParaArrayBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function decodificarTudo() {
    if (decodificando || !ac || !ET.SONS_DADOS) return;
    decodificando = true;
    for (const [nome, lista] of Object.entries(ET.SONS_DADOS)) {
      bancos[nome] = [];
      for (const b64 of lista) {
        try {
          const ab = base64ParaArrayBuffer(b64);
          ac.decodeAudioData(ab).then(
            (buf) => {
              bancos[nome].push(buf);
            },
            () => {}
          );
        } catch {
          // ignora entrada inválida
        }
      }
    }
  }

  function tentarTocarTrilha() {
    if (!ligado.musica || !climaAtual || document.hidden) return;
    const alvo = `assets/sons/musica-${climaAtual}.mp3`;
    if (trilha.dataset.faixa !== alvo) {
      trilha.dataset.faixa = alvo;
      trilha.src = alvo;
      trilha.load();
    }
    if (trilha.paused) {
      const p = trilha.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  }

  function acordar() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        ac = new Ctx();
        mestre = ac.createDynamicsCompressor();
        mestre.threshold.value = -10;
        mestre.ratio.value = 6;
        mestre.connect(ac.destination);
        canalEfeitos = ac.createGain();
        canalEfeitos.gain.value = ligado.efeitos ? 0.85 : 0;
        canalEfeitos.connect(mestre);
        decodificarTudo();
      }
    }
    if (ac) {
      if (ac.state === 'suspended') {
        ac.resume().catch(() => {});
      }
      if (!desbloqueado) {
        desbloqueado = true;
        try {
          // Pulso mudo de 1 amostra: garante desbloqueio imediato no iOS Safari.
          const buf = ac.createBuffer(1, 1, 22050);
          const s = ac.createBufferSource();
          s.buffer = buf;
          s.connect(ac.destination);
          s.start(0);
        } catch {
          // ignora
        }
      }
    }
    tentarTocarTrilha();
    return !!ac;
  }

  function tocar(nome) {
    if (!ligado.efeitos || !acordar()) return;
    const lista = bancos[nome];
    if (!lista || !lista.length) return;
    const agora = ac.currentTime;
    const espera = nome === 'voz' || nome === 'vozGrave' ? 0.04 : 0.055;
    if (agora - (ultimos[nome] || -1) < espera) return;
    ultimos[nome] = agora;

    // Escolhe uma variação evitando repetir a mesma seguida.
    let i = Math.floor(Math.random() * lista.length);
    if (lista.length > 1 && i === ultimoIndice[nome]) i = (i + 1) % lista.length;
    ultimoIndice[nome] = i;

    const src = ac.createBufferSource();
    src.buffer = lista[i];
    const spread = VARIACAO_TOM[nome] || 0;
    if (spread) src.playbackRate.value = 1 + (Math.random() * 2 - 1) * spread;

    const g = ac.createGain();
    g.gain.value = GANHO[nome] ?? 0.8;
    src.connect(g).connect(canalEfeitos);
    src.start(0);
  }

  function evento(ev) {
    if (ev.tipo === 'batida' && ev.forca > 4) tocar(ev.mat ? ET.MATERIAIS[ev.mat].som : 'madeira');
    else if (ev.tipo === 'quebrou') tocar(ev.ent === 'vilao' ? 'vilao' : ev.mat ? ET.MATERIAIS[ev.mat].som : 'madeira');
    else if (ev.tipo === 'explosao') tocar('explosao');
    else if (ev.tipo === 'lancou') tocar('lancou');
    else if (ev.tipo === 'tiro') tocar('tiro');
    else if (ev.tipo === 'latido') tocar('latido');
    else if (ev.tipo === 'mola') tocar('mola');
    else if (ev.tipo === 'portal') tocar('portal');
    else if (ev.tipo === 'truque') tocar('magia');
    else if (ev.tipo === 'poder') {
      const som = {
        superkid: 'aura',
        hatsune: 'magia',
        robozao: 'motor',
        agente101: 'balao',
        enzoultimate: 'buraco',
        torado: 'portal',
        enzo: 'aura',
      }[ev.id];
      if (som) tocar(som);
    }
  }

  function tocarMusica(tema) {
    temaAtual = tema || null;
    if (!tema) {
      pararMusica();
      return;
    }
    const clima = CLIMAS[tema.escala] || 'maior';
    climaAtual = clima;
    if (!ligado.musica) {
      trilha.pause();
      return;
    }
    tentarTocarTrilha();
  }

  function pararMusica() {
    temaAtual = null;
    climaAtual = null;
    trilha.pause();
    trilha.currentTime = 0;
  }

  function ajustar(qual, valor) {
    ligado[qual] = !!valor;
    if (qual === 'musica') {
      if (!ligado.musica) trilha.pause();
      else if (temaAtual) tentarTocarTrilha();
    }
    if (canalEfeitos) canalEfeitos.gain.value = ligado.efeitos ? 0.85 : 0;
  }

  // Desbloqueio automático no primeiro gesto do usuário (iOS/Android/Desktop).
  function primeiroGesto() {
    acordar();
    window.removeEventListener('pointerdown', primeiroGesto, true);
    window.removeEventListener('touchstart', primeiroGesto, true);
    window.removeEventListener('keydown', primeiroGesto, true);
  }
  window.addEventListener('pointerdown', primeiroGesto, { capture: true, passive: true });
  window.addEventListener('touchstart', primeiroGesto, { capture: true, passive: true });
  window.addEventListener('keydown', primeiroGesto, { capture: true, passive: true });

  // Pausa a música quando a aba/tela do celular vai para segundo plano.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) trilha.pause();
    else if (ligado.musica && climaAtual) tentarTocarTrilha();
  });

  ET.som = {
    acordar,
    tocar,
    evento,
    tocarMusica,
    pararMusica,
    ajustar,
    _pronto: () => Object.keys(bancos).length,
  };
})();
