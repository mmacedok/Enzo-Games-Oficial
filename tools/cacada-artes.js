// ============================================================================
// Lista as artes da "Caçada ao Inominável" que existem em assets/ e grava
// js/cacada-artes.js. O jogo só carrega as artes da expansão que estão nessa
// lista (as que ainda não chegaram continuam desenhadas por código, sem erro
// 404 no console). Rode depois de pôr PNGs novos em assets/:
//   node tools/cacada-artes.js
// (o `npm run build` também roda.)
// ============================================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');

const RAIZ = path.join(__dirname, '..');
const PASTAS = ['degustador', 'inimigos', 'chefes', 'efeitos', 'objetos', 'perigos', 'ui', 'npcs', 'areas'];

function listar(dir, base = '') {
    const saida = [];
    if (!fs.existsSync(dir)) return saida;
    for (const nome of fs.readdirSync(dir).sort()) {
        const cheio = path.join(dir, nome);
        const rel = base ? `${base}/${nome}` : nome;
        if (fs.statSync(cheio).isDirectory()) saida.push(...listar(cheio, rel));
        else if (/\.(png|jpg)$/i.test(nome)) saida.push(rel);
    }
    return saida;
}

/** WebP sem perda (os mesmos pixels) em assets/web/, com o hash no nome; null se o PNG já for menor. */
async function semPerda(arquivo) {
    const png = fs.readFileSync(path.join(RAIZ, 'assets', arquivo));
    const rel = `assets/web/${crypto.createHash('sha256').update(png).update('sem-perda').digest('hex').slice(0, 16)}-jogo.webp`;
    const destino = path.join(RAIZ, rel);
    if (!fs.existsSync(destino)) {
        const webp = await sharp(png).webp({ lossless: true, effort: 6 }).toBuffer();
        if (webp.length >= png.length) return null;
        fs.writeFileSync(destino, webp);
    }
    return rel;
}

(async () => {
    const arquivos = PASTAS.flatMap((p) => listar(path.join(RAIZ, 'assets', p), p));
    // De assets/ui/, o jogo não usa as artes do site; de assets/areas/, usa o fundo em JPG.
    const doJogo = arquivos.filter((a) => a.endsWith('.png') && !/^ui\/(?:conquista|galeria|album|404|botao-hero|tag-novo)|\/fundo\.png$/.test(a));
    const leves = {};
    for (const a of doJogo) {
        const web = await semPerda(a);
        if (web) leves[a] = web;
    }
    const linhas = (valor) => JSON.stringify(valor, null, 4);
    fs.writeFileSync(path.join(RAIZ, 'js', 'cacada-artes.js'), `// Gerado por tools/cacada-artes.js: artes da Caçada que existem em assets/ e a versão leve (WebP sem perda) de cada uma.
window.CACADA_ARTES_NOVAS = ${linhas(arquivos)};
window.CACADA_ARTES ??= ${linhas(leves)};
`);
    console.log(`js/cacada-artes.js: ${arquivos.length} artes, ${Object.keys(leves).length} em WebP sem perda`);
})().catch((erro) => { console.error(erro); process.exitCode = 1; });
