/*! ae-receipts.js · ae.receipt/0.1 · shared receipt chain for the æ LAB (llm.store + L://ASIMOV hub)
 * One envelope for every kind of receipt: model runs, plan approvals, walker steps.
 *   {schema:"ae.receipt/0.1", chain, i, kind, time, origin, authority:"HUMAN://ROOT", prev, data, sha256}
 *   sha256 = SHA-256( canon(every field except sha256) )        prev = previous sha256, genesis "GENESIS"
 *   canon  = JSON with sorted keys and no spaces, UTF-8 kept: byte-identical to Python
 *            json.dumps(obj, sort_keys=True, ensure_ascii=False, separators=(",",":"))
 * Export: {schema:"ae.receipts/0.1", chain, exported_at, head, receipts:[...]}. Any export from any LAB page
 * verifies with AE_RECEIPTS.verify(x) here, with verify.html, or with ae_receipts_verify.py.
 * Tamper evidence, not a digital signature. Stored only in the visitor's browser (localStorage). No network.
 * window.AE_RECEIPTS = {SCHEMA, EXPORT, GENESIS, AUTH, canon, sha256, seal, check, verify, open, bindWalker, version}
 */
(() => {
"use strict";
if (window.AE_RECEIPTS) return;
const SCHEMA = "ae.receipt/0.1", EXPORT = "ae.receipts/0.1", GENESIS = "GENESIS", AUTH = "HUMAN://ROOT";
const KEYS = ["schema", "chain", "i", "kind", "time", "origin", "authority", "prev", "data", "sha256"];

const canon = v => Array.isArray(v) ? "[" + v.map(canon).join(",") + "]"
  : (v && typeof v === "object") ? "{" + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}"
  : (typeof v === "number" && !Number.isFinite(v)) ? "null" : JSON.stringify(v === undefined ? null : v);

async function sha256(str){
  if (!(window.crypto && crypto.subtle)) throw new Error("crypto.subtle unavailable (needs https)");
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(str)));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
const body = r => { const b = {}; for (const k of Object.keys(r)) if (k !== "sha256") b[k] = r[k]; return b; };
async function seal(rec){ rec.sha256 = await sha256(canon(body(rec))); return rec; }
async function check(rec){ return !!rec && /^[0-9a-f]{64}$/.test(rec.sha256 || "") && (await sha256(canon(body(rec)))) === rec.sha256; }

/* verify(list | export object | JSON string) → {ok, n, head, chain} or {ok:false, at, reason} */
async function verify(x){
  if (typeof x === "string") { try { x = JSON.parse(x); } catch(e){ return {ok:false, at:-1, reason:"not JSON"}; } }
  let list = Array.isArray(x) ? x : x && Array.isArray(x.receipts) ? x.receipts : null;
  if (!list) return {ok:false, at:-1, reason:"expected an array of receipts or {schema:\"" + EXPORT + "\", receipts}"};
  if (!Array.isArray(x) && x.schema && x.schema !== EXPORT) return {ok:false, at:-1, reason:"export schema must be " + EXPORT};
  let prev = GENESIS, chain = list[0] && list[0].chain;
  for (let k = 0; k < list.length; k++){
    const r = list[k];
    if (!r || r.schema !== SCHEMA) return {ok:false, at:k, reason:"schema must be " + SCHEMA};
    const extra = Object.keys(r).filter(q => !KEYS.includes(q)); if (extra.length) return {ok:false, at:k, reason:"unknown keys " + extra};
    if (r.i !== k) return {ok:false, at:k, reason:"i must be " + k};
    if (r.chain !== chain) return {ok:false, at:k, reason:"mixed chains"};
    if (r.authority !== AUTH) return {ok:false, at:k, reason:"authority must be " + AUTH};
    if (r.prev !== prev) return {ok:false, at:k, reason:"prev does not match the previous sha256"};
    if (!(await check(r))) return {ok:false, at:k, reason:"sha256 ≠ canonical body (edited?)"};
    prev = r.sha256;
  }
  if (!Array.isArray(x) && x.head && list.length && x.head !== prev) return {ok:false, at:list.length - 1, reason:"export head ≠ last sha256"};
  return {ok:true, n:list.length, head:prev, chain:chain || null};
}

/* open(chain, {store:"local"|"memory"}) → a chain bound to this page */
function open(name, opt = {}){
  const key = "ae.receipts." + name, mem = opt.store === "memory", subs = new Set();
  let RC = [];
  if (!mem) { try { const j = JSON.parse(localStorage.getItem(key) || "[]"); if (Array.isArray(j)) RC = j; } catch(e){ RC = []; } }
  let q = Promise.resolve();                               // serialize appends so i/prev never race
  const save = () => { if (!mem) try { localStorage.setItem(key, JSON.stringify(RC)); } catch(e){} };
  const emit = r => subs.forEach(f => { try { f(r, RC); } catch(e){} });
  const add = (kind, data = {}) => (q = q.then(async () => {
    const r = {schema:SCHEMA, chain:name, i:RC.length, kind:String(kind), time:new Date().toISOString(),
               origin:location.origin + location.pathname, authority:AUTH,
               prev: RC.length ? RC[RC.length - 1].sha256 : GENESIS, data: JSON.parse(JSON.stringify(data))};
    await seal(r); RC.push(r); save(); emit(r);
    try { dispatchEvent(new CustomEvent("ae-receipt", {detail: r})); } catch(e){}
    return r;
  }));
  const exportObj = () => ({schema:EXPORT, chain:name, exported_at:new Date().toISOString(), head: RC.length ? RC[RC.length - 1].sha256 : GENESIS, receipts: RC.map(r => ({...r}))});
  return {
    name, key, add,
    list: () => RC.map(r => ({...r})),
    get length(){ return RC.length; },
    head: () => RC.length ? RC[RC.length - 1].sha256 : GENESIS,
    verify: () => verify(RC),
    export: exportObj,
    download(file){ const b = new Blob([JSON.stringify(exportObj(), null, 2)], {type:"application/json"}), a = document.createElement("a");
      a.href = URL.createObjectURL(b); a.download = file || ("ae-receipts-" + name + ".json"); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000); },
    clear(){ RC = []; if (!mem) try { localStorage.removeItem(key); } catch(e){} emit(null); },
    on(f){ subs.add(f); return () => subs.delete(f); }
  };
}

/* bindWalker(<asimov-walker>, chain): every walker step and every plan decision lands in the shared chain.
 * The walker's own receipt is kept as data.walker_sha256, so its local trail can be cross-checked. */
function bindWalker(w, chain, extra = {}){
  if (!w || !chain) return () => {};
  const f = e => { const d = e.detail || {};
    if (d.kind === "decision") chain.add("plan.decision", {decision:d.decision, plan:d.plan, walker_sha256:d.sha256, ...extra});
    else chain.add("walk.step", {target:d.target || "page", text:String(d.text || "").slice(0, 280), plan:d.plan || null, walker_sha256:d.sha256, ...extra}); };
  w.addEventListener("asimov-receipt", f);
  return () => w.removeEventListener("asimov-receipt", f);
}

window.AE_RECEIPTS = Object.freeze({SCHEMA, EXPORT, GENESIS, AUTH, canon, sha256, seal, check, verify, open, bindWalker, version:"0.1.0"});
})();
