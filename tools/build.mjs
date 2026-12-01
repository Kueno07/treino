// Gera sw.js (lista de arquivos + versão por hash) e CREDITS.md (licença de cada imagem).
// Rode depois de mudar qualquer arquivo do app:  node tools/build.mjs
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { MOVES } from '../js/program.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHA = 'f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5';
const UPSTREAM = 'https://github.com/yuhonas/free-exercise-db';

const INCLUDE = ['index.html', 'manifest.webmanifest', 'css', 'js', 'img', 'icons'];
function walk(p) {
  const abs = join(ROOT, p);
  if (statSync(abs).isDirectory()) return readdirSync(abs).sort().flatMap((f) => walk(join(p, f)));
  return [p.split(sep).join('/')];
}
const files = INCLUDE.flatMap(walk);

// versão = hash do conteúdo: muda só quando algo muda
const h = createHash('sha256');
for (const f of files) { h.update(f); h.update(readFileSync(join(ROOT, f))); }
const version = h.digest('hex').slice(0, 10);

const sw = `// GERADO por tools/build.mjs. Não edite à mão.
const VERSION = '${version}';
const CACHE = 'treino-' + VERSION;
const FILES = ${JSON.stringify(['./', ...files], null, 2)};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  // sem skipWaiting aqui: o app pede a troca só quando não há treino em andamento
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('treino-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
  if (e.data === 'version') e.source?.postMessage({ version: VERSION });
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // cache primeiro: funciona sem sinal na academia
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch(() =>
    req.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
`;
writeFileSync(join(ROOT, 'sw.js'), sw);

// CREDITS.md
const used = {};
for (const [id, m] of Object.entries(MOVES)) (used[m.img] ||= []).push({ id, name: m.name, note: m.imgNote });
const imgs = readdirSync(join(ROOT, 'img')).sort();
const lines = imgs.map((d) => {
  const who = (used[d] || []).map((u) => u.name).join(', ') || '(sem uso)';
  const notes = (used[d] || []).filter((u) => u.note).map((u) => ` Nota (${u.name}): ${u.note}`).join('');
  return `| ${d} | ${who} | [0.jpg](${UPSTREAM}/blob/${SHA}/exercises/${d}/0.jpg), [1.jpg](${UPSTREAM}/blob/${SHA}/exercises/${d}/1.jpg) | Unlicense (domínio público) |${notes ? notes : ''}`;
});
const missing = Object.keys(used).filter((d) => !imgs.includes(d));
if (missing.length) { console.error('Imagem usada sem pasta em img/:', missing.join(', ')); process.exit(1); }

const credits = `# Créditos

Gerado por \`tools/build.mjs\`. Não edite à mão.

## Imagens

Todas as fotos vêm de [yuhonas/free-exercise-db](${UPSTREAM}), fixadas no commit \`${SHA}\`.
O repositório é publicado sob a [Unlicense](${UPSTREAM}/blob/${SHA}/LICENSE) (domínio público).
Os dados de origem vêm de [wrkout/exercises.json](https://github.com/wrkout/exercises.json), também Unlicense.

| Pasta | Usada em | Arquivos | Licença |
|---|---|---|---|
${lines.join('\n')}

Imagens reaproveitadas ou aproximadas:
${Object.values(used).flat().filter((u) => u.note).map((u) => `- ${u.name}: ${u.note}`).join('\n')}

## Código

Código do app: sem dependências externas.
`;
writeFileSync(join(ROOT, 'CREDITS.md'), credits);
console.log(`sw.js: ${files.length} arquivos, versão ${version}. CREDITS.md: ${imgs.length} pastas de imagem.`);
