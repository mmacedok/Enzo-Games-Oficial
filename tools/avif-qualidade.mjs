// Gera os AVIF de assets/web/ com a menor qualidade que NÃO fica pior que o WebP que o site já usava, medida contra o
// original por duas métricas de percepção (SSIMULACRA2 e Butteraugli, do pacote libjxl). Só faz o
// que falta. O GitHub roda sozinho quando entra arte nova (.github/workflows/imagens-leves.yml).
// Uso: node tools/avif-qualidade.mjs <pasta com ssimulacra2 e butteraugli_main> [pasta temporária] [processos] [filtro]
import { createRequire } from 'node:module';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { listarFontes, larguras, nomeWeb, reduzir } = require('../lib/web-images.js');
const [bin, temp = os.tmpdir(), processos = '4', filtro = ''] = process.argv.slice(2);
if (!bin) throw new Error('Diga a pasta com ssimulacra2 e butteraugli_main (pacote libjxl).');
const rodar = promisify(execFile);
const RAIZ = path.join(import.meta.dirname, '..');
const WEB = path.join(RAIZ, 'assets/web');
const ESCADA = [58, 62, 66, 70, 75, 80, 86, 92, 'sem perda'];
sharp.concurrency(1);
sharp.cache(false);
os.setPriority(os.constants.priority.PRIORITY_LOW);

const png = (imagem, destino) => imagem.flatten({ background: '#808080' }).removeAlpha().png({ compressionLevel: 0 }).toFile(destino);
const numero = (texto) => Number(texto.trim().split(/\s+/).at(-1));
/** Roda a métrica; com o PC sem memória ela falha à toa, então tenta mais algumas vezes. */
async function medir(programa, a, b, vez = 1) {
    try { return numero((await rodar(path.join(bin, programa), [a, b])).stdout); } catch (erro) {
        if (vez === 5) throw erro;
        await new Promise((ok) => setTimeout(ok, 3000 * vez));
        return medir(programa, a, b, vez + 1);
    }
}
const ssimu2 = (a, b) => medir('ssimulacra2', a, b);
const butter = (a, b) => medir('butteraugli_main', a, b);

const totais = { arquivos: 0, antes: 0, avif: 0, maiores: 0 };
/**
 * Grava em `destino` o menor AVIF de `imagem()` com nota >= `alvo` no SSIMULACRA2 e <= `alvoB` no Butteraugli contra o PNG
 * `base`. Devolve o degrau da ESCADA usado; `palpite` = por onde começar. Sem `alvoB` (larguras menores de uma imagem já
 * avaliada na maior), o palpite que passa na primeira métrica já serve.
 */
async function gravarMenor({ imagem, base, teste, alvo, alvoB, destino, palpite, bytesAntes }) {
    const provas = new Map();
    const provar = async (i) => {
        if (!provas.has(i)) {
            const opcoes = ESCADA[i] === 'sem perda' ? { lossless: true } : { quality: ESCADA[i] };
            const dados = await imagem().avif({ ...opcoes, effort: 3 }).toBuffer();
            await png(sharp(dados), teste);
            provas.set(i, { dados, passou: await ssimu2(base, teste) >= alvo });
        }
        return provas.get(i).passou;
    };
    let i = palpite;
    if (await provar(i)) while (alvoB && i > 0 && await provar(i - 1)) i--;
    else while (i < ESCADA.length - 1 && !await provar(++i));
    // O Butteraugli (bem mais lento) só confirma o escolhido; se ele reprovar, sobe um degrau.
    for (; alvoB && i < ESCADA.length - 1; i++) {
        await provar(i);
        await png(sharp(provas.get(i).dados), teste);
        if (await butter(base, teste) <= alvoB) break;
    }
    await provar(i);
    const { dados } = provas.get(i);
    fs.writeFileSync(destino, dados);
    totais.arquivos++;
    totais.avif += dados.length;
    totais.antes += bytesAntes;
    if (dados.length > bytesAntes) totais.maiores++;
    return i;
}

/** AVIF de uma largura de assets/web/: nunca pior que o que o visitante recebia nela (o menor WebP que cabia, reduzido). */
async function largura(arquivo, source, hash, w, webps, marca, palpite, completa) {
    const destino = path.join(WEB, `${hash}-${w}.avif`);
    if (fs.existsSync(destino)) return palpite;
    const base = path.join(temp, `${marca}-ref.png`), teste = path.join(temp, `${marca}-teste.png`);
    await png(reduzir(source, w), base);
    const atual = arquivo.endsWith('.webp') ? arquivo : path.join(WEB, `${hash}-${webps.find((x) => x >= w)}.webp`);
    await png(sharp(atual).resize({ width: w, withoutEnlargement: true }), teste);
    // 90 no SSIMULACRA2 já é "sem diferença visível": acima disso não há o que exigir.
    // Arte que já chega em WebP é a própria referência, e exigir uma cópia dela daria um AVIF maior: basta 85, em que a troca
    // de uma pela outra no mesmo lugar não se percebe, e sem Butteraugli.
    const jaWebp = arquivo.endsWith('.webp');
    const alvo = Math.min(await ssimu2(base, teste), jaWebp ? 85 : 90), alvoB = completa && !jaWebp ? Math.max(await butter(base, teste), 0.45) : 0;
    return gravarMenor({ imagem: () => reduzir(source, w), base, teste, alvo, alvoB, destino, palpite, bytesAntes: fs.statSync(atual).size });
}

// As páginas são as mais demoradas: ficam por último.
const fila = listarFontes().filter((f) => f.replaceAll('\\', '/').includes(filtro)).sort((a, b) => /Paginas/.test(a) - /Paginas/.test(b));
const total = fila.length;
async function trabalhador(n) {
    const marca = `avif-${process.pid}-${n}`;
    let degrau = 2;   // o da imagem anterior: vizinhas costumam ser do mesmo gibi
    for (let file; (file = fila.shift());) {
        const relative = path.relative(RAIZ, file).replaceAll('\\', '/');
        const tentar = async (nome, fazer) => {
            try { return await fazer(); } catch (erro) { console.log('FALHOU (rode de novo):', nome, erro.message.split('\n')[0].slice(0, 80)); return undefined; }
        };
        const source = fs.readFileSync(file);
        const meta = await sharp(source).metadata();
        const { webp, avif } = larguras(relative, meta);
        const maior = avif.at(-1);
        for (const w of avif.reverse()) degrau = await tentar(`${relative} ${w}`, () => largura(file, source, nomeWeb(source), w, webp, marca, degrau, w === maior)) ?? degrau;
        if (fila.length % 20 === 0) console.log(`${total - fila.length}/${total}`, JSON.stringify(totais));
    }
}
await Promise.all(Array.from({ length: Number(processos) }, (_, n) => trabalhador(n)));
for (const f of fs.readdirSync(temp)) if (f.startsWith(`avif-${process.pid}-`)) fs.unlinkSync(path.join(temp, f));
console.log('Pronto:', JSON.stringify(totais));
