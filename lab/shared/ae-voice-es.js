/*! ae-voice-es.js · Spanish (es-419) voice for the æ LAB · our tiny-voca-latam, with the de novo voices æ-F1 / æ-M1
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Engine: LutheranInstitute/tiny-voca-latam (GPL-3.0), served same-origin from
 *   https://lutheraninstitute.github.io/tiny-voca-latam/web/  (worker, eSpeak NG 1.52.0 WASM, LATAM front end)
 *   https://lutheraninstitute.github.io/tiny-voca-latam/voices/denovo/  (æ-F1, æ-M1 recipes, SHA-256 checked)
 * Model: marcosmaceo/tiny-voca-es@9898eae (Apache-2.0), pinned and SHA-256 checked, downloaded only after a tap.
 *
 * Rules: nothing downloads until enable() runs from a tap · one receipt per spoken line, text kept as a hash ·
 * identity does not transfer authority (HUMAN://ROOT) · phase 1 = Madrid-trained base + LATAM pronunciation map;
 * æ-F1 / æ-M1 are synthetic blends that belong to no person.
 *
 * window.AE_VOICE_ES = {enable, isReady, speak, stop, setVoice, status, VOICES, CREDIT, MODEL_REV, SIZE_MB}
 *   speak(text, {voice, accent:"es-419", speed, onLevel(level, round), source}) → Promise<{ok, engine, voice, duration_s, receipt}>
 */
(() => {
"use strict";
if (window.AE_VOICE_ES) return;
const ROOT = (document.currentScript && document.currentScript.dataset.base) || (location.origin + "/tiny-voca-latam/");
const BASE = new URL("web/", ROOT).href;
const MODEL_REV = "marcosmaceo/tiny-voca-es@9898eae";
const SIZE_MB = 22.3;                       // model 21.4 MB + eSpeak NG 0.95 MB, after the tap only
const CREDIT = "Voz: tiny-voca-latam (LutheranInstitute, GPL-3.0) · voces de novo æ-F1/æ-M1 · base tiny-voca-es (marcosmaceo, Apache-2.0) sobre tiny-voca de n4ze3m · eSpeak NG 1.52.0 (GPL-3.0)";
// slot → worker index + identity. The identity follows the slot; it carries no authority.
const VOICES = {
  "æ-M1": {i: 3, name: "æ-M1", role: "Asimov · build voice", principal: "agent", compute_layer: "agent-runtime", denovo: true},
  "æ-F1": {i: 2, name: "æ-F1", role: "human · root voice", principal: "HUMAN://ROOT", compute_layer: "human-intent", denovo: true},
  M2: {i: 1, name: "hermes-agent", role: "build voice", principal: "agent", compute_layer: "agent-runtime", trained_on: "es-ES (Valladolid)"},
  F2: {i: 0, name: "nous girl", role: "root voice", principal: "HUMAN://ROOT", compute_layer: "human-intent", trained_on: "es-ES (Madrid)"}
};
const S = {state: "idle", error: null, voice: "æ-M1", info: null, progress: null, speaking: false};
let worker = null, loading = null, seq = 0, ctx = null, cur = null, chain = null;
const pending = new Map(), subs = new Set();
const emit = e => subs.forEach(f => { try { f(e, S); } catch(_){} });

async function sha256hex(data){
  const b = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const d = await crypto.subtle.digest("SHA-256", b);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function wav(pcm, rate){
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

/** Call from a tap. Resolves when the model and the de novo voices are verified and loaded. */
function enable(){
  audio();
  if (S.state === "ready") return Promise.resolve(S.info);
  if (loading) return loading;
  S.state = "loading"; S.error = null; emit({type: "state"});
  loading = new Promise((resolve, reject) => {
    try { worker = new Worker(BASE + "worker.js", {type: "module"}); } catch(e){ fail(e); return; }
    worker.onmessage = ({data: m}) => {
      if (m.type === "ready") { S.state = "ready"; S.info = m; loading = null;
        if (!(m.voices || []).includes(S.voice)) S.voice = "M2";        // de novo recipes missing → built-in M2, said in status
        emit({type: "ready", info: m}); resolve(m); }
      else if (m.type === "status") { S.progress = m; emit({type: "progress", ...m}); }
      else if (m.type === "done" || m.type === "error") {
        const p = pending.get(m.id);
        if (!p) { if (m.type === "error" && S.state === "loading") fail(new Error(m.message)); return; }
        pending.delete(m.id); m.type === "done" ? p.resolve(m) : p.reject(new Error(m.message));
      }
    };
    worker.onerror = e => fail(new Error(e.message || "worker failed to start"));
    worker.postMessage({type: "load"});
    function fail(e){ S.state = "error"; S.error = String(e && e.message || e); loading = null; try { worker && worker.terminate(); } catch(_){} worker = null;
      emit({type: "error", message: S.error}); reject(e); }
  });
  return loading;
}

function stop(){
  if (cur) { const c = cur; cur = null; try { c.src.stop(); } catch(_){} c.onLevel && c.onLevel(0, 0, true); }
  if (S.speaking) { S.speaking = false; emit({type: "end", stopped: true}); }
}

async function speak(text, opt = {}){
  text = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, opt.max || 2000);
  if (!text) return {ok: false, reason: "empty"};
  if (S.state !== "ready") return {ok: false, reason: "not loaded · toca activar voz"};
  const slot = VOICES[opt.voice] && (S.info.voices || []).includes(opt.voice) ? opt.voice : S.voice;
  const accent = opt.accent || "es-419", id = ++seq, t0 = performance.now();
  stop();
  let done;
  try { done = await new Promise((resolve, reject) => { pending.set(id, {resolve, reject});
    worker.postMessage({type: "speak", id, text, voice: VOICES[slot].i, speed: opt.speed || 1, accent}); }); }
  catch(e){ return {ok: false, reason: String(e.message || e)}; }
  const pcm = done.audio, rate = done.sampleRate, ac = audio(), synth_ms = Math.round(performance.now() - t0);
  const w = wav(pcm, rate), dur = +(pcm.length / rate).toFixed(3);
  // 20 ms RMS envelope → mouth
  const hop = Math.round(rate * 0.02), env = new Float32Array(Math.ceil(pcm.length / hop));
  for (let k = 0; k < env.length; k++) { let s = 0, n = 0; for (let i = k * hop; i < Math.min(pcm.length, k * hop + hop); i++, n++) s += pcm[i] * pcm[i]; env[k] = Math.sqrt(s / (n || 1)); }
  await new Promise(res => {
    if (!ac) return res();
    const buf = ac.createBuffer(1, pcm.length, rate); buf.copyToChannel(pcm, 0);
    const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
    const at = ac.currentTime + 0.04, line = cur = {src, onLevel: opt.onLevel};
    src.onended = () => { if (cur === line) cur = null; opt.onLevel && opt.onLevel(0, 0, true); S.speaking = false; res(); };
    src.start(at); S.speaking = true; emit({type: "start", voice: slot, source: opt.source});
    const tick = () => { if (cur !== line) return res();
      const k = Math.floor((ac.currentTime - at) / 0.02), lv = k < 0 ? 0 : Math.min(1, (env[k] || 0) * 4.2);
      opt.onLevel && opt.onLevel(lv, 0, false); emit({type: "level", level: lv}); requestAnimationFrame(tick); };
    tick();
  });
  if (!chain && window.AE_RECEIPTS) chain = window.AE_RECEIPTS.open("ae-voice");
  const rc = chain ? await chain.add("tts.speak", {engine: "tiny-voca-latam", voice: slot, voice_identity: VOICES[slot], lang: "es", accent,
    text_sha256: await sha256hex(text), chars: text.length, duration_s: dur, samples: pcm.length, sample_rate: rate, synth_ms,
    wav_sha256: await sha256hex(w), model: MODEL_REV, phonemizer: "eSpeak NG " + (S.info && S.info.espeak),
    engine_src: BASE, action: "TTS://SPEAK", source: opt.source || "page"}) : null;
  emit({type: "end", voice: slot, duration_s: dur, receipt: rc});
  return {ok: true, engine: "tiny-voca-latam", voice: slot, duration_s: dur, receipt: rc};
}
function setVoice(v){ if (VOICES[v]) S.voice = v; emit({type: "state"}); return S.voice; }

window.AE_VOICE_ES = Object.freeze({enable, isReady: () => S.state === "ready", speak, stop, setVoice,
  subscribe: f => (subs.add(f), () => subs.delete(f)), status: () => ({...S}), VOICES, CREDIT, MODEL_REV, SIZE_MB, BASE});
})();
