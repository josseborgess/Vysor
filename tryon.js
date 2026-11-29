// Probador virtual de VISORS: la cámara detecta la cara (MediaPipe, todo en el dispositivo)
// y coloca las gafas en vivo. No se envía ninguna imagen a ningún servidor.
const MP_VER = "1.2.3";
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + MP_VER + "/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
// índice del producto -> ajuste del lente (ancho relativo a la cara y altura del centro de las lentes en la imagen)
// w: ancho relativo a la cara · cy: altura de los ojos dentro de la imagen · hinge: altura de la bisagra · th: grosor de patilla · col: color de patilla
const FIT = {
  0: { w: 1.1, cy: .46, hinge: .37, th: .15, col: [22, 22, 22], refl: 0.2, lens: [0.41, 0.41, 0.46], dens: 0.86 },
  2: { w: 1.1, cy: .46, hinge: .34, th: .15, col: [151, 115, 33], refl: 0.1, lens: [0.94, 0.8, 0.66], dens: 0.5 },
  3: { w: 1.1, cy: .46, hinge: .31, th: .15, col: [112, 62, 30], refl: 0.15, lens: [0.71, 0.53, 0.43], dens: 0.8 },
  4: { w: 1.1, cy: .46, hinge: .33, th: .13, col: [89, 75, 52], refl: 0.1, lens: [0.97, 0.84, 0.73], dens: 0.5 },
  5: { w: 1.02, cy: .5, hinge: .5, th: .1, col: [196, 158, 84], refl: 0.17, lens: [0.57, 0.39, 0.23], dens: 0.86 },
  7: { w: 1.0, cy: .5, hinge: .26, th: .22, col: [20, 20, 18], refl: 0.24, lens: [0.17, 0.17, 0.18], dens: 0.93 },
  9: { w: 1.05, cy: .43, hinge: .33, th: .1, col: [112, 62, 104], refl: 0.16, lens: [0.52, 0.51, 0.52], dens: 0.8, grad: 1 }
};
const IDS = Object.keys(FIT).map(Number);
const opts = (d) => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: "VIDEO", numFaces: 1 });

let ui = null, landmarker = null, fileset = null, delegate = "GPU", seenFace = false, startT = 0, stream = null, raf = 0, cur = 0, imgs = {}, lang = "en", smooth = null, lastTs = -1;
const T = {
  en: { title: "Virtual try-on", loading: "Preparing the try-on…", allow: "Allow camera access to see how they look on you.", denied: "We couldn't access your camera. Check your browser permissions and try again.", noface: "Center your face in the frame", privacy: "Processed only on your device · nothing is uploaded", snap: "Take photo", close: "Close", saved: "Photo saved", permT: "Try them on with your camera", permB: "To place the glasses on your face we need your camera. When your browser asks, tap “Allow”.", p1: "Live video stays on your device", p2: "Nothing is recorded or uploaded", p3: "Turns off as soon as you close", go: "Allow camera", retry: "Try again", deniedT: "Camera blocked", hIOS: "iPhone: Settings › Safari › Camera › Allow, then reload this page.", hAnd: "Android: tap the lock icon next to the address › Permissions › Camera › Allow.", hDesk: "Computer: click the lock/camera icon in the address bar › Camera › Allow, then try again.", nocam: "We couldn't find a camera on this device.", busy: "Your camera is being used by another app. Close it and try again.", insecure: "The camera only works on the secure (https) version of the site.", recoT: "Your face shape", recoBtn: "Try your best match", recoOk: "Great match for your face", recoScan: "Look straight at the camera to get your recommendation…",
    shapes: { oval: "Oval", round: "Round", square: "Square", heart: "Heart", oblong: "Long", diamond: "Diamond" },
    why: { oval: "Balanced proportions: almost every style suits you, especially oversized frames.", round: "Angular, structured frames add definition to soft features.", square: "Curved, rounded frames soften a strong jawline.", heart: "Frames that are wider at the bottom or softly rounded balance a broader forehead.", oblong: "Tall, oversized frames shorten and balance a longer face.", diamond: "Cat-eye and oval frames highlight your cheekbones." }, scanT: "Analyzing your face", mW: "Width", mL: "Length", mJ: "Jaw", mPD: "Pupil distance", fitOk: "Fitted to your face", again: "Analyze again", shapeIs: "Face shape", buy: "Add to cart", bought: "Added ✓ · View cart", photo: "Photo", video: "Video", save: "Save", share: "Share", retake: "Retake", rec: "Recording", norec: "Video recording isn't available in this browser.", light: "Tip: face a window or a light for the most realistic look" },
  es: { title: "Probador virtual", loading: "Preparando el probador…", allow: "Permite el acceso a la cámara para ver cómo te quedan.", denied: "No pudimos acceder a tu cámara. Revisa los permisos del navegador e inténtalo de nuevo.", noface: "Centra tu rostro en la cámara", privacy: "Se procesa solo en tu dispositivo · no se sube nada", snap: "Tomar foto", close: "Cerrar", saved: "Foto guardada", permT: "Pruébatelas con tu cámara", permB: "Para colocar las gafas en tu rostro necesitamos tu cámara. Cuando el navegador te pregunte, toca “Permitir”.", p1: "El video en vivo se queda en tu dispositivo", p2: "No se graba ni se sube nada", p3: "Se apaga apenas cierras", go: "Permitir cámara", retry: "Intentar de nuevo", deniedT: "Cámara bloqueada", hIOS: "iPhone: Ajustes › Safari › Cámara › Permitir, y recarga esta página.", hAnd: "Android: toca el candado junto a la dirección › Permisos › Cámara › Permitir.", hDesk: "Computador: haz clic en el candado o ícono de cámara de la barra de direcciones › Cámara › Permitir, y vuelve a intentar.", nocam: "No encontramos una cámara en este dispositivo.", busy: "Otra aplicación está usando la cámara. Ciérrala e inténtalo de nuevo.", insecure: "La cámara solo funciona en la versión segura (https) del sitio.", recoT: "Tu tipo de rostro", recoBtn: "Probar la ideal para ti", recoOk: "Ideal para tu rostro", recoScan: "Mira de frente a la cámara para darte tu recomendación…",
    shapes: { oval: "Ovalado", round: "Redondo", square: "Cuadrado", heart: "Corazón", oblong: "Alargado", diamond: "Diamante" },
    why: { oval: "Proporciones equilibradas: te queda casi todo, sobre todo las monturas grandes.", round: "Las monturas rectas y angulares le dan definición a tus rasgos suaves.", square: "Las monturas curvas y redondeadas suavizan una mandíbula marcada.", heart: "Las monturas más anchas abajo o de líneas suaves equilibran una frente amplia.", oblong: "Las monturas altas y grandes acortan y equilibran un rostro largo.", diamond: "Las cat-eye y ovaladas resaltan tus pómulos." }, scanT: "Analizando tu rostro", mW: "Ancho", mL: "Largo", mJ: "Mandíbula", mPD: "Distancia pupilar", fitOk: "Ajustadas a tu rostro", again: "Analizar de nuevo", shapeIs: "Rostro", buy: "Agregar al carrito", bought: "Agregado ✓ · Ver carrito", photo: "Foto", video: "Video", save: "Guardar", share: "Compartir", retake: "Repetir", rec: "Grabando", norec: "Este navegador no permite grabar video.", light: "Consejo: mírate de frente a una ventana o una luz para un resultado más real" }
};
const t = (k) => (T[lang] || T.en)[k];

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
function names() { const P = window.VYSOR_PRODUCTS || []; const m = {}; P.forEach((p) => { m[p.i] = p.name; }); return m; }

function build() {
  const N = names();
  ui = el("div", "tro");
  ui.setAttribute("role", "dialog"); ui.setAttribute("aria-modal", "true");
  ui.innerHTML =
    '<div class="tro-stage"><video class="tro-v" playsinline muted></video><canvas class="tro-c"></canvas>' +
    '<div class="tro-msg"><div class="tro-spin"></div><p></p></div><div class="tro-hint"></div>' +
    '<div class="tro-perm"><div class="tro-cam"><svg viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="13" width="28" height="22" rx="6"/><path d="M33 21l10-6v18l-10-6z"/><circle cx="19" cy="24" r="5"/></svg></div><h3></h3><p class="tro-pb"></p><ul><li></li><li></li><li></li></ul><button class="tro-go"></button><p class="tro-help"></p></div>' +
    '<div class="tro-top"><span class="tro-title"></span><button class="tro-x" aria-label="">✕</button></div>' +
    '<div class="tro-reco"><span class="tro-reco-k"></span><b class="tro-reco-s"></b><p class="tro-reco-w"></p><span class="tro-reco-ok"></span><button class="tro-reco-b"></button><button class="tro-reco-a"></button></div>' +
    '<div class="tro-name"></div><div class="tro-rec"><i></i><b>0:00</b></div>' +
    '<div class="tro-rev"><div class="tro-rev-m"></div><div class="tro-rev-b"><button data-a="retake"></button><button data-a="share"></button><button class="pri" data-a="save"></button></div></div>' +
    '<div class="tro-bottom"><div class="tro-strip"></div><div class="tro-modes" role="tablist"><button class="tro-mode on" data-m="photo"></button><button class="tro-mode" data-m="video"></button></div><button class="tro-snap" aria-label=""><span></span></button><button class="tro-buy"></button><p class="tro-priv"></p></div></div>';
  const strip = ui.querySelector(".tro-strip");
  IDS.forEach((i) => {
    const b = el("button", "tro-th"); b.dataset.i = i; b.setAttribute("aria-label", N[i] || "");
    const im = new Image(); im.src = "/img/try/t" + String(i).padStart(2, "0") + ".webp?v=6"; im.alt = ""; b.appendChild(im);
    b.addEventListener("click", () => select(i)); strip.appendChild(b);
  });
  ui.querySelector(".tro-x").addEventListener("click", close);
  ui.querySelector(".tro-snap").addEventListener("click", () => (mode === "video" ? toggleRec() : snap()));
  ui.querySelectorAll(".tro-mode").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.m)));
  ui.querySelector(".tro-rev-b").addEventListener("click", (e) => { const a = e.target.dataset && e.target.dataset.a; if (a === "retake") review(null); else if (a === "save") saveCap(); else if (a === "share") shareCap(); });
  ui.querySelector(".tro-go").addEventListener("click", start);
  ui.querySelector(".tro-buy").addEventListener("click", () => {
    if (bought[cur]) { close(); window.dispatchEvent(new CustomEvent("vysor:opencart")); return; }
    window.dispatchEvent(new CustomEvent("vysor:addcart", { detail: cur }));
  });
  window.addEventListener("vysor:added", (e) => { if (e.detail && e.detail.ok) { bought[e.detail.i] = true; buyLabel(); } });
  fetch("/catalog.json").then((r) => r.json()).then((c) => { c.forEach((p, i) => { if (typeof p.price === "number") prices[i] = p.price; }); buyLabel(); }).catch(() => {});
  ui.querySelector(".tro-reco-b").addEventListener("click", () => { if (reco) select(reco.order[0]); });
  ui.querySelector(".tro-reco-a").addEventListener("click", rescan);
  ui.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.body.appendChild(ui);
}

const bought = {}, prices = {};
function buyLabel() { if (!ui) return; const b = ui.querySelector(".tro-buy"); b.classList.toggle("done", !!bought[cur]); b.textContent = bought[cur] ? t("bought") : t("buy") + (prices[cur] != null ? "  ·  $" + prices[cur] : ""); }
function texts() {
  ui.querySelector(".tro-title").textContent = t("title");
  ui.querySelector(".tro-x").setAttribute("aria-label", t("close"));
  ui.querySelector(".tro-snap").setAttribute("aria-label", t("snap"));
  ui.querySelector(".tro-priv").textContent = t("privacy"); buyLabel();
  ui.querySelectorAll(".tro-mode").forEach((b) => { b.textContent = t(b.dataset.m); });
  ui.querySelectorAll(".tro-rev-b button").forEach((b) => { b.textContent = t(b.dataset.a); });
  ui.querySelector(".tro-perm h3").textContent = t("permT");
  ui.querySelector(".tro-pb").textContent = t("permB");
  const li = ui.querySelectorAll(".tro-perm li"); li[0].textContent = t("p1"); li[1].textContent = t("p2"); li[2].textContent = t("p3");
}
function perm(mode, extra) {
  // mode: "ask" | "denied" | "" (ocultar)
  const p = ui.querySelector(".tro-perm"); p.style.display = mode ? "flex" : "none"; p.classList.toggle("bad", mode === "denied");
  if (!mode) return;
  ui.querySelector(".tro-perm h3").textContent = mode === "denied" ? t("deniedT") : t("permT");
  ui.querySelector(".tro-pb").textContent = mode === "denied" ? (extra || "") : t("permB");
  ui.querySelector(".tro-perm ul").style.display = mode === "denied" ? "none" : "";
  ui.querySelector(".tro-go").textContent = mode === "denied" ? t("retry") : t("go");
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), and = /Android/.test(ua);
  ui.querySelector(".tro-help").textContent = mode === "denied" ? t(ios ? "hIOS" : and ? "hAnd" : "hDesk") : "";
  setTimeout(() => ui.querySelector(".tro-go").focus({ preventScroll: true }), 50);
}
function msg(text, spin) { const m = ui.querySelector(".tro-msg"); m.style.display = text ? "flex" : "none"; m.querySelector("p").textContent = text || ""; m.querySelector(".tro-spin").style.display = spin ? "block" : "none"; }

function loadImg(i) {
  if (imgs[i]) return imgs[i];
  const im = new Image(); im.src = "/img/try/t" + String(i).padStart(2, "0") + ".webp?v=6"; imgs[i] = im;
  const mk = new Image(); mk.src = "/img/try/t" + String(i).padStart(2, "0") + "m.webp?v=6"; masks[i] = mk;
  const tx = new Image(); tx.src = "/img/try/t" + String(i).padStart(2, "0") + "t.webp?v=6"; ttex[i] = tx; return im;
}
function select(i) {
  cur = i; loadImg(i);
  ui.querySelectorAll(".tro-th").forEach((b) => b.classList.toggle("on", Number(b.dataset.i) === i));
  const n = names()[i] || ""; const nm = ui.querySelector(".tro-name"); nm.textContent = n; nm.classList.remove("in"); void nm.offsetWidth; nm.classList.add("in");
  okReco(); buyLabel(); if (scan.done) fitT0 = performance.now();
  const on = ui.querySelector(".tro-th.on"); if (on) on.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
}

async function open(i, l) {
  lang = l === "es" ? "es" : "en";
  if (!ui) build();
  texts(); ui.classList.add("show"); document.documentElement.classList.add("tro-lock");
  select(IDS.indexOf(i) >= 0 ? i : IDS[0]);
  msg("", false);
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { perm("denied", t("insecure")); return; }
  // Si el permiso ya fue concedido antes, entramos directo; si no, primero explicamos por qué pedimos la cámara.
  let state = "prompt";
  try { if (navigator.permissions) state = (await navigator.permissions.query({ name: "camera" })).state; } catch (e) {}
  // Precargamos el motor mientras el cliente lee la tarjeta
  prepare().catch(() => {});
  if (state === "granted") start(); else perm("ask");
}

let preparing = null;
function prepare() {
  if (landmarker) return Promise.resolve();
  if (preparing) return preparing;
  preparing = (async () => {
    const { FaceLandmarker, FilesetResolver } = await import("/vendor/mediapipe/vision_bundle.mjs");
    fileset = await FilesetResolver.forVisionTasks(WASM);
    window.__visorsFL = FaceLandmarker;
    if (window.__troCPU) delegate = "CPU";
    try { landmarker = await FaceLandmarker.createFromOptions(fileset, opts(delegate)); }
    catch (e) { delegate = "CPU"; landmarker = await FaceLandmarker.createFromOptions(fileset, opts("CPU")); }
  })();
  preparing.catch(() => { preparing = null; });
  return preparing;
}

async function start() {
  perm(""); msg(t("allow"), true);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    const n = e && e.name;
    msg("", false);
    perm("denied", n === "NotFoundError" || n === "OverconstrainedError" ? t("nocam") : n === "NotReadableError" || n === "AbortError" ? t("busy") : t("denied"));
    return;
  }
  if (!ui.classList.contains("show")) { stream.getTracks().forEach((tr) => tr.stop()); stream = null; return; }
  const v = ui.querySelector(".tro-v"); v.srcObject = stream; await v.play().catch(() => {});
  msg(t("loading"), true);
  try { await prepare(); } catch (e) { console.error(e); msg(t("denied"), false); return; }
  if (!stream) return; // se cerró mientras cargaba
  msg("", false); smooth = null; light = null; frame = 0; startT = performance.now(); reco = null; faceAcc = []; scan = { p: 0, done: false, last: 0 }; fitT0 = 0; showReco();
  const h = ui.querySelector(".tro-hint"); h.textContent = t("light"); h.classList.add("show", "tip"); setTimeout(() => { h.classList.remove("tip", "show"); }, 3500);
  loop();
}

// Iluminación de la escena: medimos la luz real de la cara para que las gafas no "brillen" más que la foto.
let light = null, frame = 0, probe = null, glassC = null;
function sampleLight(v, W, H, cx, cy, fw) {
  if (!probe) { probe = document.createElement("canvas"); probe.width = probe.height = 16; scene = document.createElement("canvas"); scene.width = 32; scene.height = 24; }
  const p = probe.getContext("2d", { willReadFrequently: true }), q = scene.getContext("2d", { willReadFrequently: true });
  const s = fw * .7; // zona frente/mejillas alrededor de los ojos (coordenadas del video original, sin espejo)
  let d, e;
  try { p.drawImage(v, W - cx - s / 2, cy - s * .55, s, s, 0, 0, 16, 16); d = p.getImageData(0, 0, 16, 16).data; q.drawImage(v, 0, 0, 32, 24); e = q.getImageData(0, 0, 32, 24).data; } catch (err) { return; }
  let r = 0, g = 0, b = 0, lf = 0, rt = 0;
  for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; const l = .2126 * d[k] + .7152 * d[k + 1] + .0722 * d[k + 2]; if (((k / 4) % 16) < 8) lf += l; else rt += l; }
  const n = d.length / 4; r /= n; g /= n; b /= n;
  // niveles de la escena: qué tan negro es el negro y qué tan blanco el blanco en ESTA cámara
  const px = []; for (let k = 0; k < e.length; k += 4) px.push([.2126 * e[k] + .7152 * e[k + 1] + .0722 * e[k + 2], e[k], e[k + 1], e[k + 2]]);
  px.sort((A, B) => A[0] - B[0]); const nd = Math.max(4, Math.round(px.length * .06)); let lr = 0, lg = 0, lb = 0;
  for (let k = 0; k < nd; k++) { lr += px[k][1]; lg += px[k][2]; lb += px[k][3]; }
  const tgt = { lum: .2126 * r + .7152 * g + .0722 * b, r, g, b, dir: (lf - rt) / Math.max(1, lf + rt) * 2, lr: lr / nd, lg: lg / nd, lb: lb / nd, hi: px[Math.round(px.length * .97)][0] };
  if (!light) light = tgt; else for (const k in tgt) light[k] += (tgt[k] - light[k]) * .25;
}
let scene = null, envC = null;
// Parámetros de luz para pintar: nivel de negro (lo), ganancia por canal (gain) y dirección de la luz
function lightParams() {
  if (!light) return { lo: [0, 0, 0], gain: [1, 1, 1], dir: 0 };
  const lo = [light.lr, light.lg, light.lb].map((q) => Math.min(.22, q / 255 * .85));
  const k = Math.min(.94, Math.max(.5, light.lum / 140)), m = (light.r + light.g + light.b) / 3 || 1, hi = Math.min(1, Math.max(.72, light.hi / 255 + .06));
  const gain = [light.r, light.g, light.b].map((q, j) => (hi - lo[j]) * k * (1 + (q / m - 1) * .22));
  return { lo, gain, dir: Math.max(-1, Math.min(1, light.dir * 2.2)) };
}
function shadeGlasses(im, gw, gh) {
  // Copia de las gafas oscurecida y teñida según la luz de la escena (funciona también en Safari, sin ctx.filter).
  if (!glassC) glassC = document.createElement("canvas");
  const w = Math.max(2, Math.round(gw)), h = Math.max(2, Math.round(gh));
  if (glassC.width !== w || glassC.height !== h) { glassC.width = w; glassC.height = h; }
  const g = glassC.getContext("2d"); g.clearRect(0, 0, w, h); g.globalCompositeOperation = "source-over"; g.drawImage(im, 0, 0, w, h);
  if (light) {
    const dark = Math.min(.55, Math.max(0, (150 - light.lum) / 150 * .75)); // escenas oscuras → gafas más oscuras
    g.globalCompositeOperation = "source-atop";
    if (dark > .01) { g.fillStyle = "rgba(0,0,0," + dark.toFixed(3) + ")"; g.fillRect(0, 0, w, h); }
    // tinte de la luz ambiente (cálida/fría) muy suave
    g.fillStyle = "rgba(" + Math.round(light.r) + "," + Math.round(light.g) + "," + Math.round(light.b) + ",.1)"; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "source-over";
  }
  return glassC;
}

// ---------- Recomendación según el tipo de rostro (se calcula en el dispositivo, no se guarda) ----------
// estilo de cada modelo → qué tan bien le va a cada forma de rostro (0 a 3)
const STYLE = {
  0: { oval: 3, round: 1, square: 3, heart: 2, oblong: 3, diamond: 1 },   // máscara curva oversize
  2: { oval: 3, round: 1, square: 3, heart: 3, oblong: 3, diamond: 1 },   // aviador máscara
  3: { oval: 2, round: 3, square: 1, heart: 2, oblong: 2, diamond: 2 },   // aviador de líneas rectas
  4: { oval: 3, round: 1, square: 2, heart: 3, oblong: 3, diamond: 1 },   // aviador máscara
  5: { oval: 2, round: 2, square: 3, heart: 1, oblong: 1, diamond: 3 },   // cat-eye
  7: { oval: 2, round: 3, square: 0, heart: 1, oblong: 1, diamond: 2 },   // rectangular
  9: { oval: 3, round: 0, square: 3, heart: 3, oblong: 2, diamond: 3 }    // mariposa redondeada
};
let reco = null, faceAcc = [];
function faceSample(lm, W, H, R, D) {
  if (reco || Math.abs(R[2]) > .14 || Math.abs(D[2]) > .28) return; // solo de frente
  const P = (k) => [lm[k].x * W, lm[k].y * H, lm[k].z * W], d = (a, b) => len(sub(P(a), P(b)));
  const wd = d(234, 454);
  faceAcc.push([d(10, 152) / wd, d(172, 397) / wd, d(54, 284) / wd, d(58, 288) / wd]);
  if (faceAcc.length < 24) return;
  const med = (j) => { const v = faceAcc.map((q) => q[j]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const r = med(0), jw = med(1), fh = med(2), gn = med(3);
  let shape = "oval";
  if (r >= 1.36) shape = "oblong";                       // bastante más largo que ancho
  else if (jw >= .86 && r < 1.3) shape = "square";        // mandíbula casi tan ancha como los pómulos
  else if (fh - jw >= .1) shape = "heart";                // frente claramente más ancha que la mandíbula
  else if (fh < .8 && jw < .76) shape = "diamond";        // pómulos más anchos que frente y mandíbula
  else if (r < 1.17) shape = "round";                     // casi tan ancho como largo, contorno suave
  window.__troFace = { r, jw, fh, gn, shape };
  const order = IDS.slice().sort((a, b) => STYLE[b][shape] - STYLE[a][shape]);
  reco = { shape, order, best: IDS.filter((i) => STYLE[i][shape] >= 3) };
  if (!reco.best.length) reco.best = [order[0]];
  if (scan.done) showReco();
}
function okReco() { const o = ui && ui.querySelector(".tro-reco-ok"); if (!o) return; const y = !!(reco && reco.best.indexOf(cur) >= 0); o.textContent = y ? "✓ " + t("recoOk") : ""; o.style.display = y ? "block" : "none"; }
function showReco() {
  const b = ui.querySelector(".tro-reco");
  if (!reco) { b.classList.remove("show"); ui.querySelectorAll(".tro-th").forEach((q) => q.classList.remove("rec")); return; }
  ui.querySelector(".tro-reco-k").textContent = t("recoT"); ui.querySelector(".tro-reco-s").textContent = t("shapes")[reco.shape];
  ui.querySelector(".tro-reco-w").textContent = t("why")[reco.shape]; ui.querySelector(".tro-reco-b").textContent = t("recoBtn"); ui.querySelector(".tro-reco-a").textContent = "↻ " + t("again");
  ui.querySelectorAll(".tro-th").forEach((q) => q.classList.toggle("rec", reco.best.indexOf(Number(q.dataset.i)) >= 0));
  okReco(); b.classList.add("show");
}

// ---------- Experiencia: análisis del rostro y confirmación de ajuste (se dibuja en la imagen, así sale en fotos y videos) ----------
let scan = { p: 0, done: false, last: 0 }, fitT0 = 0;
const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10];
function rescan() { reco = null; faceAcc = []; scan = { p: 0, done: false, last: 0 }; showReco(); }
function pill(x, text, cx, cy, u, al) {
  x.font = "600 " + u + "px Inter, sans-serif"; const w = x.measureText(text).width + u * 1.3, h = u * 1.9;
  x.globalAlpha = al; x.fillStyle = "rgba(10,7,5,.72)"; x.beginPath(); if (x.roundRect) x.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); else x.rect(cx - w / 2, cy - h / 2, w, h); x.fill();
  x.strokeStyle = "rgba(217,183,122,.55)"; x.lineWidth = Math.max(1, u * .07); x.stroke();
  x.fillStyle = "#F3E3C2"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, cx, cy + u * .05); x.globalAlpha = 1;
}
function drawScan(x, lm, W, H, p) {
  const Q = (k) => [(1 - lm[k].x) * W, lm[k].y * H], dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const a = Q(234), b = Q(454), top = Q(10), chin = Q(152), fw = dd(a, b), u = Math.max(11, fw * .05), fin = Math.min(1, p * 7), fout = p > .93 ? (1 - p) / .07 : 1, A = fin * fout;
  x.save(); x.lineCap = "round"; x.lineJoin = "round";
  // línea de escaneo que recorre el rostro
  const sy = top[1] + (chin[1] - top[1]) * (.5 - .5 * Math.cos(p * Math.PI * 3)), x0 = Math.min(a[0], b[0]) - fw * .06, x1 = Math.max(a[0], b[0]) + fw * .06;
  // malla de puntos del rostro: se encienden al pasar la línea
  for (let k = 0; k < 468; k += 2) {
    const q = Q(k), g = Math.max(0, 1 - Math.abs(q[1] - sy) / (fw * .16));
    x.fillStyle = "rgba(243,221,176," + ((.38 + .6 * g) * A).toFixed(3) + ")"; x.beginPath(); x.arc(q[0], q[1], Math.max(1.1, fw * (.006 + .006 * g)), 0, 6.3); x.fill();
  }
  let g = x.createLinearGradient(0, sy - fw * .14, 0, sy + fw * .14); g.addColorStop(0, "rgba(217,183,122,0)"); g.addColorStop(.5, "rgba(217,183,122," + (.3 * A) + ")"); g.addColorStop(1, "rgba(217,183,122,0)");
  x.fillStyle = g; x.fillRect(x0, sy - fw * .14, x1 - x0, fw * .28);
  x.strokeStyle = "rgba(255,240,205," + (.95 * A) + ")"; x.lineWidth = Math.max(1.5, fw * .006); x.shadowColor = "rgba(217,183,122,.9)"; x.shadowBlur = fw * .04;
  x.beginPath(); x.moveTo(x0, sy); x.lineTo(x1, sy); x.stroke(); x.shadowBlur = 0;
  // contorno del rostro, trazado poco a poco
  const n = Math.max(2, Math.floor(OVAL.length * Math.min(1, p / .45)));
  x.strokeStyle = "rgba(217,183,122," + (.85 * A) + ")"; x.lineWidth = Math.max(1.5, fw * .007); x.beginPath();
  for (let k = 0; k < n; k++) { const q = Q(OVAL[k]); if (k) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke();
  // esquinas de encuadre
  const bx0 = x0 - fw * .04, bx1 = x1 + fw * .04, by0 = top[1] - fw * .12, by1 = chin[1] + fw * .08, c = fw * .1;
  x.strokeStyle = "rgba(243,227,194," + (.9 * A) + ")"; x.lineWidth = Math.max(2, fw * .009); x.beginPath();
  [[bx0, by0, 1, 1], [bx1, by0, -1, 1], [bx0, by1, 1, -1], [bx1, by1, -1, -1]].forEach((k) => { x.moveTo(k[0] + c * k[2], k[1]); x.lineTo(k[0], k[1]); x.lineTo(k[0], k[1] + c * k[3]); }); x.stroke();
  // medidas reales: el iris humano mide ~11,7 mm, eso da la escala en milímetros
  let mm = 0; if (lm.length >= 478) { const ip = (dd(Q(469), Q(471)) + dd(Q(474), Q(476))) / 2; if (ip > 2) mm = 11.7 / ip; }
  const cmv = (px) => (mm ? (px * mm / 10).toFixed(1).replace(".", lang === "es" ? "," : ".") + " cm" : Math.round(px / fw * 100) + "%");
  const meas = (i0, i1, label, st, off, val) => {
    if (p < st) return; const pr = Math.min(1, (p - st) / .1), m0 = Q(i0), m1 = Q(i1), e = [m0[0] + (m1[0] - m0[0]) * pr, m0[1] + (m1[1] - m0[1]) * pr];
    x.strokeStyle = "rgba(255,255,255," + (.95 * fout) + ")"; x.lineWidth = Math.max(1.5, fw * .006); x.setLineDash([fw * .02, fw * .014]); x.beginPath(); x.moveTo(m0[0], m0[1]); x.lineTo(e[0], e[1]); x.stroke(); x.setLineDash([]);
    x.fillStyle = "rgba(243,221,176," + fout + ")"; [m0, e].forEach((q) => { x.beginPath(); x.arc(q[0], q[1], fw * .012, 0, 6.3); x.fill(); });
    if (pr >= 1) pill(x, label + "  " + (val || cmv(dd(m0, m1))), (m0[0] + m1[0]) / 2 + off[0] * fw, (m0[1] + m1[1]) / 2 + off[1] * fw, u * .82, Math.min(1, (p - st - .1) / .05) * fout);
  };
  meas(234, 454, t("mW"), .2, [0, -.07]);
  meas(10, 152, t("mL"), .34, [.3, .12]);
  meas(172, 397, t("mJ"), .48, [0, .08]);
  if (lm.length >= 478) meas(468, 473, t("mPD"), .62, [0, .2], mm ? Math.round(dd(Q(468), Q(473)) * mm) + " mm" : "");
  // estado
  const done = p > .86 && reco, txt = done ? t("shapeIs") + ": " + t("shapes")[reco.shape] + "  ✓" : t("scanT") + "  " + Math.round(p * 100) + "%";
  pill(x, txt.toUpperCase(), (a[0] + b[0]) / 2, by0 - u * 1.6, u * .9, fin);
  x.restore();
}
function drawFit(x, s, tm) {
  if (tm > 2300) return;
  const fw = s[12], cx = s[0], cy = s[1] - fw * .66, r = fw * .085, u = Math.max(11, fw * .05), al = tm > 1900 ? 1 - (tm - 1900) / 400 : 1;
  const k1 = Math.min(1, Math.max(0, (tm - 200) / 420)), k2 = Math.min(1, Math.max(0, (tm - 560) / 280));
  x.save(); x.globalAlpha = al; x.lineCap = "round"; x.lineJoin = "round";
  x.fillStyle = "rgba(10,7,5,.6)"; x.beginPath(); x.arc(cx, cy, r, 0, 6.3); x.fill();
  x.strokeStyle = "#E7C98C"; x.lineWidth = Math.max(2, r * .16); x.shadowColor = "rgba(217,183,122,.8)"; x.shadowBlur = r * .5;
  x.beginPath(); x.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k1); x.stroke();
  if (k2 > 0) { const p0 = [cx - r * .42, cy + r * .02], p1 = [cx - r * .1, cy + r * .36], p2 = [cx + r * .46, cy - r * .32], h = Math.min(1, k2 * 2), j = Math.max(0, k2 * 2 - 1);
    x.beginPath(); x.moveTo(p0[0], p0[1]); x.lineTo(p0[0] + (p1[0] - p0[0]) * h, p0[1] + (p1[1] - p0[1]) * h); if (j > 0) x.lineTo(p1[0] + (p2[0] - p1[0]) * j, p1[1] + (p2[1] - p1[1]) * j); x.stroke(); }
  x.shadowBlur = 0;
  if (tm > 760) pill(x, (reco && reco.best.indexOf(cur) >= 0 ? t("recoOk") : t("fitOk")).toUpperCase(), cx, cy - r - u * 1.5, u * .82, Math.min(1, (tm - 760) / 250) * al);
  x.restore();
}

// ---------- Motor 3D ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const STRIPS = 22, LAYERS = 4;
let frontC = null, gl = null, glFor = null, glMask = null, tintC = null, tempC = null; const U = {}, masks = {}, ttex = {};
function draw3D(x, im, fit, s) {
  const O = [s[0], s[1], s[2]], R = norm([s[3], s[4], s[5]]), D = norm([s[6], s[7], s[8]]), N = norm([s[9], s[10], s[11]]), fw = s[12];
  const gw = fw * fit.w, gh = gw * im.naturalHeight / im.naturalWidth, v0 = -gh * fit.cy;
  const cam = fw * 2.6; // distancia aproximada de una selfie: da la perspectiva (lo cercano se ve más grande)
  // proyección de un punto del modelo (u: derecha, v: abajo, w: hacia la cámara)
  const pr = (u, v, w) => { const dz = u * R[2] + v * D[2] + w * N[2], k = cam / (cam + dz); return [O[0] + k * (u * R[0] + v * D[0] + w * N[0]), O[1] + k * (u * R[1] + v * D[1] + w * N[1]), k]; };
  // curvatura del frente: como unas gafas reales, los extremos se van hacia atrás envolviendo la cara
  const wrap = (u) => { const q = u / (gw / 2); return -q * q * fw * .055; };
  const depth = fw * .03; // grosor de la montura
  const LP = lightParams(), gAvg = (LP.gain[0] + LP.gain[1] + LP.gain[2]) / 3;
  const hv = v0 + gh * fit.hinge, th = gh * fit.th;
  const cw = x.canvas.width, ch = x.canvas.height;

  // --- patillas: de la bisagra hacia la oreja. Solo se ve la del lado hacia el que gira la cabeza ---
  for (const sd of [-1, 1]) {
    const uh = sd * gw * .485, h = pr(uh, hv, wrap(uh) - depth), m = pr(sd * fw * .5, hv + gh * .06, -fw * .78);
    // termina sobre la oreja real detectada (mezclada con el modelo para que no tiemble)
    const ear = sd < 0 ? [s[13], s[14], s[15]] : [s[16], s[17], s[18]], e3 = add(add(ear, mul(N, -fw * .16)), mul(D, -fw * .05));
    const e = [m[0] * .35 + e3[0] * .65, m[1] * .35 + e3[1] * .65, m[2]];
    const out = (e[0] - h[0]) * sd;
    const vis = Math.min(1, Math.max(0, (out - fw * .012) / (fw * .07)));
    if (vis <= 0) continue;
    // 1) la patilla se pinta en un lienzo propio: material real + volumen + luz + desvanecido hacia la oreja
    const TW = 256, TH = 48; if (!tempC) { tempC = document.createElement("canvas"); tempC.width = TW; tempC.height = TH; }
    const tc = tempC.getContext("2d"); tc.setTransform(1, 0, 0, 1, 0, 0); tc.globalCompositeOperation = "source-over"; tc.clearRect(0, 0, TW, TH);
    const taper = .6 * (e[2] / h[2]); // se afina hacia la oreja (y por perspectiva)
    tc.save(); tc.beginPath(); tc.moveTo(0, 1); tc.lineTo(TW * .5, TH * (.5 - .5 * (1 + taper) / 2) + 1); tc.lineTo(TW, TH * (.5 - taper / 2)); tc.lineTo(TW, TH * (.5 + taper / 2)); tc.lineTo(TW * .5, TH * (.5 + .5 * (1 + taper) / 2) - 1); tc.lineTo(0, TH - 1); tc.closePath(); tc.clip();
    const tx = ttex[cur];
    if (tx && tx.complete && tx.naturalWidth) tc.drawImage(tx, 0, 0, TW, TH); else { tc.fillStyle = "rgb(" + fit.col + ")"; tc.fillRect(0, 0, TW, TH); }
    // volumen: una patilla es una barra redondeada → brillo arriba, sombra abajo
    let g = tc.createLinearGradient(0, 0, 0, TH); g.addColorStop(0, "rgba(255,255,255,.04)"); g.addColorStop(.22, "rgba(255,255,255,.11)"); g.addColorStop(.45, "rgba(255,255,255,0)"); g.addColorStop(.7, "rgba(0,0,0,.12)"); g.addColorStop(1, "rgba(0,0,0,.5)");
    tc.fillStyle = g; tc.fillRect(0, 0, TW, TH);
    // se oscurece al alejarse (queda a la sombra de la cabeza y del cabello)
    g = tc.createLinearGradient(0, 0, TW, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.38)"); tc.fillStyle = g; tc.fillRect(0, 0, TW, TH);
    // bisagra: junta oscura + pieza metálica
    if (fit.th >= .12) {
    tc.fillStyle = "rgba(0,0,0,.55)"; tc.fillRect(9, 0, 2.5, TH);
    g = tc.createLinearGradient(0, TH * .3, 0, TH * .7); g.addColorStop(0, "rgba(235,235,235,.9)"); g.addColorStop(.5, "rgba(150,150,150,.9)"); g.addColorStop(1, "rgba(70,70,70,.9)");
    tc.fillStyle = g; tc.fillRect(12, TH * .34, 9, TH * .32);
    }
    // luz de la escena (mismos niveles que la cámara)
    tc.fillStyle = "rgba(0,0,0," + Math.min(.7, Math.max(0, 1 - gAvg)).toFixed(3) + ")"; tc.fillRect(0, 0, TW, TH);
    tc.fillStyle = "rgba(" + LP.lo.map((q) => Math.round(q * 255)) + ",.5)"; tc.globalCompositeOperation = "lighter"; tc.fillRect(0, 0, TW, TH);
    tc.restore();
    tc.globalCompositeOperation = "destination-in"; g = tc.createLinearGradient(0, 0, TW, 0); g.addColorStop(0, "rgba(0,0,0," + vis + ")"); g.addColorStop(.68, "rgba(0,0,0," + vis + ")"); g.addColorStop(1, "rgba(0,0,0,0)");
    tc.fillStyle = g; tc.fillRect(0, 0, TW, TH); tc.globalCompositeOperation = "source-over";
    // 2) se coloca en perspectiva entre la bisagra y la oreja, con su sombra sobre la sien
    const t1 = th * h[2];
    x.save(); x.shadowColor = "rgba(18,9,4," + (.45 * vis).toFixed(3) + ")"; x.shadowBlur = gw * .035; x.shadowOffsetX = -LP.dir * gw * .015; x.shadowOffsetY = gw * .022;
    x.transform((e[0] - h[0]) / TW, (e[1] - h[1]) / TW, D[0] * t1 / TH, D[1] * t1 / TH, h[0] - D[0] * t1 / 2, h[1] - D[1] * t1 / 2);
    x.drawImage(tempC, 0, 0); x.restore();
  }

  // --- frente ---
  if (!frontC) { const c0 = document.createElement("canvas"); initGL(c0); frontC = gl ? c0 : document.createElement("canvas"); }
  if (frontC.width !== cw || frontC.height !== ch) { frontC.width = cw; frontC.height = ch; }
  const sk = light ? Math.min(1, Math.max(.35, (light.hi - light.lum * .35) / 200)) : .7;
  if (gl) {
    const n = STRIPS, pos = new Float32Array((n + 1) * 2 * 4);
    const mesh = (dw) => {
      for (let k = 0; k <= n; k++) {
        const u = -gw / 2 + gw * k / n, w = wrap(u) + dw, a = pr(u, v0, w), b = pr(u, v0 + gh, w), o = k * 8;
        pos[o] = a[0] / cw * 2 - 1; pos[o + 1] = 1 - a[1] / ch * 2; pos[o + 2] = k / n; pos[o + 3] = 0;
        pos[o + 4] = b[0] / cw * 2 - 1; pos[o + 5] = 1 - b[1] / ch * 2; pos[o + 6] = k / n; pos[o + 7] = 1;
      }
      gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLE_STRIP, 0, (n + 1) * 2);
    };
    gl.viewport(0, 0, cw, ch); gl.clearColor(0, 0, 0, 0);
    const mk = masks[cur];
    if (glFor !== im || (mk && mk.complete && mk.naturalWidth && glMask !== mk)) {
      gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pot(im)); gl.generateMipmap(gl.TEXTURE_2D); glFor = im;
      gl.activeTexture(gl.TEXTURE1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      if (mk && mk.complete && mk.naturalWidth) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pot(mk)); glMask = mk; }
      else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); glMask = null; }
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    // entorno: la propia escena, pequeña y borrosa, es lo que "reflejan" los cristales
    if (!envC) { envC = document.createElement("canvas"); envC.width = 64; envC.height = 36; }
    envC.getContext("2d").drawImage(x.canvas, 0, 0, 64, 36);
    gl.activeTexture(gl.TEXTURE2); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, envC);
    gl.uniform3fv(U.lo, LP.lo); gl.uniform3fv(U.gain, LP.gain); gl.uniform2f(U.res, cw, ch);
    gl.uniform4f(U.p, LP.dir, R[2], D[2], (performance.now() % 1000) / 1000); gl.uniform1f(U.refl, fit.refl || .15);
    gl.uniform3fv(U.lens, fit.lens || [.5, .5, .5]); gl.uniform1f(U.dens, fit.dens || .7); gl.uniform1f(U.grad, fit.grad || 0);
    // pasada 1: el cristal FILTRA la luz (multiplica el color de la piel, como un lente tintado real)
    if (!tintC) tintC = document.createElement("canvas");
    if (tintC.width !== cw || tintC.height !== ch) { tintC.width = cw; tintC.height = ch; }
    gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(U.pass, 0); gl.uniform1f(U.layer, 0); mesh(0);
    const tcx = tintC.getContext("2d"); tcx.clearRect(0, 0, cw, ch); tcx.drawImage(frontC, 0, 0);
    x.save(); x.globalCompositeOperation = "multiply"; x.drawImage(tintC, 0, 0); x.restore();
    // pasada 2: montura con grosor (capas hacia atrás), brillos y reflejos del cristal
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform1f(U.pass, 1);
    for (let L = LAYERS; L >= 1; L--) { gl.uniform1f(U.layer, L / LAYERS); mesh(-depth * L / LAYERS); }
    gl.uniform1f(U.layer, 0); mesh(0);
  } else {
    const gimg = shadeGlasses(im, gw, gh);
    const f = frontC.getContext("2d"); f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = "source-over"; f.clearRect(0, 0, cw, ch);
    const iw = gimg.width, ih = gimg.height, NS = 14;
    for (let k = 0; k < NS; k++) {
      const u0 = -gw / 2 + gw * k / NS, u1 = -gw / 2 + gw * (k + 1) / NS;
      const p0 = pr(u0, v0, 0), p1 = pr(u1, v0, 0), q0 = pr(u0, v0 + gh, 0);
      const sx0 = Math.round(iw * k / NS), sx1 = Math.round(iw * (k + 1) / NS), sw = sx1 - sx0, ex = k < NS - 1 ? Math.min(2, iw - sx1) : 0;
      f.save();
      f.setTransform((p1[0] - p0[0]) / sw, (p1[1] - p0[1]) / sw, (q0[0] - p0[0]) / ih, (q0[1] - p0[1]) / ih, p0[0], p0[1]);
      f.beginPath(); f.rect(0, -2, sw + ex, ih + 4); f.clip(); f.clearRect(0, -2, sw + ex, ih + 4);
      f.drawImage(gimg, sx0, 0, sw + ex, ih, 0, 0, sw + ex, ih);
      f.restore();
    }
  }
  // sombra proyectada sobre la piel: cae al lado contrario de la luz; más marcada con luz dura, más suave en penumbra
  x.save(); x.shadowColor = "rgba(18,9,4," + (.55 * sk).toFixed(3) + ")"; x.shadowBlur = gw * .045; x.shadowOffsetX = -LP.dir * gw * .028; x.shadowOffsetY = gw * .03;
  x.drawImage(frontC, 0, 0); x.restore();
}
// las texturas se pasan a tamaño potencia de 2 para poder usar mipmaps (bordes suaves cuando la cara está lejos)
function pot(img) { const c = document.createElement("canvas"); c.width = 1024; c.height = 512; c.getContext("2d").drawImage(img, 0, 0, 1024, 512); return c; }
function initGL(cv) {
  try {
    const g = cv.getContext("webgl", { premultipliedAlpha: true, antialias: true, alpha: true }); if (!g) return;
    const sh = (t, src) => { const o = g.createShader(t); g.shaderSource(o, src); g.compileShader(o); if (!g.getShaderParameter(o, g.COMPILE_STATUS)) console.error(g.getShaderInfoLog(o)); return o; };
    const p = g.createProgram();
    g.attachShader(p, sh(g.VERTEX_SHADER, "attribute vec4 a;varying vec2 t;void main(){gl_Position=vec4(a.xy,0.,1.);t=a.zw;}"));
    g.attachShader(p, sh(g.FRAGMENT_SHADER, FRAG));
    g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return; g.useProgram(p);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); const l = g.getAttribLocation(p, "a"); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 4, g.FLOAT, false, 0, 0);
    ["s", "m", "e"].forEach((nm, j) => {
      g.activeTexture(g.TEXTURE0 + j); g.bindTexture(g.TEXTURE_2D, g.createTexture());
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, j < 2 ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      g.uniform1i(g.getUniformLocation(p, nm), j);
    });
    ["lo", "gain", "res", "p", "refl", "lens", "dens", "pass", "layer", "grad"].forEach((nm) => { U[nm] = g.getUniformLocation(p, nm); });
    gl = g;
  } catch (e) { gl = null; }
}
const FRAG = [
  "precision mediump float;varying vec2 t;uniform sampler2D s,m,e;uniform vec3 lo,gain,lens;uniform vec2 res;uniform vec4 p;uniform float refl,dens,pass,layer,grad;",
  "float rnd(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233))+p.w*6.28)*43758.5453);}",
  "void main(){vec4 c=texture2D(s,t);float a=c.a;if(a<.004){gl_FragColor=vec4(0.);return;}",
  "vec3 col=c.rgb/a;float k=texture2D(m,t).r;float fres=clamp(abs(p.y)*.9,0.,.5);",
  // pasada 0: transmisión del cristal (se multiplica sobre la imagen)
  "if(pass<.5){if(k<.01){gl_FragColor=vec4(0.);return;}vec3 lc=lens*mix(1.,mix(.55,1.5,smoothstep(.2,.85,t.y)),grad);vec3 T=mix(vec3(1.),min(lc,vec3(1.)),dens)*(1.-fres*.28);T*=1.-.10*smoothstep(.55,1.,1.-k);gl_FragColor=vec4(T*k,k);return;}",
  // capas traseras: grosor de la montura (más oscuras, sin cristal)
  "if(layer>.01){float ba=smoothstep(.35,.95,a)*(1.-smoothstep(.05,.4,k));vec3 b=(lo+col*gain)*(.62-.3*layer);gl_FragColor=vec4(b*ba,ba);return;}",
  // cara frontal: montura iluminada
  "float fa=a*(1.-k);float lit=1.+p.x*(t.x-.5)*.4+(.45-t.y)*.09;col-=max(col-vec3(.62),0.)*.6;col*=lit;col=lo+col*gain;",
  // brillo que recorre la montura al mover la cabeza (material pulido)
  "float g=dot(gain,vec3(.333));float sh=smoothstep(.16,0.,abs(t.x-.5-p.y*1.3+p.x*.18))*smoothstep(.75,.0,t.y);col+=vec3(g)*sh*.06;",
  // reflejos del cristal: entorno + franja diagonal + brillos propios del lente
  "vec2 sc=gl_FragCoord.xy/res;sc.y=1.-sc.y;",
  "vec3 env=texture2D(e,vec2(clamp(1.-sc.x+p.y*.35,0.,1.),clamp(sc.y*.7+.05-p.z*.3,0.,1.))).rgb;",
  "float lx=fract(t.x*2.);float q=lx*.8-t.y*.55+p.y*.6-p.x*.12;float band=smoothstep(.13,0.,abs(q-.02))*.55+smoothstep(.045,0.,abs(q-.24))*.35;",
  "float hl=max(0.,dot(c.rgb/a,vec3(.333))-dot(lens,vec3(.333))*1.25);",
  "vec3 r=env*env*(refl*.4+fres*.1)+vec3(g)*((1.-t.y)*.012+band*.03+hl*.03*(1.-grad));",
  "vec3 o=col*fa+r*k;o+=(rnd(gl_FragCoord.xy)-.5)*.03*fa;float oa=clamp(fa+k*(dot(r,vec3(.333))*.7+fres*.08),0.,1.);",
  "o=clamp(o,0.,1.);oa=max(oa,max(o.r,max(o.g,o.b)));gl_FragColor=vec4(o,oa);}"
].join("\n");

function loop() {
  const v = ui.querySelector(".tro-v"), c = ui.querySelector(".tro-c"), x = c.getContext("2d");
  const W = v.videoWidth || 1280, H = v.videoHeight || 720;
  if (c.width !== W) { c.width = W; c.height = H; }
  x.save(); x.translate(W, 0); x.scale(-1, 1); x.drawImage(v, 0, 0, W, H); x.restore();
  let res = null; const ts = performance.now();
  if (v.readyState >= 2 && ts > lastTs) { try { res = landmarker.detectForVideo(v, ts); lastTs = ts; } catch (e) {} }
  const lm = res && res.faceLandmarks && res.faceLandmarks[0];
  const hint = ui.querySelector(".tro-hint"), tip = hint.classList.contains("tip");
  if (lm) {
    if (!tip) hint.classList.remove("show");
    // --- Pose 3D real de la cabeza a partir de los puntos de la cara (x, y, profundidad) ---
    const P = (k) => [(1 - lm[k].x) * W, lm[k].y * H, lm[k].z * W];
    let sL = P(234), sR = P(454), eA = P(33), eB = P(263); const top = P(10), chin = P(152), nb = P(168);
    if (sL[0] > sR[0]) { const q = sL; sL = sR; sR = q; }
    const fw = len(sub(sR, sL));
    let R = norm(sub(sR, sL));
    let D = sub(chin, top); D = norm(sub(D, mul(R, dot(D, R))));   // "abajo" de la cara, perpendicular a R
    let N = cross(R, D); if (N[2] > 0) N = mul(N, -1);                // "frente" de la cara (hacia la cámara)
    if (window.__troYaw) { const g = window.__troYaw * Math.PI / 180, c = Math.cos(g), sn = Math.sin(g); const R2 = add(mul(R, c), mul(N, sn)), N2 = add(mul(N, c), mul(R, -sn)); R = R2; N = N2; }
    const eM = mul(add(eA, eB), .5);
    // el frente de las gafas va a la altura de los ojos, apoyado a la profundidad del puente de la nariz
    const O = add(eM, mul(N, dot(sub(nb, eM), N) + fw * .015));
    if (window.__troYaw) { // prueba: gira también las orejas alrededor del centro
      const g = window.__troYaw * Math.PI / 180, R0 = norm(sub(P(454), P(234))), Rr = R0[0] < 0 ? mul(R0, -1) : R0, mid = mul(add(sL, sR), .5), hw = fw / 2;
      sL = add(mid, mul(R, -hw)); sR = add(mid, mul(R, hw));
    }
    const tgt = [O[0], O[1], O[2], R[0], R[1], R[2], D[0], D[1], D[2], N[0], N[1], N[2], fw, sL[0], sL[1], sL[2], sR[0], sR[1], sR[2]];
    if (!smooth) smooth = tgt;
    else {
      // suavizado adaptativo: quieto = muy estable (sin temblor), movimiento rápido = sigue al instante
      const mv = Math.hypot(tgt[0] - smooth[0], tgt[1] - smooth[1]) / Math.max(fw, 1) + Math.abs(tgt[5] - smooth[5]) * .6;
      const al = Math.min(.85, Math.max(.22, mv * 9));
      for (let k = 0; k < tgt.length; k++) smooth[k] += (tgt[k] - smooth[k]) * al;
    }
    if (frame++ % 12 === 0) sampleLight(v, W, H, (eA[0] + eB[0]) / 2, (eA[1] + eB[1]) / 2, fw);
    faceSample(lm, W, H, R, D);
    const im = imgs[cur], fit = FIT[cur] || FIT[0], now = performance.now();
    if (!scan.done) {
      // experiencia de análisis: avanza solo mientras hay un rostro en cámara
      scan.p = Math.min(1, scan.p + Math.min(60, scan.last ? now - scan.last : 16) / 3600); scan.last = now;
      drawScan(x, lm, W, H, scan.p);
      if (scan.p >= 1) { scan.done = true; fitT0 = now; if (reco) showReco(); }
    } else if (im && im.complete && im.naturalWidth) {
      const ft = now - fitT0;
      x.globalAlpha = Math.min(1, Math.max(0, ft / 420)); draw3D(x, im, fit, smooth); x.globalAlpha = 1;
      drawFit(x, smooth, ft);
    }
    seenFace = true;
  } else {
    if (!tip) { hint.textContent = t("noface"); hint.classList.add("show"); }
    // Algunos equipos devuelven vacío con la GPU: si en 4 s no vemos ninguna cara, probamos con la CPU una vez.
    if (!seenFace && delegate === "GPU" && performance.now() - startT > 4000 && window.__visorsFL && fileset) {
      delegate = "CPU"; const old = landmarker;
      window.__visorsFL.createFromOptions(fileset, opts("CPU")).then((l) => { landmarker = l; lastTs = -1; try { old.close(); } catch (e) {} }).catch(() => {});
    }
  }
  if (recorder) mark(x, W, H);
  raf = requestAnimationFrame(loop);
}

// ---------- Captura: foto y video ----------
let mode = "photo", recorder = null, chunks = [], recT0 = 0, recTimer = 0, cap = null;
const REC_MAX = 30; // segundos
function mark(x, W, H) {
  x.save(); x.font = "600 " + Math.round(Math.min(W, H) * .045) + "px Cinzel, serif"; x.fillStyle = "rgba(243,227,194,.85)"; x.textAlign = "right"; x.shadowColor = "rgba(0,0,0,.5)"; x.shadowBlur = 6;
  x.fillText("VISORS", W - Math.min(W, H) * .04, H - Math.min(W, H) * .04); x.restore();
}
function setMode(m) {
  if (recorder) return; mode = m;
  ui.querySelectorAll(".tro-mode").forEach((b) => b.classList.toggle("on", b.dataset.m === m));
  ui.querySelector(".tro-snap").classList.toggle("vid", m === "video");
}
function snap() {
  const c = ui.querySelector(".tro-c"); if (!c.width || !stream) return;
  const fl = el("div", "tro-flash"); ui.querySelector(".tro-stage").appendChild(fl); setTimeout(() => fl.remove(), 600);
  const o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const x = o.getContext("2d");
  x.drawImage(c, 0, 0); mark(x, c.width, c.height);
  o.toBlob((b) => { if (b) review({ blob: b, type: "image", name: "visors-tryon.jpg" }); }, "image/jpeg", .93);
}
function recMime() {
  if (!window.MediaRecorder) return null;
  const L = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  for (const m of L) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {} }
  return "";
}
function toggleRec() {
  if (recorder) { try { recorder.stop(); } catch (e) {} return; }
  const c = ui.querySelector(".tro-c"), mime = recMime();
  if (mime === null || !c.captureStream || !stream) { const h = ui.querySelector(".tro-hint"); h.textContent = t("norec"); h.classList.add("show", "tip"); setTimeout(() => h.classList.remove("show", "tip"), 3000); return; }
  let rec;
  try { rec = new MediaRecorder(c.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 5000000 } : undefined); } catch (e) { return; }
  chunks = []; recorder = rec;
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    clearInterval(recTimer); recorder = null; ui.classList.remove("recording");
    const type = (rec.mimeType || mime || "video/webm").split(";")[0], blob = new Blob(chunks, { type }); chunks = [];
    if (blob.size && ui.classList.contains("show")) review({ blob, type: "video", name: "visors-tryon." + (type.indexOf("mp4") >= 0 ? "mp4" : "webm") });
  };
  rec.start(250); recT0 = performance.now(); ui.classList.add("recording");
  const lbl = ui.querySelector(".tro-rec b"); lbl.textContent = "0:00";
  recTimer = setInterval(() => { const sec = Math.floor((performance.now() - recT0) / 1000); lbl.textContent = "0:" + String(sec).padStart(2, "0"); if (sec >= REC_MAX) toggleRec(); }, 250);
}
// Pantalla de revisión: ver la foto o el video y guardarlo, compartirlo o repetirlo
function review(c) {
  const rv = ui.querySelector(".tro-rev"), m = ui.querySelector(".tro-rev-m");
  if (cap && cap.url) URL.revokeObjectURL(cap.url);
  m.innerHTML = ""; cap = c; rv.classList.toggle("show", !!c);
  if (!c) return;
  c.url = URL.createObjectURL(c.blob); c.file = null;
  try { c.file = new File([c.blob], c.name, { type: c.blob.type }); } catch (e) {}
  const node = c.type === "video" ? document.createElement("video") : new Image();
  if (c.type === "video") { node.controls = true; node.loop = true; node.muted = true; node.playsInline = true; node.setAttribute("playsinline", ""); node.autoplay = true; }
  node.src = c.url; m.appendChild(node);
  const can = !!(c.file && navigator.canShare && navigator.canShare({ files: [c.file] }));
  ui.querySelector('.tro-rev-b [data-a="share"]').style.display = can ? "" : "none";
}
function saveCap() {
  if (!cap) return; const a = document.createElement("a"); a.href = cap.url; a.download = cap.name; document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 500);
}
function shareCap() {
  if (!cap || !cap.file) return; navigator.share({ files: [cap.file], title: "VISORS" }).catch(() => {});
}

function close() {
  if (recorder) { try { recorder.stop(); } catch (e) {} }
  if (ui) { review(null); ui.classList.remove("recording"); }
  cancelAnimationFrame(raf); raf = 0;
  if (stream) { stream.getTracks().forEach((tr) => tr.stop()); stream = null; }
  if (ui) { ui.classList.remove("show"); const v = ui.querySelector(".tro-v"); v.srcObject = null; perm(""); }
  document.documentElement.classList.remove("tro-lock");
}

window.addEventListener("vysor:tryon", (e) => { const d = e.detail || {}; open(Number(d.i), d.lang); });
