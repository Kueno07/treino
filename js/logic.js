// Lógica de personal: fase, próximo dia, prescrição, sugestão do coach, progressão dupla,
// aquecimento, deload. Funções puras, sem DOM nem localStorage. Testes em tests/logic.test.mjs.
import { MOVES, WORKOUTS, PHASES, PHASE2_FROM_DAY, PHASE2_MIN_SESSIONS, BIG_JUMP, BIG_JUMP_EXTRA_REPS, WARMUP_PCT, COACH_STALL_SESSIONS, DELOAD } from './program.js';

// O formato dos registros (sessions/entries) não mudou no 2.0: só o slot passou a ser o id do grupo.
export const SCHEMA_VERSION = 1;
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
export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return 'Arquivo vazio ou inválido.';
  if (obj.schemaVersion !== SCHEMA_VERSION) return `Versão do backup (${obj.schemaVersion}) diferente da do app (${SCHEMA_VERSION}).`;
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
