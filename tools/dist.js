// Monta dist/ com o que o site publica: páginas .html da raiz, css/, js/, assets/, as pastas dos jogos e do quarto e o catálogo gerado.
// Nada de docs, testes, ferramentas, output/ ou node_modules. No caminho, deixa tudo mais leve sem mudar o que se vê:
//   - JS e CSS minificados, com ?v=<hash do conteúdo> (assim o navegador pode guardar sem risco de ficar velho);
//   - fundos do CSS em AVIF quando o navegador aceita (o arquivo de sempre continua de reserva);
//   - as artes originais, que o site só mostra pelas versões de assets/web/, não sobem: o endereço delas vai para a
//     maior versão (_redirects).
// Uso: node atualizar.js && node tools/dist.js
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const esbuild = require('esbuild');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const JA_WEBP = /\.webp$/;
const ORIGINAIS = /^assets\/(?:Capitulo \d+|Spin Offs|Cartas|Personagens|Batalha|estante|zezoverso|degustador-pagina|Pacotes|Easter Eggs)\//;

const imagens = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/images.json'), 'utf8'));
const lerTexto = (rel) => fs.readFileSync(path.join(DIST, rel), 'utf8');
const gravar = (rel, texto) => {
    fs.mkdirSync(path.dirname(path.join(DIST, rel)), { recursive: true });
    fs.writeFileSync(path.join(DIST, rel), texto);
};
const hashDe = (texto) => crypto.createHash('sha256').update(texto).digest('hex').slice(0, 10);

/** Arquivos (caminho relativo com /) de uma pasta de dist/. */
function listar(pasta, filtro) {
    const base = path.join(DIST, pasta);
    return fs.readdirSync(base, { recursive: true, withFileTypes: true })
        .filter((item) => item.isFile() && filtro.test(item.name))
        .map((item) => path.relative(DIST, path.join(item.parentPath, item.name)).replaceAll('\\', '/'));
}

/** Artes originais que só aparecem pelas versões web, fora as que o CSS usa direto. */
function originaisForaDoSite() {
    const css = ['css', 'estilingue/css'].flatMap((p) => fs.readdirSync(path.join(ROOT, p)).map((n) => fs.readFileSync(path.join(ROOT, p, n), 'utf8'))).join('\n');
    return new Set(Object.keys(imagens).filter((rel) => ORIGINAIS.test(rel) && !JA_WEBP.test(rel) && !css.includes(rel)));
}

function copiar(fora) {
    fs.rmSync(DIST, { recursive: true, force: true });
    fs.mkdirSync(path.join(DIST, 'data'), { recursive: true });
    for (const nome of fs.readdirSync(ROOT)) {
        if (/^[a-z0-9-]+\.html$/.test(nome) || nome === 'manifest.webmanifest') fs.copyFileSync(path.join(ROOT, nome), path.join(DIST, nome));
    }
    for (const pasta of ['css', 'js', 'assets', 'estilingue', 'quarto', 'enzo64', 'degustador-de-patos']) {
        fs.cpSync(path.join(ROOT, pasta), path.join(DIST, pasta), {
            recursive: true,
            filter: (origem) => !path.basename(origem).startsWith('.') && !fora.has(path.relative(ROOT, origem).replaceAll('\\', '/')),
        });
    }
    for (const arquivo of ['database.json', 'images.json', 'revs.json']) {
        const origem = path.join(ROOT, 'data', arquivo);
        if (!fs.existsSync(origem)) throw new Error(`Falta data/${arquivo}: rode "node atualizar.js" antes.`);
        gravar(`data/${arquivo}`, JSON.stringify(JSON.parse(fs.readFileSync(origem, 'utf8'))));
    }
}

/** AVIF com as mesmas medidas da imagem citada no CSS (`rel` = caminho a partir da raiz), ou null. */
function avifDe(rel) {
    const web = /^assets\/web\/([0-9a-f]+-\d+)\.webp$/.exec(rel);
    const info = imagens[rel];
    let avif = web && `assets/web/${web[1]}.avif`;
    if (info?.avif && info.width <= info.avif.at(-1)) avif = info.variants.at(-1).src.replace(/\.webp$/, '.avif');
    return avif && fs.existsSync(path.join(DIST, avif)) ? avif : null;
}

/** Repete cada declaração que usa imagem com image-set(AVIF, atual); navegador sem suporte fica com a primeira. */
function fundosEmAvif(css, rel, avif = avifDe) {
    const pasta = path.posix.dirname(rel);
    return css.replace(/([{;])([a-z-]+):((?:"[^"]*"|'[^']*'|[^;{}"'])*url\((?:"[^"]*"|'[^']*'|[^;{}"'])*)(?=[;}])/g, (tudo, antes, prop, valor) => {
        if (prop.startsWith('--') || prop.includes('mask') || prop === 'src' || valor.includes('data:') || valor.includes('image-set(')) return tudo;
        let mudou = false;
        const novo = valor.replace(/url\((["']?)([^"')]+)\1\)/g, (url, _aspas, alvo) => {
            const leve = avif(path.posix.normalize(path.posix.join(pasta, alvo.split('?')[0])));
            if (!leve) return url;
            mudou = true;
            const tipo = /\.webp/.test(alvo) ? 'webp' : /\.jpe?g/.test(alvo) ? 'jpeg' : 'png';
            return `image-set(url(${path.posix.relative(pasta, leve)})type("image/avif"),${url}type("image/${tipo}"))`;
        });
        return mudou ? `${tudo};${prop}:${novo}` : tudo;
    });
}

function minificar() {
    for (const rel of [...listar('js', /\.js$/), ...listar('estilingue/js', /\.js$/), ...listar('quarto', /\.js$/), ...listar('assets/italos-surfer', /\.mjs$/)]) {
        if (/\.min\.js$|\/draco\//.test(rel)) continue;
        gravar(rel, esbuild.transformSync(lerTexto(rel), { minify: true, charset: 'utf8', target: 'es2022', legalComments: 'inline' }).code);
    }
    for (const rel of [...listar('css', /\.css$/), ...listar('estilingue/css', /\.css$/), ...listar('quarto/css', /\.css$/), ...listar('assets/italos-surfer', /\.css$/)]) {
        gravar(rel, fundosEmAvif(esbuild.transformSync(lerTexto(rel), { loader: 'css', minify: true, charset: 'utf8', target: 'es2022' }).code, rel));
    }
}

/** Troca o ?v= escrito à mão por um hash do conteúdo, nas páginas e nos scripts que carregam outros scripts. */
function versionar() {
    const hashes = new Map();
    const versao = (rel) => {
        if (!hashes.has(rel)) hashes.set(rel, hashDe(lerTexto(rel)));
        return hashes.get(rel);
    };
    // Módulos do Italo's Surfer: das folhas para a raiz, porque o hash de cada um depende dos que ele importa.
    const prontos = new Set();
    const modulo = (rel) => {
        if (prontos.has(rel)) return;
        prontos.add(rel);
        gravar(rel, lerTexto(rel).replace(/((?:from|import)\s*)"(\.\/[\w./-]+\.mjs)"/g, (_t, antes, alvo) => {
            const filho = path.posix.join(path.posix.dirname(rel), alvo);
            modulo(filho);
            return `${antes}"${alvo}?v=${versao(filho)}"`;
        }));
    };
    for (const rel of listar('assets/italos-surfer', /\.mjs$/)) modulo(rel);
    const trocar = (texto) => texto.replace(/(["'`(/])((?:js|css|assets\/italos-surfer)\/[\w.-]+\.(?:js|css|mjs))(?:\?v=[\w-]+)?(?=["'`)])/g,
        (tudo, antes, rel) => (fs.existsSync(path.join(DIST, rel)) ? `${antes}${rel}?v=${versao(rel)}` : tudo));
    // Primeiro os scripts que citam outros (o texto deles muda, e o hash também); depois as páginas.
    for (const rel of listar('js', /\.js$/)) {
        const antes = lerTexto(rel), depois = trocar(antes);
        if (depois !== antes) { gravar(rel, depois); hashes.delete(rel); }
    }
    // Os jogos e o quarto usam a janela de feedback do site.
    for (const rel of ['quarto/index.html', 'estilingue/index.html', 'enzo64/index.html', 'enzo64/toradolandia.html', 'degustador-de-patos/index.html']) {
        gravar(rel, lerTexto(rel).replace('../js/feedback.js', (alvo) => `${alvo}?v=${versao('js/feedback.js')}`));
    }
    // quarto/tv/jogo.html roda os jogos do site com os scripts da raiz.
    for (const nome of [...fs.readdirSync(DIST).filter((n) => n.endsWith('.html')), 'quarto/tv/jogo.html']) gravar(nome, trocar(lerTexto(nome)));
}

function montar() {
    const fora = originaisForaDoSite();
    copiar(fora);
    minificar();
    versionar();
    gravar('_redirects', [...fora].map((rel) => `/${encodeURI(rel)} /${imagens[rel].variants.at(-1).src} 301`).join('\n') + '\n');
    const paginas = fs.readdirSync(DIST).filter((nome) => nome.endsWith('.html'));
    console.log(`📦 dist/ pronto: ${paginas.length} páginas (${paginas.join(', ')}), css, js, assets e catálogo; ${fora.size} artes originais ficaram só no repositório.`);
}

module.exports = { fundosEmAvif, originaisForaDoSite };
if (require.main === module) montar();
