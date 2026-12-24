# Local voice transcripts, Gimi v137

Personal-chat voice messages have a **Показать текст** button. Recognition runs on the requesting device, in a module worker, using multilingual Whisper Tiny (q8) with Russian selected. Audio and transcripts are not uploaded to a speech service and there is no paid API/key.

Before the first use, the UI explains the roughly 70 MB download and asks the user to start. ONNX Runtime and Transformers.js are shipped here; public model files are downloaded from Hugging Face at a pinned revision in DEPENDENCIES.json. Only static model files are cached. Speech/text remain in RAM; transcript cache is cleared on account changes and is never written to localStorage or the service worker.

The existing voice_meta RPC and private Storage download check access before recognition. Access is checked again before displaying the result and whenever a cached transcript is reopened. A removed message, logout, chat closure or revoked access cancels/invalidates work. The UI offers cancel, retry, hide and copy. Playback uses a compact accessible control row above the same native audio element. Maximum duration is three minutes / 10 MB, matching voice messages. MP4/AAC, WebM/Opus and Ogg/Opus are decoded through Web Audio when supported by the browser.

Recognition needs modern WebAssembly/module-worker/Web Audio support. On older or low-memory phones it can be slow or fail; the user can still play the voice. No microphone permission is needed for a transcript. This client option does not use the older unconfigured server adapter in supabase/functions/gimi-voice-text-v123 or its pending SQL migration.

Own hosting (164.3.89, audit item 197): `node scripts/speech-model-v164.mjs <folder>` downloads the pinned files and writes SHA256SUMS; put the folder on your server, set `speechModelBase` in `config.js` and run `node build.mjs`. The worker then requests the model only from that address, and Hugging Face hosts leave the page CSP. Another origin must answer with `Access-Control-Allow-Origin`.

The worker only permits GET/HEAD requests for local runtime assets and this pinned model. There is no external inference endpoint. Future hosting CSP needs wasm-unsafe-eval, worker-src self, and access to the public model host/redirects (see deploy/regru/csp.txt).

Validation:
- `node supabase/tests/voice_local_v135_client.mjs`
- `GIMI_STT_FIXTURES=/path/to/fixtures python supabase/tests/voice_local_v135_browser.py`
  The test uses test-ru.mp4, test-ru.webm, test-ru.ogg, fulfilled locally; it never reads a live user's recording. The speech phrase used in verification was “Здравствуйте. Доставка будет завтра в пятнадцать часов.” Set GIMI_TEST_SITE to test a published build. Chat access is mocked for the browser test; inference and audio decoding are real.

Licenses, pinned versions and checksums are included in this directory. Runtime files must stay together; do not replace the wasm with a different ONNX Runtime build.

## v137 chat update

Long transcripts collapse to four lines; expansion and copy preserve the complete text. Download progress is determinate only for a file with a known byte total, and is labelled as the current model file. Recognition has an indeterminate activity indicator. Read requests time out after 30 seconds; recognition retains its ten-minute bound.

A conservative energy/correlation preflight rejects silence and stationary unvoiced hiss before model initialization, and quiet periodic signals are amplified (at most 20×). This heuristic does not guarantee that noisy speech, music or every non-speech sound is classified correctly. Automatic transcripts must still be checked against the recording.

The browser's Transformers cache contains public pinned model assets only. Tested by closing the page and recognizing a quiet synthetic phrase in a fresh page with zero new ONNX network requests. Safari may independently evict caches; downloads then resume through the normal progress/error/retry flow.

Chat history patches existing message nodes instead of replacing the full DOM. New messages and read receipts retain connected audio players and transcript controls. Only public model assets persist; recognized text remains in tab memory and is cleared on account changes.

Additional checks:
- `node supabase/tests/speech_quality_v137.mjs`
- `python supabase/tests/chat_v137_browser.py`
- `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1 GIMI_TEST_BROWSER=webkit python supabase/tests/chat_v137_browser.py` (when WebKit system libraries are available)

The chat UI regression uses mocked RPC/storage and a controlled speech client. The separate v135-named browser suite uses the real worker/model, silence, hiss, a quiet voice, fresh-page cache reuse and all three supported audio containers. Keyboard checks emulate a reduced visual viewport and enlarged input font; a physical iPhone is not covered.
