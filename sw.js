// GERADO por tools/build.mjs. Não edite à mão.
const VERSION = '60b3df933c';
const CACHE = 'treino-' + VERSION;
const FILES = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/logic.js",
  "js/program.js",
  "img/Ab_Crunch_Machine/0.jpg",
  "img/Ab_Crunch_Machine/1.jpg",
  "img/Barbell_Curl/0.jpg",
  "img/Barbell_Curl/1.jpg",
  "img/Barbell_Hip_Thrust/0.jpg",
  "img/Barbell_Hip_Thrust/1.jpg",
  "img/Bicycling_Stationary/0.jpg",
  "img/Bicycling_Stationary/1.jpg",
  "img/Butterfly/0.jpg",
  "img/Butterfly/1.jpg",
  "img/Cable_Crossover/0.jpg",
  "img/Cable_Crossover/1.jpg",
  "img/Cable_Seated_Lateral_Raise/0.jpg",
  "img/Cable_Seated_Lateral_Raise/1.jpg",
  "img/Calf_Press_On_The_Leg_Press_Machine/0.jpg",
  "img/Calf_Press_On_The_Leg_Press_Machine/1.jpg",
  "img/Dead_Bug/0.jpg",
  "img/Dead_Bug/1.jpg",
  "img/Dumbbell_Bench_Press/0.jpg",
  "img/Dumbbell_Bench_Press/1.jpg",
  "img/Dumbbell_Bicep_Curl/0.jpg",
  "img/Dumbbell_Bicep_Curl/1.jpg",
  "img/Dumbbell_Lunges/0.jpg",
  "img/Dumbbell_Lunges/1.jpg",
  "img/Dumbbell_Shoulder_Press/0.jpg",
  "img/Dumbbell_Shoulder_Press/1.jpg",
  "img/EZ-Bar_Skullcrusher/0.jpg",
  "img/EZ-Bar_Skullcrusher/1.jpg",
  "img/Face_Pull/0.jpg",
  "img/Face_Pull/1.jpg",
  "img/Goblet_Squat/0.jpg",
  "img/Goblet_Squat/1.jpg",
  "img/Hack_Squat/0.jpg",
  "img/Hack_Squat/1.jpg",
  "img/Hammer_Curls/0.jpg",
  "img/Hammer_Curls/1.jpg",
  "img/Incline_Dumbbell_Press/0.jpg",
  "img/Incline_Dumbbell_Press/1.jpg",
  "img/Leg_Extensions/0.jpg",
  "img/Leg_Extensions/1.jpg",
  "img/Leg_Press/0.jpg",
  "img/Leg_Press/1.jpg",
  "img/Leverage_Chest_Press/0.jpg",
  "img/Leverage_Chest_Press/1.jpg",
  "img/Leverage_High_Row/0.jpg",
  "img/Leverage_High_Row/1.jpg",
  "img/Leverage_Iso_Row/0.jpg",
  "img/Leverage_Iso_Row/1.jpg",
  "img/Lying_Leg_Curls/0.jpg",
  "img/Lying_Leg_Curls/1.jpg",
  "img/Machine_Bicep_Curl/0.jpg",
  "img/Machine_Bicep_Curl/1.jpg",
  "img/Machine_Shoulder_Military_Press/0.jpg",
  "img/Machine_Shoulder_Military_Press/1.jpg",
  "img/One-Arm_Dumbbell_Row/0.jpg",
  "img/One-Arm_Dumbbell_Row/1.jpg",
  "img/Plank/0.jpg",
  "img/Plank/1.jpg",
  "img/Reverse_Machine_Flyes/0.jpg",
  "img/Reverse_Machine_Flyes/1.jpg",
  "img/Seated_Cable_Rows/0.jpg",
  "img/Seated_Cable_Rows/1.jpg",
  "img/Seated_Leg_Curl/0.jpg",
  "img/Seated_Leg_Curl/1.jpg",
  "img/Seated_Triceps_Press/0.jpg",
  "img/Seated_Triceps_Press/1.jpg",
  "img/Side_Lateral_Raise/0.jpg",
  "img/Side_Lateral_Raise/1.jpg",
  "img/Smith_Machine_Squat/0.jpg",
  "img/Smith_Machine_Squat/1.jpg",
  "img/Standing_Calf_Raises/0.jpg",
  "img/Standing_Calf_Raises/1.jpg",
  "img/Stiff-Legged_Dumbbell_Deadlift/0.jpg",
  "img/Stiff-Legged_Dumbbell_Deadlift/1.jpg",
  "img/Thigh_Abductor/0.jpg",
  "img/Thigh_Abductor/1.jpg",
  "img/Triceps_Pushdown/0.jpg",
  "img/Triceps_Pushdown/1.jpg",
  "img/Triceps_Pushdown_-_Rope_Attachment/0.jpg",
  "img/Triceps_Pushdown_-_Rope_Attachment/1.jpg",
  "img/Walking_Treadmill/0.jpg",
  "img/Walking_Treadmill/1.jpg",
  "img/Wide-Grip_Lat_Pulldown/0.jpg",
  "img/Wide-Grip_Lat_Pulldown/1.jpg",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png"
];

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
