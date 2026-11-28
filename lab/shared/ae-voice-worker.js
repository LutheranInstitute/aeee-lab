/*! ae-voice-worker.js · tiny-voca on-device TTS worker for the æ LAB (module worker, started by ae-voice.js)
 * Voice: tiny-voca by n4ze3m (Apache-2.0) · dizione · packaged by MYaelMendez/tiny-voca
 * Phonemizer: the authors' plain-JS port of dizione (./tiny-voca/, vendored unmodified, commit 61b258f).
 * Synthesizer: onnx/model.onnx with onnxruntime-web (WASM; WebGPU only when asked), or the authors' plain-JS
 * engine (tiny-voca.js) reading gguf/tiny-voca-js.gguf ("lite"). Every file from Hugging Face is checked
 * against its published SHA-256 before use, and cached with the Cache API. English only.
 * In:  {type:"load", runtime:"onnx"|"js", ep:"wasm"|"webgpu"}   {type:"speak", id, text, voice, speed}   {type:"cancel"}
 * Out: {type:"progress", file, received, total, phase}  {type:"ready", ...}  {type:"chunk", id, index, total, audio, visemes, phonemes}
 *      {type:"done", id, samples, utterances, synth_ms}  {type:"error", id?, where, message}
 */
import { readGGUF, TinyVoca } from "./tiny-voca/tiny-voca.js";
import { fromGGUF } from "./tiny-voca/dizione/engine.js";
import { SYMBOLS } from "./tiny-voca/dizione/symbols.js";
import { utterancesOf, limited } from "./tiny-voca/text.js";

const REV = "5fe06641d0afecb3c04bc9faca2cf64d9b2b1600";
const HF = `https://huggingface.co/n4ze3m/tiny-voca/resolve/${REV}/`;
const FILES = {
  onnx: {path: "onnx/model.onnx", bytes: 21386372, sha256: "fe6d918791a15b82e37465981d7f27a070e46b46635e5a3482fc8dff87a1ae46"},
  gguf: {path: "gguf/tiny-voca-js.gguf", bytes: 7988384, sha256: "8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653"}
};
const ORT_VER = "1.31.1", ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
const CACHE = "ae-voice-tiny-voca-v1", RATE = 24000, HOP = 256;

/* phoneme → mouth shape (viseme) and how open it is, for the speaking state */
const VIS = {};
const put = (v, list) => list.split(" ").forEach(s => VIS[s] = v);
put("M", "p b m"); put("F", "f v"); put("T", "θ ð"); put("S", "ʃ ʒ tʃ dʒ");
put("D", "t d s z n l ɹ ɾ ʔ k ɡ ŋ h j n̩ əl");
put("O", "w uː ʊ oʊ oː ɔ ɔː ɔɪ ʊɹ oːɹ ɔːɹ aʊ");
put("A", "ɑː æ aɪ ʌ ɐ ɑːɹ aɪɚ aɪə");
put("E", "ɛ eɪ ɛɹ ə ɚ ɜː");
put("I", "i iː ɪ ᵻ iə ɪɹ");

let phonemizer = null, lite = null, session = null, ort = null, state = null, latest = 0;
const post = (m, t) => self.postMessage(m, t || []);

async function sha256hex(bytes){
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join("");
}

/* fetch a pinned HF file → verify sha256 → cache. A cached copy is re-verified on every load. */
async function getVerified(key){
  const f = FILES[key], url = HF + f.path;
  let store = null; try { store = await caches.open(CACHE); } catch(e){}
  let bytes = null, cached = false;
  if (store) { const hit = await store.match(url); if (hit) { bytes = new Uint8Array(await hit.arrayBuffer()); cached = true; } }
  if (!bytes) {
    const r = await fetch(url, {mode: "cors"});
    if (!r.ok) throw new Error(`download failed (${r.status}) ${f.path}`);
    const total = +r.headers.get("content-length") || f.bytes, rd = r.body.getReader(), parts = [];
    let got = 0, last = 0;
    for (;;) { const {done, value} = await rd.read(); if (done) break; parts.push(value); got += value.length;
      const now = Date.now(); if (now - last > 120) { last = now; post({type: "progress", file: f.path, received: got, total, phase: "download"}); } }
    bytes = new Uint8Array(got); let o = 0; for (const p of parts) { bytes.set(p, o); o += p.length; }
    post({type: "progress", file: f.path, received: got, total, phase: "download"});
  } else post({type: "progress", file: f.path, received: f.bytes, total: f.bytes, phase: "cache"});
  post({type: "progress", file: f.path, received: bytes.length, total: f.bytes, phase: "verify"});
  const got = await sha256hex(bytes);
  if (got !== f.sha256) {
    if (store) try { await store.delete(url); } catch(e){}
    throw new Error(`SHA-256 mismatch for ${f.path}: got ${got.slice(0, 12)}…, expected ${f.sha256.slice(0, 12)}… · not used`);
  }
  if (!cached && store) try { await store.put(url, new Response(bytes.slice(0), {headers: {"content-type": "application/octet-stream"}})); } catch(e){}
  return {bytes, info: {file: f.path, url, bytes: bytes.length, sha256: got, verified: true, cached}};
}

async function load(msg){
  const runtime = msg.runtime === "js" ? "js" : "onnx";
  const g = await getVerified("gguf");
  post({type: "progress", file: "phonemizer", phase: "start"});
  const file = readGGUF(g.bytes.buffer);
  phonemizer = await fromGGUF(file);
  const out = {runtime, phonemizer: g.info, sampleRate: RATE, voices: ["F2", "M2"]};
  if (runtime === "js") {
    lite = new TinyVoca(file);
    out.model = g.info; out.ep = "js"; out.runtimeLabel = "tiny-voca.js (plain JS, n4ze3m) · tiny-voca-js.gguf";
  } else {
    const m = await getVerified("onnx");
    let ep = msg.ep === "webgpu" && self.navigator && navigator.gpu ? "webgpu" : "wasm";
    post({type: "progress", file: "onnxruntime-web " + ORT_VER, phase: "runtime"});
    const mod = await import(ORT_BASE + (ep === "webgpu" ? "ort.webgpu.min.mjs" : "ort.wasm.min.mjs"));
    ort = mod.InferenceSession ? mod : mod.default;
    ort.env.wasm.wasmPaths = ORT_BASE;
    ort.env.wasm.numThreads = 1;               // GitHub Pages has no COOP/COEP: single thread
    try { session = await ort.InferenceSession.create(m.bytes, {executionProviders: ep === "webgpu" ? ["webgpu", "wasm"] : ["wasm"]}); }
    catch(e){ if (ep !== "webgpu") throw e; ep = "wasm";
      const w = await import(ORT_BASE + "ort.wasm.min.mjs"); ort = w.InferenceSession ? w : w.default;
      ort.env.wasm.wasmPaths = ORT_BASE; ort.env.wasm.numThreads = 1;
      session = await ort.InferenceSession.create(m.bytes, {executionProviders: ["wasm"]}); }
    out.model = m.info; out.ep = ep; out.ort = ORT_VER;
    out.runtimeLabel = `onnxruntime-web ${ORT_VER} · ${ep}`;
  }
  post({type: "progress", file: "warm-up", phase: "warm"});
  await synth(phonemizer.phonemize("Hi."), 0);
  state = out;
  return out;
}

async function synth(ph, voice, speed = 1){
  const n = ph.ids.length;
  if (lite) { const r = lite.synthesize(ph.ids, ph.stress, {voice, speed}); return {audio: r.audio, durations: Array.from(r.durations)}; }
  const I = v => new ort.Tensor("int64", BigInt64Array.from(v, x => BigInt(x)), [1, n]);
  const F = v => new ort.Tensor("float32", Float32Array.from([v]), [1]);
  const o = await session.run({tokens: I(ph.ids), stress: I(ph.stress), voice: new ort.Tensor("int64", BigInt64Array.from([BigInt(voice)]), [1]),
                               speed: F(speed), pitch_shift: F(0), pitch_range: F(1)});
  const audio = Float32Array.from(o.audio.data);
  for (let i = 0; i < audio.length; i++) if (!Number.isFinite(audio[i])) throw new Error("model produced non-finite audio");
  const durations = o.durations ? Array.from(o.durations.data, Number) : null;
  return {audio, durations};
}

/* viseme track [[ms, shape], …] from per-token frame counts (hop 256 @ 24 kHz), stretched to the real audio length */
function visemes(ids, durations, pcmLen){
  if (!durations || durations.length !== ids.length) return [];
  const total = durations.reduce((a, b) => a + b, 0) * HOP || pcmLen, k = pcmLen / total, out = [];
  let t = 0;
  ids.forEach((id, i) => { if (durations[i] > 0) { const v = VIS[SYMBOLS[id]] || "_", ms = Math.round(t * k / RATE * 1000);
    if (!out.length || out[out.length - 1][1] !== v) out.push([ms, v]); } t += durations[i] * HOP; });
  return out;
}

async function speak(msg){
  if (!phonemizer) throw new Error("voice not loaded");
  const t0 = performance.now(), voice = msg.voice === "M2" ? 1 : 0;
  const parts = utterancesOf(String(msg.text || ""), phonemizer, 512 - 12);
  if (!parts.length) throw new Error("nothing in the text could be read · tiny-voca reads English only");
  let samples = 0;
  for (let i = 0; i < parts.length; i++) {
    if (msg.id !== latest) return;                    // superseded by a newer line
    const p = parts[i], r = await synth(p, voice, msg.speed || 1), audio = limited(r.audio);
    const pcm = audio instanceof Float32Array ? audio : Float32Array.from(audio);
    const vis = visemes(p.ids, r.durations, pcm.length);
    samples += pcm.length;
    post({type: "chunk", id: msg.id, index: i, total: parts.length, audio: pcm, visemes: vis, phonemes: p.phonemes}, [pcm.buffer]);
  }
  post({type: "done", id: msg.id, samples, utterances: parts.length, synth_ms: Math.round(performance.now() - t0)});
}

self.onmessage = async e => {
  const m = e.data || {};
  try {
    if (m.type === "load") post({type: "ready", ...(state || await load(m))});
    else if (m.type === "speak") { latest = m.id; await speak(m); }
    else if (m.type === "cancel") latest = -1;
  } catch(err){ post({type: "error", id: m.id, where: m.type, message: String(err && err.message || err)}); }
};
