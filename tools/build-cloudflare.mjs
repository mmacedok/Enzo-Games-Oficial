// Empacota a API para a Cloudflare Pages: cloudflare/worker-src.mjs + api/ +
// dependências viram dist/_worker.js (arquivo único). Também escreve em dist/
// o _routes.json (só /api/* chama o worker) e o _headers (regras de
// cache). Roda depois de `node atualizar.js && node tools/dist.js`.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';

const raiz = fileURLToPath(new URL('..', import.meta.url));

// Capítulos que existem (para os comentários): igual ao tools/build-function.mjs.
const catalogo = JSON.parse(readFileSync(`${raiz}data/database.json`, 'utf8'));
const capitulos = catalogo.comics.flatMap((c) => (c.chapters || []).map((cap) => `${c.id}/${cap.id}`));

await build({
    entryPoints: [`${raiz}cloudflare/worker-src.mjs`],
    outfile: `${raiz}dist/_worker.js`,
    bundle: true,
    platform: 'neutral',
    conditions: ['workerd', 'worker', 'browser'],
    mainFields: ['module', 'main'],
    target: 'es2022',
    format: 'esm',
    // Módulos do Node vêm da própria Cloudflare (flag nodejs_compat no wrangler.toml).
    external: ['node:*'],
    // O código de api/ é CommonJS (require). Um require de verdade só com o que ele usa:
    // node:crypto vem da Cloudflare; fs e path só são lidos quando falta a lista de
    // capítulos, que aqui já vem embutida (define abaixo).
    banner: { js: "import * as __nodeCrypto from 'node:crypto'; const require = (nome) => { if (nome === 'node:crypto') return __nodeCrypto; if (nome === 'node:fs' || nome === 'node:path') return {}; throw new Error('módulo indisponível na Cloudflare: ' + nome); };" },
    // O verificador do Google da versão Node nunca roda aqui (o worker passa o dele).
    alias: { 'google-auth-library': `${raiz}cloudflare/sem-google-auth-library.mjs` },
    define: {
        'process.env.ENZO_CAPITULOS': JSON.stringify(JSON.stringify(capitulos)),
        'process.env.ENZO_VERSAO': JSON.stringify(process.env.CF_PAGES_COMMIT_SHA || ''),   // vai em cada feedback
    },
    logLevel: 'warning',
});

writeFileSync(`${raiz}dist/_routes.json`, JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }, null, 2));
// Cache: páginas e catálogo sempre conferidos; JS e CSS levam ?v=<hash> (tools/dist.js) e assets/web/ tem o hash no nome.
// Na Cloudflare, regras que batem juntas somam os valores: por isso o "! Cache-Control" antes de trocar.
const semana = 'public, max-age=604800', sempre = 'public, max-age=31536000, immutable';
const cache = (rota, valor, troca) => [rota, ...(troca ? ['  ! Cache-Control'] : []), `  Cache-Control: ${valor}`];
writeFileSync(`${raiz}dist/_headers`, [
    ...cache('/*.html', 'no-cache'),
    ...cache('/data/*', 'no-cache'),
    ...cache('/js/*', semana),
    ...cache('/css/*', semana),
    ...cache('/estilingue/assets/*', semana),
    ...cache('/quarto/assets/*', semana),
    ...cache('/enzo64/assets/*', sempre), // o Vite põe o hash no nome
    ...cache('/assets/*', semana),
    ...cache('/assets/web/*', sempre, true),
    ...cache('/assets/fonts/*', sempre, true),
    '',
].join('\n'));
console.log('⚙️  dist/_worker.js, _routes.json e _headers prontos para a Cloudflare.');
