# Recording Instructions for Dictation Evaluation Clips

To run the full audio-to-transcript-to-report evaluation:

1. Create `eval/dictation/clips/`.
2. Record each clip listed in `eval/dictation/manifest.json` as **16 kHz, 16-bit, mono WAV** (`.wav`) using a smartphone or laptop microphone.
   - Include natural street background noise for `"scenario": "noisy_street"` clips.
   - Keep English landmark/civic words in English for `"scenario": "code_mixed"` clips (do not translate words like `drainage`, `streetlight`, `pothole`, `metro`, `main road`).
3. Run:
   ```bash
   python eval/dictation/run_dictation_eval.py
   ```
4. Clips whose `.wav` file is absent are skipped for ASR and marked `audio: not run`, while transcript-to-report extraction still runs on `reference_transcript` using the live or deterministic fallback extractor.
