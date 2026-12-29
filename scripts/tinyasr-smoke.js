#!/usr/bin/env node
'use strict';

/**
 * Real host smoke test for TinyASR Persian WebAssembly engine.
 *
 * Verifies against the official dkaraush/tinyasr contract documented in
 * docs/TINYASR.md and implemented in public/models/tinyasr-fa/tinyasr.js:
 *   1. Instantiates public/models/tinyasr-fa/tinyasr.wasm with env.now.
 *   2. Gunzips model.bin (fa.tzf.gz) and silero_vad.onnx.gz via Node zlib.
 *   3. Calls tinyasr_load and checks returned model pointer & language table.
 *   4. Feeds 1 second of 16 kHz mono Float32 silence via tinyasr_file_* API.
 *   5. Exits with SKIP (code 0) when binary assets are absent (fresh clones).
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { performance } = require('perf_hooks');

const MODEL_DIR = process.env.TINYASR_MODEL_DIR
  ? path.resolve(process.env.TINYASR_MODEL_DIR)
  : path.resolve(__dirname, '..', 'public', 'models', 'tinyasr-fa');

const ASSETS = {
  wasm: path.join(MODEL_DIR, 'tinyasr.wasm'),
  model: path.join(MODEL_DIR, 'model.bin'),
  vad: path.join(MODEL_DIR, 'silero_vad.onnx.gz'),
};

function isGzip(buf) {
  return buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
}

function maybeGunzip(buf) {
  return isGzip(buf) ? zlib.gunzipSync(buf) : buf;
}

function joinWords(words) {
  let out = '';
  for (const w of words) {
    if (!w || typeof w.text !== 'string') continue;
    if (w.text === '\n' || w.text === '\n\n') {
      out += w.text;
    } else {
      if (out.length > 0 && !out.endsWith('\n') && !w.join) {
        out += ' ';
      }
      out += w.text;
    }
  }
  return out.trim();
}

async function main() {
  const missing = Object.entries(ASSETS)
    .filter(([, filePath]) => !fs.existsSync(filePath))
    .map(([key, filePath]) => `${key}:${path.basename(filePath)}`);

  if (missing.length > 0) {
    console.log(`SKIP: TinyASR binary assets not found in ${MODEL_DIR} (missing: ${missing.join(', ')})`);
    process.exit(0);
  }

  const t0 = performance.now();
  const wasmBytes = fs.readFileSync(ASSETS.wasm);
  const rawModelBytes = fs.readFileSync(ASSETS.model);
  const rawVadBytes = fs.readFileSync(ASSETS.vad);

  const asrBytes = maybeGunzip(rawModelBytes);
  const vadBytes = maybeGunzip(rawVadBytes);
  const tGunzip = performance.now();

  console.log(
    `[tinyasr-smoke] assets: wasm=${wasmBytes.length}B, model=${rawModelBytes.length}B->${asrBytes.length}B, vad=${rawVadBytes.length}B->${vadBytes.length}B (${(tGunzip - t0).toFixed(1)}ms)`
  );

  const instantiated = await WebAssembly.instantiate(wasmBytes, {
    env: {
      now: () => performance.now() / 1000,
    },
  });
  const instance = instantiated.instance || instantiated;
  const ex = instance.exports;
  const exportNames = Object.keys(ex).sort();

  const requiredExports = ['memory', 'tinyasr_alloc', 'tinyasr_dealloc', 'tinyasr_load', 'tinyasr_free'];
  const missingExports = requiredExports.filter((name) => !ex[name]);
  if (missingExports.length > 0) {
    throw new Error(`Missing required WASM exports: ${missingExports.join(', ')}`);
  }

  const MEM = ex.memory;
  const decoder = new TextDecoder('utf-8');
  const encoder = new TextEncoder();

  function mem() {
    return new Uint8Array(MEM.buffer);
  }

  function readCString(ptr) {
    if (!ptr) return null;
    const m = mem();
    let end = ptr;
    while (m[end] !== 0) end++;
    return decoder.decode(m.subarray(ptr, end));
  }

  function putBytes(u8) {
    const ptr = ex.tinyasr_alloc(u8.length);
    if (!ptr) throw new Error(`tinyasr_alloc(${u8.length}) returned NULL`);
    mem().set(u8, ptr);
    return [ptr, u8.length];
  }

  function putCString(str) {
    return putBytes(encoder.encode(`${String(str)}\0`));
  }

  function freeBytes(pair) {
    ex.tinyasr_dealloc(pair[0], pair[1]);
  }

  const apiVersion = typeof ex.tinyasr_version === 'function' ? ex.tinyasr_version() : null;
  console.log(`[tinyasr-smoke] wasm instantiated: version=${apiVersion}, exports=${exportNames.length}`);

  const tLoadStart = performance.now();
  const asrPair = putBytes(asrBytes);
  const vadPair = putBytes(vadBytes);
  const errSize = 256;
  const errPtr = ex.tinyasr_alloc(errSize);
  mem()[errPtr] = 0;

  let modelPtr = 0;
  try {
    modelPtr = ex.tinyasr_load(asrPair[0], asrPair[1], vadPair[0], vadPair[1], errPtr, errSize);
    const errMsg = readCString(errPtr);
    freeBytes(asrPair);
    freeBytes(vadPair);
    ex.tinyasr_dealloc(errPtr, errSize);

    if (!modelPtr) {
      throw new Error(`tinyasr_load returned NULL${errMsg ? `: ${errMsg}` : ''}`);
    }

    const tLoadEnd = performance.now();
    const langCount = typeof ex.tinyasr_lang_count === 'function' ? ex.tinyasr_lang_count(modelPtr) : 0;
    const languages = [];
    for (let i = 0; i < langCount; i++) {
      const code = readCString(ex.tinyasr_lang(modelPtr, i));
      if (code) languages.push(code);
    }

    console.log(
      `[tinyasr-smoke] model loaded: ptr=${modelPtr}, languages=[${languages.join(', ')}], wasmMem=${(MEM.buffer.byteLength / (1024 * 1024)).toFixed(1)}MiB (${(tLoadEnd - tLoadStart).toFixed(1)}ms)`
    );

    if (languages.length > 0 && !languages.includes('fa')) {
      throw new Error(`Loaded model does not include Persian language 'fa' (found: ${languages.join(', ')})`);
    }

    const hasFileApi =
      typeof ex.tinyasr_file_new === 'function' &&
      typeof ex.tinyasr_file_push === 'function' &&
      typeof ex.tinyasr_file_next === 'function' &&
      typeof ex.tinyasr_file_finish === 'function' &&
      typeof ex.tinyasr_file_free === 'function';

    let silenceResult = null;
    if (hasFileApi) {
      const tInferStart = performance.now();
      const targetLang = languages.includes('fa') ? 'fa' : (languages[0] || 'fa');
      const langPair = putCString(targetLang);
      const fErrSize = 512;
      const fErrPtr = ex.tinyasr_alloc(fErrSize);
      mem()[fErrPtr] = 0;

      const filePtr = ex.tinyasr_file_new(modelPtr, langPair[0], 1, fErrPtr, fErrSize);
      const fErrMsg = readCString(fErrPtr);
      freeBytes(langPair);
      ex.tinyasr_dealloc(fErrPtr, fErrSize);

      if (!filePtr) {
        throw new Error(`tinyasr_file_new returned NULL${fErrMsg ? `: ${fErrMsg}` : ''}`);
      }

      const words = [];
      const drain = () => {
        for (let r = ex.tinyasr_file_next(filePtr); r; r = ex.tinyasr_file_next(filePtr)) {
          const raw = readCString(r);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (const item of parsed) words.push(item);
          }
        }
      };

      try {
        const sampleRate = 16000;
        const silence = new Float32Array(sampleRate); // 1 second mono 16 kHz silence
        const pcmBytes = silence.byteLength;
        const pcmPtr = ex.tinyasr_alloc(pcmBytes);
        if (!pcmPtr) throw new Error(`tinyasr_alloc(${pcmBytes}) returned NULL`);
        try {
          new Float32Array(MEM.buffer, pcmPtr, silence.length).set(silence);
          ex.tinyasr_file_push(filePtr, pcmPtr, silence.length);
        } finally {
          ex.tinyasr_dealloc(pcmPtr, pcmBytes);
        }
        drain();
        ex.tinyasr_file_finish(filePtr);
        drain();
      } finally {
        ex.tinyasr_file_free(filePtr);
      }

      const tInferEnd = performance.now();
      silenceResult = {
        language: targetLang,
        samples: 16000,
        wordsCount: words.length,
        text: joinWords(words),
        durationMs: Number((tInferEnd - tInferStart).toFixed(1)),
      };
      console.log(
        `[tinyasr-smoke] 1s silence inference ok: lang=${silenceResult.language}, words=${silenceResult.wordsCount}, text=${JSON.stringify(silenceResult.text)} (${silenceResult.durationMs}ms)`
      );
    } else {
      console.log('[tinyasr-smoke] file inference API not exported; skipped 1s silence check');
    }

    const totalMs = (performance.now() - t0).toFixed(1);
    console.log(
      `PASS: TinyASR WASM (v${apiVersion}) + Persian model loaded and ran cleanly in ${totalMs}ms (wasmMem=${(MEM.buffer.byteLength / (1024 * 1024)).toFixed(1)}MiB)`
    );
  } finally {
    if (modelPtr) {
      ex.tinyasr_free(modelPtr);
    }
  }
}

main().catch((err) => {
  console.error(`FAIL: ${err && err.stack ? err.stack : String(err)}`);
  process.exit(1);
});
