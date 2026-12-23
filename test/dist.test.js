// Publicação (tools/dist.js): fundos em AVIF com reserva, e artes originais fora do ar sem nada do site apontar para elas.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fundosEmAvif, originaisForaDoSite } = require('../tools/dist.js');

const RAIZ = path.join(__dirname, '..');
const leve = (rel) => (/semavif/.test(rel) ? null : rel.replace(/\.\w+$/, '.avif'));

test('fundo ganha image-set e a declaração de sempre continua antes, de reserva', () => {
    assert.equal(fundosEmAvif('.a{color:red;background:url(../assets/x.png) center/cover}', 'css/a.css', leve),
        '.a{color:red;background:url(../assets/x.png) center/cover;background:image-set(url(../assets/x.avif)type("image/avif"),url(../assets/x.png)type("image/png")) center/cover}');
    const dois = fundosEmAvif('.a{background:url("../assets/web/a-1.webp"),url(../assets/semavif.png)}', 'css/a.css', leve);
    assert.match(dois, /;background:image-set\(url\(\.\.\/assets\/web\/a-1\.avif\)type\("image\/avif"\),url\("\.\.\/assets\/web\/a-1\.webp"\)type\("image\/webp"\)\),url\(\.\.\/assets\/semavif\.png\)\}$/);
});

test('não mexe em cursor, máscara, fonte, data: nem no que não tem AVIF', () => {
    for (const css of ['.a{--cursor:url(../assets/x.png) 1 1,auto}', '.a{mask-image:url(../assets/x.png)}', '@font-face{src:url(../assets/x.png)}',
        '.a{background:url("data:image/svg+xml;utf8,<svg/>")}', '.a{background:url(../assets/semavif.png)}', '.a{content:"url(x;y)";color:red}']) {
        assert.equal(fundosEmAvif(css, 'css/a.css', leve), css);
    }
});

test('arte que não sobe não é usada direto por nenhuma página, estilo ou lista do site', () => {
    const fora = originaisForaDoSite();
    assert.ok(fora.size > 500);
    // Nestes, o caminho original é só a chave da imagem: quem mostra passa por js/site.js.
    const chaves = new Set(['js/images.generated.js', 'js/baralho-dados.js', 'js/tcg-regras.js', 'js/batalha.js']);
    const textos = [...fs.readdirSync(RAIZ).filter((n) => n.endsWith('.html')), ...['js', 'css'].flatMap((p) => fs.readdirSync(path.join(RAIZ, p)).map((n) => `${p}/${n}`))]
        .filter((rel) => !chaves.has(rel));
    for (const rel of textos) {
        const texto = fs.readFileSync(path.join(RAIZ, rel), 'utf8').replace(/data-original="[^"]*"/g, '');
        for (const original of fora) assert.ok(!texto.includes(original), `${rel} usa ${original}`);
    }
});

test('todo AVIF citado no catálogo de imagens existe', () => {
    const imagens = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/images.json'), 'utf8'));
    const prontos = new Set(fs.readdirSync(path.join(__dirname, '../assets/web')));
    const faltam = Object.values(imagens).flatMap((info) => (info.avif || []).map((w) => `${info.nome || path.basename(info.variants[0].src).replace(/-\d+\.webp$/, '')}-${w}.avif`)).filter((nome) => !prontos.has(nome));
    assert.deepEqual(faltam, []);
});

test('páginas e jogos têm a janela de feedback, e nada passa do limite de 25 MB por arquivo da Cloudflare', () => {
    for (const rel of ['index.html', 'reader.html', 'personagens.html', 'batalha.html', 'italos-surfer.html', '404.html', 'quarto/index.html', 'estilingue/index.html', 'enzo64/index.html', 'enzo64/toradolandia.html', 'degustador-de-patos/index.html']) {
        assert.match(fs.readFileSync(path.join(RAIZ, rel), 'utf8'), /js\/feedback\.js/, rel);
    }
    for (const pasta of ['enzo64', 'degustador-de-patos', 'estilingue', 'quarto']) {
        for (const f of fs.readdirSync(path.join(RAIZ, pasta), { recursive: true })) assert.ok(fs.statSync(path.join(RAIZ, pasta, f)).size < 25 * 1024 * 1024, `${pasta}/${f}`);
    }
});
