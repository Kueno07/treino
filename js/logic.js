// Lógica de personal: fase, próximo dia, prescrição, sugestão do coach, progressão dupla,
// aquecimento, deload. Funções puras, sem DOM nem localStorage. Testes em tests/logic.test.mjs.
import { MOVES, WORKOUTS, PHASES, PHASE2_FROM_DAY, PHASE2_MIN_SESSIONS, BIG_JUMP, BIG_JUMP_EXTRA_REPS, WARMUP_PCT, COACH_STALL_SESSIONS, DELOAD } from './program.js';

// O formato dos registros (sessions/entries) não mudou no 2.0: só o slot passou a ser o id do grupo.
// Esquema 2 (2.1): a loja ganhou `health`, com o que vem do app Saúde. Esquema 1 sobe sem perda (upgradeStore).
export const SCHEMA_VERSION = 2;
export const PROGRAM = 2;
export const LETTERS = Object.keys(WORKOUTS);
const DAY = 86400000;

// ---------- utilidades ----------
export function roundTo(x, step) {
  if (!step) return x;
  return Math.round(x / step) * step;
}
/** Arredonda para baixo (deload e aquecimento: na dúvida, mais leve). */
export function roundDown(x, step) {
  if (!step) return x;
  return Math.floor(x / step + 1e-9) * step;
}
const fix = (x) => Math.round(x * 100) / 100; // evita 22.500000001

export function finished(sessions) {
  return (sessions || []).filter((s) => s && s.finishedAt)
    .sort((a, b) => new Date(a.finishedAt) - new Date(b.finishedAt));
}

// ---------- fase e sequência ----------
export function firstDay(sessions) {
  const f = finished(sessions);
  return f.length ? new Date(f[0].startedAt || f[0].finishedAt) : null;
}

export function daysSinceStart(sessions, now) {
  const d = firstDay(sessions);
  if (!d) return 0;
  return Math.floor((startOfDay(now) - startOfDay(d)) / DAY);
}
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); }

export function weekNumber(sessions, now) {
  return Math.floor(daysSinceStart(sessions, now) / 7) + 1;
}

/** Fase 2 a partir do dia 28 (semana 5) e com 12 treinos feitos; antes disso, fase 1. */
export function phaseFor(sessions, now, override) {
  if (override === 1 || override === 2) return override;
  return daysSinceStart(sessions, now) >= PHASE2_FROM_DAY && finished(sessions).length >= PHASE2_MIN_SESSIONS ? 2 : 1;
}

/** A→B→C→D→A, contado só pelos treinos concluídos. Treino abandonado não troca a letra. */
export function nextWorkout(sessions) {
  const f = finished(sessions);
  if (!f.length) return LETTERS[0];
  const i = LETTERS.indexOf(f[f.length - 1].workout);
  return LETTERS[(i + 1) % LETTERS.length]; // letra desconhecida (-1) cai em A
}

export function groupOf(letter, groupId) {
  return WORKOUTS[letter]?.groups.find((g) => g.id === groupId) || null;
}

// ---------- prescrição ----------
/**
 * Prescrição pelo exercício (e pelo grupo, no caso do cardio).
 * Composto: 2/3 séries de 10–12, 90 s. Isolado: 2/3 de 12–15, 60 s.
 * sets: [fase 1, fase 2]. reps: [min, max] ou { 1: [..], 2: [..] }.
 */
export function rxFor(moveId, groupId) {
  const m = MOVES[moveId];
  if (m.kind === 'cardio') {
    return groupId === 'aquec'
      ? { sets: [1, 1], reps: [5, 8], unit: 'min', rest: 0 }
      : { sets: [1, 1], reps: { 1: [10, 10], 2: [15, 20] }, unit: 'min', rest: 0 };
  }
  if (m.kind === 'time') return { sets: [3, 3], reps: [20, 40], unit: 's', rest: 45 };
  if (m.kind === 'reps') return { sets: [3, 3], reps: [10, 10], unit: 'reps', rest: 45, perSide: true };
  if (m.main) return { sets: [2, 3], reps: [10, 12], unit: 'reps', rest: 90, main: true };
  return { sets: [2, 3], reps: [12, 15], unit: 'reps', rest: 60 };
}

export function setsFor(rx, phase, deload = false) {
  const base = rx.sets[phase - 1];
  if (!deload || base <= 1) return base;
  return Math.max(1, Math.ceil(base / 2));
}

export function repsFor(rx, phase) {
  const r = rx.reps;
  return Array.isArray(r) ? r : r[phase];
}

export function targetRir(phase, deload = false) {
  return deload ? DELOAD.rir : PHASES[phase].rir;
}

/** Alvo gravado junto com cada registro, para julgar depois pela regra da época. */
export function targetFor(rx, phase, deload) {
  const [lo, hi] = repsFor(rx, phase);
  return { sets: setsFor(rx, phase, deload), lo, hi, rir: targetRir(phase, deload), deload: !!deload };
}

// ---------- histórico ----------
/** Registros de um movimento (chave = id do movimento, não do grupo), mais recente primeiro. */
export function historyOf(sessions, moveId, { includeDeload = false } = {}) {
  const out = [];
  for (const s of finished(sessions)) {
    if (s.deload && !includeDeload) continue;
    for (const e of s.entries || []) {
      if (e.move === moveId && e.sets && e.sets.length) out.push({ ...e, date: s.finishedAt, sessionId: s.id });
    }
  }
  return out.reverse();
}

export function workSets(entry) {
  return (entry?.sets || []).filter((x) => x && Number.isFinite(x.reps) && x.reps > 0);
}

export function topLoad(entry) {
  const w = workSets(entry).filter((x) => Number.isFinite(x.load));
  return w.length ? Math.max(...w.map((x) => x.load)) : null;
}

function totalReps(entry, atLoad) {
  return workSets(entry).filter((x) => x.load === atLoad).reduce((a, x) => a + x.reps, 0);
}

/** Registro com alguma série feita (carga, segundos ou minutos). */
export function entryDone(e) {
  return !!(e && (e.sets || []).some((x) => x && (x.reps > 0 || x.secs > 0 || x.min > 0 || x.done)));
}

// ---------- sugestão do coach ----------
/**
 * Quais exercícios do cardápio o coach sugere hoje para um grupo.
 *  - Repete o que fez da última vez nesse dia (mesma letra): progressão precisa de repetição.
 *  - Sem histórico do grupo: os primeiros do cardápio (compostos primeiro).
 *  - Troca só o exercício com carga que ficou parado em COACH_STALL_SESSIONS treinos seguidos
 *    da mesma letra; quem está progredindo fica.
 * Devolve [{ move, why }] com why = 'repete' | 'novo' | 'troca'; 'troca' traz `instead`.
 */
export function coachPicks(sessions, letter, groupId) {
  const g = groupOf(letter, groupId);
  if (!g) return [];
  const same = finished(sessions).filter((s) => s.workout === letter && !s.deload);
  const movesIn = (s) => (s.entries || []).filter((e) => e.slot === groupId && entryDone(e)).map((e) => e.move);
  const lastWith = [...same].reverse().find((s) => movesIn(s).length);
  const prev = lastWith ? [...new Set(movesIn(lastWith))].filter((m) => g.pool.includes(m)) : [];

  const picks = [];
  const used = new Set(prev);
  for (const m of prev.slice(0, g.pick)) {
    if (stalledIn(same, groupId, m)) {
      const swap = g.pool.find((x) => !used.has(x));
      if (swap) { used.add(swap); picks.push({ move: swap, why: 'troca', instead: m }); continue; }
    }
    picks.push({ move: m, why: 'repete' });
  }
  for (const m of g.pool) {
    if (picks.length >= g.pick) break;
    if (!used.has(m)) { used.add(m); picks.push({ move: m, why: 'novo' }); }
  }
  return picks;
}

/** Parado: presente nos últimos N treinos da letra e sem melhora entre o primeiro e o último deles. */
function stalledIn(same, groupId, moveId) {
  if (MOVES[moveId]?.kind !== 'load') return false;
  const N = COACH_STALL_SESSIONS;
  const lastN = same.slice(-N);
  if (lastN.length < N) return false;
  const es = lastN.map((s) => (s.entries || []).find((e) => e.slot === groupId && e.move === moveId && entryDone(e)));
  if (es.some((e) => !e)) return false; // a escolha mudou no meio: não conta como parado
  return progressed(es[N - 1], es[0]) === false;
}

// ---------- progressão dupla ----------
/**
 * Sugestão para o próximo treino de um movimento com carga.
 * Regras:
 *  - Sem histórico: escolher carga em que sobrem ~RIR reps.
 *  - Todas as séries prescritas feitas, todas no topo da faixa e com RIR >= alvo: sobe incPct
 *    (2,5 a 5%), arredondado ao passo do equipamento, no mínimo 1 passo.
 *  - Bateu o topo mas faltou registrar RIR: mantém e pede o RIR.
 *  - Alguma série abaixo do piso: mantém. Se a anterior (mesma carga ou maior) também ficou abaixo
 *    do piso, reduz ~5% (mínimo 1 passo).
 *  - Faltou série: mantém e pede para completar.
 *  - Resto: mantém e busca +1 rep por série.
 */
export function suggestLoad(moveId, history, ctx) {
  const move = MOVES[moveId];
  const step = move.step || 1;
  const { lo, hi, rir, deload } = ctx; // alvo de hoje
  const last = history[0];

  if (!last || topLoad(last) == null) {
    return { action: 'start', load: null, lo, hi, rir,
      reason: `Primeira vez: escolha uma carga em que você faria ${hi} reps sobrando ~${rir}.` };
  }

  const load = topLoad(last);
  if (deload) {
    const d = Math.max(step, fix(roundDown(load * DELOAD.loadPct, step)));
    return { action: 'deload', load: d, lo, hi, rir, reason: `Semana leve: ~85% da carga (${load} → ${d} kg), sobrando ${rir} reps.` };
  }

  const t = last.target || { sets: workSets(last).length, lo, hi, rir };
  const ws = workSets(last).filter((x) => x.load === load);
  const allSetsDone = workSets(last).length >= t.sets;
  const allTop = ws.length >= t.sets && ws.every((x) => x.reps >= t.hi);
  const rirMissing = ws.some((x) => !Number.isFinite(x.rir));
  const rirOk = ws.every((x) => Number.isFinite(x.rir) && x.rir >= t.rir);
  const anyBelow = ws.some((x) => x.reps < t.lo);

  if (allTop && rirOk) {
    const inc = Math.max(step, roundTo(load * move.incPct, step));
    const next = fix(load + inc);
    // Degrau grande para a carga (5 kg em 20 kg = 25%): ganha reps antes de subir.
    const extraHi = t.hi + BIG_JUMP_EXTRA_REPS;
    if (inc / load > BIG_JUMP + 1e-9 && !ws.every((x) => x.reps >= extraHi)) {
      return { action: 'hold', load, lo, hi: hi + BIG_JUMP_EXTRA_REPS, rir,
        reason: `O próximo degrau (${next} kg) é ${Math.round((inc / load) * 100)}% a mais. Mantenha ${load} kg e faça ${extraHi} reps em todas antes de subir.` };
    }
    return { action: 'up', load: next, lo, hi, rir, reason: `Bateu ${t.hi} reps em todas as séries com RIR ${t.rir}+. Sobe para ${next} kg.` };
  }
  if (allTop && rirMissing) {
    return { action: 'hold', load, lo, hi, rir, reason: 'Bateu o topo, mas faltou o RIR. Mantenha a carga e registre o RIR hoje.' };
  }
  if (allTop) {
    return { action: 'hold', load, lo, hi, rir, reason: `Bateu o topo, mas mais perto da falha que o alvo (RIR ${t.rir}). Mantenha.` };
  }
  if (anyBelow) {
    const prev = history[1];
    const prevLoad = topLoad(prev);
    const prevBelow = prev && prevLoad != null && prevLoad >= load &&
      workSets(prev).filter((x) => x.load === prevLoad).some((x) => x.reps < (prev.target?.lo ?? lo));
    if (prevBelow) {
      const dec = Math.max(step, roundTo(load * 0.05, step));
      const next = Math.max(0, fix(load - dec));
      return { action: 'down', load: next, lo, hi, rir, reason: `Dois treinos abaixo de ${t.lo} reps. Baixa para ${next} kg.` };
    }
    return { action: 'hold', load, lo, hi, rir, reason: `Ficou abaixo de ${t.lo} reps. Mantenha ${load} kg e tente de novo.` };
  }
  if (!allSetsDone) {
    return { action: 'hold', load, lo, hi, rir, reason: 'Faltou série da última vez. Mantenha e complete todas.' };
  }
  return { action: 'hold', load, lo, hi, rir, reason: `Mantenha ${load} kg e busque +1 rep por série até ${hi}.` };
}

/** Prancha: segundos. Sobe 5 s por vez até o topo da faixa. */
export function suggestTime(history, ctx) {
  const { lo, hi } = ctx;
  const last = history[0];
  const secs = (last?.sets || []).map((x) => x?.secs).filter(Number.isFinite);
  if (!secs.length) return { action: 'start', secs: lo, lo, hi, reason: `Comece com ${lo} s por série.` };
  const min = Math.min(...secs);
  if (min >= hi) return { action: 'hold', secs: hi, lo, hi, reason: `Fez ${hi} s em todas. Mantenha ${hi} s; se ficou fácil, estenda um braço à frente.` };
  const next = Math.min(hi, Math.max(lo, min + 5));
  return { action: next > min ? 'up' : 'hold', secs: next, lo, hi, reason: `Da última vez a menor série foi ${min} s. Hoje: ${next} s.` };
}

/** Despacha pela categoria do movimento. */
export function suggestFor(moveId, sessions, ctx) {
  const move = MOVES[moveId];
  const hist = historyOf(sessions, moveId);
  if (move.kind === 'load') return suggestLoad(moveId, hist, ctx);
  if (move.kind === 'time') return suggestTime(hist, ctx);
  if (move.kind === 'cardio') return { action: 'fixed', lo: ctx.lo, hi: ctx.hi, reason: `${ctx.lo === ctx.hi ? ctx.lo : ctx.lo + '–' + ctx.hi} min em ritmo moderado.` };
  return { action: 'fixed', lo: ctx.lo, hi: ctx.hi, reason: 'Controle o movimento; qualidade antes de velocidade.' };
}

// ---------- aquecimento ----------
/**
 * Série de aquecimento a 50% no primeiro composto de cada grupo da sessão.
 * entries: registros da sessão em andamento. null se não se aplica.
 */
export function warmupFor(entries, groupId, moveId, plannedLoad) {
  const move = MOVES[moveId];
  if (!move || move.kind !== 'load' || !move.main) return null;
  const earlier = (entries || []).some((e) => e.slot === groupId && e.move !== moveId && MOVES[e.move]?.main && entryDone(e));
  if (earlier) return null;
  if (!Number.isFinite(plannedLoad) || plannedLoad <= 0) return { load: null, reps: 8, note: '1 série leve (~50% da carga de trabalho), 8 reps' };
  const load = Math.max(0, fix(roundDown(plannedLoad * WARMUP_PCT, move.step || 1)));
  return { load, reps: 8, note: `${load} kg × 8, sem contar` };
}

// ---------- deload ----------
/** true se o registro melhorou o anterior: carga maior, ou mesma carga com mais reps. null se não há base. */
export function progressed(entry, prev) {
  const a = topLoad(entry), b = topLoad(prev);
  if (a == null || b == null) return null;
  if (a > b) return true;
  if (a < b) return false;
  return totalReps(entry, a) > totalReps(prev, b);
}

/**
 * Uma sessão "progrediu" se pelo menos um composto com carga melhorou o registro anterior
 * do mesmo movimento. null se nenhum composto tinha base de comparação.
 */
export function sessionProgress(sessions, session) {
  const f = finished(sessions).filter((s) => !s.deload);
  const idx = f.findIndex((s) => s.id === session.id);
  const before = f.slice(0, idx);
  let any = null;
  for (const e of session.entries || []) {
    const m = MOVES[e.move];
    if (!m?.main || m.kind !== 'load') continue;
    const prevEntry = historyOf(before, e.move)[0];
    const p = progressed(e, prevEntry);
    if (p === true) return true;
    if (p === false) any = false;
  }
  return any;
}

/**
 * Deload sugerido: 6 semanas desde o início ou o último deload (forte em 8),
 * ou 2 sessões seguidas do mesmo dia sem progresso em nenhum composto.
 */
export function deloadStatus(sessions, now, lastDeloadAt) {
  const f = finished(sessions);
  if (!f.length) return { due: false };
  const since = lastDeloadAt ? new Date(lastDeloadAt) : firstDay(sessions);
  const weeks = Math.floor((startOfDay(now) - startOfDay(since)) / DAY / 7);
  const after = f.filter((s) => !s.deload && (!lastDeloadAt || new Date(s.finishedAt) > new Date(lastDeloadAt)));
  // Travado = as 2 últimas sessões do MESMO dia (A com A, C com C) sem progresso. Dias diferentes ruins
  // em seguida costumam ser um dia ruim, não cansaço acumulado.
  const stalledWk = LETTERS.find((wk) => {
    const lastN = after.filter((s) => s.workout === wk).slice(-DELOAD.stalledSessions);
    return lastN.length === DELOAD.stalledSessions && lastN.every((s) => sessionProgress(sessions, s) === false);
  });
  if (stalledWk) return { due: true, level: 'stall', weeks, reason: `${DELOAD.stalledSessions} treinos ${stalledWk} seguidos sem progresso nos compostos.` };
  if (weeks >= DELOAD.strongWeeks) return { due: true, level: 'strong', weeks, reason: `${weeks} semanas sem semana leve.` };
  if (weeks >= DELOAD.suggestWeeks) return { due: true, level: 'suggest', weeks, reason: `${weeks} semanas de treino. Uma semana leve ajuda a recuperar.` };
  return { due: false, weeks };
}

// ---------- dados salvos ----------
export function emptyHealth() {
  return { peso: {}, gordura: {}, fcRepouso: {}, sono: {}, porSessao: {}, importadoEm: null };
}

/**
 * Loja ou backup de qualquer esquema conhecido → esquema atual. null se o esquema é desconhecido
 * (backup de uma versão mais nova do app). O esquema 1 só ganha `health` vazio: os treinos ficam.
 */
export function upgradeStore(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.schemaVersion === SCHEMA_VERSION) return { ...obj, health: { ...emptyHealth(), ...obj.health } };
  if (obj.schemaVersion === 1) return { ...obj, schemaVersion: SCHEMA_VERSION, health: emptyHealth() };
  return null;
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return 'Arquivo vazio ou inválido.';
  if (obj.schemaVersion !== 1 && obj.schemaVersion !== SCHEMA_VERSION) return `Versão do backup (${obj.schemaVersion}) diferente da do app (${SCHEMA_VERSION}). Atualize o app.`;
  if (!Array.isArray(obj.sessions)) return 'Backup sem lista de treinos.';
  for (const s of obj.sessions) {
    if (!s.id || !LETTERS.includes(s.workout) || !Array.isArray(s.entries)) return `Treino inválido no backup: ${s.id || '?'}`;
  }
  return null;
}

/**
 * Leva dados da 1.x para o programa 2.0 sem perder histórico.
 * Os treinos concluídos ficam como estão (o histórico é por movimento).
 * Um treino em andamento da 1.x (sequência fixa) não cabe na tela nova: com séries feitas,
 * vira concluído; sem nada feito, é descartado. Devolve { store, note }.
 */
export function migrateStore(store, now = new Date()) {
  const s = { ...store, sessions: [...(store?.sessions || [])] };
  const c = s.current;
  if (!c || c.program === PROGRAM) return { store: s, note: null };
  const entries = (c.entries || []).filter(entryDone).map(({ slot, move, target, sets }) => ({ slot, move, target, sets }));
  s.current = null;
  if (!entries.length) return { store: s, note: 'Treino em andamento da versão antiga sem séries: descartado.' };
  s.sessions.push({ id: c.id, workout: c.workout, phase: c.phase, deload: !!c.deload, startedAt: c.startedAt,
    finishedAt: new Date(now).toISOString(), entries });
  return { store: s, note: 'Treino em andamento da versão antiga salvo como concluído.' };
}

// ---------- saúde (2.1): balança e Apple Watch pelo app Saúde ----------
// O atalho do iOS (ATALHO-SAUDE.md) copia um JSON { saude: 1, peso, gordura, fcRepouso, sono, fc, energia }.
// Cada lista traz { ini, fim?, v }: datas ISO 8601 e o valor como o Atalhos escreve ("82,4", "82,4 kg", "Core").
// Na loja ficam só médias por dia, minutos de sono por noite e FC/kcal por treino; as amostras de FC e
// energia são usadas na importação e descartadas.
export const SAUDE = {
  sonoMin: 360, // dormiu menos de 6 h: alerta
  fcRepDelta: 5, // FC de repouso 5 bpm acima da média: alerta
  baseDias: 14, // média da FC de repouso: até 14 dias antes do dia medido
  baseMin: 5, // com pelo menos 5 dias medidos
};
const pad2 = (n) => String(n).padStart(2, '0');
const round1 = (x) => Math.round(x * 10) / 10;
const mean = (vs) => vs.reduce((a, b) => a + b, 0) / vs.length;

/** Dia local "AAAA-MM-DD" (o dia do iPhone, não o UTC). */
export function dayKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
}
export function keyDate(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
}
function daysBack(now, i) {
  const d = new Date(now);
  d.setDate(d.getDate() - i);
  return dayKey(d);
}
/** 359 → "5h59". */
export function hm(min) {
  const m = Math.round(min);
  return `${Math.floor(m / 60)}h${pad2(m % 60)}`;
}

/** Data do atalho: ISO com hora, ou só a data (vale meia-noite local, não UTC). */
export function parseWhen(s) {
  if (typeof s !== 'string' && typeof s !== 'number') return null;
  const m = typeof s === 'string' && s.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Número do atalho: 82.4, "82,4", "82,4 kg", "1.234,5 kcal", "21,3%". */
export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  let t = v.replace(/\s/g, '').match(/-?[\d.,]*\d/)?.[0];
  if (!t) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); // pt-BR: vírgula decimal, ponto de milhar
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

function readSamples(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const a = parseWhen(x?.ini);
    const b = x?.fim != null && x.fim !== '' ? parseWhen(x.fim) : a;
    if (!a || !b || b < a) continue;
    out.push({ a: a.getTime(), b: b.getTime(), v: x.v, n: parseNum(x.v) });
  }
  return out;
}

/** Média por dia local, com 1 casa. */
function byDay(list, fixN = (n) => n) {
  const acc = {};
  for (const x of list) {
    if (x.n == null) continue;
    (acc[dayKey(x.a)] ||= []).push(fixN(x.n));
  }
  return Object.fromEntries(Object.entries(acc).map(([k, vs]) => [k, round1(mean(vs))]));
}

// Fases do sono que não são sono: acordado e "na cama". Em número (HealthKit): 0 = na cama, 2 = acordado.
const SONO_FORA = /awake|acordad|despert|in ?bed|na cama/i;
const SONO_DIA = 6 * 3600000; // o "dia do sono" vai das 18h de ontem às 18h de hoje

/**
 * Minutos dormidos por noite, na data em que acordou. Trechos sobrepostos (Watch e iPhone) contam uma
 * vez. A primeira noite do arquivo pode estar cortada pelo início da janela do atalho: fica de fora.
 */
function sleepNights(list) {
  const iv = list.filter((x) => x.b > x.a && !SONO_FORA.test(String(x.v ?? '')) && x.n !== 0 && x.n !== 2)
    .sort((p, q) => p.a - q.a);
  const merged = [];
  for (const x of iv) {
    const last = merged[merged.length - 1];
    if (last && x.a <= last.b) last.b = Math.max(last.b, x.b);
    else merged.push({ a: x.a, b: x.b });
  }
  const nights = {};
  for (const x of merged) {
    const k = dayKey(x.b + SONO_DIA);
    nights[k] = (nights[k] || 0) + (x.b - x.a) / 60000;
  }
  const first = Object.keys(nights).sort()[0];
  if (first) delete nights[first];
  return Object.fromEntries(Object.entries(nights).map(([k, v]) => [k, Math.round(v)]));
}

/**
 * Texto colado → objeto. Montando o atalho, o iPhone troca " por “ ” (Pontuação Inteligente) e o JSON
 * quebraria: as aspas curvas viram retas antes de ler. null se não é JSON.
 */
export function readHealthText(text) {
  const t = String(text ?? '').replace(/[“”„‟″]/g, '"').trim();
  try { return JSON.parse(t); } catch { return null; }
}

/**
 * Lê o JSON do atalho. Devolve { erro } ou
 * { peso, gordura, fcRepouso, sono } (por dia) e { fc, energia } (amostras { a, b, n }).
 */
export function parseHealth(obj) {
  if (!obj || typeof obj !== 'object' || Number(obj.saude) !== 1) return { erro: 'Isso não é o texto do atalho do Saúde.' };
  const got = {
    peso: byDay(readSamples(obj.peso)),
    gordura: byDay(readSamples(obj.gordura), (n) => (n <= 1 ? n * 100 : n)), // 0,213 ou 21,3%
    fcRepouso: byDay(readSamples(obj.fcRepouso)),
    sono: sleepNights(readSamples(obj.sono)),
    fc: readSamples(obj.fc).filter((x) => x.n != null),
    energia: readSamples(obj.energia).filter((x) => x.n != null),
  };
  const days = ['peso', 'gordura', 'fcRepouso', 'sono'].reduce((a, k) => a + Object.keys(got[k]).length, 0);
  if (!days && !got.fc.length && !got.energia.length) {
    return { erro: 'O atalho não trouxe nenhum dado. Confira se o Atalhos tem permissão para ler o Saúde.' };
  }
  return got;
}

/**
 * FC média e kcal ativas durante um treino, pelo horário de início e fim da sessão.
 * Amostra com início e fim (agrupada por hora) conta pela parte que cai dentro do treino;
 * amostra pontual conta se cai dentro. null se nada cai dentro.
 */
export function sessionHealth(session, fc, energia) {
  const a = new Date(session.startedAt).getTime(), b = new Date(session.finishedAt).getTime();
  if (!(b > a)) return null;
  const inside = (x) => (x.a >= a && x.a <= b ? 1 : 0);
  const overlapMs = (x) => Math.max(0, Math.min(x.b, b) - Math.max(x.a, a));
  let w = 0, sum = 0;
  for (const x of fc || []) {
    const wt = x.b === x.a ? inside(x) : overlapMs(x) / 60000; // pontual pesa como 1 minuto
    if (wt > 0) { w += wt; sum += wt * x.n; }
  }
  let kcal = 0, anyE = false;
  for (const x of energia || []) {
    const f = x.b === x.a ? inside(x) : overlapMs(x) / (x.b - x.a);
    if (f > 0) { kcal += f * x.n; anyE = true; }
  }
  if (!w && !anyE) return null;
  return { fcMedia: w ? Math.round(sum / w) : null, kcal: anyE ? Math.round(kcal) : null };
}

/** Junta uma importação à loja: dias novos substituem os mesmos dias, os antigos ficam. */
export function mergeHealth(old, got, sessions, now = new Date()) {
  const h = { ...emptyHealth(), ...old };
  const health = { ...h, importadoEm: new Date(now).toISOString(), porSessao: { ...h.porSessao } };
  for (const k of ['peso', 'gordura', 'fcRepouso', 'sono']) health[k] = { ...h[k], ...got[k] };
  let matched = 0;
  for (const s of finished(sessions)) {
    const m = sessionHealth(s, got.fc, got.energia);
    if (m) { health.porSessao[s.id] = m; matched++; }
  }
  return { health, matched };
}

/** Média da FC de repouso nos 14 dias medidos antes de hoje, sem o dia avaliado. null com menos de 5. */
function restingBaseline(map, now, skipKey) {
  const vs = [];
  for (let i = 1; i <= SAUDE.baseDias + 1; i++) {
    const k = daysBack(now, i);
    if (k !== skipKey && Number.isFinite(map[k]) && vs.length < SAUDE.baseDias) vs.push(map[k]);
  }
  return vs.length >= SAUDE.baseMin ? round1(mean(vs)) : null;
}

/**
 * Prontidão de hoje: sono da última noite e FC de repouso de hoje (ou de ontem) contra a média.
 * Só avisa; a carga sugerida não muda. null sem dado de hoje (importação antiga).
 */
export function readiness(health, now = new Date()) {
  const h = { ...emptyHealth(), ...health };
  const sono = Number.isFinite(h.sono[dayKey(now)]) ? h.sono[dayKey(now)] : null;
  const fcKey = [0, 1].map((i) => daysBack(now, i)).find((k) => Number.isFinite(h.fcRepouso[k]));
  const fc = fcKey ? h.fcRepouso[fcKey] : null;
  if (sono == null && fc == null) return null;
  const base = fc != null ? restingBaseline(h.fcRepouso, now, fcKey) : null;
  const alerts = [];
  if (sono != null && sono < SAUDE.sonoMin) alerts.push(`dormiu ${hm(sono)}`);
  if (fc != null && base != null && fc - base >= SAUDE.fcRepDelta) {
    alerts.push(`FC de repouso ${Math.round(fc)}, ${Math.round(fc - base)} acima da sua média (${Math.round(base)})`);
  }
  const facts = [sono != null ? `Dormiu ${hm(sono)}` : null, fc != null ? `FC de repouso ${Math.round(fc)}` : null].filter(Boolean);
  return {
    sono, fc, base, ok: !alerts.length,
    text: alerts.length
      ? `Hoje: ${alerts.join(' e ')}. Faça o treino com a carga da última vez; não é dia de buscar recorde.`
      : `${facts.join(', ')}. Siga a sugestão do coach.`,
  };
}

// ---------- cruzamentos ----------
/** Título do grupo pelo id do slot. Registros da 1.x (A2, B7) caem em "Outros". */
export function groupTitle(slot) {
  for (const w of Object.values(WORKOUTS)) {
    const g = w.groups.find((x) => x.id === slot);
    if (g) return g.title;
  }
  return 'Outros';
}

/** Volume (carga × reps) por grupo numa sessão. Só exercícios com carga. */
export function sessionVolume(session) {
  const vol = {};
  for (const e of session.entries || []) {
    if (MOVES[e.move]?.kind !== 'load') continue;
    const v = workSets(e).filter((x) => Number.isFinite(x.load)).reduce((a, x) => a + x.load * x.reps, 0);
    if (v > 0) { const g = groupTitle(e.slot); vol[g] = (vol[g] || 0) + v; }
  }
  return vol;
}

function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); // segunda-feira
  return x;
}

/**
 * Resumo por semana (segunda a domingo), mais recente primeiro: treinos, volume total e por grupo,
 * volume por kg de corpo, médias de peso, gordura, FC de repouso e sono, FC média e kcal dos treinos.
 */
export function weeklySummary(sessions, health, now = new Date(), weeks = 6) {
  const h = { ...emptyHealth(), ...health };
  const f = finished(sessions);
  const out = [];
  const w0 = weekStart(now);
  for (let i = 0; i < weeks; i++) {
    const a = new Date(w0); a.setDate(a.getDate() - 7 * i);
    const b = new Date(a); b.setDate(b.getDate() + 7);
    const ss = f.filter((s) => { const t = new Date(s.finishedAt); return t >= a && t < b; });
    const days = Array.from({ length: 7 }, (_, j) => { const d = new Date(a); d.setDate(d.getDate() + j); return dayKey(d); });
    const avgOf = (map) => { const vs = days.map((k) => map[k]).filter(Number.isFinite); return vs.length ? round1(mean(vs)) : null; };
    const porGrupo = {};
    for (const s of ss) for (const [g, v] of Object.entries(sessionVolume(s))) porGrupo[g] = (porGrupo[g] || 0) + v;
    const volume = Math.round(Object.values(porGrupo).reduce((x, y) => x + y, 0));
    const ms = ss.map((s) => h.porSessao[s.id]).filter(Boolean);
    const fcs = ms.map((m) => m.fcMedia).filter(Number.isFinite);
    const kcals = ms.map((m) => m.kcal).filter(Number.isFinite);
    const peso = avgOf(h.peso);
    out.push({
      inicio: dayKey(a), treinos: ss.length, volume, porGrupo,
      volumePorKg: peso && volume ? Math.round(volume / peso) : null,
      peso, gordura: avgOf(h.gordura), fcRepouso: avgOf(h.fcRepouso), sono: avgOf(h.sono),
      fcTreino: fcs.length ? Math.round(mean(fcs)) : null, kcal: kcals.length ? kcals.reduce((x, y) => x + y, 0) : null,
    });
  }
  return out;
}

/** Peso por dia nos últimos `days` dias, com a média dos 7 dias até ele. */
export function weightSeries(health, now = new Date(), days = 90) {
  const h = { ...emptyHealth(), ...health };
  const from = keyDate(daysBack(now, days - 1)).getTime(), to = keyDate(dayKey(now)).getTime();
  const pts = Object.entries(h.peso)
    .filter(([k, v]) => Number.isFinite(v) && keyDate(k).getTime() >= from && keyDate(k).getTime() <= to)
    .sort(([x], [y]) => (x < y ? -1 : 1));
  return pts.map(([k, v]) => {
    const d = keyDate(k).getTime();
    const win = pts.filter(([k2]) => { const d2 = keyDate(k2).getTime(); return d2 <= d && Math.round((d - d2) / DAY) < 7; });
    return { dia: k, v, media7: round1(mean(win.map(([, x]) => x))) };
  });
}

/**
 * Treinos com e sem progresso nos compostos, com o sono da noite anterior e a FC de repouso do dia.
 * Só entram treinos com sono registrado.
 */
export function recoveryVsProgress(sessions, health) {
  const h = { ...emptyHealth(), ...health };
  const acc = { sim: [], nao: [] };
  for (const s of finished(sessions)) {
    if (s.deload) continue;
    const k = dayKey(s.startedAt);
    if (!Number.isFinite(h.sono[k])) continue;
    const p = sessionProgress(sessions, s);
    if (p === null) continue;
    acc[p ? 'sim' : 'nao'].push({ sono: h.sono[k], fc: h.fcRepouso[k] });
  }
  const res = (xs) => {
    const fcs = xs.map((x) => x.fc).filter(Number.isFinite);
    return { n: xs.length, sono: xs.length ? Math.round(mean(xs.map((x) => x.sono))) : null, fcRepouso: fcs.length ? round1(mean(fcs)) : null };
  };
  return { sim: res(acc.sim), nao: res(acc.nao) };
}
