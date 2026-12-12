# Local voice transcripts, Gimi v135

Personal-chat voice messages have a **Показать текст** button. Recognition runs on the requesting device, in a module worker, using multilingual Whisper Tiny (q8) with Russian selected. Audio and transcripts are not uploaded to a speech service and there is no paid API/key.

Before the first use, the UI explains the roughly 70 MB download and asks the user to start. ONNX Runtime and Transformers.js are shipped here; public model files are downloaded from Hugging Face at a pinned revision in DEPENDENCIES.json. Only static model files are cached. Speech/text remain in RAM; transcript cache is cleared on account changes and is never written to localStorage or the service worker.

The existing voice_meta RPC and private Storage download check access before recognition. Access is checked again before displaying the result and whenever a cached transcript is reopened. A removed message, logout, chat closure or revoked access cancels/invalidates work. The UI offers cancel, retry, hide and copy. Existing playback/speed controls are unchanged. Maximum duration is three minutes / 10 MB, matching voice messages. MP4/AAC, WebM/Opus and Ogg/Opus are decoded through Web Audio when supported by the browser.

Recognition needs modern WebAssembly/module-worker/Web Audio support. On older or low-memory phones it can be slow or fail; the user can still play the voice. No microphone permission is needed for a transcript. This client option does not use the older unconfigured server adapter in supabase/functions/gimi-voice-text-v123 or its pending SQL migration.

The worker only permits GET/HEAD requests for local runtime assets and this pinned model. There is no external inference endpoint. Future hosting CSP needs wasm-unsafe-eval, worker-src self, and access to the public model host/redirects (see deploy/regru/csp.txt).

Validation:
- `node supabase/tests/voice_local_v135_client.mjs`
- `GIMI_STT_FIXTURES=/path/to/fixtures python supabase/tests/voice_local_v135_browser.py`
  The test uses test-ru.mp4, test-ru.webm, test-ru.ogg, fulfilled locally; it never reads a live user's recording. The speech phrase used in verification was “Здравствуйте. Доставка будет завтра в пятнадцать часов.” Set GIMI_TEST_SITE to test a published build. Chat access is mocked for the browser test; inference and audio decoding are real.

Licenses, pinned versions and checksums are included in this directory. Runtime files must stay together; do not replace the wasm with a different ONNX Runtime build.
