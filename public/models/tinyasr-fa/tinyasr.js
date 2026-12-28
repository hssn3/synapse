/**
 * TinyASR Official WASM Adapter for Synapse Persian On-Device Speech-to-Text
 *
 * Implements the launcher contract expected by public/js/tinyasr-enhancer.js:
 *   - window.TinyASR.create({ modelUrl, assetBase, language })
 *   - window.createTinyASR({ modelUrl, assetBase, language })
 *   - instance.transcribe(pcmFloat32, sampleRate) -> Promise<{ text, words, language }>
 *   - instance.recognize(pcmFloat32, sampleRate)  -> alias for transcribe
 *
 * Built strictly against the official dkaraush/tinyasr WebAssembly C API:
 *   - web/index.html (single-threaded WASM instantiation, gunzip, file API, word joining)
 *   - web/wasm/src/lib.rs (tinyasr_alloc, tinyasr_dealloc, env.now)
 *   - include/tinyasr.h (tinyasr_load, tinyasr_file_new/push/next/finish/free)
 *
 * Privacy: all audio stays 100% local in browser RAM/WASM; zero external requests.
 */
(function initTinyAsrAdapter(globalScope) {
  'use strict';

  var TARGET_SAMPLE_RATE = 16000;
  var CHUNK_SAMPLES = 80000; // 5s chunks at 16 kHz (matches official web/index.html)

  function normalizeBase(base) {
    if (!base) return '/synapse/models/tinyasr-fa/';
    return base.endsWith('/') ? base : base + '/';
  }

  function isGzipBytes(u8) {
    return u8 && u8.byteLength >= 2 && u8[0] === 0x1f && u8[1] === 0x8b;
  }

  async function gunzipBuffer(buf) {
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (!isGzipBytes(u8)) {
      return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
    }
    if (typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined' && typeof Blob !== 'undefined') {
      var stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
      return await new Response(stream).arrayBuffer();
    }
    if (typeof require === 'function') {
      var zlib = require('zlib');
      var inflated = zlib.gunzipSync(Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength));
      return inflated.buffer.slice(inflated.byteOffset, inflated.byteOffset + inflated.byteLength);
    }
    throw new Error('TINYASR_GUNZIP_UNSUPPORTED');
  }

  /**
   * Resample mono Float32Array PCM to 16 kHz using the 3-tap pre-filter + linear
   * interpolation scheme from official dkaraush/tinyasr web/index.html.
   */
  function resampleTo16k(pcm, inputSampleRate) {
    var src = pcm instanceof Float32Array ? pcm : new Float32Array(pcm || 0);
    var sr = Number(inputSampleRate) || TARGET_SAMPLE_RATE;
    if (!src.length || sr === TARGET_SAMPLE_RATE) {
      return src.slice();
    }
    var ratio = sr / TARGET_SAMPLE_RATE;
    var n = src.length;
    var filtered = src;
    if (ratio >= 2) {
      filtered = new Float32Array(n);
      for (var j = 0; j < n; j++) {
        var a = j > 0 ? src[j - 1] : src[0];
        var b = src[j];
        var d = j + 1 < n ? src[j + 1] : src[j];
        filtered[j] = (a + b + d) / 3;
      }
    }
    var outLen = Math.max(1, Math.floor(n / ratio));
    var out = new Float32Array(outLen);
    for (var i = 0; i < outLen; i++) {
      var t = i * ratio;
      var k = Math.floor(t);
      var f = t - k;
      var s0 = filtered[k < n ? k : n - 1];
      var s1 = filtered[k + 1 < n ? k + 1 : n - 1];
      out[i] = s0 + (s1 - s0) * f;
    }
    return out;
  }

  /**
   * Join timed word objects returned by tinyasr_file_next() per official web/index.html.
   */
  function joinWords(words) {
    if (!Array.isArray(words) || !words.length) return '';
    var out = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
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

  async function fetchBinaryAsset(url, label) {
    var res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) {
      throw new Error('TINYASR_FETCH_FAILED:' + label + ':' + res.status);
    }
    var ct = ((res.headers && res.headers.get('content-type')) || '').toLowerCase();
    if (ct.indexOf('text/html') !== -1) {
      throw new Error('TINYASR_HTML_RESPONSE:' + label);
    }
    return await res.arrayBuffer();
  }

  /**
   * Direct (in-thread) WASM engine wrapper implementing the exact C API calls.
   * Used both as a fallback when Workers are unavailable and for Node.js verification.
   */
  async function createDirectCore(wasmBuf, asrBuf, vadBuf, language, beam) {
    var now = function () {
      return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    };
    var instantiated = await WebAssembly.instantiate(wasmBuf, { env: { now: now } });
    var ex = (instantiated.instance || instantiated).exports;
    var MEM = ex.memory;
    var decoder = new TextDecoder('utf-8');
    var encoder = new TextEncoder();

    function mem() {
      return new Uint8Array(MEM.buffer);
    }
    function readCString(ptr) {
      if (!ptr) return null;
      var m = mem();
      var end = ptr;
      while (m[end]) end++;
      return decoder.decode(m.slice(ptr, end));
    }
    function putBytes(u8) {
      var p = ex.tinyasr_alloc(u8.length);
      mem().set(u8, p);
      return [p, u8.length];
    }
    function putCString(s) {
      return putBytes(encoder.encode(String(s || '') + '\0'));
    }
    function freeBytes(pair) {
      ex.tinyasr_dealloc(pair[0], pair[1]);
    }
    function withPcm(f32, fn) {
      var byteLen = f32.length * 4;
      var p = ex.tinyasr_alloc(byteLen);
      new Float32Array(MEM.buffer, p, f32.length).set(f32);
      try {
        return fn(p);
      } finally {
        ex.tinyasr_dealloc(p, byteLen);
      }
    }

    var asrPair = putBytes(new Uint8Array(asrBuf));
    var vadPair = putBytes(new Uint8Array(vadBuf));
    var errPtr = ex.tinyasr_alloc(256);
    mem()[errPtr] = 0;
    var modelPtr = ex.tinyasr_load(asrPair[0], asrPair[1], vadPair[0], vadPair[1], errPtr, 256);
    freeBytes(asrPair);
    freeBytes(vadPair);
    var errMsg = readCString(errPtr);
    ex.tinyasr_dealloc(errPtr, 256);
    if (!modelPtr) {
      throw new Error(errMsg || 'tinyasr_load returned NULL');
    }

    var langCount = typeof ex.tinyasr_lang_count === 'function' ? ex.tinyasr_lang_count(modelPtr) : 0;
    var languages = [];
    for (var i = 0; i < langCount; i++) {
      var code = readCString(ex.tinyasr_lang(modelPtr, i));
      if (code) languages.push(code);
    }
    var activeLang = language || (languages.length ? languages[0] : 'fa');
    var version = typeof ex.tinyasr_version === 'function' ? ex.tinyasr_version() : null;
    var disposed = false;

    function transcribePcm16k(pcm16k) {
      if (disposed || !modelPtr) {
        throw new Error('TINYASR_DISPOSED');
      }
      if (!pcm16k || !pcm16k.length) {
        return { text: '', words: [], language: activeLang };
      }
      var langPair = putCString(activeLang);
      var fErr = ex.tinyasr_alloc(512);
      mem()[fErr] = 0;
      var filePtr = ex.tinyasr_file_new(modelPtr, langPair[0], beam, fErr, 512);
      var fErrMsg = readCString(fErr);
      freeBytes(langPair);
      ex.tinyasr_dealloc(fErr, 512);
      if (!filePtr) {
        throw new Error(fErrMsg || 'tinyasr_file_new returned NULL');
      }

      var words = [];
      function drain() {
        for (var r; (r = ex.tinyasr_file_next(filePtr)); ) {
          var raw = readCString(r);
          if (!raw) continue;
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            for (var k = 0; k < parsed.length; k++) words.push(parsed[k]);
          }
        }
      }

      try {
        for (var off = 0; off < pcm16k.length; off += CHUNK_SAMPLES) {
          var slice = pcm16k.subarray(off, Math.min(off + CHUNK_SAMPLES, pcm16k.length));
          withPcm(slice, function (p) {
            ex.tinyasr_file_push(filePtr, p, slice.length);
          });
          drain();
        }
        ex.tinyasr_file_finish(filePtr);
        drain();
      } finally {
        ex.tinyasr_file_free(filePtr);
      }

      return {
        text: joinWords(words),
        words: words,
        language: activeLang,
      };
    }

    return {
      mode: 'main',
      version: version,
      language: activeLang,
      languages: languages,
      transcribePcm16k: function (pcm16k) {
        return Promise.resolve(transcribePcm16k(pcm16k));
      },
      dispose: function () {
        if (!disposed && modelPtr) {
          ex.tinyasr_free(modelPtr);
          modelPtr = 0;
          disposed = true;
        }
      },
    };
  }

  /**
   * Self-contained Blob Web Worker source so heavy WASM inference never blocks the UI thread.
   */
  var WORKER_SOURCE = [
    "'use strict';",
    'var ex = null, MEM = null, modelPtr = 0, activeLang = "fa", beamWidth = 1;',
    'var CHUNK_SAMPLES = 80000;',
    'var decoder = new TextDecoder("utf-8"), encoder = new TextEncoder();',
    'function mem() { return new Uint8Array(MEM.buffer); }',
    'function str(p) { if (!p) return null; var m = mem(), e = p; while (m[e]) e++; return decoder.decode(m.slice(p, e)); }',
    'function put(u8) { var p = ex.tinyasr_alloc(u8.length); mem().set(u8, p); return [p, u8.length]; }',
    'function cstr(s) { return put(encoder.encode(String(s || "") + "\\0")); }',
    'function free(pair) { ex.tinyasr_dealloc(pair[0], pair[1]); }',
    'function withPcm(a, fn) {',
    '  var bytes = a.length * 4, p = ex.tinyasr_alloc(bytes);',
    '  new Float32Array(MEM.buffer, p, a.length).set(a);',
    '  try { return fn(p); } finally { ex.tinyasr_dealloc(p, bytes); }',
    '}',
    'function joinWords(words) {',
    '  var out = "";',
    '  for (var i = 0; i < words.length; i++) {',
    '    var w = words[i];',
    '    if (!w || typeof w.text !== "string") continue;',
    '    if (w.text === "\\n" || w.text === "\\n\\n") { out += w.text; }',
    '    else { if (out.length > 0 && !out.endsWith("\\n") && !w.join) out += " "; out += w.text; }',
    '  }',
    '  return out.trim();',
    '}',
    'self.onmessage = async function (ev) {',
    '  var m = ev.data || {};',
    '  try {',
    '    if (m.type === "init") {',
    '      var now = function () { return performance.now() / 1000; };',
    '      var inst = await WebAssembly.instantiate(m.wasm, { env: { now: now } });',
    '      ex = (inst.instance || inst).exports;',
    '      MEM = ex.memory;',
    '      beamWidth = typeof m.beam === "number" ? m.beam : 1;',
    '      var a = put(new Uint8Array(m.asr)), v = put(new Uint8Array(m.vad)), err = ex.tinyasr_alloc(256);',
    '      mem()[err] = 0;',
    '      modelPtr = ex.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);',
    '      free(a); free(v);',
    '      var e = str(err); ex.tinyasr_dealloc(err, 256);',
    '      if (!modelPtr) throw new Error(e || "tinyasr_load failed");',
    '      var lc = typeof ex.tinyasr_lang_count === "function" ? ex.tinyasr_lang_count(modelPtr) : 0;',
    '      var langs = [];',
    '      for (var i = 0; i < lc; i++) { var c = str(ex.tinyasr_lang(modelPtr, i)); if (c) langs.push(c); }',
    '      activeLang = m.language || (langs.length ? langs[0] : "fa");',
    '      var ver = typeof ex.tinyasr_version === "function" ? ex.tinyasr_version() : null;',
    '      self.postMessage({ id: m.id, ok: true, version: ver, language: activeLang, languages: langs });',
    '    } else if (m.type === "transcribe") {',
    '      if (!modelPtr) throw new Error("TINYASR_NOT_INITIALIZED");',
    '      var pcm = m.pcm;',
    '      if (!pcm || !pcm.length) { self.postMessage({ id: m.id, ok: true, text: "", words: [], language: activeLang }); return; }',
    '      var l = cstr(activeLang), ferr = ex.tinyasr_alloc(512);',
    '      mem()[ferr] = 0;',
    '      var f = ex.tinyasr_file_new(modelPtr, l[0], beamWidth, ferr, 512);',
    '      var fe = str(ferr); free(l); ex.tinyasr_dealloc(ferr, 512);',
    '      if (!f) throw new Error(fe || "tinyasr_file_new failed");',
    '      var words = [];',
    '      function drain() {',
    '        for (var r; (r = ex.tinyasr_file_next(f)); ) {',
    '          var raw = str(r); if (!raw) continue;',
    '          var parsed = JSON.parse(raw);',
    '          if (Array.isArray(parsed)) for (var k = 0; k < parsed.length; k++) words.push(parsed[k]);',
    '        }',
    '      }',
    '      try {',
    '        for (var off = 0; off < pcm.length; off += CHUNK_SAMPLES) {',
    '          var ch = pcm.subarray(off, Math.min(off + CHUNK_SAMPLES, pcm.length));',
    '          withPcm(ch, function (p) { ex.tinyasr_file_push(f, p, ch.length); });',
    '          drain();',
    '        }',
    '        ex.tinyasr_file_finish(f);',
    '        drain();',
    '      } finally {',
    '        ex.tinyasr_file_free(f);',
    '      }',
    '      self.postMessage({ id: m.id, ok: true, text: joinWords(words), words: words, language: activeLang });',
    '    } else if (m.type === "dispose") {',
    '      if (modelPtr && ex) { ex.tinyasr_free(modelPtr); modelPtr = 0; }',
    '      self.postMessage({ id: m.id, ok: true });',
    '    }',
    '  } catch (err) {',
    '    self.postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });',
    '  }',
    '};',
  ].join('\n');

  function createWorkerCore(wasmBuf, asrBuf, vadBuf, language, beam) {
    return new Promise(function (resolve, reject) {
      var blobUrl = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
      var worker;
      try {
        worker = new Worker(blobUrl);
      } catch (err) {
        URL.revokeObjectURL(blobUrl);
        reject(err);
        return;
      }

      var seq = 0;
      var pending = {};
      var initialized = false;

      function failAll(reason) {
        var keys = Object.keys(pending);
        for (var i = 0; i < keys.length; i++) {
          var cb = pending[keys[i]];
          delete pending[keys[i]];
          cb.reject(reason);
        }
      }

      worker.onmessage = function (ev) {
        var msg = ev.data || {};
        var cb = pending[msg.id];
        if (!cb) return;
        delete pending[msg.id];
        if (msg.ok) cb.resolve(msg);
        else cb.reject(new Error(msg.error || 'TINYASR_WORKER_ERROR'));
      };

      worker.onerror = function (ev) {
        var err = new Error((ev && ev.message) || 'TINYASR_WORKER_CRASH');
        if (!initialized) {
          URL.revokeObjectURL(blobUrl);
          worker.terminate();
          reject(err);
        } else {
          failAll(err);
        }
      };

      function callWorker(payload, transfer) {
        return new Promise(function (res, rej) {
          var id = ++seq;
          payload.id = id;
          pending[id] = { resolve: res, reject: rej };
          worker.postMessage(payload, transfer || []);
        });
      }

      callWorker(
        { type: 'init', wasm: wasmBuf, asr: asrBuf, vad: vadBuf, language: language, beam: beam },
        [wasmBuf, asrBuf, vadBuf]
      )
        .then(function (info) {
          initialized = true;
          URL.revokeObjectURL(blobUrl);
          resolve({
            mode: 'worker',
            version: info.version,
            language: info.language,
            languages: info.languages || [],
            transcribePcm16k: function (pcm16k) {
              var copy = pcm16k instanceof Float32Array ? pcm16k.slice() : new Float32Array(pcm16k);
              return callWorker({ type: 'transcribe', pcm: copy }, [copy.buffer]).then(function (r) {
                return { text: r.text || '', words: r.words || [], language: r.language || info.language };
              });
            },
            dispose: function () {
              callWorker({ type: 'dispose' }).catch(function () {}).finally(function () {
                worker.terminate();
              });
            },
          });
        })
        .catch(function (err) {
          URL.revokeObjectURL(blobUrl);
          worker.terminate();
          reject(err);
        });
    });
  }

  async function createTinyASR(options) {
    var opts = options || {};
    var assetBase = normalizeBase(opts.assetBase);
    var modelUrl = opts.modelUrl || assetBase + 'model.bin';
    var wasmUrl = opts.wasmUrl || assetBase + 'tinyasr.wasm';
    var vadUrl = opts.vadUrl || assetBase + 'silero_vad.onnx.gz';
    var language = opts.language || 'fa';
    var beam = typeof opts.beam === 'number' ? opts.beam : 1;

    var wasmBuf = opts.wasmBuffer || (await fetchBinaryAsset(wasmUrl, 'tinyasr.wasm'));
    var rawModelBuf = opts.modelBuffer || (await fetchBinaryAsset(modelUrl, 'model.bin'));
    var rawVadBuf = opts.vadBuffer || (await fetchBinaryAsset(vadUrl, 'silero_vad.onnx.gz'));

    var asrBuf = await gunzipBuffer(rawModelBuf);
    var vadBuf = await gunzipBuffer(rawVadBuf);

    var core;
    var canUseWorker =
      opts.useWorker !== false &&
      typeof Worker !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function';

    if (canUseWorker) {
      // Keep sliced copies only if worker instantiation fails and we fall back to main thread
      var wasmCopy = wasmBuf.slice(0);
      var asrCopy = asrBuf.slice(0);
      var vadCopy = vadBuf.slice(0);
      try {
        core = await createWorkerCore(wasmBuf, asrBuf, vadBuf, language, beam);
      } catch (workerErr) {
        core = await createDirectCore(wasmCopy, asrCopy, vadCopy, language, beam);
      }
    } else {
      core = await createDirectCore(wasmBuf, asrBuf, vadBuf, language, beam);
    }

    var queue = Promise.resolve();
    function transcribe(pcm, sampleRate) {
      var pcm16k = resampleTo16k(pcm, sampleRate);
      var run = queue.then(function () {
        return core.transcribePcm16k(pcm16k);
      });
      queue = run.catch(function () {});
      return run;
    }

    return {
      transcribe: transcribe,
      recognize: transcribe,
      dispose: function () { core.dispose(); },
      destroy: function () { core.dispose(); },
      getInfo: function () {
        return {
          mode: core.mode,
          version: core.version,
          language: core.language,
          languages: core.languages,
        };
      },
    };
  }

  var api = {
    version: '1.0.0',
    create: createTinyASR,
    resampleTo16k: resampleTo16k,
    joinWords: joinWords,
    gunzipBuffer: gunzipBuffer,
  };

  if (globalScope && typeof globalScope === 'object') {
    globalScope.TinyASR = api;
    globalScope.createTinyASR = createTinyASR;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
