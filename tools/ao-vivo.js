// Servidor local com recarga automática: node tools/ao-vivo.js
// Salvou CSS: a página troca só o estilo. Salvou HTML, JS, imagem ou dado: a página recarrega.
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* sem .env: site sem login */ }
const { app: site } = require('../server.js');
const PORT = Number(process.env.PORT) || 3000;
const PASTAS = /^(?:[^/]+\.html|(?:assets|css|js|estilingue|quarto|enzo64|degustador-de-patos)\/.+|data\/(?:database|images)\.json)$/;
const SCRIPT = `<script>(() => {
  let caiu = false;
  const canal = new EventSource('/__ao-vivo');
  canal.onerror = () => { caiu = true; };
  canal.onopen = () => { if (caiu) location.reload(); };
  canal.onmessage = ({ data }) => {
    if (data !== 'css') return location.reload();
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin) continue;
      url.searchParams.set('ao-vivo', Date.now());
      link.href = url;
    }
  };
})();</script>`;

const abas = new Set();
const app = express();
app.disable('x-powered-by');
app.get('/__ao-vivo', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
    res.write(':ok\n\n');
    abas.add(res);
    req.on('close', () => abas.delete(res));
});
app.use((req, res, next) => {
    const enviarArquivo = res.sendFile;
    res.sendFile = function (arquivo, ...resto) {
        if (!arquivo.endsWith('.html')) return enviarArquivo.call(this, arquivo, ...resto);
        const html = fs.readFileSync(arquivo, 'utf8');
        return this.type('html').send(html.includes('</body>') ? html.replace('</body>', () => `${SCRIPT}</body>`) : html + SCRIPT);
    };
    const definir = res.setHeader;
    res.setHeader = function (nome, valor) {
        return definir.call(this, nome, /^cache-control$/i.test(nome) ? 'no-cache' : valor);
    };
    next();
});
app.use(site);

let espera, soCss = true;
fs.watch(ROOT, { recursive: true }, (_, nome) => {
    const arquivo = String(nome || '').replaceAll('\\', '/');
    if (!PASTAS.test(arquivo)) return;
    if (!arquivo.endsWith('.css')) soCss = false;
    clearTimeout(espera);
    espera = setTimeout(() => {
        for (const aba of abas) aba.write(`data: ${soCss ? 'css' : 'tudo'}\n\n`);
        soCss = true;
    }, 200);
});
app.listen(PORT, '127.0.0.1', () => console.log(`Ao vivo em http://localhost:${PORT}`));
