// ============================================================================
// Biblioteca de mídia do painel: imagens, sons e vídeos usados pelas áreas interativas (api/areas.js).
// Usa o mesmo destino do upload de capítulos (GitHub na produção, disco no computador): api/upload.js.
//
//   GET  /api/admin/midia             { arquivos, configurado, modo }
//   POST /api/admin/midia/arquivo     corpo = bytes (cabeçalho X-Enzo-Upload) -> { sha, ext, tipo, bytes }
//   POST /api/admin/midia/publicar    { arquivos: [{ sha, ext, nome }] } -> um commit só em assets/interacoes/
//   POST /api/admin/midia/apagar      { path }   (recusa se alguma área usa)
// ============================================================================
const { HttpError } = require('./http.js');
const { ehAdmin, registrar } = require('./admin.js');
const { slug, extensaoDe } = require('./upload.js');

const PASTA = 'assets/interacoes';
const MAX = 15 * 1024 * 1024;
const TIPOS = { png: 'imagem', jpg: 'imagem', jpeg: 'imagem', webp: 'imagem', gif: 'imagem', mp3: 'som', ogg: 'som', wav: 'som', m4a: 'som', mp4: 'video', webm: 'video' };
const extDe = (p) => (p.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
const nomeDe = (p) => p.split('/').pop();

/** Extensão certa pelos primeiros bytes (a do nome não é confiável), ou null. */
function tipoDe(buf) {
    const imagem = extensaoDe(buf);
    if (imagem) return imagem;
    const s = (a, b) => buf.toString('latin1', a, b);
    if (s(0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe6) === 0xe2)) return 'mp3';
    if (s(0, 4) === 'OggS') return 'ogg';
    if (s(0, 4) === 'RIFF' && s(8, 12) === 'WAVE') return 'wav';
    if (s(4, 8) === 'ftyp') return /^M4[AB]/.test(s(8, 12)) ? 'm4a' : 'mp4';
    if (buf.length > 4 && buf.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
    return null;
}

function exigirDestino(ctx) {
    if (!ctx.upload) throw new HttpError(503, 'envio de arquivos não configurado (falta GITHUB_TOKEN)');
    return ctx.upload;
}

/** Quantas vezes as áreas citam cada arquivo. */
async function usos(ctx, caminhos) {
    const tudo = (await ctx.db.query('SELECT acoes FROM areas')).map((l) => l.acoes).join('\n');
    return new Map(caminhos.map((p) => [p, tudo.split(JSON.stringify(p)).length - 1]));
}

const rotas = [
    {
        metodo: 'GET', caminho: '/api/admin/midia', autor: true,
        async executar(ctx) {
            if (!ctx.upload) return { arquivos: [], configurado: false, modo: null };
            const audio = await ctx.upload.listar('assets/audio');
            const listas = await Promise.all([PASTA, ...audio.filter((p) => !extDe(p))].map((p) => ctx.upload.listar(p)));
            const caminhos = [...audio, ...listas.flat()].filter((p) => Object.hasOwn(TIPOS, extDe(p)));
            const n = await usos(ctx, caminhos);
            return {
                arquivos: caminhos.map((p) => ({ path: p, tipo: TIPOS[extDe(p)], nome: nomeDe(p), emUso: n.get(p), podeApagar: ehAdmin(ctx.config, ctx.usuario) && p.startsWith(`${PASTA}/`) })),
                configurado: true, modo: ctx.upload.modo,
            };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/midia/arquivo', autor: true, bruto: true,
        async executar(ctx) {
            const destino = exigirDestino(ctx);
            const buf = Buffer.from(await ctx.request.arrayBuffer());
            if (buf.length < 12) throw new HttpError(400, 'arquivo vazio');
            if (buf.length > MAX) throw new HttpError(413, 'arquivo grande demais (máximo 15 MB)');
            const ext = tipoDe(buf);
            if (!ext) throw new HttpError(415, 'só imagem (PNG, JPG, WebP, GIF), som (MP3, OGG, WAV, M4A) ou vídeo (MP4, WebM)');
            return { sha: await destino.blob(buf), ext, tipo: TIPOS[ext], bytes: buf.length };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/midia/publicar', autor: true,
        async executar(ctx) {
            const destino = exigirDestino(ctx);
            const { arquivos } = await ctx.corpo();
            if (!Array.isArray(arquivos) || !arquivos.length || arquivos.length > 40) throw new HttpError(400, 'envie de 1 a 40 arquivos por vez');
            const lista = arquivos.map((a) => {
                if (!/^[0-9a-f]{40}$/.test(String(a?.sha)) || !Object.hasOwn(TIPOS, a.ext)) throw new HttpError(400, 'arquivo inválido');
                const nome = slug(String(a.nome || '').replace(/\.[a-z0-9]+$/i, '')).slice(0, 50) || 'arquivo';
                return { path: `${PASTA}/${nome}-${a.sha.slice(0, 8)}.${a.ext}`, sha: a.sha };
            });
            const unicos = [...new Map(lista.map((a) => [a.path, a])).values()];
            const resumo = `${unicos.length} arquivo(s): ${unicos.slice(0, 3).map((a) => nomeDe(a.path)).join(', ')}${unicos.length > 3 ? '…' : ''}`;
            await destino.commit({ mensagem: `Mídia pelo painel: ${resumo}`, arquivos: unicos });
            await registrar(ctx, 'midia', null, resumo);
            return { paths: lista.map((a) => a.path), modo: destino.modo };
        },
    },
    {
        metodo: 'POST', caminho: '/api/admin/midia/apagar', admin: true,
        async executar(ctx) {
            const destino = exigirDestino(ctx);
            const { path } = await ctx.corpo();
            if (typeof path !== 'string' || !path.startsWith(`${PASTA}/`) || path.slice(PASTA.length + 1).includes('/')) throw new HttpError(400, 'só dá para apagar arquivos enviados pelo painel');
            if ((await usos(ctx, [path])).get(path)) throw new HttpError(409, 'alguma área usa este arquivo: troque lá antes de apagar');
            if (!(await destino.listar(PASTA)).includes(path)) throw new HttpError(404, 'arquivo não encontrado');
            await destino.commit({ mensagem: `Mídia pelo painel: apaga ${nomeDe(path)}`, arquivos: [{ path, apagar: true }] });
            await registrar(ctx, 'midia-rm', null, nomeDe(path));
            return { ok: true };
        },
    },
];

module.exports = { rotas, tipoDe };
