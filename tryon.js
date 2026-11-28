// Probador virtual de VISORS: la cámara detecta la cara (MediaPipe, todo en el dispositivo)
// y coloca las gafas en vivo. No se envía ninguna imagen a ningún servidor.
const MP_VER = "1.2.3";
const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@" + MP_VER + "/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
// índice del producto -> ajuste del lente (ancho relativo a la cara y altura del centro de las lentes en la imagen)
const FIT = { 0: [1.12, .46], 2: [1.12, .46], 3: [1.12, .46], 4: [1.12, .46], 5: [1.02, .58], 7: [1.0, .5], 9: [1.06, .52] };
const IDS = Object.keys(FIT).map(Number);
const opts = (d) => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: "VIDEO", numFaces: 1 });

let ui = null, landmarker = null, fileset = null, delegate = "GPU", seenFace = false, startT = 0, stream = null, raf = 0, cur = 0, imgs = {}, lang = "en", smooth = null, lastTs = -1;
const T = {
  en: { title: "Virtual try-on", loading: "Preparing the try-on…", allow: "Allow camera access to see how they look on you.", denied: "We couldn't access your camera. Check your browser permissions and try again.", noface: "Center your face in the frame", privacy: "Processed only on your device · nothing is uploaded", snap: "Take photo", close: "Close", saved: "Photo saved", permT: "Try them on with your camera", permB: "To place the glasses on your face we need your camera. When your browser asks, tap “Allow”.", p1: "Live video stays on your device", p2: "Nothing is recorded or uploaded", p3: "Turns off as soon as you close", go: "Allow camera", retry: "Try again", deniedT: "Camera blocked", hIOS: "iPhone: Settings › Safari › Camera › Allow, then reload this page.", hAnd: "Android: tap the lock icon next to the address › Permissions › Camera › Allow.", hDesk: "Computer: click the lock/camera icon in the address bar › Camera › Allow, then try again.", nocam: "We couldn't find a camera on this device.", busy: "Your camera is being used by another app. Close it and try again.", insecure: "The camera only works on the secure (https) version of the site.", light: "Tip: face a window or a light for the most realistic look" },
  es: { title: "Probador virtual", loading: "Preparando el probador…", allow: "Permite el acceso a la cámara para ver cómo te quedan.", denied: "No pudimos acceder a tu cámara. Revisa los permisos del navegador e inténtalo de nuevo.", noface: "Centra tu rostro en la cámara", privacy: "Se procesa solo en tu dispositivo · no se sube nada", snap: "Tomar foto", close: "Cerrar", saved: "Foto guardada", permT: "Pruébatelas con tu cámara", permB: "Para colocar las gafas en tu rostro necesitamos tu cámara. Cuando el navegador te pregunte, toca “Permitir”.", p1: "El video en vivo se queda en tu dispositivo", p2: "No se graba ni se sube nada", p3: "Se apaga apenas cierras", go: "Permitir cámara", retry: "Intentar de nuevo", deniedT: "Cámara bloqueada", hIOS: "iPhone: Ajustes › Safari › Cámara › Permitir, y recarga esta página.", hAnd: "Android: toca el candado junto a la dirección › Permisos › Cámara › Permitir.", hDesk: "Computador: haz clic en el candado o ícono de cámara de la barra de direcciones › Cámara › Permitir, y vuelve a intentar.", nocam: "No encontramos una cámara en este dispositivo.", busy: "Otra aplicación está usando la cámara. Ciérrala e inténtalo de nuevo.", insecure: "La cámara solo funciona en la versión segura (https) del sitio.", light: "Consejo: mírate de frente a una ventana o una luz para un resultado más real" }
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
    '<div class="tro-name"></div>' +
    '<div class="tro-bottom"><div class="tro-strip"></div><button class="tro-snap" aria-label=""><span></span></button><p class="tro-priv"></p></div></div>';
  const strip = ui.querySelector(".tro-strip");
  IDS.forEach((i) => {
    const b = el("button", "tro-th"); b.dataset.i = i; b.setAttribute("aria-label", N[i] || "");
    const im = new Image(); im.src = "/img/try/t" + String(i).padStart(2, "0") + ".webp"; im.alt = ""; b.appendChild(im);
    b.addEventListener("click", () => select(i)); strip.appendChild(b);
  });
  ui.querySelector(".tro-x").addEventListener("click", close);
  ui.querySelector(".tro-snap").addEventListener("click", snap);
  ui.querySelector(".tro-go").addEventListener("click", start);
  ui.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.body.appendChild(ui);
}

function texts() {
  ui.querySelector(".tro-title").textContent = t("title");
  ui.querySelector(".tro-x").setAttribute("aria-label", t("close"));
  ui.querySelector(".tro-snap").setAttribute("aria-label", t("snap"));
  ui.querySelector(".tro-priv").textContent = t("privacy");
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
  const im = new Image(); im.src = "/img/try/t" + String(i).padStart(2, "0") + ".webp"; imgs[i] = im; return im;
}
function select(i) {
  cur = i; loadImg(i);
  ui.querySelectorAll(".tro-th").forEach((b) => b.classList.toggle("on", Number(b.dataset.i) === i));
  const n = names()[i] || ""; const nm = ui.querySelector(".tro-name"); nm.textContent = n; nm.classList.remove("in"); void nm.offsetWidth; nm.classList.add("in");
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
  msg("", false); smooth = null; light = null; frame = 0; startT = performance.now();
  const h = ui.querySelector(".tro-hint"); h.textContent = t("light"); h.classList.add("show", "tip"); setTimeout(() => { h.classList.remove("tip", "show"); }, 3500);
  loop();
}

// Iluminación de la escena: medimos la luz real de la cara para que las gafas no "brillen" más que la foto.
let light = null, frame = 0, probe = null, glassC = null;
function sampleLight(v, W, H, cx, cy, fw) {
  if (!probe) { probe = document.createElement("canvas"); probe.width = probe.height = 16; }
  const p = probe.getContext("2d", { willReadFrequently: true });
  const s = fw * .7; // zona frente/mejillas alrededor de los ojos (coordenadas del video original, sin espejo)
  try { p.drawImage(v, W - cx - s / 2, cy - s * .55, s, s, 0, 0, 16, 16); } catch (e) { return; }
  const d = p.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0;
  for (let k = 0; k < d.length; k += 4) { r += d[k]; g += d[k + 1]; b += d[k + 2]; }
  const n = d.length / 4; r /= n; g /= n; b /= n;
  const lum = .2126 * r + .7152 * g + .0722 * b;
  const tgt = { lum, r, g, b };
  if (!light) light = tgt; else for (const k in tgt) light[k] += (tgt[k] - light[k]) * .25;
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
    const P = (k) => ({ x: (1 - lm[k].x) * W, y: lm[k].y * H });
    let eL = P(33), eR = P(263), fL = P(234), fR = P(454); const nb = P(168);
    if (eL.x > eR.x) { const a = eL; eL = eR; eR = a; } if (fL.x > fR.x) { const b = fL; fL = fR; fR = b; }
    const ang = Math.atan2(eR.y - eL.y, eR.x - eL.x);
    const fw = Math.hypot(fR.x - fL.x, fR.y - fL.y);
    // yaw aproximado: diferencia de distancias nariz-borde
    const dl = Math.hypot(nb.x - fL.x, nb.y - fL.y), dr = Math.hypot(fR.x - nb.x, fR.y - nb.y);
    const yaw = (dr - dl) / (dr + dl);
    const cx = (eL.x + eR.x) / 2, cy = (eL.y + eR.y) / 2;
    const tgt = { cx, cy, ang, fw, yaw };
    if (!smooth) smooth = tgt;
    else {
      // suavizado adaptativo: quieto = muy estable (sin temblor), movimiento rápido = sigue al instante
      const mv = Math.hypot(tgt.cx - smooth.cx, tgt.cy - smooth.cy) / Math.max(tgt.fw, 1);
      const a = Math.min(.85, Math.max(.22, mv * 9));
      for (const k in tgt) smooth[k] += (tgt[k] - smooth[k]) * a;
    }
    if (frame++ % 12 === 0) sampleLight(v, W, H, cx, cy, fw);
    const im = imgs[cur], fit = FIT[cur] || [1.08, .5];
    if (im && im.complete && im.naturalWidth) {
      const gw = smooth.fw * fit[0], gh = gw * im.naturalHeight / im.naturalWidth;
      x.save(); x.translate(smooth.cx + smooth.yaw * smooth.fw * .08, smooth.cy); x.rotate(smooth.ang);
      x.scale(1 - Math.min(Math.abs(smooth.yaw) * .35, .25), 1);
      const gimg = shadeGlasses(im, gw, gh);
      // sombra de contacto sobre la piel (la montura proyecta sombra hacia abajo)
      x.shadowColor = "rgba(20,10,4,.42)"; x.shadowBlur = gw * .045; x.shadowOffsetY = gw * .028;
      x.drawImage(gimg, -gw / 2, -gh * fit[1], gw, gh);
      x.shadowColor = "transparent"; x.restore();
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
  raf = requestAnimationFrame(loop);
}

function snap() {
  const c = ui.querySelector(".tro-c"); if (!c.width) return;
  const fl = el("div", "tro-flash"); ui.querySelector(".tro-stage").appendChild(fl); setTimeout(() => fl.remove(), 600);
  const o = document.createElement("canvas"); o.width = c.width; o.height = c.height; const x = o.getContext("2d");
  x.drawImage(c, 0, 0); x.font = "600 " + Math.round(c.width * .028) + "px Cinzel, serif"; x.fillStyle = "rgba(243,227,194,.85)"; x.textAlign = "right";
  x.fillText("VISORS", c.width - c.width * .03, c.height - c.width * .03);
  o.toBlob((b) => { if (!b) return; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "visors-tryon.png"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }, "image/png");
}

function close() {
  cancelAnimationFrame(raf); raf = 0;
  if (stream) { stream.getTracks().forEach((tr) => tr.stop()); stream = null; }
  if (ui) { ui.classList.remove("show"); const v = ui.querySelector(".tro-v"); v.srcObject = null; perm(""); }
  document.documentElement.classList.remove("tro-lock");
}

window.addEventListener("vysor:tryon", (e) => { const d = e.detail || {}; open(Number(d.i), d.lang); });
