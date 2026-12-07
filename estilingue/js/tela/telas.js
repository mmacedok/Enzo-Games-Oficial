// Menus: título, mapa das edições, álbum, pausa e resultado. E o progresso salvo.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const CHAVE = 'estilingue-torado-v1';

  const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const salvo = { fases: {}, vistos: {}, efeitos: true, musica: true };
  try {
    const bruto = JSON.parse(localStorage.getItem(CHAVE) || '{}');
    if (ehObjeto(bruto)) {
      if (ehObjeto(bruto.fases)) {
        for (const [k, v] of Object.entries(bruto.fases)) {
          if (!ehObjeto(v)) continue;
          const pontos = Number.isFinite(v.pontos) ? Math.max(0, v.pontos) : 0;
          const estrelas = Number.isFinite(v.estrelas) ? Math.min(3, Math.max(0, Math.floor(v.estrelas))) : 0;
          if (pontos || estrelas) salvo.fases[k] = { pontos, estrelas };
        }
      }
      if (ehObjeto(bruto.vistos)) {
        for (const [k, v] of Object.entries(bruto.vistos)) {
          if (v) salvo.vistos[k] = true;
        }
      }
      if (typeof bruto.efeitos === 'boolean') salvo.efeitos = bruto.efeitos;
      if (typeof bruto.musica === 'boolean') salvo.musica = bruto.musica;
    }
  } catch {
    // sem armazenamento: o jogo funciona, só não guarda o progresso
  }
  function gravar() {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(salvo));
    } catch {
      // idem
    }
  }

  // Progresso por edição: salvo.fases[1..10] = { pontos, estrelas }.
  const estrelasDe = (m) => (salvo.fases[m + 1] || {}).estrelas || 0;
  const liberada = (m) => m === 0 || estrelasDe(m - 1) > 0;

  const $tela = () => document.getElementById('tela');
  const estrelasHTML = (n) => [1, 2, 3].map((i) => `<i class="estrela ${i <= n ? 'cheia' : ''}">★</i>`).join('');

  const timers = []; // sons de estrela agendados; trocar de tela cancela

  function mostrar(html, classe) {
    while (timers.length) clearTimeout(timers.pop());
    const el = $tela();
    el.className = classe || '';
    el.removeAttribute('style');
    el.innerHTML = html;
    el.scrollTop = 0;
  }

  // Nome de leitor vem do servidor: nunca entra como HTML.
  const escapar = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const CONVITE = '<a href="../">Entre com Google no site</a> para ir pro ranking.';

  // Placar que veio da conta (outro aparelho): entra no progresso daqui e libera as fases.
  function receber(melhores) {
    melhores.forEach((pontos, m) => {
      if (!pontos) return;
      const [duas, tres] = new ET.Partida(ET.MUNDOS[m].fase, ET.MUNDOS[m]).metas();
      const antes = salvo.fases[m + 1] || { pontos: 0, estrelas: 0 };
      const estrelas = pontos >= tres ? 3 : pontos >= duas ? 2 : 1;
      salvo.fases[m + 1] = { pontos: Math.max(pontos, antes.pontos), estrelas: Math.max(estrelas, antes.estrelas) };
    });
    gravar();
  }

  const botaoSom = () => `
    <button class="pequeno" data-acao="efeitos">${salvo.efeitos ? '🔊 SONS' : '🔇 SONS'}</button>
    <button class="pequeno" data-acao="musica">${salvo.musica ? '🎵 MÚSICA' : '🔇 MÚSICA'}</button>
    <button class="pequeno btn-telacheia" data-acao="telacheia">⛶ TELA CHEIA</button>`;

  function titulo() {
    const total = ET.MUNDOS.reduce((s, _, m) => s + estrelasDe(m), 0);
    mostrar(`
      <div class="logo"><span>ENZO GAMES</span><b>ESTILINGUE TORADO</b><em>EDITORA BUTICO · 10 EDIÇÕES</em></div>
      <div class="menu">
        <button class="grande" data-acao="mapa">▶ JOGAR</button>
        <button data-acao="album">📖 ÁLBUM DA TURMA</button>
        ${ET.conta.noSite ? '<button data-acao="ranking">🏆 RANKING</button>' : ''}
        <div class="linha">${botaoSom()}${ET.conta.noSite ? '<a class="voltar-site" href="../">← SITE</a>' : ''}</div>
        <p class="total">★ ${total} / 30${ET.conta.nome() ? ` · ${escapar(ET.conta.nome())}` : ''}</p>
      </div>`, 'titulo');
  }

  function mapa() {
    const cartoes = ET.MUNDOS.map((mundo, m) => {
      const aberto = liberada(m);
      const rec = (salvo.fases[m + 1] || {}).pontos;
      return `<button class="capa ${aberto ? '' : 'trancada'}" ${aberto ? `data-acao="mundo" data-m="${m}"` : 'disabled'}
        style="background-image:url('assets/${mundo.fundo}'),linear-gradient(${mundo.ceu[0]},${mundo.ceu[1]})">
        <span class="numero">#${m + 1}</span>
        <b>${mundo.nome}</b>
        <small>${aberto ? estrelasHTML(estrelasDe(m)) : '🔒'}${rec ? ` ${rec.toLocaleString('pt-BR')}` : ''}</small>
      </button>`;
    }).join('');
    mostrar(`
      <header><button data-acao="titulo">← VOLTAR</button><h1>ESCOLHA A EDIÇÃO</h1><span></span></header>
      <div class="capas">${cartoes}</div>`, 'painel');
  }

  function heroiNovo(id, m) {
    const h = ET.HEROIS[id];
    mostrar(`
      <div class="cartaz">
        <p class="faixa">NOVO NA TURMA!</p>
        <img src="assets/herois/${id}-voo.png" alt="${h.nome}">
        <h2>${h.nome}</h2>
        <p class="grito">${h.poder}</p>
        <p>${h.dica}</p>
        <button class="grande" data-acao="fase" data-m="${m}">BORA!</button>
      </div>`, 'modal');
  }

  function album() {
    const usados = new Set();
    for (const m of ET.MUNDOS) {
      for (const p of m.fase.pecas) {
        if (p.t !== 'vilao') continue;
        usados.add(p.tipo);
        const cria = ET.VILOES[p.tipo] && ET.VILOES[p.tipo].cria;
        if (cria) usados.add(cria);
      }
    }
    const herois = Object.entries(ET.HEROIS).map(([id, h]) => `
      <article><img src="assets/herois/${id}-parado.png" alt=""><h3>${h.nome}</h3><b>${h.poder}</b><p>${h.dica}</p></article>`).join('');
    const viloes = Object.entries(ET.VILOES)
      .filter(([id]) => usados.has(id))
      .map(([, v]) => v)
      .filter((v, i, todos) => todos.findIndex((o) => o.nome === v.nome) === i)
      .map((v) => `
      <article class="vilao"><img src="assets/${v.sprite}.png" alt=""><h3>${v.nome}</h3><b>“${v.falas[0]}”</b></article>`).join('');
    mostrar(`
      <header><button data-acao="titulo">← VOLTAR</button><h1>ÁLBUM DA TURMA</h1><span></span></header>
      <h2>A TURMA DO ESTILINGUE</h2><div class="album">${herois}</div>
      <h2>QUEM LEVA ESTILINGADA</h2><div class="album">${viloes}</div>`, 'painel');
  }

  // dados: undefined = carregando; null = não veio.
  function ranking(dados) {
    const linha = (l) => `<li class="${l.isMe ? 'eu' : ''}"><i>${l.position}º</i><span>${escapar(l.name)}</span><b>${l.score.toLocaleString('pt-BR')}</b></li>`;
    let corpo = '<p>Carregando…</p>';
    if (dados === null) corpo = '<p>Ranking indisponível agora.</p>';
    else if (dados) {
      const eu = dados.me && dados.me.position > 20 ? linha(dados.me) : '';
      corpo = dados.top.length ? `<ol class="ranking">${dados.top.slice(0, 20).map(linha).join('')}${eu}</ol>` : '<p>Ninguém no ranking ainda. Seja o primeiro!</p>';
    }
    mostrar(`
      <header><button data-acao="titulo">← VOLTAR</button><h1>RANKING</h1><span></span></header>
      <p>A soma do seu melhor placar em cada fase. ${ET.conta.nome() ? '' : CONVITE}</p>
      ${corpo}`, 'painel placar-geral');
  }

  function pausa(m) {
    mostrar(`
      <div class="cartaz">
        <h2>PAUSA</h2>
        <p>#${m + 1} · ${ET.MUNDOS[m].fase.nome}</p>
        <button class="grande" data-acao="continuar">▶ CONTINUAR</button>
        <div class="linha"><button data-acao="reiniciar">↻ RECOMEÇAR</button><button data-acao="historia" data-m="${m}">🎬 CENA</button><button data-acao="mapa">☰ MAPA</button></div>
        <div class="linha">${botaoSom()}</div>
      </div>`, 'modal');
  }

  // Grava o resultado e devolve se foi recorde.
  function registrar(m, pontos, estrelas) {
    const antes = salvo.fases[m + 1] || { pontos: 0, estrelas: 0 };
    const recorde = pontos > antes.pontos;
    salvo.fases[m + 1] = { pontos: Math.max(pontos, antes.pontos), estrelas: Math.max(estrelas, antes.estrelas) };
    gravar();
    return recorde;
  }

  function resultado(m, partida) {
    const d = ET.MUNDOS[m];
    if (!partida.venceu) {
      const restam = partida.restam ?? partida.viloesVivos();
      const textoRestam = restam === 1 ? 'Sobrou 1 vilão de pé.' : `Sobraram ${restam} vilões de pé.`;
      mostrar(`
        <div class="cartaz derrota">
          <h2>NÃO FOI DESSA VEZ!</h2>
          <img src="assets/${ET.VILOES[d.zombador].sprite}.png" alt="">
          <p class="grito">“${ET.VILOES[d.zombador].falas[0]}”</p>
          <p>${textoRestam}</p>
          <div class="linha"><button class="grande" data-acao="reiniciar">↻ TENTAR DE NOVO</button><button data-acao="mapa">☰ MAPA</button></div>
        </div>`, 'modal');
      return;
    }
    const n = partida.estrelas();
    const recorde = registrar(m, partida.pontos, n);
    const detalhes = [];
    if (recorde) detalhes.push('🏆 NOVO RECORDE!');
    if (partida.sobraram) detalhes.push(`${partida.sobraram} ${partida.sobraram === 1 ? 'herói' : 'heróis'} sobrando`);
    mostrar(`
      <div class="cartaz">
        <p class="faixa">${['', 'PASSOU RASPANDO!', 'MUITO BOM!', 'TORADO DEMAIS!'][n]}</p>
        <div class="estrelas-fim">${estrelasHTML(n)}</div>
        <b class="placar">${partida.pontos.toLocaleString('pt-BR')}</b>
        <p>${detalhes.length ? detalhes.join(' · ') : '&nbsp;'}</p>
        ${ET.conta.noSite ? `<p class="na-conta">${ET.conta.nome() ? 'Salvando no ranking…' : CONVITE}</p>` : ''}
        <button class="grande" data-acao="fecho" data-m="${m}">🎬 CONTINUAR</button>
        <div class="linha"><button data-acao="reiniciar">↻ DE NOVO</button><button data-acao="mapa">☰ MAPA</button></div>
      </div>`, 'modal');
    for (let i = 0; i < n; i++) timers.push(setTimeout(() => ET.som.tocar('estrela'), 350 + i * 300));
  }

  // Resposta do servidor ao placar enviado, no cartaz de vitória que estiver aberto.
  function salvou(resposta) {
    const aviso = $tela().querySelector('.na-conta');
    if (!aviso || !ET.conta.nome()) return;
    aviso.textContent = resposta
      ? `Salvo! Total ${resposta.total.toLocaleString('pt-BR')}${resposta.position ? ` · ${resposta.position}º no ranking` : ''}`
      : 'Não deu para salvar no ranking agora.';
  }

  ET.telas = {
    salvo, gravar, titulo, mapa, heroiNovo, album, pausa, resultado, ranking, receber, salvou,
    esconder() {
      mostrar('', 'vazia');
    },
  };
})();
