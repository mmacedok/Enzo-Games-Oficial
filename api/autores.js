// ============================================================================
// Autores dos capítulos. Um capítulo pode ter vários, cada um com o que fez ("Roteiro", "Arte"...).
// O crédito aparece para todo mundo no fim do capítulo (js/autores.js) e diz em que capítulos um Autor pode mexer.
//
//   GET  /api/site/autores?comic=&capitulo=     (público) { autores: [{ id, name, avatarUrl, fala, papel, selos }] }
//   GET  /api/admin/autores                     (autor ou admin) { creditos: [{ c, autores }], pessoas: [quem tem a função Autor] }
//   POST /api/admin/autores  { comic, capitulo, autores: [{ id, papel }] }   (admin) troca a lista do capítulo
//   POST /api/admin/autores/varios  { usuario, papel, capitulos: ['gibi/capítulo'] }   (admin) soma a pessoa em vários de uma vez
//
// Quem só é Autor: publica capítulo novo, e mexe apenas nos capítulos em que tem crédito (exigirAutoria).
// ============================================================================
const { HttpError } = require('./http.js');
const { registrar } = require('./admin.js');
const { nomePublico } = require('./auth.js');
const { ehAdmin, ehModerador, ehAutor, selosDe } = require('./cargos.js');
const { CONTROLE, UUID } = require('./validacao.js');

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_AUTORES = 8;
const PAPEL_MAX = 40;

/** Capítulos ("gibi/capítulo") em que esta conta tem crédito. */
async function capitulosDe(ctx, usuario = ctx.usuario) {
    const linhas = await ctx.db.query('SELECT comic_id, chapter_id FROM capitulo_autores WHERE user_id = $1', [usuario.id]);
    return new Set(linhas.map((l) => `${l.comic_id}/${l.chapter_id}`));
}

/** Filtro de listas: null = vê todos (admin, e moderador quando a rota é dele também); Set = só estes capítulos. */
async function soMeus(ctx, { moderador = false } = {}) {
    if (ehAdmin(ctx.config, ctx.usuario) || (moderador && ehModerador(ctx.config, ctx.usuario))) return null;
    return capitulosDe(ctx);
}

/** Deixa passar o admin e o Autor com crédito no capítulo. */
async function exigirAutoria(ctx, comic, capitulo) {
    if (ehAdmin(ctx.config, ctx.usuario)) return;
    if (ehAutor(ctx.usuario) && (await capitulosDe(ctx)).has(`${comic}/${capitulo}`)) return;
    throw new HttpError(403, 'você só mexe nos capítulos em que aparece como autor');
}

/** Põe a conta como autora de capítulos recém-publicados. */
async function creditar(ctx, capitulos) {
    for (const { comicId, chapterId } of capitulos) {
        await ctx.db.query(
            'INSERT INTO capitulo_autores (comic_id, chapter_id, user_id, papel, ordem, criado_em) VALUES ($1, $2, $3, NULL, 0, $4) ON CONFLICT DO NOTHING',
            [comicId, chapterId, ctx.usuario.id, ctx.agora()]);
    }
}

/** Capítulo escondido ou agendado (no banco) só se abre para a equipe, os autores dele e quem tem acesso antecipado. */
async function capituloAberto(ctx, comicId, chapterId) {
    const [l] = await ctx.db.query('SELECT estado, publicar_em FROM lancamentos WHERE comic_id = $1 AND chapter_id = $2', [comicId, chapterId]);
    if (!l || l.estado === 'no-ar' || (l.estado === 'agendado' && Number(l.publicar_em) <= ctx.agora())) return true;
    if (!ctx.usuario) return false;
    if (ehAdmin(ctx.config, ctx.usuario) || ehModerador(ctx.config, ctx.usuario)) return true;
    if (ehAutor(ctx.usuario) && (await capitulosDe(ctx)).has(`${comicId}/${chapterId}`)) return true;
    return (await ctx.db.query('SELECT 1 AS x FROM lancamentos_acesso WHERE comic_id = $1 AND chapter_id = $2 AND user_id = $3', [comicId, chapterId, ctx.usuario.id])).length > 0;
}

function limparPapel(papel) {
    if (papel === null || papel === undefined) return null;
    if (typeof papel !== 'string') throw new HttpError(400, 'o que a pessoa fez é inválido');
    const limpo = papel.normalize('NFC').replace(CONTROLE, ' ').replace(/\s+/g, ' ').trim();
    if ([...limpo].length > PAPEL_MAX) throw new HttpError(400, `o que a pessoa fez tem no máximo ${PAPEL_MAX} letras`);
    return limpo || null;
}

const rotas = [
    {
        metodo: 'GET', caminho: '/api/site/autores',
        async executar(ctx) {
            const comic = ctx.url.searchParams.get('comic') || '', capitulo = ctx.url.searchParams.get('capitulo') || '';
            if (!ID.test(comic) || !ID.test(capitulo)) throw new HttpError(400, 'capítulo inválido');
            const linhas = await ctx.db.query(
                `SELECT a.papel, u.id, u.display_name, u.avatar_url, u.fala, u.email, u.cargo, u.autor
                   FROM capitulo_autores a JOIN users u ON u.id = a.user_id
                  WHERE a.comic_id = $1 AND a.chapter_id = $2 AND u.role <> 'banned' ORDER BY a.ordem, a.criado_em, u.id`, [comic, capitulo]);
            if (!linhas.length || !(await capituloAberto(ctx, comic, capitulo))) return { autores: [] };
            return {
                autores: linhas.map((l) => ({
                    id: l.id, name: nomePublico(l.display_name), avatarUrl: l.avatar_url || null, fala: l.fala || null, papel: l.papel || null,
                    selos: selosDe(ctx.config, l), isMe: l.id === ctx.usuario?.id,
                })),
            };
        },
    },
    {
        metodo: 'GET', caminho: '/api/admin/autores', autor: true,
        async executar(ctx) {
            const meus = await soMeus(ctx);   // o Autor só recebe os capítulos dele
            const linhas = await ctx.db.query(
                `SELECT a.comic_id, a.chapter_id, a.papel, u.id, u.display_name FROM capitulo_autores a JOIN users u ON u.id = a.user_id
                  ORDER BY a.ordem, a.criado_em, u.id`);
            const porCapitulo = new Map();
            for (const l of linhas) {
                const c = `${l.comic_id}/${l.chapter_id}`;
                if (meus && !meus.has(c)) continue;
                porCapitulo.set(c, [...(porCapitulo.get(c) || []), { id: l.id, name: l.display_name, papel: l.papel || '' }]);
            }
            const pessoas = meus ? [] : await ctx.db.query("SELECT id, display_name FROM users WHERE autor AND role <> 'banned' ORDER BY display_name, id");
            return {
                creditos: [...porCapitulo].map(([c, autores]) => ({ c, autores })),
                pessoas: pessoas.map((p) => ({ id: p.id, name: p.display_name })),
            };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/autores', admin: true,
        async executar(ctx) {
            const { comic, capitulo, autores } = await ctx.corpo();
            if (!ID.test(String(comic)) || !ID.test(String(capitulo))) throw new HttpError(400, 'capítulo inválido');
            if (!Array.isArray(autores) || autores.length > MAX_AUTORES) throw new HttpError(400, `um capítulo tem no máximo ${MAX_AUTORES} autores`);
            const lista = autores.map((a, i) => {
                if (!UUID.test(String(a?.id))) throw new HttpError(400, 'autor inválido');
                return { id: a.id, papel: limparPapel(a.papel), ordem: i };
            });
            if (new Set(lista.map((a) => a.id)).size !== lista.length) throw new HttpError(400, 'a mesma pessoa aparece duas vezes');
            // Entra quem tem a função Autor; quem já tinha crédito aqui continua podendo ficar.
            const validos = new Set((await ctx.db.query(
                `SELECT id FROM users u WHERE id = ANY(string_to_array($1, ','))
                    AND (autor OR EXISTS (SELECT 1 FROM capitulo_autores a WHERE a.user_id = u.id AND a.comic_id = $2 AND a.chapter_id = $3))`,
                [lista.map((a) => a.id).join(','), comic, capitulo])).map((l) => l.id));
            if (lista.some((a) => !validos.has(a.id))) throw new HttpError(400, 'essa pessoa ainda não tem a função Autor (dê no perfil dela)');
            await ctx.db.query(
                `WITH novo AS (SELECT * FROM json_to_recordset($3::json) AS x(id text, papel text, ordem int)),
                      fora AS (DELETE FROM capitulo_autores WHERE comic_id = $1 AND chapter_id = $2 AND user_id NOT IN (SELECT id FROM novo))
                 INSERT INTO capitulo_autores (comic_id, chapter_id, user_id, papel, ordem, criado_em)
                 SELECT $1::text, $2::text, id, papel, ordem, $4::bigint FROM novo
                 ON CONFLICT (comic_id, chapter_id, user_id) DO UPDATE SET papel = EXCLUDED.papel, ordem = EXCLUDED.ordem`,
                [comic, capitulo, JSON.stringify(lista), ctx.agora()]);
            await registrar(ctx, 'autores', null, `${comic}/${capitulo}: ${lista.length} autor(es)`);
            return { comic, capitulo, autores: lista.map(({ id, papel }) => ({ id, papel })) };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/autores/varios', admin: true,
        async executar(ctx) {
            const { usuario, papel, capitulos } = await ctx.corpo();
            if (!UUID.test(String(usuario))) throw new HttpError(400, 'autor inválido');
            if (!Array.isArray(capitulos) || !capitulos.length || capitulos.length > 300) throw new HttpError(400, 'escolha de 1 a 300 capítulos');
            const lista = [...new Set(capitulos)].map((c) => {
                const [comic, capitulo, ...resto] = String(c).split('/');
                if (resto.length || !ID.test(comic) || !ID.test(capitulo || '')) throw new HttpError(400, 'capítulo inválido');
                return { comic, capitulo };
            });
            if (!(await ctx.db.query('SELECT 1 AS x FROM users WHERE id = $1 AND autor', [usuario])).length) throw new HttpError(400, 'essa pessoa ainda não tem a função Autor (dê no perfil dela)');
            // Entra no fim da lista de cada capítulo; quem já estava fica como está, e capítulo lotado é pulado.
            const novos = await ctx.db.query(
                `INSERT INTO capitulo_autores (comic_id, chapter_id, user_id, papel, ordem, criado_em)
                 SELECT x.comic, x.capitulo, $1::text, $2::text, (SELECT COUNT(*) FROM capitulo_autores a WHERE a.comic_id = x.comic AND a.chapter_id = x.capitulo)::int, $4::bigint
                   FROM json_to_recordset($3::json) AS x(comic text, capitulo text)
                  WHERE (SELECT COUNT(*) FROM capitulo_autores a WHERE a.comic_id = x.comic AND a.chapter_id = x.capitulo) < $5::int
                 ON CONFLICT DO NOTHING RETURNING comic_id`,
                [usuario, limparPapel(papel), JSON.stringify(lista), ctx.agora(), MAX_AUTORES]);
            if (novos.length) await registrar(ctx, 'autores', usuario, `${novos.length} capítulo(s) de uma vez`);
            return { creditados: novos.length };
        },
    },
];

module.exports = { rotas, capitulosDe, soMeus, exigirAutoria, creditar, capituloAberto };
