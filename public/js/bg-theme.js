/* ============================================================================
   bg-theme.js — سیستم پس‌زمینهٔ سبک CSS/پوستر، تم محیطی و حالت‌های نمایش (Phase 9)
   سامانهٔ جامع مدیریت و اعتباربخشی بیمارستان (سیناپس)
   ----------------------------------------------------------------------------
   - نسخه سبک‌سازی‌شده: ویدیوی ۵ مگابایتی MP4 و CDN خارجی حذف شدند.
   - تمام صحنه‌های تم تیره با پوستر محلی سبک + فیلتر رنگی GPU و ذرات CSS رندر می‌شوند.
   ============================================================================ */

(function (global) {
  "use strict";

  var ASSET_BASE = {
    poster: ["/synapse/bg/heritage-teal-poster.png"]
  };

  var SCENES = [
    { id: "ink", label: "منظرهٔ جوهر", swatch: "ink", video: false },
    { id: "night", label: "شب تیره", swatch: "night", video: false },
    { id: "mist", label: "مه آبی", swatch: "mist", video: false },
    { id: "sky", label: "آسمان آبی", swatch: "sky", video: false },
    { id: "grove", label: "سبز تیره", swatch: "grove", video: false },
    { id: "sunset", label: "غروب طلایی", swatch: "sunset", video: false },
    { id: "frost", label: "یخی", swatch: "frost", video: false },
    { id: "noir", label: "تیرهٔ کلاسیک", swatch: "noir", video: false }
  ];

  var MODES = [
    { id: "cinema", label: "سینمایی" },
    { id: "work", label: "کاری" }
  ];

  var STORE = {
    scene: "hms:bg:scene",
    mode: "hms:bg:mode",
    calm: "hms:bg:calm"
  };

  var DEFAULTS = { scene: "sky", mode: "work", calm: false };
  var MOTE_COUNT = 10;

  var doc = global.document;
  var root = doc.documentElement;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function read(key, fallback) {
    try {
      var v = global.localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try { global.localStorage.setItem(key, value); } catch (e) {}
  }

  function el(tag, className, attrs) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) node.setAttribute(k, attrs[k]);
      }
    }
    return node;
  }

  function sceneById(id) {
    for (var i = 0; i < SCENES.length; i++) {
      if (SCENES[i].id === id) return SCENES[i];
    }
    return SCENES[0];
  }

  var state = {
    scene: DEFAULTS.scene,
    mode: DEFAULTS.mode,
    calm: DEFAULTS.calm,
    booted: false
  };

  var dom = { stage: null, poster: null };
  var switchers = [];

  function buildStage() {
    if (dom.stage) return;

    var stage = el("div", "bgx-stage", { "aria-hidden": "true" });

    var poster = el("img", "bgx-poster", { alt: "", decoding: "async", loading: "lazy" });
    poster.src = ASSET_BASE.poster[0];
    poster.addEventListener("error", function () {
      poster.style.display = "none";
    });

    var scrim = el("div", "bgx-scrim");
    var haloA = el("div", "bgx-halo bgx-halo--a");
    var haloB = el("div", "bgx-halo bgx-halo--b");
    var motes = el("div", "bgx-motes");
    var grain = el("div", "bgx-grain");
    var vignette = el("div", "bgx-vignette");

    for (var i = 0; i < MOTE_COUNT; i++) {
      var m = el("span", "bgx-mote");
      var size = 3 + ((i * 7) % 6);
      m.style.insetInlineStart = ((i * 71) % 97) + "%";
      m.style.width = size + "px";
      m.style.height = size + 1 + "px";
      m.style.animationDuration = 24 + ((i * 5) % 24) + "s";
      m.style.animationDelay = "-" + ((i * 3) % 22) + "s";
      motes.appendChild(m);
    }

    stage.appendChild(poster);
    stage.appendChild(scrim);
    stage.appendChild(haloA);
    stage.appendChild(haloB);
    stage.appendChild(motes);
    stage.appendChild(grain);
    stage.appendChild(vignette);

    if (doc.body.firstChild) doc.body.insertBefore(stage, doc.body.firstChild);
    else doc.body.appendChild(stage);

    dom.stage = stage;
    dom.poster = poster;
  }

  function applyScenePoster() {
    if (!dom.stage || !dom.poster) return;
    var scene = sceneById(state.scene);
    if (scene.posterSrc && scene.posterSrc[0]) dom.poster.src = scene.posterSrc[0];
    dom.stage.removeAttribute("data-bgx-video");
    dom.stage.removeAttribute("data-bgx-ready");
  }

  function applyAll(silent) {
    root.setAttribute("data-bgx-scene", state.scene);
    root.setAttribute("data-bgx-mode", state.mode);
    root.setAttribute("data-bgx-calm", state.calm ? "on" : "off");
    applyScenePoster();
    syncSwitchers();
    if (!silent) emit();
  }

  function emit() {
    var detail = { scene: state.scene, mode: state.mode, calm: state.calm };
    var ev;
    try {
      ev = new CustomEvent("bgx:change", { detail: detail });
    } catch (e) {
      ev = doc.createEvent("CustomEvent");
      ev.initCustomEvent("bgx:change", false, false, detail);
    }
    doc.dispatchEvent(ev);
  }

  function buildSwitcher(container, options) {
    if (!container) return null;
    var opts = options || {};
    var variant = opts.variant === "mini" ? "mini" : "drawer";
    var refs = { container: container, variant: variant, sceneBtns: [] };

    while (container.firstChild) container.removeChild(container.firstChild);

    if (variant === "mini") {
      var mini = el("div", "bgx-mini", { role: "group", "aria-label": "تم محیطی" });
      SCENES.forEach(function (scene) {
        var dot = el("button", "bgx-mini__dot bgx-swatch--" + scene.swatch, {
          type: "button", title: scene.label, "aria-label": scene.label, "aria-pressed": "false"
        });
        dot.addEventListener("click", function () { setScene(scene.id); });
        refs.sceneBtns.push({ id: scene.id, node: dot });
        mini.appendChild(dot);
      });
      container.appendChild(mini);
      switchers.push(refs);
      syncSwitchers();
      return refs;
    }

    var wrap = el("div", "bgx-switcher");
    var title = el("p", "bgx-switcher__title");
    title.textContent = "تم محیطی";
    wrap.appendChild(title);

    var grid = el("div", "bgx-scenes", { role: "group", "aria-label": "انتخاب تم محیطی" });
    SCENES.forEach(function (scene) {
      var btn = el("button", "bgx-scene-btn", { type: "button", "aria-pressed": "false" });
      var sw = el("span", "bgx-swatch bgx-swatch--" + scene.swatch);
      var lbl = el("span");
      lbl.textContent = scene.label;
      btn.appendChild(sw);
      btn.appendChild(lbl);
      btn.addEventListener("click", function () { setScene(scene.id); });
      refs.sceneBtns.push({ id: scene.id, node: btn });
      grid.appendChild(btn);
    });
    wrap.appendChild(grid);

    var rows = el("div", "bgx-toggle-row");

    var workLabel = el("label", "bgx-toggle");
    var workInput = el("input", null, { type: "checkbox" });
    var workText = el("span");
    workText.textContent = "حالت کاری (پس‌زمینه کم‌رنگ)";
    var workHint = el("span", "bgx-toggle__hint");
    workHint.textContent = "تمرکز روی داده";
    workInput.addEventListener("change", function () { setMode(workInput.checked ? "work" : "cinema"); });
    workLabel.appendChild(workInput);
    workLabel.appendChild(workText);
    workLabel.appendChild(workHint);
    rows.appendChild(workLabel);
    refs.workInput = workInput;

    var calmLabel = el("label", "bgx-toggle");
    var calmInput = el("input", null, { type: "checkbox" });
    var calmText = el("span");
    calmText.textContent = "حالت آرام (بدون حرکت)";
    var calmHint = el("span", "bgx-toggle__hint");
    calmHint.textContent = "تصویر ثابت";
    calmInput.addEventListener("change", function () { setCalm(calmInput.checked); });
    calmLabel.appendChild(calmInput);
    calmLabel.appendChild(calmText);
    calmLabel.appendChild(calmHint);
    rows.appendChild(calmLabel);
    refs.calmInput = calmInput;

    wrap.appendChild(rows);
    container.appendChild(wrap);

    switchers.push(refs);
    syncSwitchers();
    return refs;
  }

  function syncSwitchers() {
    for (var i = 0; i < switchers.length; i++) {
      var s = switchers[i];
      for (var j = 0; j < s.sceneBtns.length; j++) {
        s.sceneBtns[j].node.setAttribute("aria-pressed", s.sceneBtns[j].id === state.scene ? "true" : "false");
      }
      if (s.workInput) s.workInput.checked = state.mode === "work";
      if (s.calmInput) s.calmInput.checked = !!state.calm;
    }
  }

  function setScene(id) {
    state.scene = sceneById(id).id;
    write(STORE.scene, state.scene);
    applyAll();
  }

  function setMode(id) {
    state.mode = id === "work" ? "work" : "cinema";
    write(STORE.mode, state.mode);
    applyAll();
  }

  function setCalm(on) {
    state.calm = !!on;
    write(STORE.calm, state.calm ? "1" : "0");
    applyAll();
  }

  function registerScene(scene) {
    if (!scene || !scene.id) return;
    for (var i = 0; i < SCENES.length; i++) {
      if (SCENES[i].id === scene.id) { SCENES[i] = scene; return; }
    }
    SCENES.push(scene);
  }

  function init(options) {
    if (doc.documentElement && doc.documentElement.getAttribute("data-theme") === "light") return API;
    if (state.booted) return API;
    var opts = options || {};

    state.scene = read(STORE.scene, opts.scene || DEFAULTS.scene);
    state.mode = read(STORE.mode, opts.mode || DEFAULTS.mode);
    state.calm = read(STORE.calm, DEFAULTS.calm ? "1" : "0") === "1";

    buildStage();

    var appRoot = opts.appRoot
      ? (typeof opts.appRoot === "string" ? doc.querySelector(opts.appRoot) : opts.appRoot)
      : null;
    if (appRoot) appRoot.classList.add("bgx-above");

    state.booted = true;
    applyAll(true);
    return API;
  }

  var API = {
    init: init,
    setScene: setScene,
    setMode: setMode,
    setCalm: setCalm,
    registerScene: registerScene,
    mountSwitcher: buildSwitcher,
    scenes: function () { return SCENES.slice(); },
    modes: function () { return MODES.slice(); },
    state: function () { return { scene: state.scene, mode: state.mode, calm: state.calm }; },
    esc: esc
  };

  global.BgTheme = API;
})(window);
