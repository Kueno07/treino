// Gera dist-artifact/index.html: o app numa página só, para publicar como Artifact do Claude.
// O Artifact não roda service worker nem baixa arquivo, então:
//   - CSS e JS entram inline (program.js, logic.js e app.js num script só, sem import/export);
//   - window.TREINO_EMBED = true troca o backup por arquivo pelo backup por copiar e colar;
//   - as imagens continuam como arquivos em img/, publicados junto.
// Rode:  node tools/build-artifact.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'dist-artifact');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

export function stripModule(src) {
  return src
    .replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"];?[ \t]*$/gm, '')
    .replace(/^export\s+(const|let|function|async function|class)\b/gm, '$1');
}

const js = ['js/program.js', 'js/logic.js', 'js/app.js'].map((f) => `// ---- ${f}\n${stripModule(read(f))}`).join('\n');
if (/^\s*(import|export)\s/m.test(js)) throw new Error('sobrou import/export no bundle');
const css = read('css/app.css');
const version = createHash('sha256').update(css).update(js).digest('hex').slice(0, 10);

const page = `<meta charset="utf-8">
<title>Modo treino</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#0e1113">
<style>
${css}
</style>
<main id="app" aria-live="polite"></main>
<div id="rest" class="rest" hidden></div>
<div id="toast" class="toast" role="status" hidden></div>
<script>window.TREINO_EMBED = true; window.APP_VERSION = '${version}-web';</script>
<script>
(() => {
${js.replace(/<\/script/gi, '<\\/script')}
})();
</script>
`;

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'index.html'), page);
cpSync(join(ROOT, "img"), join(OUT, "img"), { recursive: true });
const imgs = readdirSync(join(ROOT, 'img')).length;
console.log(`dist-artifact/index.html (${(page.length / 1024).toFixed(0)} KB), versão ${version}, ${imgs} pastas de imagem em img/`);
