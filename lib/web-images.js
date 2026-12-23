const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const sharp = require('sharp');
const ROOT = path.join(__dirname, '..');
// Sprites da Caçada: o jogo usa a arte inteira, sem versões menores (tools/cacada-artes.js).
const CACADA = new Set(['areas', 'chefes', 'degustador', 'efeitos', 'inimigos', 'inominavel', 'npcs', 'objetos', 'perigos'].map((p) => `assets/${p}`));
// AVIF: as larguras das versões WebP e mais algumas, para nada baixar maior do que aparece. Quem gera é só o
// tools/avif-qualidade.mjs (nunca pior que o WebP), que o GitHub roda sozinho quando entra arte nova
// (.github/workflows/imagens-leves.yml): é lento demais para o deploy. Até lá a imagem nova usa o WebP.
const MINIATURAS = [128, 192, 256, 384];
const PAGINA = [800];   // largura da página no leitor, no computador
// Artes que já são WebP: o próprio arquivo é a reserva, só faltam os AVIF.
const JA_WEBP = /^assets\/(?:fliperama-3d\/jogos|audio|midia\/videos|estante|Revs)\/.*\.webp$/;
const larguras = (relative, meta) => {
    const webp = [...new Set([640, 1280, 2000].map((w) => Math.min(w, meta.width)))];
    const extras = (/\/(?:Paginas|Revs)\//.test(relative) ? PAGINA : MINIATURAS).filter((w) => w < meta.width);
    return { webp, avif: [...new Set([...extras, ...webp])].sort((a, b) => a - b) };
};
const nomeWeb = (source) => crypto.createHash('sha256').update(source).update('web-v1-q84').digest('hex').slice(0, 16);
const reduzir = (source, width) => sharp(source).rotate().resize({ width, withoutEnlargement: true });
const writeChanged = (file, value) => {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === value) return;
    fs.writeFileSync(`${file}.tmp`, value);
    fs.renameSync(`${file}.tmp`, file);
};
/** PNG e JPG de assets/ que ganham versões web, em ordem. */
function listarFontes() {
    const sources = [];
    function walk(dir) {
        for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
            const file = path.join(dir, item.name);
            const rel = path.relative(ROOT, file).replaceAll('\\', '/');
            if (item.name === 'web' || item.name.startsWith('.') || rel === 'assets/flappy/game' || rel === 'assets/flappy/originais' || rel === 'assets/ronda' || CACADA.has(rel)) continue;
            if (item.isDirectory()) walk(file);
            else if (/\.(png|jpe?g)$/i.test(item.name) || JA_WEBP.test(rel)) sources.push(file);
        }
    }
    walk(path.join(ROOT, 'assets'));
    return sources.sort();
}
async function buildImages() {
    const out = path.join(ROOT, 'assets/web');
    fs.mkdirSync(out, { recursive: true });
    const sources = listarFontes();
    const images = {};
    for (const file of sources) {
        const source = fs.readFileSync(file);
        const relative = path.relative(ROOT, file).replaceAll('\\', '/');
        const meta = await sharp(source).metadata();
        const hash = nomeWeb(source);
        const widths = larguras(relative, meta);
        const variants = [];
        if (JA_WEBP.test(relative)) variants.push({ width: meta.width, src: relative, bytes: source.length });
        else for (const width of widths.webp) {
            const name = `${hash}-${width}.webp`;
            if (!fs.existsSync(path.join(out, name))) {
                await reduzir(source, width).webp({ quality: 84, effort: 4 }).toFile(path.join(out, name));
            }
            variants.push({ width, src: `assets/web/${name}`, bytes: fs.statSync(path.join(out, name)).size });
        }
        // Só com todas as larguras prontas: faltando uma, o navegador pegaria uma menor que o devido.
        const pronto = widths.avif.every((width) => fs.existsSync(path.join(out, `${hash}-${width}.avif`)));
        images[relative] = { width: meta.width, height: meta.height, variants, ...(pronto ? { avif: widths.avif } : {}), ...(JA_WEBP.test(relative) ? { nome: hash } : {}) };
    }
    writeChanged(path.join(ROOT, 'data/images.json'), JSON.stringify(images, null, 2) + '\n');
    writeChanged(path.join(ROOT, 'js/images.generated.js'), `window.SiteImages = ${JSON.stringify(images, (chave, valor) => (chave === 'bytes' ? undefined : valor))};\n`);
    // Static image markup keeps its source reference for subsequent builds.
    for (const name of ['index.html', 'personagens.html', 'reader.html']) {
        const file = path.join(ROOT, name);
        let html = fs.readFileSync(file, 'utf8');
        html = html.replace(/<picture>\s*<source[^>]*>\s*(<img\b[^>]*>)<\/picture>|<img\b[^>]*>/g, (tudo, dentro) => {
            let tag = dentro || tudo;
            const original = (tag.match(/data-original="([^"]+)"/) || tag.match(/src="([^"]+)"/))?.[1]?.split('?')[0];
            const info = images[original];
            if (!info || /qrcode|cursor/i.test(original)) return tag;
            const sizes = tag.match(/\ssizes="([^"]+)"/)?.[1] || '(max-width: 600px) 90vw, 420px';
            tag = tag.replace(/\s(?:src|srcset|sizes|width|height|data-original)="[^"]*"/g, '');
            const srcset = info.variants.map(v => `${v.src} ${v.width}w`).join(', ');
            const leves = info.avif?.map(w => `${info.variants[0].src.replace(/-\d+\.webp$/, `-${w}.avif`)} ${w}w`).join(', ');
            tag = tag.replace('<img', `<img data-original="${original}" src="${info.variants[0].src}" srcset="${srcset}" sizes="${sizes}" width="${info.width}" height="${info.height}"`);
            return leves ? `<picture><source type="image/avif" srcset="${leves}" sizes="${sizes}">${tag}</picture>` : tag;
        });
        writeChanged(file, html);
    }
    const css = [
        ['.glitch-card .comic-cover-wrapper::after', 'assets/eye.jpg'],
        ['.macaroni-wipe', 'assets/macaroni_meatballs.jpg'],
    ].map(([selector, source]) => `${selector} { background-image: url('../${images[source].variants[0].src}'); }`).join('\n');
    writeChanged(path.join(ROOT, 'css/images.generated.css'), css + '\n');
    console.log(`Imagens web: ${sources.length} originais preservados; variantes com hash e dimensões atualizadas.`);
    return images;
}
module.exports = { buildImages, writeChanged, listarFontes, larguras, nomeWeb, reduzir };
