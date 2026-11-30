# llm.store · LAB

**LAB · DEMO — not production.** A rebuild of the llm.store prototype ([chassis](https://myaelmendez.github.io/llm-store.html)) for Yael Méndez, L:// R&D LAB. Preview: https://lutheraninstitute.github.io/aeee-lab/lab/llm-store/ (`noindex`).

The old chassis looked right but showed invented tickers, stale leaderboards and made-up agent counts. This version keeps the look (void black, gold, monospace, the `æææ:///llm.store ⫸` command line, x₀y₀z₀) and shows only numbers that come from a live API, a dated snapshot, or a measurement on your own device.

## What's live and what isn't

| Part | Status |
|---|---|
| Model catalog | **LIVE** from the OpenRouter public models API (`https://openrouter.ai/api/v1/models`, no key). If that fetch fails, it falls back to `models.snapshot.json`, labelled **SNAPSHOT** with its `fetched_at`. |
| Filters | free (both prices 0), open weights* (OpenRouter lists a Hugging Face repo, which hints at open weights but doesn't check the license), ≥1M context, cheapest paid. |
| Run in your browser | **Real.** WebLLM `@mlc-ai/web-llm@0.2.89` on WebGPU. The default is `Qwen3-0.6B-q4f16_1-MLC`, and you can also pick Qwen3.5-0.8B, Llama-3.2-1B, Qwen2.5-0.5B or Qwen3-1.7B. If the GPU lacks `shader-f16`, the page switches to the q4f32 builds. Weights download from Hugging Face once and are cached. Prompts never leave the device. |
| Your own node | **Real, optional.** Ollama at `http://localhost:11434` (`/api/tags`, streaming `/api/chat`). |
| tok/s meter | **MEASURED** from the actual run: (tokens − 1) ÷ time from first to last token, with the runtime's own token count. It also shows the engine-reported figure (WebLLM `decode_tokens_per_s`, Ollama `eval_count/eval_duration`). |
| Receipts | **Real.** Each run, plan approval and guide step writes an `ae.receipt/0.1` SHA-256 receipt chained to the previous one, from the shared engine `../shared/ae-receipts.js` (same as the L://ASIMOV hub). Receipts live in localStorage and can be verified and exported as JSON (`ae.receipts/0.1`; `../shared/verify.html` or `ae_receipts_verify.py`). Prompts are stored as hashes only. |
| Guide | **Screen only.** `<asimov-walker>` (`../asimov/walk/asimov-walker.js`) walks the page with `tour`; `tour plan` plays `examples/llm-store-tour.plan.json` (ae.walk/0.1) only after a human press-and-hold. It never clicks or types. Modelo: Asimov 1 © Menlo Research · CERN-OHL-S-2.0 · github.com/menloresearch/asimov-1 (sprites renderizados del modelo sin modificar). |
| Hugging Face trending | **LIVE** on demand from the HF API. No snapshot. |
| Cloud inference | **Not wired, on purpose.** There are no keys and no cloud rent. Each model card links to its OpenRouter page. |
| Prices, payments, checkout | None. |

## Files

- `index.html` is the whole app: one static file with no build step. WebLLM is imported from esm.run only when you press **load**.
- `models.snapshot.json` is the normalized OpenRouter catalog with `fetched_at`.
- `llms.txt` is for agents: what the store is, its commands, its data and its receipt format.
- `ae.json` is the `ae.manifest/0.1` manifest. Principal: Yael Méndez. Authority: æ1 LAB.

## Commands

`help` · `ls models [free|open|long|cheap]` · `search <q>` · `run <model>` · `ask <text>` · `local` · `node [url]` · `receipts [verify|export|clear]` · `tour [plan|stop]` · `agents` · `hf` · `voice [on|off|F2|M2|lite|read on|off]` · `say <text>` · `lang en|es` · `ticker [on|off]` · `clear`

You can also pass a command in the URL (`?cmd=ls%20models%20free`) or call `window.LLMSTORE.run("…")`. Add `?lang=es` for Spanish.

## Voice

Tap **🔊 enable voice** (or type `voice on`) and the page downloads [tiny-voca](https://huggingface.co/n4ze3m/tiny-voca) once, checks it against its published SHA-256, caches it and runs it on your device: ONNX on onnxruntime-web (≈44 MB the first time) or the authors' plain-JS "lite" engine (8 MB). `say <text>` speaks a line, `voice read on` reads WebLLM/Ollama replies aloud, Asimov's bubbles talk too, and each spoken line writes a `tts.speak` receipt. English only: in Spanish the page labels the fallback and uses your browser's own voice.

Voice: tiny-voca by n4ze3m (Apache-2.0) · dizione · packaged by MYaelMendez/tiny-voca. Module: [`../shared/ae-voice.js`](../shared/ae-voice.js) · demo [`../shared/voice.html`](../shared/voice.html).

## Run it

- **Hosted:** open the preview URL. On a computer, use a recent Chrome or Edge for WebGPU. On iPhone, Safari 26 / iOS 26 includes WebGPU; on older iOS it may be behind a feature flag. Small models only on phones.
- **Locally:** `python3 -m http.server 8080` in this folder, then open http://localhost:8080/.
- **Ollama:** `OLLAMA_ORIGINS="https://lutheraninstitute.github.io,http://localhost:8080" ollama serve`, then `ollama pull qwen3:0.6b`, then type `node` and `run qwen3:0.6b`. Safari won't call `http://localhost` from an https page, so use Chrome there or run the page locally.

## Refresh the snapshot

```bash
curl -s https://openrouter.ai/api/v1/models > or.json
# then normalize with: id, name, ctx, mod, in/out (USD per 1M), hf, created, max_out, plus fetched_at
```

Evidence ≠ Authority: supervision informs, the human decides. · Make something agents want.

Related: [L://ASIMOV hub](../asimov/hub/) · [shared receipts](../shared/)

## Ticker

**æ://HOMOLESH_4D_TICKER**, design by Yael Méndez: two counter-scrolling tapes, the homobar, the X · time / Y · space / Z · authority / æ · signal grid, a status line and the motto. Every value is real page state: the receipt chain head (HUMAN://ROOT), last receipt and ledger length, live chain verify, the walker's pose, the voice, the local model, the Ollama node and the catalog source. Items with no source on this page (LED·MASK, DAO·BRAIN, CODEX://BUILD, OPENCLAW://OPERATE, æQ://QUEUE, KÆNBÆN://REVIEW) say *not wired*. `ticker off` hides it; reduced motion stops the tapes.
