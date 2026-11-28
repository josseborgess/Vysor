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
  en: { title: "Virtual try-on", loading: "Preparing the try-on…", allow: "Allow camera access to see how they look on you.", denied: "We couldn't access your camera. Check your browser permissions and try again.", noface: "Center your face in the frame", privacy: "Processed only on your device · nothing is uploaded", snap: "Take photo", close: "Close", saved: "Photo saved" },
  es: { title: "Probador virtual", loading: "Preparando el probador…", allow: "Permite el acceso a la cámara para ver cómo te quedan.", denied: "No pudimos acceder a tu cámara. Revisa los permisos del navegador e inténtalo de nuevo.", noface: "Centra tu rostro en la cámara", privacy: "Se procesa solo en tu dispositivo · no se sube nada", snap: "Tomar foto", close: "Cerrar", saved: "Foto guardada" }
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
  ui.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.body.appendChild(ui);
}

function texts() {
  ui.querySelector(".tro-title").textContent = t("title");
  ui.querySelector(".tro-x").setAttribute("aria-label", t("close"));
  ui.querySelector(".tro-snap").setAttribute("aria-label", t("snap"));
  ui.querySelector(".tro-priv").textContent = t("privacy");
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
  ui.querySelector(".tro-x").focus({ preventScroll: true });
  msg(t("allow"), true);
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) { msg(t("denied"), false); return; }
  const v = ui.querySelector(".tro-v"); v.srcObject = stream; await v.play().catch(() => {});
  msg(t("loading"), true);
  try {
    if (!landmarker) {
      const { FaceLandmarker, FilesetResolver } = await import("/vendor/mediapipe/vision_bundle.mjs");
      fileset = await FilesetResolver.forVisionTasks(WASM);
      window.__visorsFL = FaceLandmarker;
      if (window.__troCPU) delegate = "CPU";
      try { landmarker = await FaceLandmarker.createFromOptions(fileset, opts(delegate)); }
      catch (e) { delegate = "CPU"; landmarker = await FaceLandmarker.createFromOptions(fileset, opts("CPU")); }
    }
  } catch (e) { console.error(e); msg(t("denied"), false); return; }
  if (!stream) return; // se cerró mientras cargaba
  msg("", false); smooth = null; startT = performance.now(); loop();
}

function loop() {
  const v = ui.querySelector(".tro-v"), c = ui.querySelector(".tro-c"), x = c.getContext("2d");
  const W = v.videoWidth || 1280, H = v.videoHeight || 720;
  if (c.width !== W) { c.width = W; c.height = H; }
  x.save(); x.translate(W, 0); x.scale(-1, 1); x.drawImage(v, 0, 0, W, H); x.restore();
  let res = null; const ts = performance.now();
  if (v.readyState >= 2 && ts > lastTs) { try { res = landmarker.detectForVideo(v, ts); lastTs = ts; } catch (e) {} }
  const lm = res && res.faceLandmarks && res.faceLandmarks[0];
  const hint = ui.querySelector(".tro-hint");
  if (lm) {
    hint.classList.remove("show");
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
    if (!smooth) smooth = tgt; else for (const k in tgt) smooth[k] += (tgt[k] - smooth[k]) * .55;
    const im = imgs[cur], fit = FIT[cur] || [1.08, .5];
    if (im && im.complete && im.naturalWidth) {
      const gw = smooth.fw * fit[0], gh = gw * im.naturalHeight / im.naturalWidth;
      x.save(); x.translate(smooth.cx + smooth.yaw * smooth.fw * .08, smooth.cy); x.rotate(smooth.ang);
      x.scale(1 - Math.min(Math.abs(smooth.yaw) * .35, .25), 1);
      x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = gw * .03; x.shadowOffsetY = gw * .015;
      x.drawImage(im, -gw / 2, -gh * fit[1], gw, gh); x.restore();
    }
    seenFace = true;
  } else {
    hint.textContent = t("noface"); hint.classList.add("show");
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
  if (ui) { ui.classList.remove("show"); const v = ui.querySelector(".tro-v"); v.srcObject = null; }
  document.documentElement.classList.remove("tro-lock");
}

window.addEventListener("vysor:tryon", (e) => { const d = e.detail || {}; open(Number(d.i), d.lang); });
