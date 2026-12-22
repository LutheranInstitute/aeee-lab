/*! ae-voice.js · tiny voice for the æ LAB · on-device English TTS with tiny-voca, one receipt per spoken line
 * Voice: tiny-voca by n4ze3m (Apache-2.0) · dizione · packaged by MYaelMendez/tiny-voca
 * Nothing downloads until the visitor taps "enable voice". Then ae-voice-worker.js fetches the pinned model files
 * from huggingface.co (n4ze3m/tiny-voca @ 5fe0664), checks each one against its published SHA-256, caches it
 * (Cache API) and runs it in a Web Worker: onnx/model.onnx on onnxruntime-web (WASM; WebGPU only when asked),
 * or "lite": the authors' plain-JS engine on tiny-voca-js.gguf. The phonemizer is the authors' JS port of dizione.
 * English with tiny-voca. Spanish (es) with tiny-voca-latam (tiny-voca-es + LATAM front end, phase 1: Madrid-trained voices
 * with a LATAM pronunciation map), loaded from ae-voice-es.js on the same tap. pt falls back, labelled, to Web Speech or text.
 * tiny-voca is never said to speak Spanish or Portuguese.
 * Every spoken line writes an ae.receipt/0.1 of kind "tts.speak" (voice, text sha256, model sha256, duration,
 * runtime) through ae-receipts.js. Text is kept as a hash.
 * window.AE_VOICE = {enable, turnOn, turnOff, isOn, isReady, speak, stop, setVoice, setRuntime, setFallback, setLang,
 *                    mount, bindWalker, useChain, subscribe, status, lastWav, CREDIT, FILES, version}
 */
(() => {
"use strict";
if (window.AE_VOICE) return;
const SRC = (document.currentScript && document.currentScript.src) || location.href;
const WORKER_URL = new URL("ae-voice-worker.js", SRC).href;
const ES_URL = new URL("ae-voice-es.js", SRC).href;
const ES_BYTES = 21383998 + 950000;                // tiny-voca-es.onnx + eSpeak NG wasm (approx.), ONNX Runtime from jsDelivr not counted
const ES_CREDIT = "Voz es-419: tiny-voca-es (marcosmaceo, Apache-2.0) · front end LATAM tiny-voca-latam (GPL-3.0) · eSpeak NG 1.52.0";
function mkWorker(url){   // cross-origin (e.g. a Hugging Face mirror): start the module worker from a blob that imports it
  if (new URL(url).origin === location.origin) return new Worker(url, {type: "module"});
  return new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(url)};`], {type: "text/javascript"})), {type: "module"});
}
const FILES = {
  "onnx/model.onnx": {bytes: 21386372, sha256: "fe6d918791a15b82e37465981d7f27a070e46b46635e5a3482fc8dff87a1ae46"},
  "gguf/tiny-voca-js.gguf": {bytes: 7988384, sha256: "8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653"}
};
const REV = "5fe06641d0afecb3c04bc9faca2cf64d9b2b1600", HF = `https://huggingface.co/n4ze3m/tiny-voca/resolve/${REV}/`;
const ORT_WASM = 14848852 + 53725;              // onnxruntime-web 1.31.1 ort-wasm-simd-threaded.wasm + ort.wasm.min.mjs
const SIZE = {onnx: FILES["onnx/model.onnx"].bytes + FILES["gguf/tiny-voca-js.gguf"].bytes + ORT_WASM, js: FILES["gguf/tiny-voca-js.gguf"].bytes};
const CREDIT = "Voice: tiny-voca by n4ze3m (Apache-2.0) · dizione · packaged by MYaelMendez/tiny-voca";
const IDENT = {   // MYaelMendez/tiny-voca identity.json (v1.3.1): voice → principal → compute layer. Identity does not transfer authority.
  F2: {name: "nous girl", role: "root voice", principal: "HUMAN://ROOT", compute_layer: "human-intent"},
  M2: {name: "hermes-agent", role: "build voice", principal: "agent", compute_layer: "agent-runtime"}
};
const WS_LANG = {es: "es-MX", en: "en-US", pt: "pt-BR"};
const OPEN = {_: 0, M: 0.05, F: 0.22, T: 0.3, D: 0.38, S: 0.42, I: 0.5, E: 0.64, O: 0.58, A: 0.95};
const ROUND = {O: 1, S: 0.6, M: 0.2};
const MB = b => (b / 1e6).toFixed(1);
const L = {
  en: {enable: "🔊 enable voice", sub: "tiny-voca · English · on your device", cached: "cached", rt: "runtime",
       onnx: "ONNX · onnxruntime-web", js: "lite · plain JS", on: "🔊 voice on", off: "🔇 voice off", read: "read replies aloud",
       dl: "downloading", verify: "checking SHA-256", start: "reading the phonemizer", runtime: "starting", warm: "warming up",
       ok: "✓ SHA-256 verified", err: "voice failed", retry: "retry", speaking: "speaking",
       fb_web: "Not English: tiny-voca reads English only, so this page uses your browser's voice (Web Speech), not tiny-voca.",
       fb_text: "Not English: tiny-voca reads English only, so this page shows text only.", fbw: "browser voice", fbt: "text only", wsonly: "🔊 browser voice only · 0 MB"},
  es: {enable: "🔊 activar voz", sub: "tiny-voca-latam · español (es-419) · en tu dispositivo", es_ok: "✓ SHA-256 verificado · tiny-voca-latam es-419", es_note: "Fase 1: voces entrenadas en Madrid con pronunciación LATAM (seseo, yeísmo). Aún no es una voz mexicana ni guatemalteca.", cached: "en caché", rt: "motor",
       onnx: "ONNX · onnxruntime-web", js: "ligero · JS puro", on: "🔊 voz activa", off: "🔇 voz apagada", read: "leer respuestas en voz alta",
       dl: "descargando", verify: "verificando SHA-256", start: "leyendo el fonemizador", runtime: "iniciando", warm: "calentando",
       ok: "✓ SHA-256 verificado", err: "falló la voz", retry: "reintentar", speaking: "hablando",
       fb_web: "En español: tiny-voca solo habla inglés, así que aquí suena la voz de tu navegador (Web Speech), no tiny-voca.",
       fb_text: "En español: tiny-voca solo habla inglés, así que aquí solo hay texto.", fbw: "voz del navegador", fbt: "solo texto", wsonly: "🔊 solo voz del navegador · 0 MB"},
  pt: {enable: "🔊 ativar voz", sub: "tiny-voca · só inglês · no seu dispositivo", cached: "em cache", rt: "motor",
       onnx: "ONNX · onnxruntime-web", js: "leve · JS puro", on: "🔊 voz ativa", off: "🔇 voz desligada", read: "ler respostas em voz alta",
       dl: "baixando", verify: "verificando SHA-256", start: "lendo o fonemizador", runtime: "iniciando", warm: "aquecendo",
       ok: "✓ SHA-256 verificado", err: "a voz falhou", retry: "tentar de novo", speaking: "falando",
       fb_web: "Em português: tiny-voca só fala inglês, então aqui soa a voz do seu navegador (Web Speech), não tiny-voca.",
       fb_text: "Em português: tiny-voca só fala inglês, então aqui há só texto.", fbw: "voz do navegador", fbt: "só texto", wsonly: "🔊 só voz do navegador · 0 MB"}
};
const ls = (k, d) => { try { return localStorage.getItem("ae.voice." + k) || d; } catch(e){ return d; } };
const lsSet = (k, v) => { try { localStorage.setItem("ae.voice." + k, v); } catch(e){} };

const S = {state: "idle", info: null, error: null, progress: null, on: false, voice: ls("voice", "F2") === "M2" ? "M2" : "F2",
           runtime: ls("runtime", "onnx") === "js" ? "js" : "onnx", fallback: ls("fallback", "web") === "text" ? "text" : "web",
           lang: (document.documentElement.lang || "en").slice(0, 2), read: false, cached: null, speaking: false};
let worker = null, loading = null, ctx = null, chain = null, chainExtra = {}, seq = 0, cur = null, lastWav = null;
const subs = new Set(), mounts = new Set();
function emit(e){ subs.forEach(f => { try { f(e, S); } catch(_){} }); try { dispatchEvent(new CustomEvent("ae-voice", {detail: e})); } catch(_){} if (e.type !== "level") render(); }

async function sha256hex(data){
  const b = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const d = await crypto.subtle.digest("SHA-256", b);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function wav(pcm, rate){   // 16-bit mono PCM, same layout as tiny-voca/text.js
  const v = new DataView(new ArrayBuffer(44 + 2 * pcm.length)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + 2 * pcm.length, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, 2 * rate, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, 2 * pcm.length, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + 2 * i, Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), true);
  return v.buffer;
}
function audio(){
  if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
  if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}
async function checkCache(){
  try { const c = await caches.open("ae-voice-tiny-voca-v1"), need = S.runtime === "js" ? ["gguf/tiny-voca-js.gguf"] : ["gguf/tiny-voca-js.gguf", "onnx/model.onnx"];
    const hits = await Promise.all(need.map(p => c.match(HF + p))); S.cached = hits.every(Boolean); } catch(e){ S.cached = false; }
  render();
}

/* ---------- load (only from a tap: enable button, `voice on`, or an explicit API call) ---------- */
function enable(opt = {}){
  if (opt.runtime) setRuntime(opt.runtime);
  audio();                                                    // unlock audio inside the user's gesture
  if (S.state === "ready") { S.on = true; emit({type: "state"}); return Promise.resolve(S.info); }
  if (loading) return loading;
  if (S.lang === "es") return enableEs();
  S.state = "loading"; S.error = null; S.progress = null; emit({type: "state"});
  loading = new Promise((res, rej) => {
    try { worker = mkWorker(WORKER_URL); } catch(e){ fail(e); return; }
    worker.onerror = e => fail(new Error(e.message || "worker failed to start"));
    worker.onmessage = ev => {
      const m = ev.data || {};
      if (m.type === "progress") { S.progress = m; emit({type: "progress", ...m}); }
      else if (m.type === "ready") { S.info = m; S.state = "ready"; S.on = true; S.cached = true; loading = null; emit({type: "ready", info: m}); res(m); }
      else if (m.type === "error" && m.where === "load") fail(new Error(m.message));
      else onLine(m);
    };
    worker.postMessage({type: "load", runtime: S.runtime, ep: opt.ep || (new URLSearchParams(location.search).get("voice-ep") === "webgpu" ? "webgpu" : "wasm")});
    function fail(e){ S.state = "error"; S.error = String(e && e.message || e); loading = null; try { worker && worker.terminate(); } catch(_){} worker = null;
      emit({type: "error", where: "load", message: S.error}); rej(e); }
  });
  return loading;
}
/* ---------- Spanish: tiny-voca-latam (ae-voice-es.js), same tap, same receipts ---------- */
function loadEsScript(){
  if (window.AE_VOICE_ES) return Promise.resolve();
  return new Promise((res, rej) => { const sc = document.createElement("script"); sc.src = ES_URL; sc.onload = () => res(); sc.onerror = () => rej(new Error("ae-voice-es.js failed to load")); document.head.append(sc); });
}
function enableEs(){
  S.state = "loading"; S.error = null; S.progress = null; emit({type: "state"});
  const onSt = e => { const d = e.detail || {}; S.progress = {phase: "es", text: d.text, frac: d.progress}; render(); };
  addEventListener("ae-voice-es", onSt);
  loading = loadEsScript().then(() => window.AE_VOICE_ES.enable()).then(m => {
    removeEventListener("ae-voice-es", onSt);
    S.info = {es: true, engine: "tiny-voca-latam", espeak: m && m.espeak, sampleRate: m && m.sampleRate, model: {sha256: "b4a9ca3becb9c7e6138c96ca8f7dceae760ccccf9305fbea9a6990667ff23a6c", file: "tiny-voca-es.onnx", verified: true},
              runtimeLabel: "tiny-voca-latam · onnxruntime-web · eSpeak NG " + ((m && m.espeak) || "1.52.0")};
    S.state = "ready"; S.on = true; loading = null; emit({type: "ready", info: S.info}); return S.info;
  }).catch(e => { removeEventListener("ae-voice-es", onSt); S.state = "error"; S.error = String(e && e.message || e); loading = null; emit({type: "error", where: "load", message: S.error}); throw e; });
  return loading;
}
function speakEs(text, opt){
  return new Promise(async resolve => {
    const ac = audio(), line = cur = {es: true, sources: [], opt, text};
    line.finish = r => { if (line.closed) return; line.closed = true; if (cur === line) cur = null; S.speaking = false; resolve(r); };
    let r;
    try { r = await window.AE_VOICE_ES.speak(text, {voice: S.voice, accent: opt.accent || "es-419", speed: opt.speed, play: false}); }
    catch(e){ r = {ok: false, reason: String(e && e.message || e)}; }
    if (line.closed) return;
    if (!r || !r.ok || !ac) { cur = null; line.closed = true; return resolve(await fallbackSpeak(text, "es", opt)); }
    const rate = r.sample_rate, pcm = r.pcm, buf = ac.createBuffer(1, pcm.length, rate); buf.copyToChannel(pcm, 0);
    const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination); line.sources.push(src);
    const win = Math.round(rate * 0.02), env = new Float32Array(Math.ceil(pcm.length / win));
    for (let k = 0; k < env.length; k++) { let s = 0, n = 0; for (let i = k * win; i < Math.min(pcm.length, k * win + win); i++, n++) s += pcm[i] * pcm[i]; env[k] = Math.sqrt(s / (n || 1)); }
    const at = ac.currentTime + 0.04; src.start(at);
    S.speaking = true; emit({type: "start", engine: "tiny-voca-latam", voice: r.voice, source: opt.source});
    const tk = () => { if (cur !== line) return; const k = Math.floor((ac.currentTime - at) / 0.02);
      emit({type: "level", level: Math.min(1, (env[k] || 0) * 4.2), viseme: "E", round: 0, source: opt.source}); requestAnimationFrame(tk); };
    tk();
    src.onended = async () => {
      lastWav = {wav: r.wav, duration_s: r.duration_s, voice: r.voice, samples: pcm.length, sample_rate: rate};
      const rc = await receipt({engine: "tiny-voca-latam", voice: r.voice, voice_identity: r.voice_identity, lang: "es", accent: r.accent,
        text_sha256: r.text_sha256, chars: text.length, duration_s: r.duration_s, samples: pcm.length, sample_rate: rate, synth_ms: r.synth_ms,
        wav_sha256: r.wav_sha256, model: r.model, model_sha256: S.info && S.info.model.sha256, phonemizer: r.phonemizer, action: "TTS://SPEAK", source: opt.source || "page"});
      S.speaking = false;
      emit({type: "end", engine: "tiny-voca-latam", duration_s: r.duration_s, receipt: rc, source: opt.source});
      line.finish({ok: true, engine: "tiny-voca-latam", voice: r.voice, duration_s: r.duration_s, receipt: rc});
    };
  });
}
function turnOn(){ return S.state === "ready" ? (S.on = true, audio(), emit({type: "state"}), Promise.resolve(S.info)) : enable(); }
function turnOff(){ stop(); S.on = false; emit({type: "state"}); }

/* ---------- speaking ---------- */
function stop(){
  if (cur) { const c = cur; cur = null; c.sources.forEach(s => { try { s.stop(); } catch(e){} }); if (c.ws) try { speechSynthesis.cancel(); } catch(e){}
    if (c.es && window.AE_VOICE_ES) window.AE_VOICE_ES.stop();
    if (worker && !c.ws && !c.es) worker.postMessage({type: "cancel"}); c.finish && c.finish({ok: false, reason: "stopped"}); }
  if (S.speaking) { S.speaking = false; emit({type: "end", stopped: true}); }
}
function speak(text, opt = {}){
  text = String(text == null ? "" : text).replace(/\s+/g, " ").trim().slice(0, opt.max || 2000);
  if (!text) return Promise.resolve({ok: false, reason: "empty"});
  if (!S.on) return Promise.resolve({ok: false, reason: "off"});
  const lang = String(opt.lang || S.lang || document.documentElement.lang || "en").slice(0, 2).toLowerCase();
  stop();
  if (lang === "es" && window.AE_VOICE_ES && window.AE_VOICE_ES.isReady()) return speakEs(text, opt);
  if (lang !== "en") return fallbackSpeak(text, lang, opt);
  if (S.info && S.info.es) return fallbackSpeak(text, lang, opt);   // Spanish engine loaded on this page; English goes to the labelled browser voice
  if (S.state !== "ready") return Promise.resolve({ok: false, reason: "not loaded · tap enable voice"});
  return new Promise(resolve => {
    const id = ++seq, ac = audio();
    const line = cur = {id, text, lang, opt, voice: S.voice, sources: [], parts: [], next: 0, t0: performance.now(), samples: 0, done: false, ended: 0, scheduled: 0};
    line.finish = r => { if (line.closed) return; line.closed = true; resolve(r); };
    if (!ac) { line.finish({ok: false, reason: "no Web Audio in this browser"}); cur = null; return; }
    worker.postMessage({type: "speak", id, text, voice: S.voice, speed: opt.speed || 1});
  });
}
function onLine(m){
  const line = cur; if (!line || m.id !== line.id) return;
  if (m.type === "error") { cur = null; S.speaking = false; emit({type: "error", where: "speak", message: m.message, source: line.opt.source});
    line.finish({ok: false, reason: m.message}); return; }
  if (m.type === "chunk") {
    const ac = ctx, buf = ac.createBuffer(1, m.audio.length, 24000);
    buf.copyToChannel(m.audio, 0);
    const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
    const at = Math.max(line.next, ac.currentTime + 0.04), dur = m.audio.length / 24000;
    src.start(at); line.next = at + dur; line.sources.push(src); line.scheduled++;
    const env = new Float32Array(Math.ceil(m.audio.length / 480));         // 20 ms RMS envelope
    for (let k = 0; k < env.length; k++) { let s = 0, n = 0; for (let i = k * 480; i < Math.min(m.audio.length, k * 480 + 480); i++, n++) s += m.audio[i] * m.audio[i]; env[k] = Math.sqrt(s / (n || 1)); }
    line.parts.push({at, dur, env, vis: m.visemes || [], pcm: m.audio});
    line.samples += m.audio.length;
    src.onended = () => { line.ended++; if (line.done && line.ended >= line.scheduled) finishLine(line); };
    if (!S.speaking) { S.speaking = true; emit({type: "start", engine: "tiny-voca", voice: line.voice, source: line.opt.source}); tick(line); }
  } else if (m.type === "done") { line.done = true; line.synth_ms = m.synth_ms; line.utterances = m.utterances;
    if (line.ended >= line.scheduled) finishLine(line); }
}
function tick(line){
  if (cur !== line) return;
  const t = ctx.currentTime, p = line.parts.find(q => t >= q.at && t < q.at + q.dur);
  let level = 0, vis = "_";
  if (p) { const k = Math.floor((t - p.at) / 0.02); level = Math.min(1, (p.env[k] || 0) * 4.2);
    const ms = (t - p.at) * 1000; for (const [x, v] of p.vis) { if (x <= ms) vis = v; else break; }
    if (p.vis.length) level = Math.min(1, 0.35 * level + 0.75 * (OPEN[vis] || 0) * Math.min(1, level * 3)); }
  emit({type: "level", level, viseme: vis, round: ROUND[vis] || 0, source: line.opt.source});
  requestAnimationFrame(() => tick(line));
}
async function finishLine(line){
  if (line.closed) return;
  if (cur === line) cur = null;
  S.speaking = false;
  const pcm = new Float32Array(line.samples); let o = 0; for (const p of line.parts) { pcm.set(p.pcm, o); o += p.pcm.length; }
  const w = wav(pcm, 24000), dur = +(line.samples / 24000).toFixed(3), info = S.info || {};
  lastWav = {wav: w, duration_s: dur, voice: line.voice, samples: line.samples, sample_rate: 24000};
  const rc = await receipt({engine: "tiny-voca", voice: line.voice, voice_identity: IDENT[line.voice], lang: "en",
    text_sha256: await sha256hex(line.text), chars: line.text.length, duration_s: dur, samples: line.samples, sample_rate: 24000,
    utterances: line.utterances || line.parts.length, synth_ms: line.synth_ms ?? null, wav_sha256: await sha256hex(w),
    model: "n4ze3m/tiny-voca@" + REV.slice(0, 7), model_file: info.model && info.model.file, model_sha256: info.model && info.model.sha256,
    model_verified: !!(info.model && info.model.verified), phonemizer: "dizione (JS port) · " + (info.phonemizer && info.phonemizer.file),
    phonemizer_sha256: info.phonemizer && info.phonemizer.sha256, runtime: info.runtimeLabel || null, action: "TTS://SPEAK",
    source: line.opt.source || "page", model_ref: line.opt.model || undefined});
  emit({type: "end", engine: "tiny-voca", duration_s: dur, receipt: rc, source: line.opt.source});
  line.finish({ok: true, engine: "tiny-voca", voice: line.voice, duration_s: dur, receipt: rc});
}
function fallbackSpeak(text, lang, opt){
  const T = L[S.lang] || L.en;
  if (S.fallback === "text" || !(window.speechSynthesis && window.SpeechSynthesisUtterance)) {
    emit({type: "text-only", lang, source: opt.source}); return Promise.resolve({ok: false, engine: "text", reason: T.fb_text});
  }
  return new Promise(resolve => {
    const u = new SpeechSynthesisUtterance(text), want = WS_LANG[lang] || lang, t0 = performance.now();
    const vs = speechSynthesis.getVoices() || [], v = vs.find(x => x.lang === want) || vs.find(x => (x.lang || "").slice(0, 2) === lang);
    u.lang = want; if (v) u.voice = v;
    const line = cur = {ws: true, sources: [], opt, text};
    let started = false, pulse = 0;
    line.finish = r => { if (line.closed) return; line.closed = true; if (cur === line) cur = null; S.speaking = false; resolve(r); };
    const anim = () => { if (cur !== line || !started) return; pulse += 0.35; emit({type: "level", level: 0.25 + 0.3 * Math.abs(Math.sin(pulse)), viseme: "E", round: 0, source: opt.source}); requestAnimationFrame(anim); };
    u.onstart = () => { started = true; S.speaking = true; emit({type: "start", engine: "web-speech", lang, source: opt.source}); anim(); };
    u.onend = async () => {
      const dur = +((performance.now() - t0) / 1000).toFixed(3);
      const rc = await receipt({engine: "web-speech", tiny_voca: false, voice: v ? v.name : want, lang, text_sha256: await sha256hex(text), chars: text.length,
        duration_s: dur, duration_kind: "wall-clock", runtime: "Web Speech API (browser voice)", model: null, model_sha256: null,
        note: "tiny-voca reads English only; the browser's own voice spoke this line", action: "TTS://SPEAK", source: opt.source || "page"});
      emit({type: "end", engine: "web-speech", duration_s: dur, receipt: rc, source: opt.source});
      line.finish({ok: true, engine: "web-speech", voice: v ? v.name : want, duration_s: dur, receipt: rc});
    };
    u.onerror = e => { emit({type: "end", engine: "web-speech", error: e.error, source: opt.source}); line.finish({ok: false, engine: "web-speech", reason: e.error || "speech error"}); };
    try { speechSynthesis.cancel(); speechSynthesis.speak(u); } catch(e){ line.finish({ok: false, engine: "web-speech", reason: String(e)}); }
    setTimeout(() => { if (!started && !line.closed) { try { speechSynthesis.cancel(); } catch(_){} emit({type: "end", engine: "web-speech", error: "no browser voice", source: opt.source});
      line.finish({ok: false, engine: "web-speech", reason: "no browser voice started"}); } }, 4000);
  });
}
async function receipt(data){
  if (!chain && window.AE_RECEIPTS) chain = window.AE_RECEIPTS.open("ae-voice");
  if (!chain) return null;
  const d = {...data, ...chainExtra}; Object.keys(d).forEach(k => d[k] === undefined && delete d[k]);
  return chain.add("tts.speak", d);
}

/* ---------- settings ---------- */
function setVoice(v){ S.voice = String(v).toUpperCase() === "M2" ? "M2" : "F2"; lsSet("voice", S.voice); emit({type: "state"}); return S.voice; }
function setRuntime(r){ if (S.state === "ready" || S.state === "loading") return S.runtime; S.runtime = r === "js" || r === "lite" ? "js" : "onnx"; lsSet("runtime", S.runtime); checkCache(); return S.runtime; }
function setFallback(f){ S.fallback = f === "text" ? "text" : "web"; lsSet("fallback", S.fallback); emit({type: "state"}); return S.fallback; }
function setLang(l){ S.lang = String(l || "en").slice(0, 2); render(); }
function useChain(c, extra = {}){ chain = c; chainExtra = extra || {}; }
function status(){ return {state: S.state, on: S.on, voice: S.voice, runtime: S.runtime, fallback: S.fallback, lang: S.lang, speaking: S.speaking, error: S.error,
  model: S.info && S.info.model, phonemizer: S.info && S.info.phonemizer, runtimeLabel: S.info && S.info.runtimeLabel, sizes_bytes: SIZE, credit: CREDIT}; }

/* ---------- walker: <asimov-walker>.speaker hook + speaking state (mouth) ---------- */
function bindWalker(w){
  if (!w) return;
  const sp = (text, lang) => S.on ? speak(text, {lang, source: "asimov-walker"}) : null;
  sp.stop = () => { if (cur && cur.opt && cur.opt.source === "asimov-walker") stop(); };
  w.speaker = sp;
  subscribe(e => { if (typeof w.speaking !== "function" || e.source !== "asimov-walker") return;
    if (e.type === "level") w.speaking(true, e.level, e.round); else if (e.type === "end" || e.type === "text-only") w.speaking(false); });
}
function subscribe(f){ subs.add(f); return () => subs.delete(f); }

/* ---------- UI: one compact bar, light DOM, inherits the page's colors ---------- */
const CSS = `.aev{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font:12px/1.35 ui-monospace,Menlo,monospace;color:inherit;max-width:100%}
.aev button,.aev select{font:inherit;min-height:44px;min-width:44px;padding:0 10px;border:1px solid currentColor;border-radius:10px;background:transparent;color:inherit;cursor:pointer;opacity:.95}
.aev select{max-width:100%}.aev button[aria-pressed=true]{font-weight:800;box-shadow:inset 0 0 0 2px currentColor}.aev button:disabled{opacity:.5;cursor:default}
.aev .aev-en{display:inline-flex;flex-direction:column;align-items:flex-start;justify-content:center;text-align:left;padding:4px 12px;font-weight:700}
.aev .aev-en small{font-weight:400;opacity:.75}.aev .aev-pg{flex:1 1 140px;min-width:120px;height:6px;border:1px solid currentColor;border-radius:4px;overflow:hidden}
.aev .aev-pg i{display:block;height:100%;width:0;background:currentColor;transition:width .15s}.aev .aev-st{opacity:.8;word-break:break-word;flex:1 1 180px}
.aev .aev-fb{flex-basis:100%;opacity:.85;font-size:11px}.aev .aev-cr{flex-basis:100%;opacity:.6;font-size:10.5px}.aev .aev-cr a{color:inherit}
.aev .aev-m{display:inline-block;width:16px;height:3px;border:2px solid currentColor;border-radius:8px;transition:height .05s,width .05s;vertical-align:middle;opacity:.35}
.aev[data-speaking] .aev-m{opacity:1}.aev label{display:inline-flex;align-items:center;gap:6px;min-height:44px;cursor:pointer}.aev label input{width:18px;height:18px}
.aev [hidden]{display:none!important}`;
function mount(el, opt = {}){
  if (typeof el === "string") el = document.querySelector(el);
  if (!el) return null;
  if (!document.getElementById("aev-css")) { const st = document.createElement("style"); st.id = "aev-css"; st.textContent = CSS; document.head.append(st); }
  el.classList.add("aev"); el.setAttribute("role", "group"); el.setAttribute("aria-label", "voice · tiny-voca");
  el.innerHTML = `<button type="button" class="aev-en"><span class="a"></span><small class="b"></small></button>
<select class="aev-rt"><option value="onnx"></option><option value="js"></option></select>
<span class="aev-v" role="group" aria-label="voice"><button type="button" data-v="F2"><span>F2</span></button><button type="button" data-v="M2"><span>M2</span></button></span>
<button type="button" class="aev-ws" hidden><span></span></button><button type="button" class="aev-on"><span></span></button><i class="aev-m" aria-hidden="true"></i>
<label class="aev-rd" hidden><input type="checkbox"><span></span></label>
<div class="aev-pg" hidden><i></i></div><span class="aev-st" aria-live="polite"></span><span class="aev-fb"></span>
${opt.credit === false ? "" : `<small class="aev-cr">Voice: <a href="https://huggingface.co/n4ze3m/tiny-voca" target="_blank" rel="noopener">tiny-voca</a> by n4ze3m (Apache-2.0) · <a href="https://github.com/n4ze3m/dizione" target="_blank" rel="noopener">dizione</a> · packaged by <a href="https://github.com/MYaelMendez/tiny-voca" target="_blank" rel="noopener">MYaelMendez/tiny-voca</a>${(opt.lang || S.lang) === "es" ? ` · Voz es-419: <a href="https://huggingface.co/marcosmaceo/tiny-voca-es" target="_blank" rel="noopener">tiny-voca-es</a> (marcosmaceo, Apache-2.0) · <a href="https://github.com/LutheranInstitute/tiny-voca-latam" target="_blank" rel="noopener">tiny-voca-latam</a> (GPL-3.0) · eSpeak NG` : ""}</small>`}`;
  const m = {el, opt}; mounts.add(m);
  el.querySelector(".aev-en").onclick = () => enable().catch(() => {});
  el.querySelector(".aev-rt").onchange = e => setRuntime(e.target.value);
  el.querySelectorAll("[data-v]").forEach(b => b.onclick = () => setVoice(b.dataset.v));
  el.querySelector(".aev-on").onclick = () => S.on ? turnOff() : turnOn();
  el.querySelector(".aev-ws").onclick = () => { audio(); S.on = true; emit({type: "state"}); };
  const rd = el.querySelector(".aev-rd input"); rd.onchange = () => { S.read = rd.checked; emit({type: "state"}); if (opt.onRead) opt.onRead(S.read); };
  if (opt.lang) S.lang = opt.lang;
  if (S.cached == null) checkCache(); render();
  return el;
}
function render(){
  for (const {el, opt} of mounts) {
    const T = L[S.lang] || L.en, q = s => el.querySelector(s), ready = S.state === "ready", loadingNow = S.state === "loading";
    el.dataset.state = S.state; el.toggleAttribute("data-speaking", S.speaking);
    q(".aev-en").hidden = ready; q(".aev-en .a").textContent = S.state === "error" ? "↻ " + T.retry : T.enable;
    const esP = S.lang === "es"; q(".aev-en .b").textContent = esP ? `${T.sub} · ${MB(ES_BYTES)} MB` : `${T.sub} · ${MB(SIZE[S.runtime])} MB${S.cached ? " · " + T.cached : ""}`;
    q(".aev-en").disabled = loadingNow;
    const rt = q(".aev-rt"); rt.hidden = ready || esP; rt.disabled = loadingNow; rt.value = S.runtime; rt.setAttribute("aria-label", T.rt);
    rt.options[0].textContent = `${T.onnx} · ${MB(SIZE.onnx)} MB`; rt.options[1].textContent = `${T.js} · ${MB(SIZE.js)} MB`;
    q(".aev-v").hidden = !ready; el.querySelectorAll("[data-v]").forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.v === S.voice)); b.title = `${b.dataset.v} · ${IDENT[b.dataset.v].name}`; });
    const ws = q(".aev-ws"); ws.hidden = !(S.lang !== "en" && !ready && !S.on && S.fallback === "web" && window.speechSynthesis); ws.firstChild.textContent = T.wsonly;
    const on = q(".aev-on"); on.hidden = !(ready || S.on); on.setAttribute("aria-pressed", String(S.on)); on.firstChild.textContent = S.on ? T.on : T.off;
    q(".aev-m").hidden = !ready;
    const rd = q(".aev-rd"); rd.hidden = !(ready && opt.readToggle); rd.lastChild.textContent = T.read; rd.firstChild.checked = S.read;
    const pg = q(".aev-pg"), p = S.progress; pg.hidden = !loadingNow;
    let st = "";
    if (loadingNow && p && p.phase === "es") { pg.firstChild.style.width = Math.round((p.frac || 0) * 100) + "%"; st = p.text || T.dl + "…"; }
    else if (loadingNow && p) { const frac = p.total ? p.received / p.total : 0;
      pg.firstChild.style.width = (p.phase === "download" ? Math.round(frac * 100) : 100) + "%";
      st = p.phase === "download" ? `${T.dl} ${p.file} · ${MB(p.received)} / ${MB(p.total)} MB` : p.phase === "cache" ? `${p.file} · ${T.cached}`
         : p.phase === "verify" ? `${T.verify} · ${p.file}` : p.phase === "runtime" ? `${T.runtime} ${p.file}` : p.phase === "warm" ? T.warm : T.start; }
    else if (loadingNow) st = T.dl + "…";
    else if (ready && S.info && S.info.es) st = `${S.speaking ? T.speaking + " · " : ""}${T.es_ok || T.ok} · ${S.info.model.sha256.slice(0, 8)}…`;
    else if (ready && S.info) st = `${S.speaking ? T.speaking + " · " : ""}${T.ok} ${S.info.model.sha256.slice(0, 8)}…${S.info.model.sha256.slice(-4)} · ${S.info.runtimeLabel}`;
    else if (S.state === "error") st = `${T.err}: ${S.error}`;
    q(".aev-st").textContent = st;
    q(".aev-fb").textContent = esP && (ready || loadingNow || S.state === "idle") && S.state !== "error" ? (T.es_note || "") : S.lang !== "en" ? (S.fallback === "text" || !window.speechSynthesis ? T.fb_text : T.fb_web) : "";
  }
}
subscribe(e => { if (e.type !== "level") return; for (const {el} of mounts) { const mo = el.querySelector(".aev-m"); if (!mo) continue;
  mo.style.height = (3 + e.level * 12).toFixed(1) + "px"; mo.style.width = (16 - (e.round || 0) * 7).toFixed(1) + "px"; } });
subscribe(e => { if (e.type === "end" || e.type === "text-only") for (const {el} of mounts) { const mo = el.querySelector(".aev-m"); if (mo) { mo.style.height = "3px"; mo.style.width = "16px"; } } });

window.AE_VOICE = Object.freeze({enable, turnOn, turnOff, isOn: () => S.on, isReady: () => S.state === "ready", speak, stop, setVoice, setRuntime, setFallback, setLang,
  mount, bindWalker, useChain, subscribe, status, readReplies: () => S.read, setRead: v => { S.read = !!v; render(); return S.read; },
  lastWav: () => lastWav, CREDIT, ES_CREDIT, FILES, IDENT, version: "0.2.0"});
})();
