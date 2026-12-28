/**
 * TinyASR Persian On-Device Speech-to-Text Enhancer (Phase 1 Lightweight Launcher)
 *
 * - Observes #root via MutationObserver and attaches a Persian mic button next to
 *   every active <textarea> (excluding readonly, disabled, and [data-no-asr]).
 * - Zero eager downloads: on first click, lazily checks & loads local same-origin
 *   assets from models/tinyasr-fa/ (no external CDN, no audio ever leaves the device).
 * - If model/runtime assets are not yet installed on the host, shows a clear Persian
 *   message and leaves manual typing completely untouched.
 * - Inserts recognized text into the textarea and dispatches an `input` event so
 *   the user can review and edit before saving.
 */
(function initTinyAsrEnhancer() {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.__TINYASR_ENHANCER_LOADED__) return;
  window.__TINYASR_ENHANCER_LOADED__ = true;

  var STYLE_ID = 'tinyasr-enhancer-styles';
  var ENHANCED_ATTR = 'data-tinyasr-bound';
  var BAR_ATTR = 'data-tinyasr-bar';
  var MSG_MISSING_ASSETS =
    'مدل تبدیل گفتار به متن فارسی هنوز روی سرور نصب نشده است؛ می‌توانید متن را به‌صورت دستی تایپ کنید.';
  var MSG_NO_MIC_API =
    'مرورگر شما از ضبط صدا روی دستگاه پشتیبانی نمی‌کند یا صفحه در بستر امن (HTTPS) نیست.';
  var MSG_MIC_DENIED =
    'دسترسی به میکروفون رد شد. برای تایپ صوتی، مجوز میکروفون را در مرورگر فعال کنید.';
  var MSG_LOADING = 'در حال بررسی و بارگذاری موتور آفلاین تایپ صوتی…';
  var MSG_RECORDING = 'در حال گوش دادن (پردازش روی دستگاه)… برای توقف دوباره کلیک کنید.';
  var MSG_PROCESSING = 'در حال تبدیل گفتار به متن روی دستگاه…';

  var attachedSet = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var engineState = {
    status: 'idle', // idle | loading | ready | missing | error
    promise: null,
    instance: null,
    errorMessage: '',
  };
  var activeSession = null;

  function resolveAssetBase() {
    try {
      if (typeof window.__BASE_PATH__ === 'string' && window.__BASE_PATH__) {
        var bp = window.__BASE_PATH__.replace(/\/+$/, '');
        return bp + '/models/tinyasr-fa/';
      }
      var scripts = document.getElementsByTagName('script');
      for (var i = scripts.length - 1; i >= 0; i--) {
        var src = scripts[i].getAttribute('src') || '';
        var idx = src.indexOf('/js/tinyasr-enhancer.js');
        if (idx !== -1) {
          var prefix = src.slice(0, idx).replace(/\/+$/, '');
          return prefix + '/models/tinyasr-fa/';
        }
      }
      var path = window.location.pathname || '/';
      if (path.indexOf('/synapse') === 0) {
        return '/synapse/models/tinyasr-fa/';
      }
    } catch (e) { /* fallback below */ }
    return 'models/tinyasr-fa/';
  }

  var ASSET_BASE = resolveAssetBase();

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '.tinyasr-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px;direction:rtl;font-family:inherit;}',
      '.tinyasr-btn{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;border:1px solid rgba(15,59,102,.25);background:rgba(15,59,102,.06);color:inherit;font-family:inherit;font-size:12px;line-height:1.5;cursor:pointer;transition:background .15s ease,border-color .15s ease,color .15s ease;}',
      '.tinyasr-btn:hover{background:rgba(15,59,102,.13);border-color:rgba(15,59,102,.45);}',
      '.tinyasr-btn:focus-visible{outline:2px solid #0f3b66;outline-offset:2px;}',
      '.tinyasr-btn[data-state="recording"]{background:#dc2626;border-color:#b91c1c;color:#fff;}',
      '.tinyasr-btn[data-state="loading"]{opacity:.75;cursor:wait;}',
      '.tinyasr-btn svg{width:14px;height:14px;flex-shrink:0;fill:currentColor;}',
      '.tinyasr-status{font-size:12px;line-height:1.5;color:#475569;}',
      '.tinyasr-status[data-tone="warn"]{color:#b45309;}',
      '.tinyasr-status[data-tone="error"]{color:#b91c1c;}',
      '.tinyasr-status[data-tone="ok"]{color:#047857;}',
      '[data-theme="dark"] .tinyasr-btn{border-color:rgba(148,163,184,.35);background:rgba(148,163,184,.12);}',
      '[data-theme="dark"] .tinyasr-btn:hover{background:rgba(148,163,184,.22);}',
      '[data-theme="dark"] .tinyasr-status{color:#cbd5e1;}',
      '[data-theme="dark"] .tinyasr-status[data-tone="warn"]{color:#fbbf24;}',
      '[data-theme="dark"] .tinyasr-status[data-tone="error"]{color:#f87171;}',
      '[data-theme="dark"] .tinyasr-status[data-tone="ok"]{color:#34d399;}',
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  function isEligibleTextarea(el) {
    if (!el || el.tagName !== 'TEXTAREA') return false;
    if (el.disabled || el.readOnly) return false;
    if (el.hasAttribute('disabled') || el.hasAttribute('readonly')) return false;
    if (el.hasAttribute('data-no-asr')) return false;
    if (typeof el.closest === 'function' && el.closest('[data-no-asr]')) return false;
    return true;
  }

  function setStatus(statusEl, text, tone) {
    if (!statusEl) return;
    statusEl.textContent = text || '';
    if (tone) {
      statusEl.setAttribute('data-tone', tone);
    } else {
      statusEl.removeAttribute('data-tone');
    }
  }

  function insertTextIntoTextarea(textarea, text) {
    if (!textarea || !text) return;
    var clean = String(text).trim();
    if (!clean) return;

    var current = textarea.value || '';
    var start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : current.length;
    var end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : current.length;
    var before = current.slice(0, start);
    var after = current.slice(end);
    var needLeadSpace = before.length > 0 && !/\s$/.test(before);
    var needTrailSpace = after.length > 0 && !/^\s/.test(after);
    var nextVal = before + (needLeadSpace ? ' ' : '') + clean + (needTrailSpace ? ' ' : '') + after;

    var proto = window.HTMLTextAreaElement && window.HTMLTextAreaElement.prototype;
    var desc = proto ? Object.getOwnPropertyDescriptor(proto, 'value') : null;
    if (desc && typeof desc.set === 'function') {
      desc.set.call(textarea, nextVal);
    } else {
      textarea.value = nextVal;
    }

    var cursor = before.length + (needLeadSpace ? 1 : 0) + clean.length;
    try {
      textarea.setSelectionRange(cursor, cursor);
    } catch (e) { /* ignore if unfocused */ }

    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    textarea.dispatchEvent(new Event('change', { bubbles: true }));
    textarea.focus();
  }

  function isHtmlResponse(res) {
    var ct = (res.headers && res.headers.get('content-type')) || '';
    return ct.toLowerCase().indexOf('text/html') !== -1;
  }

  function checkSameOriginAsset(url) {
    return fetch(url, { method: 'HEAD', credentials: 'same-origin', cache: 'no-store' })
      .then(function (res) {
        return res.ok && !isHtmlResponse(res);
      })
      .catch(function () {
        return false;
      });
  }

  function loadSameOriginScript(url) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error('ASSET_LOAD_FAILED')); };
      (document.head || document.documentElement).appendChild(script);
    });
  }

  function ensureLocalEngine() {
    if (engineState.status === 'ready' && engineState.instance) {
      return Promise.resolve(engineState.instance);
    }
    if (engineState.status === 'loading' && engineState.promise) {
      return engineState.promise;
    }

    engineState.status = 'loading';
    var runtimeUrl = ASSET_BASE + 'tinyasr.js';
    var modelUrl = ASSET_BASE + 'model.bin';

    engineState.promise = Promise.all([
      checkSameOriginAsset(runtimeUrl),
      checkSameOriginAsset(modelUrl),
    ])
      .then(function (checks) {
        var hasRuntime = checks[0];
        var hasModel = checks[1];
        if (!hasRuntime || !hasModel) {
          engineState.status = 'missing';
          engineState.errorMessage = MSG_MISSING_ASSETS;
          throw new Error('TINYASR_ASSETS_MISSING');
        }
        return loadSameOriginScript(runtimeUrl);
      })
      .then(function () {
        var factory = window.TinyASR || window.createTinyASR;
        if (!factory) {
          engineState.status = 'missing';
          engineState.errorMessage = MSG_MISSING_ASSETS;
          throw new Error('TINYASR_RUNTIME_UNAVAILABLE');
        }
        if (typeof factory.create === 'function') {
          return factory.create({ modelUrl: modelUrl, assetBase: ASSET_BASE, language: 'fa' });
        }
        if (typeof factory === 'function') {
          return factory({ modelUrl: modelUrl, assetBase: ASSET_BASE, language: 'fa' });
        }
        return factory;
      })
      .then(function (instance) {
        engineState.instance = instance;
        engineState.status = 'ready';
        return instance;
      })
      .catch(function (err) {
        if (engineState.status !== 'missing') {
          engineState.status = 'error';
          engineState.errorMessage = MSG_MISSING_ASSETS;
        }
        engineState.promise = null;
        throw err;
      });

    return engineState.promise;
  }

  function mergeFloat32Chunks(chunks) {
    var total = 0;
    for (var i = 0; i < chunks.length; i++) total += chunks[i].length;
    var out = new Float32Array(total);
    var offset = 0;
    for (var j = 0; j < chunks.length; j++) {
      out.set(chunks[j], offset);
      offset += chunks[j].length;
    }
    return out;
  }

  function stopActiveSession(shouldTranscribe) {
    if (!activeSession) return Promise.resolve();
    var session = activeSession;
    activeSession = null;

    try {
      if (session.processor) session.processor.disconnect();
      if (session.source) session.source.disconnect();
      if (session.audioCtx && session.audioCtx.state !== 'closed') {
        session.audioCtx.close().catch(function () {});
      }
      if (session.stream) {
        session.stream.getTracks().forEach(function (t) { t.stop(); });
      }
    } catch (e) { /* cleanup best-effort */ }

    session.btn.setAttribute('data-state', 'idle');
    session.btn.setAttribute('aria-pressed', 'false');
    session.labelEl.textContent = 'تایپ صوتی';

    if (!shouldTranscribe) {
      setStatus(session.statusEl, '', null);
      return Promise.resolve();
    }

    var pcm = mergeFloat32Chunks(session.chunks);
    if (!pcm.length) {
      setStatus(session.statusEl, 'صدایی دریافت نشد.', 'warn');
      return Promise.resolve();
    }

    setStatus(session.statusEl, MSG_PROCESSING, null);
    var engine = session.engine;
    var recognizeFn =
      (engine && typeof engine.transcribe === 'function' && engine.transcribe.bind(engine)) ||
      (engine && typeof engine.recognize === 'function' && engine.recognize.bind(engine));

    if (!recognizeFn) {
      setStatus(session.statusEl, MSG_MISSING_ASSETS, 'warn');
      return Promise.resolve();
    }

    return Promise.resolve(recognizeFn(pcm, session.sampleRate))
      .then(function (result) {
        var text = typeof result === 'string' ? result : (result && result.text) || '';
        if (text && text.trim()) {
          insertTextIntoTextarea(session.textarea, text);
          setStatus(session.statusEl, 'متن درج شد؛ پیش از ذخیره می‌توانید ویرایش کنید.', 'ok');
        } else {
          setStatus(session.statusEl, 'گفتاری تشخیص داده نشد.', 'warn');
        }
      })
      .catch(function () {
        setStatus(session.statusEl, 'خطا در تبدیل آفلاین گفتار؛ لطفاً دوباره تلاش کنید یا دستی تایپ کنید.', 'error');
      });
  }

  function handleMicClick(textarea, btn, labelEl, statusEl) {
    if (!isEligibleTextarea(textarea)) return;

    if (activeSession && activeSession.textarea === textarea) {
      stopActiveSession(true);
      return;
    }

    if (activeSession) {
      stopActiveSession(false);
    }

    btn.setAttribute('data-state', 'loading');
    setStatus(statusEl, MSG_LOADING, null);

    ensureLocalEngine()
      .then(function (engine) {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
          btn.setAttribute('data-state', 'idle');
          setStatus(statusEl, MSG_NO_MIC_API, 'warn');
          return;
        }
        return navigator.mediaDevices
          .getUserMedia({
            audio: {
              channelCount: 1,
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          })
          .then(function (stream) {
            var AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) {
              stream.getTracks().forEach(function (t) { t.stop(); });
              btn.setAttribute('data-state', 'idle');
              setStatus(statusEl, MSG_NO_MIC_API, 'warn');
              return;
            }
            var audioCtx = new AudioCtx({ sampleRate: 16000 });
            var source = audioCtx.createMediaStreamSource(stream);
            var processor = audioCtx.createScriptProcessor(4096, 1, 1);
            var chunks = [];

            processor.onaudioprocess = function (ev) {
              var input = ev.inputBuffer.getChannelData(0);
              chunks.push(new Float32Array(input));
            };

            source.connect(processor);
            processor.connect(audioCtx.destination);

            activeSession = {
              textarea: textarea,
              btn: btn,
              labelEl: labelEl,
              statusEl: statusEl,
              engine: engine,
              stream: stream,
              audioCtx: audioCtx,
              source: source,
              processor: processor,
              chunks: chunks,
              sampleRate: audioCtx.sampleRate || 16000,
            };

            btn.setAttribute('data-state', 'recording');
            btn.setAttribute('aria-pressed', 'true');
            labelEl.textContent = 'توقف ضبط';
            setStatus(statusEl, MSG_RECORDING, 'ok');
          })
          .catch(function () {
            btn.setAttribute('data-state', 'idle');
            setStatus(statusEl, MSG_MIC_DENIED, 'error');
          });
      })
      .catch(function () {
        btn.setAttribute('data-state', 'idle');
        setStatus(statusEl, engineState.errorMessage || MSG_MISSING_ASSETS, 'warn');
      });
  }

  function createMicSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute(
      'd',
      'M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 11z'
    );
    svg.appendChild(path);
    return svg;
  }

  function attachToTextarea(textarea) {
    if (!isEligibleTextarea(textarea)) return;
    if (textarea.getAttribute(ENHANCED_ATTR) === '1') return;
    if (attachedSet && attachedSet.has(textarea)) return;
    if (!textarea.parentNode) return;

    textarea.setAttribute(ENHANCED_ATTR, '1');
    if (attachedSet) attachedSet.add(textarea);

    var bar = document.createElement('div');
    bar.className = 'tinyasr-bar';
    bar.setAttribute(BAR_ATTR, '1');

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tinyasr-btn';
    btn.setAttribute('data-state', 'idle');
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('title', 'تایپ صوتی فارسی (پردازش آفلاین روی دستگاه)');

    var labelEl = document.createElement('span');
    labelEl.textContent = 'تایپ صوتی';

    btn.appendChild(createMicSvg());
    btn.appendChild(labelEl);

    var statusEl = document.createElement('span');
    statusEl.className = 'tinyasr-status';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');

    btn.addEventListener('click', function () {
      handleMicClick(textarea, btn, labelEl, statusEl);
    });

    bar.appendChild(btn);
    bar.appendChild(statusEl);
    textarea.insertAdjacentElement('afterend', bar);
  }

  function scanRoot(root) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    var textareas = root.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      attachToTextarea(textareas[i]);
    }
  }

  function startObserving() {
    injectStyles();
    var root = document.getElementById('root');
    if (!root) return false;

    scanRoot(root);

    if (typeof MutationObserver !== 'undefined') {
      var scheduled = false;
      var observer = new MutationObserver(function () {
        if (scheduled) return;
        scheduled = true;
        Promise.resolve().then(function () {
          scheduled = false;
          scanRoot(root);
        });
      });
      observer.observe(root, { childList: true, subtree: true });
    }
    return true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving, { once: true });
  } else {
    startObserving();
  }

  window.__TINYASR_ENHANCER__ = {
    version: '1.0.0',
    assetBase: ASSET_BASE,
    getStatus: function () { return engineState.status; },
  };
})();
