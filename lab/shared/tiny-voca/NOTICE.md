# tiny-voca (plain JavaScript) · vendored, unmodified

Voice: **tiny-voca by n4ze3m (Apache-2.0) · dizione · packaged by MYaelMendez/tiny-voca**

These files are copied byte-for-byte, without changes, from the authors' repository:

- Source: https://github.com/n4ze3m/tiny-voca/tree/61b258fd2f2aeaad27818fcc6f097674cd609108/js
- `tiny-voca.js` (GGUF reader + model), `text.js` (sentences + WAV), `dizione/*.js` (the JS port of
  [dizione](https://github.com/n4ze3m/dizione), Apache-2.0, the English phonemizer).
- License: Apache License 2.0, see `LICENSE` in this folder (copied from the same commit).

Model weights are **not** stored here. `../ae-voice-worker.js` downloads them from Hugging Face
(`n4ze3m/tiny-voca`, revision `5fe06641d0afecb3c04bc9faca2cf64d9b2b1600`) only after the visitor taps
"enable voice", and checks each file against its published SHA-256 before using it:

| file | bytes | sha256 |
|---|---|---|
| `onnx/model.onnx` | 21,386,372 | `fe6d918791a15b82e37465981d7f27a070e46b46635e5a3482fc8dff87a1ae46` |
| `gguf/tiny-voca-js.gguf` | 7,988,384 | `8436ad1c9b57c3533c925588a1b3563f906079a89c081ac0bec9f31ad6e28653` |

The phonemizer data inside the GGUF (CMUdict-derived lexicon and homograph data) carries its own
licenses: https://huggingface.co/n4ze3m/tiny-voca/tree/main/phonemizer (`LICENSE.cmudict`,
`LICENSE.homograph-data`).

tiny-voca reads **English only**. The LAB pages never use it for Spanish or Portuguese: they fall back,
labelled, to the browser's own Web Speech voice or to text only.

Voice identities F2 ("nous girl", root voice) and M2 ("hermes-agent", build voice) follow
`identity.json` in https://github.com/MYaelMendez/tiny-voca (Hermes plugin `tiny-voca-voice`, Apache-2.0).
Identity does not transfer authority: HUMAN://ROOT.
