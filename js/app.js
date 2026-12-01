// Telas, estado e integração com o iPhone. A regra de treino fica em logic.js.
import { MOVES, WORKOUTS, PHASES } from './program.js';
import {
  SCHEMA_VERSION, PROGRAM, LETTERS, finished, weekNumber, phaseFor, nextWorkout, groupOf, rxFor, targetFor,
  historyOf, workSets, topLoad, coachPicks, suggestFor, warmupFor, deloadStatus, validateBackup, migrateStore,
  upgradeStore, emptyHealth, readHealthText, parseHealth, mergeHealth, readiness, weeklySummary, weightSeries, recoveryVsProgress,
  hm, keyDate, dayKey,
} from './logic.js';

const KEY = 'treino.v1';
// true na versão Artifact do Claude (sem service worker, sem download): ver tools/build-artifact.mjs
const EMBED = !!window.TREINO_EMBED;
// permissão "downloads" do Claude: null fora dele ou quando não liberada
let dl = null;
function findDownloads() {
  if (dl || !EMBED || !window.claude?.use) return;
  window.claude.use('downloads').then((d) => { if (d && !dl) { dl = d; if (view === 'settings') render(); } }).catch(() => {});
}
findDownloads(); addEventListener('load', findDownloads);
const $app = document.getElementById('app');
const $rest = document.getElementById('rest');
const $toast = document.getElementById('toast');

// ---------- estado ----------
function emptyStore() {
  return { schemaVersion: SCHEMA_VERSION, sessions: [], current: null, health: emptyHealth(),
    settings: { phaseOverride: null, lastDeloadAt: null, deloadLeft: 0, sound: true } };
}
function normalize(s) {
  return { ...emptyStore(), ...s, settings: { ...emptyStore().settings, ...s.settings }, health: { ...emptyHealth(), ...s.health } };
}
let bootNote = null;
let bootSave = false; // grava de volta só o que foi migrado; loja desconhecida não é sobrescrita
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    const parsed = JSON.parse(raw);
    const s = upgradeStore(parsed); // esquema 1 sobe para 2 sem perder treinos
    if (s) {
      const m = migrateStore(normalize(s));
      bootNote = m.note;
      bootSave = !!m.note || parsed.schemaVersion !== SCHEMA_VERSION;
      return m.store;
    }
  } catch { /* cai no vazio */ }
  // Loja que este app não entende (versão mais nova ou corrompida): guarda à parte antes de começar do zero.
  if (raw) {
    try { if (!localStorage.getItem(KEY + '.guardado')) localStorage.setItem(KEY + '.guardado', raw); } catch { /* sem espaço */ }
    bootNote = 'Os dados salvos são de outra versão do app. Guardei uma cópia; importe um backup para continuar.';
  }
  return emptyStore();
}
let store = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); }
  catch { toast('Não consegui salvar no aparelho. Exporte um backup.'); }
}
if (bootSave) save();

let view = store.current ? (store.current.open ? 'exercise' : 'day') : 'home';
let homePick = null; // letra escolhida nos chips da tela inicial
let histMove = null;
let histTab = 'treinos'; // 'treinos' | 'corpo'
let imgTimer = null;
let restTimer = null;
let draft = null; // valores do editor da série atual

// ---------- utilidades ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kg = (x) => (Number.isFinite(x) ? String(x).replace('.', ',') : '–');
const range = (lo, hi) => (lo === hi ? `${lo}` : `${lo}–${hi}`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const img = (m, n) => `img/${MOVES[m].img}/${n}.jpg`;
const fmtDate = (d) => new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
const shortName = (l) => WORKOUTS[l].name.split(/[ ,(]/)[0];
function toast(msg, ms = 2600) {
  $toast.textContent = msg; $toast.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { $toast.hidden = true; }, ms);
}

// ---------- som, vibração, tela acesa ----------
let audio = null;
function unlockAudio() {
  if (audio) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    g.gain.value = 0; o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.01);
  } catch { audio = null; }
}
document.addEventListener('pointerdown', unlockAudio, { once: false, passive: true });
function beep() {
  if (store.settings.sound && audio) {
    if (audio.state === 'suspended') audio.resume();
    [0, 0.25, 0.5].forEach((t, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = i === 2 ? 1320 : 880; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, audio.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.5, audio.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + t + 0.2);
      o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.22);
    });
  }
  if (navigator.vibrate) navigator.vibrate([300, 120, 300]); // iPhone ignora; o flash cobre
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { wakeLock = null; }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (store.current) keepAwake(true);
    if (store.current?.restEnd) showRest();
  }
});

// ---------- sessão ----------
function phaseNow() { return phaseFor(store.sessions, new Date(), store.settings.phaseOverride); }

function startSession(letter) {
  const w = LETTERS.includes(letter) ? letter : nextWorkout(store.sessions);
  store.current = { id: uid(), program: PROGRAM, workout: w, phase: phaseNow(), deload: store.settings.deloadLeft > 0,
    startedAt: new Date().toISOString(), finishedAt: null, entries: [], open: null, restEnd: null };
  homePick = null; save(); draft = null; go('day');
}

const cur = () => store.current;
const groups = () => WORKOUTS[cur().workout].groups;
const entryOf = (g, m) => cur().entries.find((x) => x.slot === g && x.move === m);
/** Alvo do exercício: o congelado no registro, ou o de hoje se ainda não começou. */
function targetOf(g, m) {
  const c = cur(), e = entryOf(g, m);
  return e ? e.target : targetFor(rxFor(m, g), c.phase, c.deload);
}
function moveDone(g, m) {
  const e = entryOf(g, m);
  return !!e && e.sets.length >= e.target.sets;
}
function groupCount(grp) { return grp.pool.filter((m) => moveDone(grp.id, m)).length; }
function groupOk(grp) { return groupCount(grp) >= grp.pick; }

function makeDraft(g, m) {
  const move = MOVES[m], t = targetOf(g, m), e = entryOf(g, m);
  const sug = suggestFor(m, store.sessions, { ...t });
  const lastHere = e?.sets[e.sets.length - 1];
  const d = { group: g, move: m, rir: null, sug };
  if (move.kind === 'load') { d.load = lastHere?.load ?? sug.load ?? 0; d.reps = lastHere?.reps ?? t.hi; }
  if (move.kind === 'reps') d.reps = lastHere?.reps ?? t.hi;
  if (move.kind === 'time') d.secs = lastHere?.secs ?? sug.secs ?? t.lo;
  if (move.kind === 'cardio') d.mins = t.hi;
  return d;
}

function openMove(g, m) {
  const c = cur();
  if (!groupOf(c.workout, g)?.pool.includes(m)) return;
  c.open = { group: g, move: m }; draft = null; save(); go('exercise');
}
function backToDay() {
  const c = cur(); if (!c) return go('home');
  c.open = null; draft = null; save(); go('day');
}

function logSet() {
  const c = cur(); if (!c?.open) return;
  const { group: g, move: m } = c.open;
  const move = MOVES[m];
  let e = entryOf(g, m);
  if (!e) { e = { slot: g, move: m, target: targetOf(g, m), sets: [] }; c.entries.push(e); }
  const set = { at: new Date().toISOString() };
  if (move.kind === 'load') { set.load = draft.load; set.reps = draft.reps; set.rir = draft.rir; }
  if (move.kind === 'reps') { set.reps = draft.reps; set.rir = draft.rir; }
  if (move.kind === 'time') { set.secs = draft.secs; set.reps = 1; }
  if (move.kind === 'cardio') { set.mins = draft.mins; set.reps = 1; }
  e.sets.push(set);
  draft = null;

  const rest = rxFor(m, g).rest;
  const done = e.sets.length >= e.target.sets;
  if (rest > 0) {
    c.restEnd = Date.now() + rest * 1000; c.restTotal = rest;
    save(); render(); showRest();
  } else if (done) {
    save(); toast('Feito. Escolha o próximo.'); backToDay();
  } else {
    save(); render(); toast('Série salva.');
  }
}

function undoSet() {
  const c = cur(); if (!c?.open) return;
  const e = entryOf(c.open.group, c.open.move);
  if (!e?.sets.length) return;
  e.sets.pop();
  if (!e.sets.length) c.entries = c.entries.filter((x) => x !== e);
  c.restEnd = null; draft = null; save(); hideRest(); render();
}

function finishSession() {
  const c = cur();
  c.entries = c.entries.filter((e) => e.sets.length);
  if (!c.entries.length) { toast('Nenhuma série registrada. Descarte o treino ou registre algo.'); return; }
  c.finishedAt = new Date().toISOString();
  delete c.restEnd; delete c.restTotal; delete c.open;
  store.sessions.push(c);
  if (c.deload) {
    store.settings.deloadLeft = Math.max(0, store.settings.deloadLeft - 1);
    if (store.settings.deloadLeft === 0) store.settings.lastDeloadAt = c.finishedAt;
  }
  store.current = null; save(); keepAwake(false); hideRest();
  toast(`Treino ${c.workout} salvo.`);
  go('home');
}

// Diálogo na tela. confirm() e prompt() não abrem dentro do Claude (Artifact).
// field: null = só confirmar; 'input' = número; 'area' = texto longo.
function ask(text, { field = null, value = '', ok = 'Confirmar', danger = false, readonly = false, placeholder = 'Cole o backup aqui' } = {}) {
  return new Promise((resolve) => {
    const d = document.createElement('div');
    d.className = 'dlg'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    const f = field === 'input' ? `<input id="dlgField" inputmode="decimal" autocomplete="off" value="${esc(value)}">`
      : field === 'area' ? `<textarea id="dlgField" rows="6" ${readonly ? 'readonly' : ''} placeholder="${esc(placeholder)}">${esc(value)}</textarea>` : '';
    d.innerHTML = `<div class="dlg-box"><p>${esc(text)}</p>${f}
      <div class="dlg-row">${readonly ? '' : '<button class="btn ghost" data-r="0">Cancelar</button>'}<button class="btn ${danger ? 'danger' : 'primary'}" data-r="1">${esc(ok)}</button></div></div>`;
    document.body.append(d);
    const inp = d.querySelector('#dlgField');
    if (inp) { inp.focus(); inp.select?.(); }
    const done = (yes) => { d.remove(); resolve(field && !readonly ? (yes ? inp.value : null) : yes); };
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (e.target === d) done(false); });
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); if (e.key === 'Enter' && field !== 'area') done(true); });
  });
}

async function discardSession() {
  if (!(await ask('Descartar o treino em andamento? As séries dele serão apagadas.', { ok: 'Descartar', danger: true }))) return;
  store.current = null; save(); keepAwake(false); hideRest(); go('home');
}

// ---------- descanso ----------
function showRest() {
  const c = cur();
  if (!c?.restEnd) return;
  $rest.hidden = false; $rest.classList.remove('done', 'flash');
  const total = c.restTotal || 60;
  let nextName = 'Depois: escolha o próximo exercício';
  if (c.open) {
    const e = entryOf(c.open.group, c.open.move);
    const t = targetOf(c.open.group, c.open.move);
    const n = e?.sets.length || 0;
    if (n < t.sets) nextName = `Próxima: série ${n + 1} de ${t.sets} · ${MOVES[c.open.move].name}`;
  }
  const doneEx = nextName.startsWith('Depois');
  $rest.innerHTML = `
    <div class="label" id="rlabel">Descanso</div>
    <div class="clock num" id="rclock">0:00</div>
    <div class="ring"><i id="rbar" style="width:100%"></i></div>
    <div class="next">${esc(nextName)}</div>
    <div class="actions">
      <button class="btn" data-a="rest-add">+15 s</button>
      <button class="btn primary" data-a="rest-skip">Pular</button>
    </div>`;
  let fired = false;
  const tick = () => {
    const left = Math.max(0, c.restEnd - Date.now());
    const s = Math.ceil(left / 1000);
    document.getElementById('rclock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    document.getElementById('rbar').style.width = `${Math.min(100, (left / 1000 / total) * 100)}%`;
    if (left <= 0 && !fired) {
      fired = true; beep();
      $rest.classList.add('done', 'flash');
      document.getElementById('rlabel').textContent = 'Bora';
      const skip = $rest.querySelector('[data-a="rest-skip"]'); if (skip) skip.textContent = doneEx ? 'Escolher o próximo' : 'Próxima série';
      clearInterval(restTimer);
      restTimer = setTimeout(() => { if (cur()?.restEnd && Date.now() - cur().restEnd > 30000) endRest(); }, 31000);
    }
  };
  clearInterval(restTimer); clearTimeout(restTimer);
  tick(); restTimer = setInterval(tick, 250);
}
function hideRest() { clearInterval(restTimer); clearTimeout(restTimer); $rest.hidden = true; $rest.innerHTML = ''; }
function endRest() {
  const c = cur(); if (!c) return hideRest();
  c.restEnd = null; delete c.restTotal;
  hideRest();
  if (c.open && moveDone(c.open.group, c.open.move)) { backToDay(); return; }
  save(); render(); window.scrollTo(0, 0);
}

// ---------- navegação ----------
function go(v) { view = v; render(); window.scrollTo(0, 0); }
function render() {
  clearInterval(imgTimer);
  const c = store.current;
  if (['day', 'exercise', 'summary'].includes(view) && !c) view = 'home';
  if (view === 'exercise' && !c.open) view = 'day';
  const html = { home: homeView, day: dayView, exercise: exerciseView, summary: summaryView, history: historyView, settings: settingsView }[view]();
  $app.innerHTML = html;
  document.body.classList.toggle('has-tabs', view === 'home');
  if (['day', 'exercise'].includes(view)) keepAwake(true);
  if (view === 'exercise') startImages();
}
function startImages() {
  const m = $app.querySelector('.media');
  if (!m) return;
  imgTimer = setInterval(() => { if (!m.dataset.paused) m.classList.toggle('show-b'); }, 1300);
}

function tabs(on) {
  const t = (id, ico, label) => `<button class="${on === id ? 'on' : ''}" data-a="tab" data-v="${id}"><span class="ico">${ico}</span>${label}</button>`;
  return `<nav class="tabs"><div class="inner">${t('home', '🏋️', 'Treino')}${t('history', '📈', 'Histórico')}${t('settings', '⚙️', 'Ajustes')}</div></nav>`;
}

/** Prescrição curta de um exercício: "2 × 10–12", "20–40 s", "10 min". */
function rxLine(g, m, t) {
  const rx = rxFor(m, g);
  if (rx.unit === 'min') return `${range(t.lo, t.hi)} min`;
  const unit = rx.unit === 's' ? ' s' : rx.perSide ? ' /lado' : '';
  return `${t.sets} × ${range(t.lo, t.hi)}${unit}`;
}
function setsLine(m, sets) {
  const k = MOVES[m].kind;
  return sets.map((x) => (k === 'load' ? `${kg(x.load)}×${x.reps}` : k === 'time' ? `${x.secs}s` : k === 'cardio' ? `${x.mins} min` : `${x.reps}`)).join(' · ');
}

// ---------- tela inicial ----------
function homeView() {
  const now = new Date();
  const ph = phaseNow(), P = PHASES[ph];
  const next = nextWorkout(store.sessions);
  const w = homePick && LETTERS.includes(homePick) ? homePick : next;
  const W = WORKOUTS[w];
  const wk = weekNumber(store.sessions, now);
  const done = finished(store.sessions);
  const ds = deloadStatus(store.sessions, now, store.settings.lastDeloadAt);
  const deloadLeft = store.settings.deloadLeft;
  const c = store.current;
  const thisWeek = done.filter((s) => (now - new Date(s.finishedAt)) / 86400000 < 7).length;

  let banners = '';
  if (c) {
    const n = c.entries.reduce((a, e) => a + e.sets.length, 0);
    banners += `<div class="banner info"><b>Treino ${c.workout} em andamento</b> · ${n} séries salvas.
      <div class="stack" style="margin-top:12px"><button class="btn primary" data-a="continue">Continuar treino ${c.workout}</button>
      <button class="btn danger" data-a="discard">Descartar</button></div></div>`;
  }
  if (deloadLeft > 0) {
    banners += `<div class="banner"><b>Semana leve ativa.</b> Faltam ${deloadLeft} treino(s): metade das séries, ~85% da carga, RIR 4.
      <button class="btn ghost" style="margin-top:10px" data-a="deload-cancel">Cancelar semana leve</button></div>`;
  } else if (ds.due) {
    banners += `<div class="banner"><b>Hora de uma semana leve.</b> ${esc(ds.reason)}
      <button class="btn" style="margin-top:10px" data-a="deload-start">Fazer semana leve (${P.perWeek} treinos)</button></div>`;
  }
  const rd = readiness(store.health, now);
  if (rd) {
    banners += `<div class="banner ${rd.ok ? 'info' : ''}"><b>${rd.ok ? 'Recuperado.' : 'Recuperação baixa.'}</b> ${esc(rd.text)}</div>`;
  }
  const imp = store.health.importadoEm;
  const healthNote = imp
    ? `Saúde importado ${dayKey(imp) === dayKey(now) ? 'hoje' : `em ${fmtDate(imp)}`}${!rd ? '. Rode o atalho e cole de novo para o coach ver o sono de hoje' : ''}.`
    : 'Rode o atalho "Treino: Saúde" e cole aqui para o coach ver sono, FC de repouso e peso.';

  const chips = `<div class="chips" role="group" aria-label="Escolher o dia">${LETTERS.map((l) =>
    `<button class="${l === w ? 'on' : ''}" data-a="pick" data-v="${l}" aria-pressed="${l === w}"><b>${l}</b><span>${esc(shortName(l))}</span></button>`).join('')}</div>`;

  const list = W.groups.map((grp) => {
    const picks = coachPicks(store.sessions, w, grp.id);
    const names = picks.map((p) => MOVES[p.move].name).join(' · ');
    const swap = picks.some((p) => p.why === 'troca');
    return `<li><img class="thumb" src="${img(picks[0]?.move || grp.pool[0], 0)}" alt="" loading="lazy"><div class="grow">
      <div class="t">${esc(grp.title)} <span class="muted small">· faz ${grp.pick} de ${grp.pool.length}</span></div>
      <div class="muted small">${swap ? '<span class="ctag swp">troca</span>' : ''}${esc(names)}</div></div></li>`;
  }).join('');

  return `
  <header class="top"><h1>Modo treino</h1><span class="pill on">${P.label}</span></header>
  ${banners}
  ${c ? '' : `${chips}<section class="card hero">
    <div class="kicker">${w === next ? 'Próximo treino' : `Você escolheu (o rodízio indica ${next})`}</div>
    <div class="row"><div class="letter">${w}</div>
      <div class="grow"><div style="font-size:20px;font-weight:700">${esc(W.name)}</div>
      <div class="muted">${esc(W.focus)} ${P.duration}</div></div></div>
    <div class="meta">
      <span class="pill">Semana ${wk}</span><span class="pill">${P.perWeek}x/semana · ${thisWeek} nesta</span>
      <span class="pill">RIR ${deloadLeft > 0 ? 4 : P.rir}</span>
    </div>
  </section>`}
  ${c ? '' : `<section class="card"><h3 style="margin-bottom:6px">O que tem no treino ${w}</h3>
    <p class="muted small" style="margin:0 0 4px">Você escolhe a ordem. Abaixo, o que o coach sugere em cada grupo.</p><ul class="list">${list}</ul></section>`}
  <section class="card"><div class="row"><div style="font-size:28px">⌚</div><div class="grow small">
    No Apple Watch, abra <b>Treino de força tradicional</b> ao começar. Ele mede tempo, calorias e frequência; este app cuida das cargas.</div></div>
    <p class="muted small" style="margin:12px 0 0">${esc(healthNote)}</p>
    <button class="btn ghost" style="margin-top:10px" data-a="health-paste">Colar dados do Saúde</button></section>
  <section class="card small muted">RIR = repetições que ainda sobrariam. RIR ${P.rir}: pare quando ainda daria para fazer mais ${P.rir} com boa técnica.</section>
  ${c ? '' : `<div class="bar" style="bottom:calc(64px + var(--safe-b))"><div class="inner"><button class="btn primary main" data-a="start" data-v="${w}">Começar treino ${w}</button></div></div>`}
  ${tabs('home')}`;
}

// ---------- dia: grupos e escolha livre ----------
function optRow(grp, m, tag, other) {
  const e = entryOf(grp.id, m), t = targetOf(grp.id, m);
  const done = moveDone(grp.id, m);
  const s = e?.sets.length
    ? `<div class="s ${done ? 'ok' : ''}">${done ? '✓' : `${e.sets.length}/${t.sets} ·`} ${esc(setsLine(m, e.sets))}</div>`
    : `<div class="s">${rxLine(grp.id, m, t)}</div>`;
  return `<li><button class="opt ${other ? 'other' : ''} ${done ? 'done' : ''}" data-a="open" data-g="${grp.id}" data-m="${m}">
    <img class="thumb" src="${img(m, 0)}" alt="" loading="lazy">
    <div class="grow"><div class="t">${tag}${esc(MOVES[m].name)}</div>${s}</div><span class="go">›</span></button></li>`;
}

function dayView() {
  const c = cur(), W = WORKOUTS[c.workout], gs = groups();
  const okN = gs.filter(groupOk).length;
  const cards = gs.map((grp) => {
    const picks = coachPicks(store.sessions, c.workout, grp.id);
    const top = picks.map((p) => p.move);
    // o que ele já fez fora da sugestão sobe para cima
    for (const e of c.entries) if (e.slot === grp.id && !top.includes(e.move)) top.push(e.move);
    const rest = grp.pool.filter((m) => !top.includes(m));
    const tagOf = (m) => {
      const p = picks.find((x) => x.move === m);
      if (!p) return '';
      if (p.why === 'troca') return `<span class="ctag swp">no lugar de ${esc(MOVES[p.instead].name)}, parado há 4 treinos</span><br>`;
      return `<span class="ctag">${p.why === 'repete' ? 'Repete' : 'Sugestão'}</span>`;
    };
    const n = groupCount(grp);
    return `<section class="card grp ${n >= grp.pick ? 'ok' : ''}">
      <h3>${esc(grp.title)}<span class="cnt">${n}/${grp.pick} feitos</span></h3>
      <p class="note">${esc(grp.note)}</p>
      <ul class="opts">${top.map((m) => optRow(grp, m, tagOf(m), false)).join('')}</ul>
      ${rest.length ? `<p class="more">Outras opções</p><ul class="opts">${rest.map((m) => optRow(grp, m, '', true)).join('')}</ul>` : ''}
    </section>`;
  }).join('');
  return `
  <header class="top">
    <button class="icon-btn" data-a="home" aria-label="Início">⌂</button>
    <h1>Treino ${c.workout} · ${esc(W.name)}${c.deload ? ' · leve' : ''}</h1>
    <span class="pill num">${okN}/${gs.length}</span>
  </header>
  <div class="progress"><i style="width:${(okN / gs.length) * 100}%"></i></div>
  <p class="muted small">Toque no exercício que quiser fazer agora. Aquecimento primeiro e cardio no fim; o resto na ordem que a academia deixar.</p>
  ${cards}
  <div class="bar"><div class="inner"><button class="btn ${okN === gs.length ? 'primary' : ''} main" data-a="summary">Finalizar treino</button></div></div>`;
}

// ---------- tela do exercício ----------
function lastTimeLine(moveId) {
  const h = historyOf(store.sessions, moveId, { includeDeload: true })[0];
  if (!h) return '<div class="last muted">Da última vez: primeira vez neste exercício.</div>';
  const kind = MOVES[moveId].kind;
  const sets = h.sets.map((x) => {
    if (kind === 'load') return `${kg(x.load)}×${x.reps}${Number.isFinite(x.rir) ? ` <span class="muted">@${x.rir}</span>` : ''}`;
    if (kind === 'time') return `${x.secs}s`;
    if (kind === 'cardio') return `${x.mins} min`;
    return `${x.reps}`;
  }).join(' · ');
  return `<div class="last"><span class="muted">Da última vez (${fmtDate(h.date)}${h.target?.deload ? ', semana leve' : ''}):</span> <span class="num">${sets}</span></div>`;
}

function stepper(field, value, label, unitLabel) {
  return `<div class="stepper">
    <button data-a="dec" data-f="${field}" aria-label="Menos ${label}">−</button>
    <button class="val" data-a="type" data-f="${field}" aria-label="Digitar ${label}"><b class="num">${field === 'load' ? kg(value) : value}</b><span>${unitLabel}</span></button>
    <button data-a="inc" data-f="${field}" aria-label="Mais ${label}">+</button></div>`;
}

function exerciseView() {
  const c = cur(), { group: g, move: moveId } = c.open, move = MOVES[moveId];
  const grp = groupOf(c.workout, g), rx = rxFor(moveId, g);
  const t = targetOf(g, moveId);
  if (!draft || draft.group !== g || draft.move !== moveId) draft = makeDraft(g, moveId);
  const sug = draft.sug;
  const e = entryOf(g, moveId);
  const doneSets = e?.sets.length || 0;
  const isMin = rx.unit === 'min';

  let coach = '';
  if (move.kind === 'load') {
    const big = sug.load != null ? `${kg(sug.load)} kg` : 'Escolha a carga';
    const w = doneSets ? null : warmupFor(c.entries, g, moveId, sug.load);
    coach = `<section class="card coach ${sug.action === 'down' || sug.action === 'deload' ? 'down' : ''}">
      <div class="muted small">Sugestão de hoje</div><div class="big num">${big}</div>
      <div class="why">${esc(sug.reason)}</div>${lastTimeLine(moveId)}
      ${w ? `<div class="warmup">🔥 Aquecimento antes: ${esc(w.note)}</div>` : ''}</section>`;
  } else if (move.kind === 'time') {
    coach = `<section class="card coach"><div class="muted small">Sugestão de hoje</div><div class="big num">${sug.secs} s</div>
      <div class="why">${esc(sug.reason)}</div>${lastTimeLine(moveId)}</section>`;
  } else {
    coach = `<section class="card coach"><div class="why">${esc(sug.reason)}</div>${lastTimeLine(moveId)}</section>`;
  }

  const unit = isMin ? 'min' : rx.unit === 's' ? 's' : rx.perSide ? 'reps/lado' : 'reps';
  const rirKind = move.kind === 'load' || move.kind === 'reps';
  const presc = `<div class="presc">
    <div><div class="v num">${isMin ? 1 : t.sets}</div><div class="k">${isMin ? 'bloco' : 'séries'}</div></div>
    <div><div class="v num">${range(t.lo, t.hi)}</div><div class="k">${unit}</div></div>
    <div><div class="v num">${rirKind ? 'RIR ' + t.rir : rx.rest ? rx.rest + ' s' : '–'}</div><div class="k">${rirKind ? 'alvo' : 'descanso'}</div></div></div>`;

  const setList = (e?.sets || []).map((x, i) => {
    const v = move.kind === 'load' ? `${kg(x.load)} kg × ${x.reps}${Number.isFinite(x.rir) ? ` · RIR ${x.rir}` : ''}`
      : move.kind === 'time' ? `${x.secs} s` : move.kind === 'cardio' ? `${x.mins} min` : `${x.reps} ${unit}`;
    return `<li class="done"><span class="n">Série ${i + 1}</span><span class="num">${v}</span><span class="ok">✓</span></li>`;
  }).join('');

  let editor = '';
  if (doneSets < t.sets) {
    const rows = [];
    if (move.kind === 'load') rows.push(stepper('load', draft.load, 'carga', 'kg'), stepper('reps', draft.reps, 'repetições', 'reps'));
    if (move.kind === 'reps') rows.push(stepper('reps', draft.reps, 'repetições', unit));
    if (move.kind === 'time') rows.push(stepper('secs', draft.secs, 'segundos', 'segundos'));
    if (move.kind === 'cardio') rows.push(stepper('mins', draft.mins, 'minutos', 'minutos'));
    const rir = rirKind
      ? `<div class="rir" role="group" aria-label="RIR">${[0, 1, 2, 3, 4].map((n) =>
        `<button class="${draft.rir === n ? 'on' : ''}" data-a="rir" data-n="${n}">${n === 4 ? '4+' : n}</button>`).join('')}</div>
        <p class="rir-help">Quantas reps ainda sobravam? Alvo: ${t.rir}.</p>` : '';
    editor = `<section class="editor"><h3>${isMin ? 'Registrar' : `Série ${doneSets + 1} de ${t.sets}`}${move.loadNote ? ` · <span class="small">carga em ${esc(move.loadNote)}</span>` : ''}</h3>${rows.join('')}${rir}</section>`;
  }

  const how = `<details class="how"><summary>Como fazer</summary><div class="body">
    <h4>Máquina e ajuste</h4><p style="margin:0">${esc(move.setup)}</p>
    <h4>Passo a passo</h4><ol>${move.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
    <h4>Erros comuns</h4><ul>${move.errors.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <h4>Respiração</h4><p style="margin:0">${esc(move.breath)}</p>
    <h4>Músculo</h4><p style="margin:0">${esc(move.muscle)}</p></div></details>`;

  const finished1 = doneSets >= t.sets;
  const mainLabel = finished1 ? 'Voltar ao treino' : isMin ? 'Concluir' : 'Concluir série';
  const mainAction = finished1 ? 'day' : 'log';

  return `
  <header class="top">
    <button class="icon-btn" data-a="day" aria-label="Voltar ao treino">‹</button>
    <h1>${esc(grp.title)}</h1>
    <span class="pill num">${groupCount(grp)}/${grp.pick}</span>
  </header>
  <div class="media" data-a="media"><img src="${img(moveId, 0)}" alt="${esc(move.name)}: início"><img class="b" src="${img(moveId, 1)}" alt="${esc(move.name)}: fim">
    <span class="tag">${move.main ? 'Composto' : esc(grp.title)}</span></div>
  ${move.imgNote ? `<div class="imgnote">${esc(move.imgNote)}</div>` : ''}
  <div class="ex-title">${esc(move.name)}</div>
  <div class="ex-sub">${esc(move.muscle)}</div>
  ${presc}
  ${coach}
  ${setList ? `<ul class="sets">${setList}</ul>` : ''}
  ${doneSets ? '<button class="btn ghost" style="min-height:48px;font-size:15px;margin-bottom:14px" data-a="undo">Desfazer última série</button>' : ''}
  ${editor}
  ${how}
  <div class="bar"><div class="inner">
    <button class="btn side" data-a="day" aria-label="Voltar ao treino">‹</button>
    <button class="btn primary main" data-a="${mainAction}">${mainLabel}</button>
  </div></div>`;
}

// ---------- resumo ----------
function summaryView() {
  const c = cur();
  const rows = groups().map((grp) => {
    const es = c.entries.filter((e) => e.slot === grp.id && e.sets.length);
    const parts = es.map((e) => `<div><div class="t">${esc(MOVES[e.move].name)}</div><div class="small num">${esc(setsLine(e.move, e.sets))}</div></div>`).join('');
    const n = groupCount(grp);
    const miss = n < grp.pick ? `<div class="small muted">faltou ${grp.pick - n}</div>` : '';
    return `<li><div class="grow"><div class="kicker">${esc(grp.title)}</div>${parts || '<div class="small muted">nada feito</div>'}${es.length ? miss : ''}</div></li>`;
  }).join('');
  const mins = Math.round((Date.now() - new Date(c.startedAt)) / 60000);
  const n = c.entries.reduce((a, e) => a + e.sets.length, 0);
  return `
  <header class="top"><button class="icon-btn" data-a="day" aria-label="Voltar">‹</button><h1>Resumo do treino ${c.workout}</h1></header>
  <div class="presc"><div><div class="v num">${n}</div><div class="k">séries</div></div>
    <div><div class="v num">${mins}</div><div class="k">minutos</div></div>
    <div><div class="v">${c.deload ? 'Leve' : 'Fase ' + c.phase}</div><div class="k">tipo</div></div></div>
  <section class="card"><ul class="list">${rows}</ul></section>
  <p class="muted small">No Apple Watch, encerre o treino agora também.</p>
  <div class="bar"><div class="inner"><button class="btn side" data-a="day" aria-label="Voltar">‹</button>
    <button class="btn primary main" data-a="finish">Salvar treino</button></div></div>`;
}

// ---------- histórico ----------
function histSeg() {
  return `<div class="seg" role="group" aria-label="Ver">${[['treinos', 'Treinos'], ['corpo', 'Corpo']].map(([v, l]) =>
    `<button class="${histTab === v ? 'on' : ''}" data-a="hist-tab" data-v="${v}" aria-pressed="${histTab === v}">${l}</button>`).join('')}</div>`;
}
function sessionHealthLine(s) {
  const m = store.health.porSessao[s.id];
  if (!m) return '';
  const parts = [m.fcMedia != null ? `♥ ${m.fcMedia}` : null, m.kcal != null ? `${m.kcal} kcal` : null].filter(Boolean);
  return parts.length ? ` · ${parts.join(' · ')}` : '';
}
function historyView() {
  if (histTab === 'corpo') return bodyView();
  const done = finished(store.sessions).slice().reverse();
  if (!done.length) return `<header class="top"><h1>Histórico</h1></header>${histSeg()}<div class="empty">Nenhum treino salvo ainda.</div>${tabs('history')}`;
  const moveIds = [...new Set(done.flatMap((s) => s.entries.map((e) => e.move)))]
    .filter((m) => ['load', 'time'].includes(MOVES[m]?.kind));
  if (!histMove || !moveIds.includes(histMove)) histMove = moveIds[0];
  const opts = moveIds.map((m) => `<option value="${m}" ${m === histMove ? 'selected' : ''}>${esc(MOVES[m].name)}</option>`).join('');
  const items = done.slice(0, 40).map((s) => {
    const n = s.entries.reduce((a, e) => a + e.sets.length, 0);
    const name = WORKOUTS[s.workout] && s.program === PROGRAM ? ` · ${esc(WORKOUTS[s.workout].name)}` : '';
    return `<li class="hist-item"><div class="badge">${s.workout}</div><div class="grow">
      <div class="t">${fmtDate(s.finishedAt)} · Treino ${s.workout}${name}${s.deload ? ' · leve' : ''}</div>
      <div class="muted small">${n} séries · fase ${s.phase}${sessionHealthLine(s)}</div></div></li>`;
  }).join('');
  return `
  <header class="top"><h1>Histórico</h1><span class="pill">${done.length} treinos</span></header>
  ${histSeg()}
  <section class="card">${histMove ? `<select class="field" data-a="hist-move" aria-label="Exercício">${opts}</select>${chart(histMove)}` : '<div class="empty">Sem exercício com carga ainda.</div>'}</section>
  <section class="card"><ul class="list">${items}</ul></section>
  ${tabs('history')}`;
}

function chart(moveId) {
  const kind = MOVES[moveId].kind;
  const h = historyOf(store.sessions, moveId, { includeDeload: true }).reverse();
  const pts = h.map((e) => ({ d: e.date, v: kind === 'time' ? Math.max(...e.sets.map((x) => x.secs || 0)) : topLoad(e), reps: workSets(e).reduce((a, x) => a + x.reps, 0), deload: e.target?.deload }))
    .filter((p) => Number.isFinite(p.v));
  if (!pts.length) return '<div class="empty">Sem dados.</div>';
  const W = 340, H = 180, L = 36, R = 12, T = 22, B = 26;
  const vs = pts.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (lo === hi) { lo -= 5; hi += 5; }
  const pad = (hi - lo) * 0.15; lo = Math.max(0, lo - pad); hi += pad;
  const x = (i) => (pts.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (pts.length - 1));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const unit = kind === 'time' ? 's' : 'kg';
  const grid = [lo, (lo + hi) / 2, hi].map((g) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}"/><text x="2" y="${y(g) + 4}">${Math.round(g)}</text>`).join('');
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const dots = pts.map((p, i) => `<circle class="pt" cx="${x(i)}" cy="${y(p.v)}" r="${p.deload ? 3 : 4.5}"><title>${fmtDate(p.d)}: ${p.v} ${unit}, ${p.reps} reps</title></circle>`).join('');
  const lastP = pts[pts.length - 1], first = pts[0];
  const labels = `<text x="${L}" y="${H - 6}">${fmtDate(first.d)}</text>${pts.length > 1 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtDate(lastP.d)}</text>` : ''}
    <text class="lbl" x="${Math.min(x(pts.length - 1), W - R)}" y="${y(lastP.v) - 10}" text-anchor="end">${kg(lastP.v)} ${unit}</text>`;
  const diff = lastP.v - first.v;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução de ${esc(MOVES[moveId].name)}">${grid}<path class="ln" d="${line}"/>${dots}${labels}</svg>
    <div class="muted small">${pts.length} registro(s). ${pts.length > 1 ? `Desde o primeiro: ${diff >= 0 ? '+' : ''}${kg(Math.round(diff * 10) / 10)} ${unit}.` : ''} ${kind === 'load' ? 'Carga da série mais pesada.' : 'Maior série.'}</div>`;
}

// ---------- corpo: cruzamento com o Saúde ----------
const tons = (kgs) => `${kg(Math.round(kgs / 100) / 10)} t`;

function bodyView() {
  const now = new Date(), h = store.health;
  const ws = weightSeries(h, now);
  const weeks = weeklySummary(store.sessions, h, now).filter((w) => w.treinos || w.peso != null || w.sono != null || w.fcRepouso != null);
  const head = `<header class="top"><h1>Histórico</h1></header>${histSeg()}`;
  if (!h.importadoEm && !weeks.length) {
    return `${head}<div class="empty">Sem dados do Saúde ainda.<br>Rode o atalho "Treino: Saúde" e toque em Colar dados do Saúde.</div>${tabs('history')}`;
  }

  let weight = '';
  if (ws.length) {
    const last = ws[ws.length - 1];
    const cut = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 28));
    const old = [...ws].reverse().find((p) => p.dia <= cut);
    const diff = old ? Math.round((last.media7 - old.media7) * 10) / 10 : null;
    weight = `<section class="card"><h3>Peso</h3>${weightChart(ws)}
      <div class="muted small">Média de 7 dias: <b class="num">${kg(last.media7)} kg</b>${diff != null ? `, ${diff >= 0 ? '+' : ''}${kg(diff)} kg em 4 semanas` : ''}. Pontos: pesagens; linha: média.</div></section>`;
  }

  const items = weeks.map((w) => {
    const grupos = Object.entries(w.porGrupo).sort((a, b) => b[1] - a[1]).map(([g, v]) => `${esc(g)} ${tons(v)}`).join(' · ');
    const corpo = [w.peso != null ? `peso ${kg(w.peso)} kg` : null, w.gordura != null ? `gordura ${kg(w.gordura)}%` : null,
      w.fcRepouso != null ? `FC repouso ${Math.round(w.fcRepouso)}` : null, w.sono != null ? `sono ${hm(w.sono)}` : null].filter(Boolean).join(' · ');
    const treino = [w.fcTreino != null ? `FC no treino ${w.fcTreino}` : null, w.kcal != null ? `${w.kcal} kcal` : null].filter(Boolean).join(' · ');
    return `<li><div class="grow"><div class="t">Semana de ${fmtDate(keyDate(w.inicio))} · ${w.treinos} treino${w.treinos === 1 ? '' : 's'}</div>
      ${w.volume ? `<div class="small">Volume ${tons(w.volume)}${w.volumePorKg ? ` · ${w.volumePorKg} kg por kg de corpo` : ''}</div>` : ''}
      ${grupos ? `<div class="small muted">${grupos}</div>` : ''}
      ${corpo ? `<div class="small muted">${corpo}</div>` : ''}
      ${treino ? `<div class="small muted">${treino}</div>` : ''}</div></li>`;
  }).join('');

  const rv = recoveryVsProgress(store.sessions, h);
  const fcTxt = rv.sim.fcRepouso != null && rv.nao.fcRepouso != null
    ? ` FC de repouso nesses dias: ${Math.round(rv.sim.fcRepouso)} contra ${Math.round(rv.nao.fcRepouso)}.` : '';
  const rec = rv.sim.n >= 3 && rv.nao.n >= 3
    ? `<section class="card"><h3>Sono e progresso</h3><p class="small" style="margin:6px 0 0">Nos ${rv.sim.n} treinos em que você progrediu nos compostos, dormiu em média <b>${hm(rv.sim.sono)}</b> na noite anterior. Nos ${rv.nao.n} sem progresso, <b>${hm(rv.nao.sono)}</b>.${fcTxt}</p></section>`
    : `<section class="card small muted">Sono e progresso: aparece com 3 treinos com progresso e 3 sem, todos com sono registrado (agora ${rv.sim.n} e ${rv.nao.n}).</section>`;

  return `${head}${weight}
  ${items ? `<section class="card"><h3>Por semana</h3><ul class="list">${items}</ul></section>` : ''}
  ${rec}
  ${tabs('history')}`;
}

function weightChart(ws) {
  const W = 340, H = 170, L = 36, R = 12, T = 18, B = 26;
  const vs = ws.flatMap((p) => [p.v, p.media7]);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  if (hi - lo < 2) { const c = (hi + lo) / 2; lo = c - 1; hi = c + 1; }
  const pad = (hi - lo) * 0.1; lo -= pad; hi += pad;
  const t0 = keyDate(ws[0].dia).getTime(), t1 = keyDate(ws[ws.length - 1].dia).getTime();
  const x = (k) => (t1 === t0 ? (L + W - R) / 2 : L + ((keyDate(k).getTime() - t0) / (t1 - t0)) * (W - L - R));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const grid = [lo, (lo + hi) / 2, hi].map((g) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}"/><text x="2" y="${y(g) + 4}">${kg(Math.round(g * 10) / 10)}</text>`).join('');
  const line = ws.map((p, i) => `${i ? 'L' : 'M'}${x(p.dia).toFixed(1)},${y(p.media7).toFixed(1)}`).join(' ');
  const dots = ws.map((p) => `<circle class="pt dim" cx="${x(p.dia).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.5"><title>${fmtDate(keyDate(p.dia))}: ${kg(p.v)} kg</title></circle>`).join('');
  const labels = `<text x="${L}" y="${H - 6}">${fmtDate(keyDate(ws[0].dia))}</text>${ws.length > 1 ? `<text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtDate(keyDate(ws[ws.length - 1].dia))}</text>` : ''}`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso por dia e média de 7 dias">${grid}${dots}<path class="ln" d="${line}"/>${labels}</svg>`;
}

// ---------- saúde: importação ----------
// chamado direto no clique: o iPhone só libera a área de transferência assim (mostra o balão "Colar")
async function pasteHealth() {
  let text = '';
  try { text = await navigator.clipboard.readText(); } catch { text = ''; }
  if (!/^\s*\{/.test(text || '')) {
    text = await ask('Cole aqui o texto que o atalho copiou.', { field: 'area', ok: 'Importar', placeholder: 'Cole o texto do atalho aqui' });
  }
  if (text) importHealthText(text);
}

function importHealthText(text) {
  const obj = readHealthText(text);
  if (!obj) return toast('Isso não é o texto do atalho do Saúde.', 3500);
  const got = parseHealth(obj);
  if (got.erro) return toast(got.erro, 4500);
  const { health, matched } = mergeHealth(store.health, got, store.sessions);
  store.health = health; save();
  const n = (o) => Object.keys(o).length;
  toast(`Saúde: ${n(got.peso)} dias de peso, ${n(got.sono)} noites, ${matched} treino(s) com FC.`, 4500);
  render();
}

// ---------- ajustes ----------
function settingsView() {
  const s = store.settings, ov = s.phaseOverride;
  const auto = phaseFor(store.sessions, new Date(), null);
  const opt = (v, l) => `<button class="${ov === v ? 'on' : ''}" data-a="phase" data-v="${v ?? ''}">${l}</button>`;
  return `
  <header class="top"><h1>Ajustes</h1></header>
  <section class="card"><h3>Fase</h3><p class="muted small">Automático: fase 2 a partir da semana 5 com 12 treinos feitos; antes disso, fase 1 (agora: fase ${auto}).</p>
    <div class="seg">${opt(null, 'Automático')}${opt(1, 'Fase 1')}${opt(2, 'Fase 2')}</div></section>
  <section class="card"><div class="row"><div class="grow"><h3>Som no fim do descanso</h3><p class="muted small" style="margin:4px 0 0">No iPhone a vibração não funciona em app web; o aviso é som e tela piscando.</p></div>
    <button class="btn ${s.sound ? 'primary' : ''}" style="width:auto;padding:0 18px" data-a="sound">${s.sound ? 'Ligado' : 'Desligado'}</button></div>
    <button class="btn ghost" style="margin-top:12px" data-a="test-beep">Testar som</button></section>
  <section class="card stack"><h3>Saúde: balança e Apple Watch</h3><p class="muted small" style="margin:0">O atalho "Treino: Saúde" copia peso, gordura, FC de repouso, sono, FC e calorias dos últimos 30 dias. Rode o atalho e cole aqui.
    ${store.health.importadoEm ? `Última importação: ${fmtDate(store.health.importadoEm)}. Guardados: ${Object.keys(store.health.peso).length} dias de peso, ${Object.keys(store.health.sono).length} noites, ${Object.keys(store.health.porSessao).length} treinos com FC.` : 'Nada importado ainda.'}</p>
    <button class="btn" data-a="health-paste">Colar dados do Saúde</button>
    <button class="btn ghost" data-a="health-import">Importar arquivo do Saúde</button>
    <input type="file" id="healthFile" accept="application/json,.json,text/plain,.txt" hidden>
    ${store.health.importadoEm ? '<button class="btn ghost" data-a="health-clear">Apagar dados de saúde</button>' : ''}</section>
  <section class="card stack"><h3>Backup</h3><p class="muted small" style="margin:0">${EMBED
    ? 'Os dados ficam só neste aparelho. Copie o backup de vez em quando e guarde numa nota ou e-mail para você.'
    : 'Os dados ficam só neste iPhone. Exporte de vez em quando e guarde no Arquivos ou iCloud Drive.'}</p>
    ${EMBED && !dl ? '' : '<button class="btn" data-a="export">Salvar arquivo de backup</button>'}
    <button class="btn ${EMBED && !dl ? '' : 'ghost'}" data-a="copy">Copiar backup</button>
    <button class="btn ghost" data-a="paste">Colar backup</button>
    <button class="btn ghost" data-a="import">Importar arquivo de backup</button>
    <input type="file" id="importFile" accept="application/json,.json" hidden></section>
  <section class="card stack"><h3>Zerar</h3><button class="btn danger" data-a="reset">Apagar todos os dados</button></section>
  <p class="muted small" style="text-align:center">Imagens: free-exercise-db (domínio público). Versão ${esc(window.APP_VERSION || 'dev')}</p>
  ${tabs('settings')}`;
}

async function exportBackup() {
  const data = JSON.stringify({ ...store, exportedAt: new Date().toISOString() }, null, 1);
  const name = `treino-backup-${new Date().toISOString().slice(0, 10)}.json`;
  if (EMBED) {
    // no Claude o download direto não funciona; o app pede para salvar pela permissão "downloads"
    if (!dl) return copyBackup();
    try { await dl.save({ filename: name, data }); toast('Backup salvo.', 3000); }
    catch (err) { if (err?.code !== 'declined') { toast('Não deu para salvar o arquivo. Use Copiar backup.', 4000); } }
    return;
  }
  const file = new File([data], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup do treino' }); return; }
    catch (err) { if (err.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function backupText() {
  return JSON.stringify({ ...store, exportedAt: new Date().toISOString() });
}

// chamado direto no clique: o navegador só libera a área de transferência assim
function copyBackup() {
  const data = backupText();
  const show = () => ask('Selecione tudo e copie.', { field: 'area', value: data, readonly: true, ok: 'Fechar' });
  try { navigator.clipboard.writeText(data).then(() => toast('Backup copiado. Cole numa nota ou e-mail.', 3500), show); }
  catch { show(); }
}

async function restoreFromText(text) {
  let obj; try { obj = JSON.parse(text); } catch { return toast('Isso não é um backup válido.', 3500); }
  const err = validateBackup(obj);
  if (err) return toast(err, 4000);
  if (!(await ask(`Substituir os dados deste aparelho por ${obj.sessions.length} treinos do backup?`, { ok: 'Substituir', danger: true }))) return;
  const m = migrateStore(normalize(upgradeStore(obj))); // backup da 2.0 (esquema 1) sobe para o 2
  store = m.store;
  delete store.exportedAt; save(); hideRest(); toast(m.note || 'Backup importado.', 3500); go('home');
}

function importBackup(file) {
  const r = new FileReader();
  r.onload = () => restoreFromText(r.result);
  r.readAsText(file);
}

// ---------- eventos ----------
function bump(field, dir) {
  const c = cur(); if (!c?.open || !draft) return;
  const move = MOVES[c.open.move];
  const step = { load: move.step || 1, reps: 1, secs: 5, mins: 1 }[field];
  const v = Math.max(0, Math.round(((draft[field] || 0) + dir * step) * 100) / 100);
  draft[field] = v;
  const el = $app.querySelector(`[data-a="type"][data-f="${field}"] b`);
  if (el) el.textContent = field === 'load' ? kg(v) : v;
}

$app.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]');
  if (!b || b.disabled) return;
  const a = b.dataset.a, c = cur();
  switch (a) {
    case 'tab': go(b.dataset.v); break;
    case 'pick': homePick = b.dataset.v; render(); break;
    case 'start': startSession(b.dataset.v); break;
    case 'continue': go(c?.open ? 'exercise' : 'day'); if (c?.restEnd) showRest(); break;
    case 'discard': discardSession(); break;
    case 'home': go('home'); break;
    case 'day': backToDay(); break;
    case 'open': openMove(b.dataset.g, b.dataset.m); break;
    case 'deload-start': store.settings.deloadLeft = PHASES[phaseNow()].perWeek; save(); render(); break;
    case 'deload-cancel': store.settings.deloadLeft = 0; save(); render(); break;
    case 'media': b.dataset.paused = b.dataset.paused ? '' : '1'; if (b.dataset.paused) b.classList.toggle('show-b'); break;
    case 'inc': bump(b.dataset.f, 1); break;
    case 'dec': bump(b.dataset.f, -1); break;
    case 'type': {
      const f = b.dataset.f;
      const label = { load: 'Carga (kg)', reps: 'Repetições', secs: 'Segundos', mins: 'Minutos' }[f] || 'Valor';
      ask(label, { field: 'input', value: String(draft[f] ?? '').replace('.', ','), ok: 'OK' }).then((v) => {
        if (v == null || !draft) return;
        const n = parseFloat(v.replace(',', '.'));
        if (Number.isFinite(n) && n >= 0) { draft[f] = Math.round(n * 100) / 100; render(); }
      });
      break;
    }
    case 'rir': draft.rir = draft.rir === +b.dataset.n ? null : +b.dataset.n;
      $app.querySelectorAll('[data-a="rir"]').forEach((x) => x.classList.toggle('on', +x.dataset.n === draft.rir)); break;
    case 'log': logSet(); break;
    case 'undo': undoSet(); break;
    case 'summary': if (c) { c.open = null; save(); } go('summary'); break;
    case 'finish': finishSession(); break;
    case 'phase': store.settings.phaseOverride = b.dataset.v ? +b.dataset.v : null; save(); render(); break;
    case 'sound': store.settings.sound = !store.settings.sound; save(); render(); break;
    case 'test-beep': unlockAudio(); beep(); break;
    case 'export': exportBackup(); break;
    case 'copy': copyBackup(); break;
    case 'paste': ask('Cole o texto do backup.', { field: 'area', ok: 'Importar' }).then((t) => { if (t) restoreFromText(t); }); break;
    case 'import': $app.querySelector('#importFile').click(); break;
    case 'health-paste': pasteHealth(); break;
    case 'health-import': $app.querySelector('#healthFile').click(); break;
    case 'health-clear':
      ask('Apagar os dados do Saúde guardados no app? Os treinos ficam.', { ok: 'Apagar', danger: true })
        .then((y) => { if (y) { store.health = emptyHealth(); save(); render(); } });
      break;
    case 'hist-tab': histTab = b.dataset.v === 'corpo' ? 'corpo' : 'treinos'; render(); break;
    case 'reset':
      ask('Apagar todos os treinos deste aparelho?', { ok: 'Apagar', danger: true })
        .then((y) => y && ask('Tem certeza? Não dá para desfazer sem um backup.', { ok: 'Apagar tudo', danger: true }))
        .then((y) => { if (y) { store = emptyStore(); save(); hideRest(); go('home'); } });
      break;
    default: break;
  }
});
$app.addEventListener('change', (ev) => {
  if (ev.target.dataset.a === 'hist-move') { histMove = ev.target.value; render(); }
  if (ev.target.id === 'importFile' && ev.target.files[0]) importBackup(ev.target.files[0]);
  if (ev.target.id === 'healthFile' && ev.target.files[0]) {
    const r = new FileReader();
    r.onload = () => importHealthText(String(r.result));
    r.readAsText(ev.target.files[0]);
  }
});
$rest.addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]'); if (!b) return;
  const c = cur(); if (!c) return hideRest();
  if (b.dataset.a === 'rest-add') {
    c.restEnd = Math.max(c.restEnd, Date.now()) + 15000; c.restTotal = (c.restTotal || 60) + 15; save(); showRest();
  } else if (b.dataset.a === 'rest-skip') endRest();
});

// ---------- arranque ----------
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});

if (!EMBED && 'serviceWorker' in navigator && location.protocol !== 'file:') {
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || store.current) return; // nunca recarrega no meio do treino
    reloading = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const applyIfIdle = () => { if (reg.waiting && !store.current) reg.waiting.postMessage('skipWaiting'); };
    reg.addEventListener('updatefound', () => {
      reg.installing?.addEventListener('statechange', applyIfIdle);
    });
    applyIfIdle();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { reg.update().catch(() => {}); applyIfIdle(); } });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.version) window.APP_VERSION = e.data.version; });
  navigator.serviceWorker.ready.then((r) => r.active?.postMessage('version')).catch(() => {});
}

render();
if (store.current?.restEnd) showRest();
if (bootNote) toast(bootNote, 4500);
