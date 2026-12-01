/*! <asimov-face> · ae.face/0.3 · the Asimov 1 head, rendered from Menlo Research's unmodified CAD (URDF + STL, neck yaw × pitch)
 * Face lights (eyes, mouth, rings) are drawn on the real head, anchored per frame by ray-casting the face surface.
 * States mirror the Hermes head: idle · listening · speaking · thinking · awaiting_approval · approved · refused · error · sleep.
 * Old <pc-face> moods still work: ready→idle, think→thinking, checking→awaiting_approval, ok→approved, stop→refused, lost→error, work→speaking.
 * Screen only: it shows, it never moves a robot, never clicks, never publishes. Human stays root.
 * Voice: implements speaking(on, level, round) + speaker, so AE_VOICE.bindWalker(face) moves the mouth with tiny-voca.
 * Signatures: receipt="<https://…/r/rid>" fetches the receipt and shows its pc-sig/1 block (Ed25519 + ML-DSA-65). The page does
 * not verify them; anyone can, offline, with /.well-known/pc-sig-verify.py.
 * Modelo: Asimov 1 © Menlo Research · CERN-OHL-S-2.0 · github.com/menloresearch/asimov-1 (renders of the unmodified model)
 */
(() => {
"use strict";
if (customElements.get("asimov-face")) return;
const SRC = (document.currentScript && document.currentScript.src) || location.href;
const ATLAS = new URL("asimov-face.atlas.png", SRC).href;
const C = 240, NY = 9, NP = 3, YAW = [-0.6,-0.45,-0.3,-0.15,0,0.15,0.3,0.45,0.6], PITCH = [-0.22,0,0.28];
const ANCH = {"y0p0":[93.6,63.8,82.5,104.3,102.9,132.7,0.816],"y1p0":[104.5,71.9,91.1,104.5,103.5,133.1,0.89],"y2p0":[115.7,81.1,100.4,104.6,103.9,133.3,0.945],"y3p0":[126.9,91.3,110.1,104.6,104.3,133.5,0.978],"y4p0":[138.1,101.9,120.0,104.5,104.5,133.5,0.989],"y5p0":[148.7,113.1,129.9,104.2,104.6,133.4,0.978],"y6p0":[158.8,124.3,139.5,103.9,104.6,133.3,0.944],"y7p0":[167.9,135.5,148.7,103.4,104.5,133.0,0.89],"y8p0":[176.0,146.2,157.3,102.9,104.3,132.7,0.815],"y0p1":[97.7,67.9,82.9,88.6,87.2,118.1,0.825],"y1p1":[107.6,75.1,91.4,88.8,87.7,118.5,0.899],"y2p1":[117.8,83.3,100.6,88.9,88.1,118.7,0.953],"y3p1":[128.0,92.3,110.2,88.8,88.5,118.9,0.986],"y4p1":[138.1,101.9,120.0,88.7,88.7,118.9,0.997],"y5p1":[147.7,111.9,129.8,88.5,88.8,118.9,0.986],"y6p1":[156.6,122.1,139.3,88.1,88.9,118.7,0.953],"y7p1":[164.7,132.3,148.5,87.7,88.7,118.5,0.899],"y8p1":[171.9,142.1,156.9,87.1,88.6,118.1,0.825],"y0p2":[105.5,75.7,85.9,71.3,69.9,100.2,0.78],"y1p2":[113.6,81.1,93.8,71.4,70.3,100.5,0.848],"y2p2":[121.9,87.4,102.2,71.4,70.7,100.7,0.898],"y3p2":[130.1,94.4,111.0,71.3,71.0,100.9,0.929],"y4p2":[138.1,101.9,120.0,71.2,71.2,100.9,0.939],"y5p2":[145.6,109.9,129.0,70.9,71.3,100.8,0.928],"y6p2":[152.5,118.1,137.7,70.7,71.4,100.7,0.898],"y7p2":[158.7,126.3,146.1,70.3,71.3,100.5,0.848],"y8p2":[164.1,134.3,153.9,69.9,71.3,100.1,0.779]}; // frame → [eyeLx, eyeRx, mouthx, eyeLy, eyeRy, mouthy, facing] in 240-px cell coords
const ALIAS = {ready:"idle", think:"thinking", checking:"awaiting_approval", ok:"approved", stop:"refused", lost:"error", work:"speaking", hold:"awaiting_approval", tired:"sleep"};
const STATES = ["idle","listening","speaking","thinking","awaiting_approval","approved","refused","error","sleep"];
const COL = {idle:"#00f3ff", listening:"#00f3ff", speaking:"#00f3ff", thinking:"#9ad8ff", awaiting_approval:"#ffb020", approved:"#3ddc84", refused:"#ff4d4d", error:"#ff4d4d", sleep:"#3a7f88"};
const SAY = {
  en:{idle:"ready", listening:"listening", speaking:"speaking", thinking:"thinking", awaiting_approval:"waiting for your hold", approved:"approved", refused:"refused", error:"something broke", sleep:"asleep", signed:"signed", check:"verify offline"},
  es:{idle:"listo", listening:"escuchando", speaking:"hablando", thinking:"pensando", awaiting_approval:"espera tu toque", approved:"aprobado", refused:"rechazado", error:"algo falló", sleep:"dormido", signed:"firmado", check:"verifícalo sin conexión"},
  pt:{idle:"pronto", listening:"ouvindo", speaking:"falando", thinking:"pensando", awaiting_approval:"aguarda seu toque", approved:"aprovado", refused:"recusado", error:"algo falhou", sleep:"dormindo", signed:"assinado", check:"verifique offline"}
};
const CREDIT = "Modelo: Asimov 1 © Menlo Research · CERN-OHL-S-2.0 · renders del modelo sin modificar";
let IMG = null;
function atlas(){ if (!IMG) { IMG = new Image(); IMG.decoding = "async"; IMG.src = ATLAS; } return IMG; }
const RM = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const ease = (a, b, k) => a + (b - a) * k;

class AsimovFace extends HTMLElement {
  static get observedAttributes(){ return ["state","mood","lang","receipt","label"]; }
  constructor(){
    super();
    const r = this.attachShadow({mode:"open"});
    r.innerHTML = `<style>
:host{display:inline-block;position:relative;width:var(--af-size,240px);aspect-ratio:1/1;color:#e8f6f8;font:12px/1.3 ui-monospace,Menlo,monospace;-webkit-user-select:none;user-select:none}
canvas{width:100%;height:100%;display:block;border-radius:var(--af-radius,22px);background:var(--af-bg,radial-gradient(120% 90% at 50% 35%,#16232a 0,#07090c 70%))}
.st{position:absolute;left:0;right:0;bottom:8px;text-align:center;letter-spacing:.06em;text-transform:uppercase;font-size:11px;opacity:.9;pointer-events:none}
.sig{position:absolute;left:8px;right:8px;top:8px;display:none;gap:6px;justify-content:center;flex-wrap:wrap;pointer-events:none}
.sig b{font-weight:700;border:1px solid currentColor;border-radius:999px;padding:2px 8px;background:rgba(0,0,0,.55);font-size:10.5px}
:host([signed]) .sig{display:flex}
.cr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
</style><canvas part="face" width="480" height="480" role="img"></canvas><div class="sig" part="sig"></div><div class="st" part="label" aria-live="polite"></div><span class="cr">${CREDIT}</span>`;
    this.cv = r.querySelector("canvas"); this.ctx = this.cv.getContext("2d"); this.lbl = r.querySelector(".st"); this.sigEl = r.querySelector(".sig");
    this.s = "idle"; this.gx = 0; this.gy = 0; this.tx = 0; this.ty = 0; this.lv = 0; this.lvT = 0; this.round = 0; this.t0 = performance.now(); this.blink = 0; this.nextBlink = 2000;
    this.sig = null; this.speaker = null; this._raf = 0; this._pm = e => this._pointer(e);
  }
  connectedCallback(){
    const im = atlas(); if (!im.complete) im.addEventListener("load", () => this._draw(), {once:true});
    if (!this.hasAttribute("nofollow")) addEventListener("pointermove", this._pm, {passive:true});
    this._apply(); this._loop();
  }
  disconnectedCallback(){ removeEventListener("pointermove", this._pm); cancelAnimationFrame(this._raf); }
  attributeChangedCallback(n){ if (n === "receipt") this._receipt(); else this._apply(); }
  get lang(){ const l = (this.getAttribute("lang") || document.documentElement.lang || "es").slice(0,2); return SAY[l] ? l : "en"; }
  get state(){ return this.s; }
  set state(v){ this.setAttribute("state", v); }
  setState(v){ this.setAttribute("state", v); return this.s; }
  _apply(){
    let v = (this.getAttribute("state") || this.getAttribute("mood") || "idle").toLowerCase().replace(/-/g,"_");
    v = ALIAS[v] || v; if (!STATES.includes(v)) v = "idle"; const changed = v !== this._last; this.s = this._last = v;
    const L = SAY[this.lang], txt = this.getAttribute("label") ?? L[v];
    this.lbl.textContent = txt; this.lbl.style.color = COL[v];
    this.cv.setAttribute("aria-label", "Asimov 1 · " + L[v]);
    this.toggleAttribute("signed", !!this.sig && v === "approved");
    if (changed) this.dispatchEvent(new CustomEvent("asimov-face", {detail:{state:v}, bubbles:true}));
  }
  look(x, y){ /* x: -1 left … 1 right; y: -1 down … 1 up (viewer) */ this.tx = Math.max(-1, Math.min(1, x)); this.ty = Math.max(-1, Math.min(1, y)); }
  _pointer(e){
    const b = this.getBoundingClientRect(), cx = b.left + b.width/2, cy = b.top + b.height*0.4;
    this.look((e.clientX - cx) / Math.max(innerWidth*0.45, 1), -(e.clientY - cy) / Math.max(innerHeight*0.45, 1));
  }
  speaking(on, level = 0.5, round = 0){ if (on) { this.lvT = Math.max(0, Math.min(1, level)); this.round = round || 0; if (this.s !== "speaking") { this._prev = this.s; this.setState("speaking"); } }
    else { this.lvT = 0; if (this.s === "speaking") this.setState(this._prev && this._prev !== "speaking" ? this._prev : "idle"); } }
  say(text, lang){ if (typeof this.speaker === "function") return Promise.resolve(this.speaker(String(text), lang || this.lang, this));
    return Promise.resolve({ok:false, engine:"text"}); }
  describe(){ return {type:"ae.face/0.3", head:"Asimov 1 (Menlo Research, CAD render)", state:this.s, states:STATES, gaze:[+this.gx.toFixed(2), +this.gy.toFixed(2)],
    signed: this.sig ? {alg:this.sig.alg, kid:this.sig.kid, verify:"offline with /.well-known/pc-sig-verify.py"} : null, credit:CREDIT, acts:"screen only"}; }
  async _receipt(){
    const u = this.getAttribute("receipt"); this.sig = null; this.sigEl.textContent = "";
    if (u) try {
      const r = await fetch(u, {headers:{Accept:"application/json"}}); const d = await r.json();
      if (d && d.sig && d.sig.ed25519 && d.sig.ml_dsa_65) {
        this.sig = d.sig; const L = SAY[this.lang];
        this.sigEl.innerHTML = ""; for (const t of ["Ed25519", "ML-DSA-65", "kid " + String(d.sig.kid).slice(0,8)]) { const b = document.createElement("b"); b.textContent = t; this.sigEl.append(b); }
        this.sigEl.title = L.signed + " · " + L.check; this.sigEl.style.color = COL.approved;
      }
    } catch (_) {}
    this._apply();
  }
  _loop(){
    const step = now => {
      const rm = RM(), k = rm ? 1 : 0.12, s = this.s;
      let tx = this.tx, ty = this.ty;
      if (s === "thinking") { tx = -0.55 + 0.15*Math.sin(now/900); ty = 0.55; }
      if (s === "sleep") { tx = 0; ty = -0.9; }
      if (s === "listening") { tx *= 0.35; ty *= 0.35; }
      if (s === "awaiting_approval" || s === "approved" || s === "refused") { tx *= 0.15; ty = ty*0.15 - 0.1; }
      if (s === "error") { tx = 0.35; ty = -0.4; }
      this.gx = ease(this.gx, tx, k); this.gy = ease(this.gy, ty, k);
      this.lv = ease(this.lv, this.lvT, rm ? 1 : 0.35);
      if (!rm && now > this.nextBlink && (s === "idle" || s === "listening" || s === "thinking")) { this.blink = now; this.nextBlink = now + 2500 + Math.random()*3500; }
      this._draw(now);
      this._raf = requestAnimationFrame(step);
    };
    this._raf = requestAnimationFrame(step);
  }
  _draw(now = performance.now()){
    const im = atlas(), x = this.ctx, S = 2; if (!im.complete || !im.naturalWidth) return;
    const i = Math.round((this.gx + 1) / 2 * (NY - 1)), j = Math.round((-this.gy + 1) / 2 * (NP - 1));
    const key = "y" + i + "p" + j, a = ANCH[key], s = this.s, col = COL[s], rm = RM();
    x.clearRect(0, 0, 480, 480);
    x.save(); x.beginPath(); x.ellipse(240, 230, 230, 250, 0, 0, Math.PI*2); x.clip();
    x.drawImage(im, i*C, j*C, C, C, 0, 0, 480, 480); x.restore();
    // bottom fade so the bust sits on the card
    const g = x.createLinearGradient(0, 360, 0, 480); g.addColorStop(0, "rgba(7,9,12,0)"); g.addColorStop(1, "rgba(7,9,12,.92)"); x.fillStyle = g; x.fillRect(0, 360, 480, 120);
    const [lx, rx, mx, ly, ry, my, f] = a.map(v => v * S); const fc = a[6];
    const ew = 11 * fc, dim = s === "sleep" ? 0.45 : 1;
    x.save(); x.globalAlpha = dim; x.strokeStyle = col; x.fillStyle = col; x.lineCap = "round"; x.shadowColor = col; x.shadowBlur = 14;
    // eyes
    const bl = this.blink && now - this.blink < 140 ? 1 - Math.abs((now - this.blink) / 70 - 1) : 0;
    for (const [ex, ey] of [[lx, ly], [rx, ry]]) {
      x.beginPath(); x.lineWidth = 6;
      if (s === "sleep" || s === "refused") { x.moveTo(ex - ew, ey); x.lineTo(ex + ew, ey); x.stroke(); }
      else if (s === "approved") { x.arc(ex, ey + 6, ew, Math.PI*1.15, Math.PI*1.85); x.stroke(); }
      else if (s === "error") { x.moveTo(ex - 8, ey - 8); x.lineTo(ex + 8, ey + 8); x.moveTo(ex + 8, ey - 8); x.lineTo(ex - 8, ey + 8); x.stroke(); }
      else { const h = (s === "listening" ? 12 : s === "awaiting_approval" ? 7 : 9) * (1 - bl); x.ellipse(ex, ey, ew * 0.9, Math.max(1.5, h), 0, 0, Math.PI*2); x.fill(); }
    }
    // mouth: waveform while speaking, a line otherwise
    x.lineWidth = 4; x.beginPath();
    const mw = 26 * fc, mY = my - 8;
    if (s === "speaking") { const n = 9, amp = 3 + this.lv * 16 * (1 - this.round*0.35), w = mw * (1 - this.round*0.3);
      for (let k = 0; k <= n; k++) { const t = k / n, px = mx - w + 2*w*t, py = mY + Math.sin(t*Math.PI) * amp * Math.sin(now/55 + k*1.7); k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
    else if (s === "approved") { x.arc(mx, mY - 10, mw*0.8, Math.PI*0.2, Math.PI*0.8); x.stroke(); }
    else if (s === "refused" || s === "error") { x.arc(mx, mY + 12, mw*0.6, Math.PI*1.25, Math.PI*1.75); x.stroke(); }
    else if (s === "thinking") { for (let k = 0; k < 3; k++) { const on = rm ? 1 : (Math.floor(now/300) % 3 === k ? 1 : 0.3); x.globalAlpha = dim*on; x.beginPath(); x.arc(mx - 12 + k*12, mY, 3, 0, Math.PI*2); x.fill(); } x.globalAlpha = dim; }
    else if (s !== "sleep") { x.moveTo(mx - mw*0.55, mY); x.lineTo(mx + mw*0.55, mY); x.stroke(); }
    // listening ring / hold ring
    if (s === "listening" || s === "awaiting_approval") { x.lineWidth = 3; x.globalAlpha = dim * (rm ? 0.6 : 0.35 + 0.3*Math.sin(now/260)); x.beginPath(); x.arc((lx+rx)/2, (ly+my)/2, 120*fc + (rm ? 0 : 4*Math.sin(now/260)), 0, Math.PI*2); x.stroke(); }
    if (s === "sleep") { x.globalAlpha = 0.6; x.shadowBlur = 0; x.font = "700 22px ui-monospace,monospace"; x.fillText("z", rx + 40, ry - 30 - (rm ? 0 : 6*Math.sin(now/600))); }
    x.restore();
  }
}
customElements.define("asimov-face", AsimovFace);
window.ASIMOV_FACE = {version:"0.3.0", states:STATES, alias:ALIAS, credit:CREDIT, atlas:ATLAS};
})();
