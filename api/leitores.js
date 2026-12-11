// ============================================================================
// Leitores do site: perfis públicos e a fala do balão da Ficha do Leitor.
//   GET  /api/readers          lista de leitores (página ?pagina=N, 60 por vez)
//   GET  /api/readers/:id      perfil público: fala, conquistas, recordes e cartas do Baralho
//   POST /api/user/profile     { fala } — o dono muda a própria fala
// Público = nome abreviado ("Henrique M."), foto do Google e nada de e-mail.
// Recordes públicos são só os verificados (os do ranking).
// ============================================================================
const Baralho = require('../js/baralho-dados.js');
const { HttpError } = require('./http.js');
const { classificacao } = require('./tcg.js');
const { nomePublico } = require('./auth.js');
const { selosDe } = require('./cargos.js');
const { CONTROLE, LINK, exigirUuid } = require('./validacao.js');

const POR_PAGINA = 60;
const FALA_MAX = 80;

/** Fala limpa (uma linha, até 80 letras, sem links) ou null para voltar à fala do Enzo. */
function limparFala(texto) {
    if (texto === null || texto === undefined) return null;
    if (typeof texto !== 'string') throw new HttpError(400, 'fala inválida');
    const limpa = texto.normalize('NFC').replace(CONTROLE, ' ').replace(/\s+/g, ' ').trim();
    if ([...limpa].length > FALA_MAX) throw new HttpError(400, `a fala tem no máximo ${FALA_MAX} letras`);
    if (LINK.test(limpa)) throw new HttpError(400, 'sem links na fala');
    return limpa || null;
}

// Número de leitor: ordem de chegada ao site (o 1º a entrar é o Nº 1).
// Mesma conta de antes (created_at, id), agora numa varredura só.
const NUMERADOS = `WITH numerados AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS numero FROM users
)`;

const rotas = [
    {
        metodo: 'GET', caminho: '/api/readers',
        async executar(ctx) {
            const pagina = Math.max(0, Math.min(1000, Number.parseInt(ctx.url.searchParams.get('pagina'), 10) || 0));
            const linhas = await ctx.db.query(
                `${NUMERADOS}
                 SELECT u.id, u.display_name, u.fala, u.avatar_url, u.email, u.cargo, u.autor, n.numero AS numero,
                        (SELECT COUNT(*) FROM user_achievements a
                          WHERE a.user_id = u.id AND a.achievement_id NOT LIKE 'enzo-secreto-%') AS conquistas,
                        (SELECT COUNT(*) FROM user_achievements a
                          WHERE a.user_id = u.id AND a.achievement_id LIKE 'enzo-secreto-%') AS secretos
                   FROM users u JOIN numerados n ON n.id = u.id
                  WHERE u.role <> 'banned'
                  ORDER BY u.last_login_at DESC, u.id
                  LIMIT $1 OFFSET $2`,
                [POR_PAGINA + 1, pagina * POR_PAGINA]);
            return {
                readers: linhas.slice(0, POR_PAGINA).map((l) => ({
                    id: l.id,
                    name: nomePublico(l.display_name),
                    fala: l.fala || null,
                    avatarUrl: l.avatar_url || null,
                    selos: selosDe(ctx.config, l),
                    numero: Number(l.numero),
                    conquistas: Number(l.conquistas),
                    secretos: Number(l.secretos),
                    isMe: l.id === ctx.usuario?.id,
                })),
                pagina,
                maisPaginas: linhas.length > POR_PAGINA,
            };
        },
    },
    {
        metodo: 'GET', caminho: /^\/api\/readers\/([^/]{1,64})$/,
        async executar(ctx) {
            const id = exigirUuid(ctx.params[0], 'leitor não encontrado');
            const [leitor] = await ctx.db.query(
                `${NUMERADOS}
                 SELECT u.id, u.display_name, u.fala, u.avatar_url, u.email, u.cargo, u.autor, u.created_at, n.numero AS numero
                   FROM users u JOIN numerados n ON n.id = u.id
                  WHERE u.id = $1 AND u.role <> 'banned'`, [id]);
            if (!leitor) throw new HttpError(404, 'leitor não encontrado');
            const conquistas = await ctx.db.query(
                'SELECT achievement_id FROM user_achievements WHERE user_id = $1 ORDER BY unlocked_at', [id]);
            const recordes = await ctx.db.query(
                `SELECT game_id, MAX(score) AS melhor FROM game_scores
                  WHERE user_id = $1 AND verified GROUP BY game_id`, [id]);
            // Baralho Enzo: só quais cartas tem (a quantidade e a carteira são privadas).
            const colecao = await ctx.db.query('SELECT card_id FROM colecao WHERE user_id = $1', [id]);
            // Batalha dos Torados: placar permanente (só partidas online), mesma conta do /api/tcg/placar.
            const linhaBatalha = (await classificacao(ctx.db)).find((l) => l.id === id);
            const batalha = linhaBatalha
                ? { vitorias: Number(linhaBatalha.vitorias), derrotas: Number(linhaBatalha.derrotas), empates: Number(linhaBatalha.empates), posicao: Number(linhaBatalha.posicao) }
                : { vitorias: 0, derrotas: 0, empates: 0, posicao: null };
            return {
                id: leitor.id,
                name: nomePublico(leitor.display_name),
                fala: leitor.fala || null,
                avatarUrl: leitor.avatar_url || null,
                selos: selosDe(ctx.config, leitor),
                numero: Number(leitor.numero),
                desde: Number(leitor.created_at),
                achievements: conquistas.map((c) => c.achievement_id),
                records: Object.fromEntries(recordes.map((r) => [r.game_id, Number(r.melhor)])),
                cartas: colecao.map((c) => c.card_id).filter((cardId) => Baralho.carta(cardId)),
                batalha,
                isMe: leitor.id === ctx.usuario?.id,
            };
        },
    },
    {
        metodo: 'POST', caminho: '/api/user/profile', login: true,
        async executar(ctx) {
            const fala = limparFala((await ctx.corpo()).fala);
            await ctx.db.query('UPDATE users SET fala = $2 WHERE id = $1', [ctx.usuario.id, fala]);
            return { fala };
        },
    },
];

module.exports = { rotas, limparFala, FALA_MAX };
