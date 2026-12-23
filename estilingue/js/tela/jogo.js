// Laço principal, controles (mouse e toque), tela cheia e troca entre menus e partida.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const canvas = document.getElementById('jogo');
  const hud = document.getElementById('hud');
  const hudValor = document.getElementById('hud-valor');
  const hudHeroi = document.getElementById('hud-heroi');
  const desenho = new ET.Desenho(canvas);
  const telas = ET.telas;

  let partida = null;
  let atual = 0; // mundo da partida
  let pausado = false;
  let fimMostrado = false;
  let mira = null; // { px, py } enquanto arrasta
  let ponteiroAtivo = null;
  let inicioNaConta = null;
  let agarre = { dx: 0, dy: 0 };
  let acumulado = 0;
  let antes = performance.now();
  let fimAgendado = null;
  let musicaDoMundo = -1;
  let ultimoPontos = -1;
  let quadroId = 0;

  // Para o feedback do site.
  window.EnzoEstado = { estilingue: () => (partida ? { onde: `Estilingue: fase ${atual + 1}, ${pausado ? 'pausa' : partida.estado}`, pontos: partida.pontos } : { onde: 'Estilingue: menus' }) };

  function pararLoop() {
    if (quadroId) {
      cancelAnimationFrame(quadroId);
      quadroId = 0;
    }
  }

  function ligarLoop() {
    if (!quadroId && partida && !pausado && !fimMostrado) {
      antes = performance.now();
      quadroId = requestAnimationFrame(quadro);
    }
  }

  ET.som.ajustar('efeitos', telas.salvo.efeitos);
  ET.som.ajustar('musica', telas.salvo.musica);

  // ---------- tela cheia e orientação ----------
  const raiz = document.documentElement;
  const emTelaCheia = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const suportaTelaCheia = () =>
    !!(
      (document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
      (raiz.requestFullscreen || raiz.webkitRequestFullscreen)
    );

  if (!suportaTelaCheia()) raiz.classList.add('sem-telacheia');

  function atualizarBotoesTelaCheia() {
    const cheia = emTelaCheia();
    for (const b of document.querySelectorAll('.btn-telacheia')) {
      if (b.classList.contains('redondo')) {
        b.textContent = cheia ? '❐' : '⛶';
        b.title = cheia ? 'Sair da tela cheia' : 'Tela cheia';
      } else {
        b.textContent = cheia ? '❐ SAIR TELA CHEIA' : '⛶ TELA CHEIA';
      }
    }
  }

  async function alternarTelaCheia() {
    if (!suportaTelaCheia()) return;
    try {
      if (!emTelaCheia()) {
        const req = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
        await req.call(raiz, { navigationUI: 'hide' });
        try {
          if (screen.orientation && screen.orientation.lock) {
            await screen.orientation.lock('landscape');
          }
        } catch {
          // alguns navegadores não permitem travar orientação
        }
      } else {
        const sair = document.exitFullscreen || document.webkitExitFullscreen;
        if (sair) await sair.call(document);
        try {
          if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
        } catch {
          // ignora
        }
      }
    } catch {
      // usuário ou navegador recusou
    }
    atualizarBotoesTelaCheia();
    desenho.redimensionar();
  }

  document.addEventListener('fullscreenchange', () => {
    atualizarBotoesTelaCheia();
    desenho.redimensionar();
  });
  document.addEventListener('webkitfullscreenchange', () => {
    atualizarBotoesTelaCheia();
    desenho.redimensionar();
  });

  function musica(m) {
    if (musicaDoMundo === m) return;
    musicaDoMundo = m;
    ET.som.tocarMusica(m < 0 ? { escala: 'maior', bpm: 112, tom: 262, semente: 7 } : ET.MUNDOS[m].musica);
  }

  function sairDaPartida() {
    pararLoop();
    partida = null;
    mira = null;
    ponteiroAtivo = null;
    pausado = false;
    fimMostrado = false;
    acumulado = 0;
    ultimoPontos = -1;
    clearTimeout(fimAgendado);
    hud.classList.add('escondido');
  }

  function comecar(m) {
    sairDaPartida();
    atual = m;
    telas.salvo.pos = m;
    telas.gravar();
    const mundo = ET.MUNDOS[m];
    // Herói que aparece pela primeira vez ganha a apresentação antes.
    const novo = mundo.fase.herois.find((id) => !telas.salvo.vistos[id]);
    if (novo) {
      telas.salvo.vistos[novo] = true;
      telas.gravar();
      telas.heroiNovo(novo, m);
      return;
    }
    partida = new ET.Partida(mundo.fase, mundo);
    inicioNaConta = ET.conta.iniciar(m);
    desenho.iniciar(partida);
    musica(m);
    telas.esconder();
    hud.classList.remove('escondido');
    document.getElementById('hud-fase').textContent = `#${m + 1} · ${mundo.fase.nome}`;
    const rec = telas.salvo.fases[m + 1];
    document.getElementById('hud-recorde').textContent = rec && Number.isFinite(rec.pontos) && rec.pontos > 0 ? `RECORDE ${rec.pontos.toLocaleString('pt-BR')}` : '';
    hudValor.textContent = '0';
    ultimoPontos = 0;
    mostrarHeroi();
    atualizarBotoesTelaCheia();
    if (mundo.fase.dica) desenho.texto(partida.direita * 0.35, 10.5, mundo.fase.dica, '#fff', 0.62, 4.5);
    ligarLoop();
  }

  function mostrarHeroi() {
    const id = partida && (partida.estado === 'voando' && partida.heroi ? partida.heroi.id : partida.proximo());
    const h = ET.HEROIS[id];
    hudHeroi.innerHTML = h ? `<b style="background:${h.cor}">${h.nome}</b><span>${h.dica}</span>` : '';
  }

  function entrarNoMundo(m) {
    const k = 'historia' + m;
    if (!telas.salvo.vistos[k]) {
      telas.salvo.vistos[k] = true;
      telas.gravar();
      mostrarAbertura(m);
    } else comecar(m);
  }

  const numero = (m) => String(m + 1).padStart(2, '0');

  function mostrarAbertura(m) {
    sairDaPartida();
    telas.esconder();
    musica(m);
    const mundo = ET.MUNDOS[m];
    ET.cena.tocar({ mundo, chapeu: `EDIÇÃO #${m + 1}`, falas: mundo.intro, quadros: `${numero(m)}-intro`, depois: () => comecar(m) });
  }

  const acoes = {
    titulo() {
      sairDaPartida();
      musica(-1);
      telas.titulo();
      atualizarBotoesTelaCheia();
    },
    mapa() {
      sairDaPartida();
      musica(-1);
      telas.mapa();
    },
    album: () => telas.album(),
    async ranking() {
      telas.ranking();
      const dados = await ET.conta.ranking();
      if (document.getElementById('tela').classList.contains('placar-geral')) telas.ranking(dados);
    },
    mundo: (m) => entrarNoMundo(m),
    no(m) {
      if (telas.tocarLugar(m)) entrarNoMundo(m);
    },
    historia: (m) => mostrarAbertura(m),
    fase: (m) => comecar(m),
    fecho(m) {
      sairDaPartida();
      telas.esconder();
      const mundo = ET.MUNDOS[m];
      const ultimo = m === ET.MUNDOS.length - 1;
      ET.cena.tocar({
        mundo,
        chapeu: ultimo ? 'GRAND FINALE' : `FIM DA EDIÇÃO #${m + 1}`,
        falas: mundo.final,
        quadros: `${numero(m)}-final`,
        depois: () => (ultimo ? acoes.titulo() : acoes.mapa()),
      });
    },
    reiniciar: () => comecar(atual),
    pausar() {
      if (!partida || partida.estado === 'fim') return;
      pausado = true;
      pararLoop();
      mira = null;
      ponteiroAtivo = null;
      desenho.quadro(0, null);
      telas.pausa(atual);
      atualizarBotoesTelaCheia();
    },
    continuar() {
      pausado = false;
      telas.esconder();
      ligarLoop();
    },
    telacheia: () => alternarTelaCheia(),
    efeitos: () => alternar('efeitos'),
    musica: () => alternar('musica'),
  };

  function alternar(qual) {
    telas.salvo[qual] = !telas.salvo[qual];
    telas.gravar();
    ET.som.ajustar(qual, telas.salvo[qual]);
    if (pausado) telas.pausa(atual);
    else telas.titulo();
    atualizarBotoesTelaCheia();
  }

  document.addEventListener('click', (ev) => {
    const botao = ev.target.closest('[data-acao]');
    if (!botao) return;
    ET.som.acordar();
    ET.som.tocar('clique');
    if (musicaDoMundo === -1 && !partida) {
      musicaDoMundo = -2;
      musica(-1);
    }
    const fn = acoes[botao.dataset.acao];
    if (fn) fn(Number(botao.dataset.m || 0));
  });

  // ---------- estilingue (mouse e toque confortável) ----------
  const ponto = (ev) => desenho.paraMundo(ev.clientX, ev.clientY);

  function puxada(p) {
    const v = partida.velocidade(p.x - ET.ESTILINGUE.x, p.y - ET.ESTILINGUE.y);
    return { px: v.px, py: v.py };
  }

  function dentroDaAreaDeAgarre(ev) {
    const centro = desenho.paraTela(ET.ESTILINGUE.x, ET.ESTILINGUE.y);
    const toque = ev.pointerType === 'touch';
    const raioPx = Math.max(centro.escala * 4.5, toque ? 118 : 80);
    const distPx = Math.hypot(ev.clientX - centro.x, ev.clientY - centro.y);
    if (distPx <= raioPx) return true;
    // No celular, aceita também a faixa confortável à esquerda/abaixo da forquilha.
    if (toque && ev.clientX <= centro.x + 110 && Math.abs(ev.clientY - centro.y) <= 140) return true;
    return false;
  }

  canvas.addEventListener('pointerdown', (ev) => {
    if (!partida || pausado) return;
    ev.preventDefault();
    ET.som.acordar();
    const p = ponto(ev);
    if (partida.estado === 'mirando' && !partida.limpou) {
      if (ponteiroAtivo !== null) return; // ignora segundo dedo acidental enquanto mira
      if (!dentroDaAreaDeAgarre(ev)) return;
      ponteiroAtivo = ev.pointerId;
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // em testes sintéticos setPointerCapture pode lançar
      }
      // No toque, preserva o deslocamento do dedo para o herói não pular ao encostar.
      if (ev.pointerType === 'touch') {
        agarre = { dx: ET.ESTILINGUE.x - p.x, dy: ET.ESTILINGUE.y - p.y };
      } else {
        agarre = { dx: 0, dy: 0 };
      }
      mira = puxada({ x: p.x + agarre.dx, y: p.y + agarre.dy });
      ET.som.tocar('elastico');
    } else if (partida.estado === 'voando') {
      if (ev.isPrimary === false) return;
      partida.poder(p.x, p.y);
    }
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!mira || !partida || ev.pointerId !== ponteiroAtivo) return;
    ev.preventDefault();
    const p = ponto(ev);
    const alvo = puxada({ x: p.x + agarre.dx, y: p.y + agarre.dy });
    if (ev.pointerType === 'touch') {
      // Suavização leve para evitar tremida de dedo ao mirar no celular.
      mira = {
        px: mira.px * 0.32 + alvo.px * 0.68,
        py: mira.py * 0.32 + alvo.py * 0.68,
      };
    } else {
      mira = alvo;
    }
  });

  function soltarMira(ev) {
    if (!mira || !partida || ev.pointerId !== ponteiroAtivo) return;
    partida.lancar(mira.px, mira.py);
    mira = null;
    ponteiroAtivo = null;
  }

  canvas.addEventListener('pointerup', soltarMira);
  canvas.addEventListener('pointercancel', (ev) => {
    if (ev.pointerId === ponteiroAtivo) {
      mira = null;
      ponteiroAtivo = null;
    }
  });

  // Bloqueia pinça, menu de toque longo e seleção no celular.
  document.addEventListener('contextmenu', (ev) => ev.preventDefault());
  document.addEventListener('selectstart', (ev) => ev.preventDefault());
  document.addEventListener('gesturestart', (ev) => ev.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (ev) => ev.preventDefault(), { passive: false });
  canvas.addEventListener(
    'touchstart',
    (ev) => {
      if (ev.touches.length > 1) ev.preventDefault();
    },
    { passive: false }
  );

  window.addEventListener('keydown', (ev) => {
    if (!partida) return;
    if (ev.code === 'Space' && !pausado && partida.estado === 'voando') {
      ev.preventDefault();
      partida.poder();
    } else if (ev.code === 'KeyR') acoes.reiniciar();
    else if ((ev.code === 'Escape' || ev.code === 'KeyP') && partida.estado !== 'fim') {
      if (pausado) acoes.continuar();
      else acoes.pausar();
    }
  });

  const aoRedimensionar = () => {
    desenho.redimensionar();
    if (partida) desenho.quadro(0, mira);
  };
  window.addEventListener('resize', aoRedimensionar);
  window.addEventListener('orientationchange', () => setTimeout(aoRedimensionar, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', aoRedimensionar);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && partida && !pausado) acoes.pausar();
  });
  // Mesma condição do aviso "GIRE O CELULAR" do CSS: o tiro não corre escondido atrás dele.
  const emPe = window.matchMedia('(orientation: portrait) and (max-width: 900px)');
  emPe.addEventListener('change', () => {
    if (emPe.matches && partida && !pausado) acoes.pausar();
  });

  function quadro(agora) {
    quadroId = 0;
    if (!partida || pausado || fimMostrado) return;
    const dt = Math.min(0.1, (agora - antes) / 1000);
    antes = agora;
    if (partida.estado !== 'fim') {
      acumulado += dt;
      while (acumulado >= ET.PASSO && partida.estado !== 'fim') {
        partida.passo();
        acumulado -= ET.PASSO;
      }
      if (partida.estado === 'fim') acumulado = 0;
    }
    if ((partida.limpou || partida.estado === 'fim') && mira) {
      mira = null;
      ponteiroAtivo = null;
    }
    for (const ev of partida.eventos.splice(0)) {
      desenho.evento(ev);
      ET.som.evento(ev);
      if (ev.tipo === 'vez' || ev.tipo === 'lancou') mostrarHeroi();
      if (ev.tipo === 'fim') {
        const p = partida;
        // Enviado já, para não se perder se a pessoa sair da tela.
        const envio = p.venceu ? ET.conta.enviar(inicioNaConta, p.pontos) : null;
        fimAgendado = setTimeout(() => {
          if (partida !== p) return;
          fimMostrado = true;
          pararLoop();
          hud.classList.add('escondido');
          desenho.quadro(0, null);
          ET.som.tocar(p.venceu ? 'vitoria' : 'derrota');
          telas.resultado(atual, p);
          if (envio) envio.then((resposta) => partida === p && telas.salvou(resposta));
        }, 600);
      }
    }
    if (partida.pontos !== ultimoPontos) {
      ultimoPontos = partida.pontos;
      hudValor.textContent = partida.pontos.toLocaleString('pt-BR');
    }
    desenho.quadro(dt, mira);
    if (partida && !pausado && !fimMostrado) quadroId = requestAnimationFrame(quadro);
  }

  // Gancho para os testes automáticos no navegador.
  ET.depurar = { comecar, partida: () => partida, acoes, desenho };

  telas.titulo();
  atualizarBotoesTelaCheia();
  ET.conta.entrar().then((melhores) => {
    if (!melhores) return;
    telas.receber(melhores);
    if (document.getElementById('tela').classList.contains('titulo')) {
      telas.titulo();
      atualizarBotoesTelaCheia();
    }
  });
  // Tudo carregado já na abertura, para nenhum personagem aparecer atrasado na fase.
  // A ordem é a do download: peças leves de toda fase primeiro, fundos pesados por último.
  ET.carregar([
    'titulo.jpg',
    'ui/mapa.jpg',
    'ui/estilingue',
    ...Object.keys(ET.MATERIAIS).flatMap((m) => (m === 'almondega' ? ['bola'] : ['viga', 'caixa', 'bola']).map((f) => `blocos/${m}-${f}`)),
    'blocos/tnt',
    ...Object.keys(ET.HEROIS).flatMap((id) => [`herois/${id}-parado`, `herois/${id}-voo`]),
    ...Object.values(ET.VILOES).flatMap((v) => [v.sprite, `${v.sprite}-dano`]),
    ...ET.MUNDOS.map((m) => m.piso),
    ...Object.keys(ET.OBJETOS).map((id) => `objetos/${id}`),
    'efeitos/invocacao',
    'efeitos/fx-almondega',
    ...[1, 2, 3, 4].map((n) => `efeitos/fx-explosao-macarronada-${n}`),
    ...ET.MUNDOS.map((m) => m.fundo),
  ]);
})();
