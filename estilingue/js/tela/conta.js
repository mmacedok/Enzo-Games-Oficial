// Conta do site (só no jogo publicado): salva o placar de cada fase e traz o ranking.
// Fora do site, sem internet ou sem login, tudo aqui devolve null e o jogo segue só no aparelho.
(function () {
  'use strict';
  const ET = (globalThis.ET = globalThis.ET || {});
  const JOGO = 'estilingue-torado';
  const noSite = location.protocol.startsWith('http');
  let usuario = null;

  async function pedir(caminho, corpo) {
    if (!noSite) return null;
    try {
      const r = await fetch(caminho, corpo && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), keepalive: true });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    }
  }

  // Devolve o melhor de cada fase já salvo na conta, ou null para convidado.
  async function entrar() {
    const eu = await pedir('/api/auth/me');
    if (!eu?.loggedIn) return null;
    usuario = eu.user;
    const conta = await pedir('/api/user/sync');
    return ET.MUNDOS.map((_, m) => conta?.records?.[`${JOGO}-${m + 1}`]?.verifiedBest || 0);
  }

  // No começo da fase: o servidor marca a hora. No fim, só a vitória é enviada.
  const iniciar = (m) => (usuario ? pedir('/api/games/session/start', { gameId: `${JOGO}-${m + 1}` }) : null);
  async function enviar(inicio, pontos) {
    const aberta = await inicio;
    return aberta ? pedir('/api/games/session/submit', { runToken: aberta.runToken, score: pontos }) : null;
  }

  ET.conta = {
    noSite,
    entrar,
    iniciar,
    enviar,
    nome: () => usuario?.firstName || null,
    ranking: () => pedir(`/api/games/leaderboard/${JOGO}`),
  };
})();
