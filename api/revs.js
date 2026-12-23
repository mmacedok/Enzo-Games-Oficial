// ============================================================================
// Revs: versões de um capítulo que o Henrique envia quando muda alguma coisa. Todo mundo lê a versão PADRÃO (a última
// Rev enviada, a não ser que ele escolha outra); os "os de verdade" (users.de_verdade) escolhem entre todas.
// Só o admin mexe (programa Gibis do Enzo OS). As imagens sobem antes por /api/admin/upload/arquivo.
//
//   GET  /api/admin/revs?comic=X&capitulo=Y   { revs, padrao }  lido do repositório (mais novo que o do site)
//   POST /api/admin/revs                      { comic, capitulo, nome, nota?, paginas: [{ sha, ext }] }
//   POST /api/admin/revs/padrao               { comic, capitulo, padrao }  null = última Rev | 'original' | id de uma Rev
//   POST /api/admin/revs/apagar               { comic, capitulo, id }
//
// Imagens em assets/Revs/<gibi>/<capítulo>/<id>/PAGn.ext; índice em data/revs.json
// ("gibi/capítulo" -> { padrao?, revs }), que o leitor busca para todos. As imagens são arquivos públicos do site:
// a tag só decide quem vê a lista das outras versões.
// ============================================================================
const { HttpError } = require('./http.js');
const { registrar } = require('./admin.js');
const { EXTENSOES, MAX_PAGINAS } = require('./upload.js');

const INDICE = 'data/revs.json';
const ID = /^[a-z0-9-]{1,80}$/;

function chaveDe(comic, capitulo) {
    if (![comic, capitulo].every((v) => typeof v === 'string' && ID.test(v))) throw new HttpError(400, 'capítulo inválido');
    return `${comic}/${capitulo}`;
}

async function abrirIndice(ctx) {
    if (!ctx.upload) throw new HttpError(503, 'upload não configurado (falta GITHUB_TOKEN)');
    return JSON.parse(await ctx.upload.ler(INDICE) || '{}');
}

const gravado = (indice) => ({ path: INDICE, texto: `${JSON.stringify(indice, null, 2)}\n` });

const rotas = [
    {
        metodo: 'GET', caminho: '/api/admin/revs', admin: true,
        async executar(ctx) {
            const chave = chaveDe(ctx.url.searchParams.get('comic'), ctx.url.searchParams.get('capitulo'));
            const { revs = [], padrao = null } = (await abrirIndice(ctx))[chave] || {};
            return { revs, padrao };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/revs', admin: true,
        async executar(ctx) {
            const { comic, capitulo, nome, nota, paginas } = await ctx.corpo();
            const chave = chaveDe(comic, capitulo);
            const titulo = typeof nome === 'string' ? nome.trim() : '';
            if (!titulo || titulo.length > 60) throw new HttpError(400, 'dê um nome à Rev (até 60 letras)');
            if (nota != null && (typeof nota !== 'string' || nota.length > 200)) throw new HttpError(400, 'nota grande demais');
            const imagem = (p) => p && /^[0-9a-f]{40}$/.test(p.sha) && EXTENSOES.includes(p.ext);
            if (!Array.isArray(paginas) || !paginas.length || paginas.length > MAX_PAGINAS || !paginas.every(imagem)) throw new HttpError(400, 'páginas inválidas');
            const indice = await abrirIndice(ctx);
            // id novo a cada envio: o navegador guarda /assets/ por dias, um caminho repetido mostraria a imagem antiga
            const id = `r${ctx.agora().toString(36)}`;
            const arquivos = paginas.map((p, i) => ({ path: `assets/Revs/${chave}/${id}/PAG${i + 1}.${p.ext}`, sha: p.sha }));
            const rev = { id, nome: titulo, ...(nota?.trim() ? { nota: nota.trim() } : {}), criadaEm: ctx.agora(), paginas: arquivos.map((a) => a.path) };
            indice[chave] = { ...indice[chave], revs: [...(indice[chave]?.revs || []), rev] };
            const resumo = `Rev "${titulo}" de ${chave} (${paginas.length} páginas)`;
            await ctx.upload.commit({ mensagem: `Rev pelo terminal: ${resumo}`, arquivos: [...arquivos, gravado(indice)] });
            await registrar(ctx, 'rev', null, resumo);
            return { rev, modo: ctx.upload.modo };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/revs/padrao', admin: true,
        async executar(ctx) {
            const { comic, capitulo, padrao } = await ctx.corpo();
            const chave = chaveDe(comic, capitulo);
            const indice = await abrirIndice(ctx);
            const item = indice[chave];
            if (!item) throw new HttpError(404, 'este capítulo não tem Rev');
            const rev = item.revs.find((r) => r.id === padrao);
            if (padrao !== null && padrao !== 'original' && !rev) throw new HttpError(400, 'versão padrão inválida');
            if (padrao === null) delete item.padrao; else item.padrao = padrao;
            const resumo = `padrão de ${chave}: ${rev ? `Rev "${rev.nome}"` : padrao || 'última Rev'}`;
            await ctx.upload.commit({ mensagem: `Rev pelo terminal: ${resumo}`, arquivos: [gravado(indice)] });
            await registrar(ctx, 'rev-padrao', null, resumo);
            return { padrao, modo: ctx.upload.modo };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/revs/apagar', admin: true,
        async executar(ctx) {
            const { comic, capitulo, id } = await ctx.corpo();
            const chave = chaveDe(comic, capitulo);
            const indice = await abrirIndice(ctx);
            const item = indice[chave];
            const rev = item?.revs.find((r) => r.id === id);
            if (!rev) throw new HttpError(404, 'Rev não encontrada');
            item.revs = item.revs.filter((r) => r !== rev);
            if (item.padrao === id) delete item.padrao;   // a escolhida sumiu: volta à última
            if (!item.revs.length) delete indice[chave];
            const resumo = `Rev "${rev.nome}" de ${chave}`;
            await ctx.upload.commit({ mensagem: `Rev apagada pelo terminal: ${resumo}`, arquivos: [...rev.paginas.map((path) => ({ path, apagar: true })), gravado(indice)] });
            await registrar(ctx, 'rev-apagar', null, resumo);
            return { ok: true };
        },
    },
];

module.exports = { rotas };
