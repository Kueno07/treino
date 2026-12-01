// Gera a ficha do treino em HTML (dist-ficha/ficha.html) a partir de js/program.js, para virar PDF.
// Rode:  node tools/ficha.mjs
// PDF:   msedge --headless --print-to-pdf=dist-ficha/modo-treino-ficha.pdf dist-ficha/ficha.html
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOVES, WORKOUTS, PHASES, DELOAD, WARMUP_PCT, COACH_STALL_SESSIONS, PHASE2_MIN_SESSIONS } from '../js/program.js';
import { rxFor } from '../js/logic.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'dist-ficha');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const range = (r) => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);

function dose(moveId, groupId) {
  const rx = rxFor(moveId, groupId);
  const unit = rx.unit === 'reps' ? '' : ` ${rx.unit}`;
  const side = rx.perSide ? '/lado' : '';
  if (!Array.isArray(rx.reps)) return `${range(rx.reps[1])}${unit} (F1) · ${range(rx.reps[2])}${unit} (F2)`;
  if (rx.unit === 'min') return `${range(rx.reps)} min`;
  const sets = rx.sets[0] === rx.sets[1] ? `${rx.sets[0]}` : `${rx.sets[0]}/${rx.sets[1]}`;
  return `${sets} × ${range(rx.reps)}${unit}${side}`;
}

function day(letter) {
  const W = WORKOUTS[letter];
  const groups = W.groups.map((g) => {
    const rows = g.pool.map((m) => `<tr${MOVES[m].main ? ' class="main"' : ''}><td><b>${esc(MOVES[m].name)}</b>${MOVES[m].main ? ' <span class="tag">composto</span>' : ''}</td>
      <td class="d">${esc(dose(m, g.id))}</td><td class="r">${rxFor(m, g.id).rest ? rxFor(m, g.id).rest + ' s' : '–'}</td></tr>`).join('');
    return `<h3>${esc(g.title)} <span class="pick">faz ${g.pick} de ${g.pool.length}</span></h3>
      <p class="alt">${esc(g.note)}</p><table><tbody>${rows}</tbody></table>`;
  }).join('');
  return `<section class="pb"><h2>Treino ${letter} · ${esc(W.name)}</h2><p class="sub">${esc(W.focus)}</p>${groups}</section>`;
}

const page = `<!doctype html><meta charset="utf-8"><title>Modo treino: ficha</title>
<style>
@page { size: A5; margin: 9mm; }
body { font: 9.5pt/1.3 system-ui, "Segoe UI", sans-serif; color: #1b1f22; margin: 0; }
h1 { font-size: 17pt; margin: 0 0 2mm; } h2 { font-size: 13pt; margin: 0 0 1mm; } h3 { font-size: 10.5pt; margin: 3mm 0 .5mm; }
.sub { color: #5b6670; margin: 0 0 2mm; } .pick { font-weight: 400; color: #1f5f47; font-size: 8.5pt; }
table { width: 100%; border-collapse: collapse; } td { text-align: left; vertical-align: top; padding: .8mm 1mm; border-bottom: .3pt solid #c9d0d5; }
td.d { white-space: nowrap; width: 24mm; } td.r { white-space: nowrap; color: #5b6670; width: 9mm; }
.alt { font-size: 8.5pt; color: #5b6670; margin: 0 0 .5mm; } .tag { font-size: 7pt; background: #e3efe9; color: #1f5f47; padding: .2mm 1.2mm; border-radius: 2mm; }
.phases { display: grid; grid-template-columns: 1fr 1fr; gap: 3mm; } .ph { border: .3pt solid #c9d0d5; border-radius: 2mm; padding: 2.5mm; }
.week { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2mm; margin: 2mm 0; } .week div { border: .3pt solid #c9d0d5; border-radius: 2mm; padding: 2mm; }
ul { margin: 1mm 0; padding-left: 5mm; } li { margin: .8mm 0; }
.pb { break-before: page; } tr, h3 { break-inside: avoid; } h3 { break-after: avoid; } .chg li b { color: #1f5f47; }
</style>
<h1>Modo treino</h1>
<p class="sub">Ficha do personal · versão ${pkg.version} · ABCD por grupo muscular, 4 dias por semana</p>
<div class="week">${Object.keys(WORKOUTS).map((l) => `<div><b>${l}</b><br>${esc(WORKOUTS[l].name)}</div>`).join('')}</div>
<p class="alt">Rodízio A → B → C → D. Faltou um dia: faz o que vem na fila, sem pular letra.</p>
<div class="phases">
${[1, 2].map((p) => `<div class="ph"><b>${PHASES[p].label}</b>: ${esc(PHASES[p].weeks)}<br>${PHASES[p].perWeek}x por semana · RIR ${PHASES[p].rir} · cardio ${PHASES[p].cardioMin} · ${PHASES[p].duration}</div>`).join('')}
</div>
<h2 style="margin-top:4mm">Como usar</h2>
<ul>
<li><b>Você escolhe a ordem.</b> Cada dia tem grupos, e cada grupo tem um cardápio. Faça o número pedido ("faz 3 de 5") na ordem que a academia deixar.</li>
<li><b>Aquecimento primeiro, cardio no fim.</b> Comece cada grupo grande por um composto.</li>
<li><b>Repita os mesmos exercícios</b> no mesmo dia da semana seguinte. A carga só sobe se o exercício se repete. O app sugere repetir.</li>
<li><b>Troca.</b> Um exercício com carga parado em ${COACH_STALL_SESSIONS} treinos seguidos da mesma letra: troque por outro do cardápio.</li>
<li><b>Séries.</b> Composto: 2 (F1) ou 3 (F2) × 10–12, 90 s. Isolado: 2/3 × 12–15, 60 s. F1 = fase 1, F2 = fase 2.</li>
</ul>
<h2>Regras de carga</h2>
<ul>
<li><b>Progressão dupla.</b> Comece numa carga em que sobrem as reps do RIR. Suba as reps até o topo da faixa em todas as séries. Bateu o topo com o RIR certo: a carga sobe 2,5 a 5%.</li>
<li><b>Degrau grande.</b> Se o próximo degrau do aparelho passar de 10% da carga, faça 2 reps acima do topo em todas as séries antes de subir.</li>
<li><b>Ficou abaixo do piso</b> da faixa: repita a carga. Dois treinos seguidos abaixo: baixe uns 5%.</li>
<li><b>Aquecimento.</b> No primeiro composto de cada grupo, 1 série de 8 reps com ~${Math.round(WARMUP_PCT * 100)}% da carga, sem contar.</li>
<li><b>Fase 2</b> a partir da semana 5, com ${PHASE2_MIN_SESSIONS} treinos feitos.</li>
<li><b>Semana leve</b> a cada ${DELOAD.suggestWeeks} a ${DELOAD.strongWeeks} semanas, ou quando dois treinos da mesma letra seguidos não melhorarem em nenhum composto. Nela: metade das séries, ~${Math.round(DELOAD.loadPct * 100)}% da carga, RIR ${DELOAD.rir}.</li>
<li>RIR = reps que ainda sobrariam ao fim da série.</li>
</ul>
<h2>O que mudou na 2.0</h2>
<ul class="chg">
<li><b>De A/B corpo inteiro para ABCD por grupo:</b> mais volume por músculo, 4 dias por semana.</li>
<li><b>Ombro saiu do A e foi para o D:</b> peito e tríceps já cansam o ombro da frente; no D ele chega descansado.</li>
<li><b>Posterior de ombro no C</b> e posterior de coxa em B e D: equilibram a postura e o joelho.</li>
<li><b>Fase 2</b> pede ${PHASE2_MIN_SESSIONS} treinos feitos, já que agora são 4 por semana.</li>
</ul>
${Object.keys(WORKOUTS).map(day).join('\n')}
`;
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'ficha.html'), page);
console.log('dist-ficha/ficha.html');
