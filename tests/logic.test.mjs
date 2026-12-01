// node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import { WORKOUTS, MOVES } from '../js/program.js';

const T = (lo, hi, rir, sets) => ({ sets, lo, hi, rir });
let n = 0;
function session(workout, day, entries, extra = {}) {
  const d = new Date(2026, 0, 5 + day, 19, 0);
  return { id: 's' + (++n), workout, phase: 1, startedAt: d.toISOString(),
    finishedAt: new Date(d.getTime() + 45 * 60000).toISOString(), entries, ...extra };
}
const entry = (slot, move, sets, target) => ({ slot, move, sets, target });
const s = (load, reps, rir) => ({ load, reps, rir });
const ctxF1 = { lo: 10, hi: 12, rir: 3 };

// ---------- sequência e fase ----------
test('primeiro treino é A; depois roda A→B→C→D→A pelo último concluído', () => {
  assert.equal(L.nextWorkout([]), 'A');
  const ss = [];
  for (const [i, want] of ['B', 'C', 'D', 'A', 'B'].entries()) {
    ss.push(session(L.nextWorkout(ss), i * 2, []));
    assert.equal(L.nextWorkout(ss), want);
  }
});

test('ele escolheu outro dia: a rotação segue do que fez', () => {
  const ss = [session('A', 0, []), session('C', 2, [])];
  assert.equal(L.nextWorkout(ss), 'D');
});

test('treino abandonado (sem finishedAt) não troca a letra', () => {
  const a = session('A', 0, []);
  const abandoned = { ...session('B', 2, []), finishedAt: null };
  assert.equal(L.nextWorkout([a, abandoned]), 'B');
});

test('fase 2: dia 28 e 12 treinos feitos, os dois (programa 2.0)', () => {
  const day = (k) => new Date(2026, 0, 5 + k, 12);
  const twelve = Array.from({ length: 12 }, (_, i) => session('ABCD'[i % 4], i * 2, []));
  assert.equal(L.phaseFor(twelve, day(27)), 1);
  assert.equal(L.phaseFor(twelve, day(28)), 2);
  assert.equal(L.phaseFor(twelve.slice(0, 11), day(40)), 1); // 11 treinos: ainda fase 1
  const first = [session('A', 0, [])];
  assert.equal(L.weekNumber(first, day(27)), 4);
  assert.equal(L.weekNumber(first, day(28)), 5);
});

test('fase manual vence a data', () => {
  const first = [session('A', 0, [])];
  assert.equal(L.phaseFor(first, new Date(2026, 0, 6), 2), 2);
  assert.equal(L.phaseFor(first, new Date(2026, 5, 6), 1), 1);
  assert.equal(L.phaseFor([], new Date()), 1);
});

// ---------- prescrição ----------
test('composto: 2/3 séries de 10–12, 90 s; isolado: 2/3 de 12–15, 60 s', () => {
  const sup = L.rxFor('supino_maquina', 'peito');
  assert.deepEqual([L.setsFor(sup, 1), L.setsFor(sup, 2)], [2, 3]);
  assert.deepEqual(L.repsFor(sup, 1), [10, 12]);
  assert.equal(sup.rest, 90);
  const cross = L.rxFor('crossover', 'peito');
  assert.deepEqual(L.repsFor(cross, 2), [12, 15]);
  assert.equal(cross.rest, 60);
});

test('deload corta as séries pela metade, nunca abaixo de 1', () => {
  const sup = L.rxFor('supino_maquina', 'peito');
  assert.equal(L.setsFor(sup, 2, true), 2);
  assert.equal(L.setsFor(sup, 1, true), 1);
  assert.equal(L.setsFor(L.rxFor('prancha', 'abdomen'), 2), 3);
});

test('cardio: aquecimento 5–8 min; final 10 min na fase 1 e 15–20 na fase 2', () => {
  assert.deepEqual(L.repsFor(L.rxFor('bike_aquec', 'aquec'), 1), [5, 8]);
  const fim = L.rxFor('bike_cardio', 'cardio');
  assert.deepEqual(L.repsFor(fim, 1), [10, 10]);
  assert.deepEqual(L.repsFor(fim, 2), [15, 20]);
  assert.equal(L.targetRir(1), 3);
  assert.equal(L.targetRir(2), 2);
});

test('abdômen: prancha em segundos, dead bug por lado', () => {
  assert.equal(L.rxFor('prancha', 'abdomen').unit, 's');
  assert.ok(L.rxFor('dead_bug', 'abdomen').perSide);
});

// ---------- coach: o que fazer hoje ----------
const peito = (day, moves, load = 40, reps = 11) =>
  session('A', day, moves.map((m) => entry('peito', m, [s(load, reps, 3), s(load, reps, 3)], T(10, 12, 3, 2))));

test('coach sem histórico: os primeiros do cardápio, quantos o grupo pede', () => {
  const p = L.coachPicks([], 'A', 'peito');
  assert.deepEqual(p.map((x) => x.move), WORKOUTS.A.groups.find((g) => g.id === 'peito').pool.slice(0, 3));
  assert.ok(p.every((x) => x.why === 'novo'));
  assert.equal(L.coachPicks([], 'A', 'triceps').length, 2);
});

test('coach repete o que ele fez da última vez nesse dia', () => {
  const ss = [peito(0, ['supino_inclinado', 'crossover', 'supino_halteres'])];
  const p = L.coachPicks(ss, 'A', 'peito');
  assert.deepEqual(p.map((x) => x.move), ['supino_inclinado', 'crossover', 'supino_halteres']);
  assert.ok(p.every((x) => x.why === 'repete'));
});

test('coach completa com o cardápio quando ele fez menos que o pedido', () => {
  const ss = [peito(0, ['crossover'])];
  const p = L.coachPicks(ss, 'A', 'peito');
  assert.equal(p.length, 3);
  assert.equal(p[0].move, 'crossover');
  assert.ok(!p.slice(1).some((x) => x.move === 'crossover'));
});

test('coach troca o exercício parado em 4 treinos seguidos da letra', () => {
  const ss = [0, 7, 14, 21].map((d) => peito(d, ['supino_maquina', 'crossover', 'supino_halteres']));
  const p = L.coachPicks(ss, 'A', 'peito');
  const swap = p.find((x) => x.why === 'troca');
  assert.ok(swap, 'deveria sugerir troca');
  assert.ok(['supino_inclinado', 'crucifixo_maquina'].includes(swap.move));
  assert.equal(p.length, 3);
  assert.equal(new Set(p.map((x) => x.move)).size, 3);
});

test('coach não troca com 3 treinos parados nem quando progrediu', () => {
  const three = [0, 7, 14].map((d) => peito(d, ['supino_maquina']));
  assert.ok(!L.coachPicks(three, 'A', 'peito').some((x) => x.why === 'troca'));
  const up = [peito(0, ['supino_maquina'], 40, 10), peito(7, ['supino_maquina'], 40, 10), peito(14, ['supino_maquina'], 40, 11), peito(21, ['supino_maquina'], 40, 12)];
  assert.ok(!L.coachPicks(up, 'A', 'peito').some((x) => x.why === 'troca'));
});

test('coach: escolha mudou no meio dos 4 treinos, não é parado', () => {
  const ss = [peito(0, ['crossover']), peito(7, ['supino_maquina']), peito(14, ['supino_maquina']), peito(21, ['supino_maquina'])];
  assert.ok(!L.coachPicks(ss, 'A', 'peito').some((x) => x.why === 'troca'));
});

test('coach olha só a letra do dia: peito no A não muda a sugestão do C', () => {
  const ss = [peito(0, ['crossover'])];
  assert.ok(L.coachPicks(ss, 'C', 'costas').every((x) => x.why === 'novo'));
  assert.deepEqual(L.coachPicks(ss, 'A', 'nada'), []);
});

// ---------- progressão dupla ----------
test('sem histórico: pede para escolher carga', () => {
  const r = L.suggestFor('leg_press_45', [], ctxF1);
  assert.equal(r.action, 'start');
  assert.equal(r.load, null);
});

test('topo da faixa em todas as séries com RIR alvo: sobe e arredonda ao passo', () => {
  const ss = [session('A', 0, [entry('A2', 'leg_press_45', [s(100, 12, 3), s(100, 12, 3)], T(10, 12, 3, 2))])];
  const r = L.suggestFor('leg_press_45', ss, ctxF1);
  assert.equal(r.action, 'up');
  assert.equal(r.load, 110); // 5% de 100 = 5, passo 10 -> mínimo 1 passo
});

test('degrau maior que 10% (20 -> 25 kg): pede 2 reps acima do topo antes de subir', () => {
  // falha sem o conserto: sim (antes subia direto 25%)
  const ss = [session('A', 0, [entry('A3', 'supino_maquina', [s(20, 12, 3), s(20, 12, 4)], T(10, 12, 3, 2))])];
  const r = L.suggestFor('supino_maquina', ss, ctxF1);
  assert.equal(r.action, 'hold');
  assert.equal(r.load, 20);
  assert.equal(r.hi, 14);
  const ok = [session('A', 0, [entry('A3', 'supino_maquina', [s(20, 14, 3), s(20, 14, 3)], T(10, 12, 3, 2))])];
  const r2 = L.suggestFor('supino_maquina', ok, ctxF1);
  assert.equal(r2.action, 'up');
  assert.equal(r2.load, 25); // no mínimo 1 passo, nunca zero
});

test('degrau maior que 10%: halter de 4 kg na elevação lateral também espera', () => {
  const ss = [session('A', 0, [entry('A6', 'elevacao_lateral', [s(4, 15, 3), s(4, 15, 3)], T(12, 15, 3, 2))])];
  assert.equal(L.suggestFor('elevacao_lateral', ss, { lo: 12, hi: 15, rir: 3 }).action, 'hold');
});

test('halter de 2 kg em 2 kg, carga alta: 5% de 30 = 1,5 -> passo de 2', () => {
  const ss = [session('B', 0, [entry('B6', 'stiff_halteres', [s(30, 12, 3), s(30, 12, 3)], T(10, 12, 3, 2))])];
  assert.equal(L.suggestFor('stiff_halteres', ss, ctxF1).load, 32);
});

test('bateu o topo mas RIR abaixo do alvo: mantém', () => {
  const ss = [session('A', 0, [entry('A2', 'leg_press_45', [s(100, 12, 1), s(100, 12, 2)], T(10, 12, 3, 2))])];
  const r = L.suggestFor('leg_press_45', ss, ctxF1);
  assert.equal(r.action, 'hold');
  assert.equal(r.load, 100);
});

test('bateu o topo sem RIR registrado: mantém e pede o RIR', () => {
  const ss = [session('A', 0, [entry('A2', 'leg_press_45', [s(100, 12, null), s(100, 12, 3)], T(10, 12, 3, 2))])];
  const r = L.suggestFor('leg_press_45', ss, ctxF1);
  assert.equal(r.action, 'hold');
  assert.match(r.reason, /RIR/);
});

test('uma série no topo e outra no meio: mantém e busca +1 rep', () => {
  const ss = [session('A', 0, [entry('A2', 'leg_press_45', [s(100, 12, 3), s(100, 11, 3)], T(10, 12, 3, 2))])];
  const r = L.suggestFor('leg_press_45', ss, ctxF1);
  assert.equal(r.action, 'hold');
  assert.equal(r.load, 100);
});

test('faltou série (fez 1 de 2): não sobe mesmo no topo', () => {
  const ss = [session('A', 0, [entry('A2', 'leg_press_45', [s(100, 12, 3)], T(10, 12, 3, 2))])];
  assert.equal(L.suggestFor('leg_press_45', ss, ctxF1).action, 'hold');
});

test('abaixo do piso uma vez: mantém; duas seguidas: reduz no mínimo 1 passo', () => {
  const e1 = session('A', 0, [entry('A3', 'supino_maquina', [s(40, 9, 1), s(40, 8, 0)], T(10, 12, 3, 2))]);
  assert.equal(L.suggestFor('supino_maquina', [e1], ctxF1).action, 'hold');
  const e2 = session('A', 4, [entry('A3', 'supino_maquina', [s(40, 9, 1), s(40, 7, 0)], T(10, 12, 3, 2))]);
  const r = L.suggestFor('supino_maquina', [e1, e2], ctxF1);
  assert.equal(r.action, 'down');
  assert.equal(r.load, 35);
});

test('histórico é por movimento: um exercício não contamina o outro do grupo', () => {
  const ss = [
    session('B', 0, [entry('quadriceps', 'agachamento_smith', [s(50, 12, 3), s(50, 12, 3)], T(10, 12, 3, 2))]),
    session('B', 4, [entry('quadriceps', 'goblet', [s(16, 10, 3), s(16, 9, 2)], T(10, 12, 3, 2))]),
  ];
  assert.equal(L.suggestFor('agachamento_smith', ss, ctxF1).load, 55);
  assert.equal(L.suggestFor('goblet', ss, ctxF1).load, 16);
});

test('treino de deload não vira base de progressão', () => {
  const ss = [
    session('A', 0, [entry('A2', 'leg_press_45', [s(100, 11, 3), s(100, 11, 3)], T(10, 12, 3, 2))]),
    session('A', 4, [entry('A2', 'leg_press_45', [s(80, 12, 5)], T(10, 12, 4, 1))], { deload: true }),
  ];
  const r = L.suggestFor('leg_press_45', ss, ctxF1);
  assert.equal(r.load, 100);
  assert.equal(r.action, 'hold');
});

test('em deload: ~85% arredondado ao passo', () => {
  const ss = [session('A', 0, [entry('A2', 'leg_press_45', [s(100, 12, 3)], T(10, 12, 3, 2))])];
  const r = L.suggestFor('leg_press_45', ss, { ...ctxF1, rir: 4, deload: true });
  assert.equal(r.action, 'deload');
  assert.equal(r.load, 80); // 85 -> para baixo -> 80 (deload erra para o leve)
});

test('decimais: polia com passo 2,5 não gera 22.500000001', () => {
  const ss = [session('A', 0, [entry('A6', 'elevacao_lateral_polia', [s(30, 15, 3), s(30, 15, 3)], T(12, 15, 3, 2))])];
  assert.equal(L.suggestFor('elevacao_lateral_polia', ss, { lo: 12, hi: 15, rir: 3 }).load, 32.5);
});

// ---------- sem carga ----------
test('prancha: sobe 5 s até 40 s e nunca dá NaN', () => {
  const ctx = { lo: 20, hi: 40 };
  assert.equal(L.suggestFor('prancha', [], ctx).secs, 20);
  const ss = [session('A', 0, [entry('A7', 'prancha', [{ secs: 30 }, { secs: 25 }, { secs: 30 }])])];
  assert.equal(L.suggestFor('prancha', ss, ctx).secs, 30);
  const top = [session('A', 0, [entry('A7', 'prancha', [{ secs: 40 }, { secs: 45 }, { secs: 40 }])])];
  assert.equal(L.suggestFor('prancha', top, ctx).secs, 40);
  const empty = [session('A', 0, [entry('A7', 'prancha', [{ secs: null }])])];
  assert.ok(Number.isFinite(L.suggestFor('prancha', empty, ctx).secs));
});

test('cardio e dead bug: sugestão fixa, sem carga', () => {
  assert.equal(L.suggestFor('bike_cardio', [], { lo: 10, hi: 10 }).action, 'fixed');
  assert.equal(L.suggestFor('dead_bug', [], { lo: 10, hi: 10 }).action, 'fixed');
});

// ---------- aquecimento ----------
test('aquecimento a 50% no primeiro composto do grupo, na ordem que ele escolheu', () => {
  assert.equal(L.warmupFor([], 'aquec', 'esteira_aquec', 0), null);
  assert.equal(L.warmupFor([], 'peito', 'supino_inclinado', 20).load, 10);
  assert.equal(L.warmupFor([], 'peito', 'supino_maquina', 45).load, 20); // 22,5 -> para baixo -> 20
  const done = [entry('peito', 'supino_halteres', [s(20, 12, 3)])];
  assert.equal(L.warmupFor(done, 'peito', 'supino_maquina', 45), null); // peito já aquecido
  assert.ok(L.warmupFor(done, 'triceps', 'leg_press_45', 100)); // outro grupo: aquece
});

test('aquecimento: isolado não aquece, nem sendo o primeiro', () => {
  assert.equal(L.warmupFor([], 'peito', 'crossover', 20), null);
  assert.equal(L.warmupFor([], 'gluteo', 'cadeira_abdutora', 30), null);
  assert.equal(L.warmupFor([], 'gluteo', 'stiff_halteres', 20).load, 10);
});

test('aquecimento: um isolado feito antes não tira o aquecimento do composto', () => {
  const done = [entry('peito', 'crossover', [s(10, 15, 3)])];
  assert.ok(L.warmupFor(done, 'peito', 'supino_maquina', 40));
});

test('aquecimento sem carga planejada: orienta sem número', () => {
  assert.equal(L.warmupFor([], 'quadriceps', 'leg_press_45', null).load, null);
});

// ---------- deload ----------
test('deload: nada antes de 6 semanas; sugerido em 6; forte em 8', () => {
  const ss = [session('A', 0, [])];
  assert.equal(L.deloadStatus(ss, new Date(2026, 0, 5 + 41)).due, false);
  assert.equal(L.deloadStatus(ss, new Date(2026, 0, 5 + 42)).level, 'suggest');
  assert.equal(L.deloadStatus(ss, new Date(2026, 0, 5 + 56)).level, 'strong');
});

test('deload: conta a partir do último deload', () => {
  const ss = [session('A', 0, [])];
  const last = new Date(2026, 0, 5 + 40).toISOString();
  assert.equal(L.deloadStatus(ss, new Date(2026, 0, 5 + 50), last).due, false);
});

test('deload: 2 sessões seguidas sem progresso em nenhum composto', () => {
  const lp = (load, reps, day, wk = 'A') => session(wk, day, [entry('A2', 'leg_press_45', [s(load, reps, 3), s(load, reps, 3)], T(10, 12, 3, 2))]);
  const base = lp(100, 11, 0);
  const flat1 = lp(100, 11, 4);
  const flat2 = lp(100, 10, 8);
  const st = L.deloadStatus([base, flat1, flat2], new Date(2026, 0, 15));
  assert.equal(st.due, true);
  assert.equal(st.level, 'stall');
  const better = lp(100, 12, 8);
  assert.equal(L.deloadStatus([base, flat1, better], new Date(2026, 0, 15)).due, false);
});

test('deload: A travado e B travado uma vez cada não basta (dia ruim)', () => {
  // falha sem o conserto: sim (antes A+B seguidos disparavam)
  const a = (load, reps, day) => session('A', day, [entry('A2', 'leg_press_45', [s(load, reps, 3)], T(10, 12, 3, 1))]);
  const b = (load, reps, day) => session('B', day, [entry('B2', 'agachamento_smith', [s(load, reps, 3)], T(10, 12, 3, 1))]);
  const ss = [a(100, 11, 0), b(40, 11, 2), a(100, 11, 4), b(40, 10, 6)];
  assert.equal(L.deloadStatus(ss, new Date(2026, 0, 12)).due, false);
  ss.push(a(100, 12, 8), b(40, 10, 10));
  assert.equal(L.deloadStatus(ss, new Date(2026, 0, 16)).level, 'stall');
});

test('deload: vale para C e D também (letras vêm do programa)', () => {
  const c = (load, reps, day) => session('C', day, [entry('costas', 'puxada_frontal', [s(load, reps, 3)], T(10, 12, 3, 1))]);
  const ss = [c(50, 11, 0), c(50, 11, 7), c(50, 10, 14)];
  const st = L.deloadStatus(ss, new Date(2026, 0, 20));
  assert.equal(st.level, 'stall');
  assert.match(st.reason, /C/);
});

test('deload: isolado parado não conta (só compostos)', () => {
  const x = (day) => session('A', day, [entry('peito', 'crossover', [s(10, 13, 3)], T(12, 15, 3, 1))]);
  assert.equal(L.deloadStatus([x(0), x(7), x(14)], new Date(2026, 0, 20)).due, false);
});

test('deload: primeiras sessões sem base de comparação não contam como travadas', () => {
  const a = session('A', 0, [entry('A2', 'leg_press_45', [s(100, 10, 3)], T(10, 12, 3, 2))]);
  const b = session('B', 3, [entry('B2', 'agachamento_smith', [s(40, 10, 3)], T(10, 12, 3, 2))]);
  assert.equal(L.deloadStatus([a, b], new Date(2026, 0, 9)).due, false);
});

test('progresso: mais carga ou mesma carga com mais reps', () => {
  const e = (sets) => ({ sets });
  assert.equal(L.progressed(e([s(105, 10)]), e([s(100, 12)])), true);
  assert.equal(L.progressed(e([s(100, 12), s(100, 11)]), e([s(100, 12), s(100, 10)])), true);
  assert.equal(L.progressed(e([s(100, 11)]), e([s(100, 11)])), false);
  assert.equal(L.progressed(e([s(100, 11)]), undefined), null);
});

// ---------- dados do programa ----------
test('programa: 4 dias, grupos com cardápio maior que o pedido, tudo existe com as 6 informações', () => {
  assert.deepEqual(Object.keys(WORKOUTS), ['A', 'B', 'C', 'D']);
  for (const [wk, w] of Object.entries(WORKOUTS)) {
    assert.ok(w.name && w.groups.length >= 3, wk);
    assert.equal(w.groups[0].id, 'aquec', `${wk}: abre com aquecimento`);
    assert.equal(w.groups.at(-1).id, 'cardio', `${wk}: fecha com cardio`);
    const ids = w.groups.map((g) => g.id);
    assert.equal(new Set(ids).size, ids.length, `${wk}: grupo repetido`);
    for (const g of w.groups) {
      assert.ok(g.pick >= 1 && g.pick <= g.pool.length, `${wk}.${g.id}: pick`);
      assert.equal(new Set(g.pool).size, g.pool.length, `${wk}.${g.id}: exercício repetido`);
      for (const id of g.pool) {
        const m = MOVES[id];
        assert.ok(m, `movimento ${id} não existe`);
        assert.ok(m.img && m.setup && m.breath && m.muscle, id);
        assert.equal(m.steps.length, 3, `${id}: 3 passos`);
        assert.ok(m.errors.length >= 1 && m.errors.length <= 2, `${id}: 1-2 erros`);
        if (m.kind === 'load') assert.ok(m.step > 0 && m.incPct >= 0.02 && m.incPct <= 0.05, id);
      }
    }
  }
});

test('grupos grandes: 5 opções, faz 3; pequenos: 4 opções, faz 2', () => {
  const g = (wk, id) => WORKOUTS[wk].groups.find((x) => x.id === id);
  for (const [wk, id] of [['A', 'peito'], ['B', 'quadriceps'], ['C', 'costas']]) {
    assert.deepEqual([g(wk, id).pool.length, g(wk, id).pick], [5, 3], id);
  }
  for (const [wk, id] of [['A', 'triceps'], ['C', 'biceps'], ['D', 'ombro'], ['D', 'gluteo']]) {
    assert.deepEqual([g(wk, id).pool.length, g(wk, id).pick], [4, 2], id);
  }
});

test('todo grupo de carga tem pelo menos um composto para abrir', () => {
  for (const id of ['peito', 'quadriceps', 'costas', 'ombro', 'gluteo']) {
    const g = Object.values(WORKOUTS).flatMap((w) => w.groups).find((x) => x.id === id);
    assert.ok(g.pool.some((m) => MOVES[m].main), id);
  }
});

test('backup: valida versão e formato; A a D valem, E não', () => {
  assert.equal(L.validateBackup({ schemaVersion: 1, sessions: [] }), null);
  assert.match(L.validateBackup({ schemaVersion: 2, sessions: [] }), /Versão/);
  assert.match(L.validateBackup({ schemaVersion: 1 }), /lista/);
  assert.equal(L.validateBackup({ schemaVersion: 1, sessions: [{ id: 'x', workout: 'D', entries: [] }] }), null);
  assert.match(L.validateBackup({ schemaVersion: 1, sessions: [{ id: 'x', workout: 'E', entries: [] }] }), /inválido/);
  assert.ok(L.validateBackup(null));
});

// ---------- migração da 1.2.0 ----------
// Dados como a 1.2.0 gravava: slots A2/B7, current com pos/sub/alt.
const V12 = () => ({
  schemaVersion: 1,
  sessions: [
    { id: 'old1', workout: 'A', phase: 1, startedAt: '2026-11-20T19:00:00.000Z', finishedAt: '2026-11-20T19:50:00.000Z',
      entries: [{ slot: 'A2', move: 'leg_press_45', target: T(10, 12, 3, 2), sets: [s(100, 12, 3), s(100, 12, 3)] }] },
    { id: 'old2', workout: 'B', phase: 1, startedAt: '2026-11-23T19:00:00.000Z', finishedAt: '2026-11-23T19:50:00.000Z',
      entries: [{ slot: 'B7', move: 'prancha', sets: [{ secs: 30 }] }] },
  ],
  current: { id: 'old3', workout: 'A', phase: 1, deload: false, startedAt: '2026-11-26T19:00:00.000Z', pos: 3, sub: 0, alt: { A3: true },
    entries: [{ slot: 'A2', move: 'leg_press_45', target: T(10, 12, 3, 2), sets: [s(110, 10, 3)] },
      { slot: 'A3', move: 'supino_halteres', target: T(10, 12, 3, 2), sets: [] }] },
  settings: { phaseOverride: null },
});

test('migração 1.2 → 2.0: histórico fica, treino em andamento com séries vira concluído', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  const { store, note } = L.migrateStore(V12(), now);
  assert.equal(store.current, null);
  assert.equal(store.sessions.length, 3);
  const saved = store.sessions[2];
  assert.equal(saved.id, 'old3');
  assert.equal(saved.finishedAt, now.toISOString());
  assert.deepEqual(saved.entries.map((e) => e.move), ['leg_press_45']); // registro vazio cai fora
  assert.equal(saved.pos, undefined);
  assert.match(note, /concluído/);
  assert.equal(L.validateBackup(store), null);
  // o histórico antigo continua servindo para a progressão e para a rotação
  assert.equal(L.suggestFor('leg_press_45', store.sessions, ctxF1).load, 110);
  assert.equal(L.nextWorkout(store.sessions), 'B');
  assert.equal(L.phaseFor(store.sessions, now), 1);
});

test('migração: treino em andamento sem nenhuma série é descartado', () => {
  const old = V12();
  old.current.entries = [{ slot: 'A2', move: 'leg_press_45', sets: [] }];
  const { store, note } = L.migrateStore(old);
  assert.equal(store.current, null);
  assert.equal(store.sessions.length, 2);
  assert.match(note, /descartado/);
});

test('migração: treino em andamento do 2.0 e loja vazia passam intactos', () => {
  const cur = { id: 'n1', program: L.PROGRAM, workout: 'C', entries: [] };
  const { store, note } = L.migrateStore({ schemaVersion: 1, sessions: [], current: cur });
  assert.equal(store.current, cur);
  assert.equal(note, null);
  assert.equal(L.migrateStore({ schemaVersion: 1, sessions: [] }).note, null);
});
