/* ==========================================================================
   ui-polish.js — بهبوددهندهٔ کوچک رابط (استانداردسازی ۲۰۲۶-۰۹-۲۹)
   --------------------------------------------------------------------------
   چرا: (۱) ستارهٔ «*» انتهای برچسب‌های فرم متنِ ساده و کم‌جلوه بود — به نشان
   استایل‌دار تبدیل می‌شود. (۲) «هرجا فرم هست باید روشن باشد چطور کار کند» —
   یک نوار راهنمای کوتاه بالای فرم‌های واقعی (پنل/مودال) تزریق می‌شود.
   (۳) دکمهٔ اصلی «ثبت/ذخیره» و «انصراف» فرم نشان‌دار می‌شوند تا بزرگ‌تر و
   برجسته‌تر دیده شوند (استایل در ui-polish.css).
   همه‌چیز idempotent و داخل try/catch — هیچ منطق یا داده‌ای تغییر نمی‌کند و
   راهنمای طلایی موجود (applyFieldGuides) دست‌نخورده می‌ماند.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__UIP_LOADED) return;
  window.__UIP_LOADED = true;

  var GUIDE_HTML = '<span class="fg-ico">🧭</span><span>راهنمای فرم: فیلدهای نشان‌دار با <b>*</b> الزامی‌اند. کنار فیلدهای خالی، نشانگر طلایی <b>؟</b> توضیح و دکمهٔ «✎ پر کردن نمونه» را نشان می‌دهد. پس از تکمیل، دکمهٔ <b>ثبت / ذخیره</b> پایین فرم را بزنید.</span>';

  /* ---------- ۱) ستارهٔ الزامی: span.req ---------- */
  function polishLabels(root) {
    var labels, i, L, kids, tn, t, m, sp, k;
    try { labels = root.querySelectorAll('.fg > label'); } catch (e) { return; }
    for (i = 0; i < labels.length; i++) {
      L = labels[i];
      if (L.getAttribute('data-uip') === '1') continue;
      L.setAttribute('data-uip', '1');
      // آخرین گره متنی که با «*» تمام می‌شود را پیدا و تبدیل می‌کنیم
      kids = L.childNodes; tn = null;
      for (k = kids.length - 1; k >= 0; k--) {
        if (kids[k].nodeType === 3 && /\*\s*$/.test(kids[k].data)) { tn = kids[k]; break; }
      }
      if (!tn) continue;
      m = tn.data.match(/^(.*?)\s*\*+\s*$/);
      if (!m) continue;
      tn.data = m[1];
      sp = document.createElement('span');
      sp.className = 'req';
      sp.textContent = '*';
      tn.parentNode.insertBefore(sp, tn.nextSibling);
    }
  }

  /* ---------- ۲) نوار راهنمای فرم ---------- */
  function isElHidden(el, stopAt) {
    var cur = el, depth = 0, st, cs;
    while (cur && depth < 15) {
      if (cur.hidden === true || (typeof cur.hasAttribute === 'function' && cur.hasAttribute('hidden'))) return true;
      if (cur.classList && (cur.classList.contains('hide') || cur.classList.contains('hidden'))) return true;
      if (cur.style && String(cur.style.display || '').toLowerCase() === 'none') return true;
      if (typeof cur.getAttribute === 'function') {
        st = cur.getAttribute('style') || '';
        if (/(?:^|;)\s*display\s*:\s*none\b/i.test(st) || /(?:^|;)\s*visibility\s*:\s*hidden\b/i.test(st)) return true;
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && cur.nodeType === 1) {
        try {
          cs = window.getComputedStyle(cur);
          if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return true;
        } catch (e) {}
      }
      if (cur === stopAt) break;
      cur = cur.parentNode;
      depth++;
    }
    return false;
  }
  function isInsideFilterBar(el, stopAt) {
    var cur = el, depth = 0;
    while (cur && depth < 10) {
      if (cur.classList && cur.classList.contains('docfilters')) return true;
      if (cur === stopAt) break;
      cur = cur.parentNode;
      depth++;
    }
    return false;
  }
  function countVisibleFgs(q) {
    var fgs, i, n = 0;
    try { fgs = q.querySelectorAll('.fg'); } catch (e) { return 0; }
    for (i = 0; i < fgs.length; i++) {
      if (!fgs[i] || isElHidden(fgs[i], q) || isInsideFilterBar(fgs[i], q)) continue;
      n++;
    }
    return n;
  }
  function hasVisibleMatch(q, sel) {
    var list, i, single;
    try { list = q.querySelectorAll(sel); } catch (e) { list = null; }
    if (list && list.length) {
      for (i = 0; i < list.length; i++) {
        if (list[i] && !isElHidden(list[i], q) && !isInsideFilterBar(list[i], q)) return true;
      }
      return false;
    }
    try {
      single = q.querySelector(sel);
      return !!(single && !isElHidden(single, q) && !isInsideFilterBar(single, q));
    } catch (e) { return false; }
  }
  function hasEditableField(q) {
    var controls, i, el, type;
    try { controls = q.querySelectorAll('input, select, textarea'); } catch (e) { return false; }
    for (i = 0; i < controls.length; i++) {
      el = controls[i];
      if (!el) continue;
      if (isElHidden(el, q) || isInsideFilterBar(el, q)) continue;
      if (el.disabled || (typeof el.hasAttribute === 'function' && el.hasAttribute('disabled'))) continue;
      if (el.readOnly || (typeof el.hasAttribute === 'function' && el.hasAttribute('readonly'))) continue;
      type = String((typeof el.getAttribute === 'function' ? el.getAttribute('type') : el.type) || '').toLowerCase();
      if (type === 'hidden') continue;
      return true;
    }
    return false;
  }
  function looksLikeForm(q) {
    var visibleFgCount, hasSave;
    if (isElHidden(q)) return false;
    if (q.classList && q.classList.contains('docfilters')) return false;
    visibleFgCount = countVisibleFgs(q);
    if (visibleFgCount < 2) return false;
    if (!hasEditableField(q)) return false;
    /* صفحهٔ «برنامهٔ شیفت» گرید ساعتی دارد؛ فیلدهای یادداشت/توضیحش «فرم» نیستند */
    if (q.querySelector('.tbl-wrap.ss-grid-wrap')) return false;
    hasSave = /save|submit|store/i.test(scanOnclicks(q));
    if (hasSave) return true;
    /* بدون دکمهٔ ثبت، فقط ظرف‌هایی با فیلدهای قابل‌مشاهده کافی «فرم واقعی» حساب می‌شوند؛
       کارت‌های یادداشت/تنظیماتِ دو-فیلدی یا فهرست‌هایی با فرمِ مخفی (مثل بخشنامه‌ها) نوار راهنما نمی‌گیرند. */
    if ((hasVisibleMatch(q, '.docgrid') || hasVisibleMatch(q, 'textarea')) && visibleFgCount >= 3) return true;
    return false;
  }
  function scanOnclicks(q) {
    var out = '', btns, i, oc;
    try { btns = q.querySelectorAll('button[onclick]'); } catch (e) { return ''; }
    for (i = 0; i < btns.length && i < 40; i++) {
      if (!btns[i] || isElHidden(btns[i], q)) continue;
      oc = btns[i].getAttribute('onclick') || '';
      out += oc + ' ';
    }
    return out;
  }
  function isInsideModal(q) {
    if (q.classList && q.classList.contains('modal-box')) return true;
    if (typeof q.closest === 'function' && q.closest('.modal-box')) return true;
    return false;
  }
  function findVisibleAnchor(q) {
    var sels = ['.docgrid', '.fg'], s, list, i, single;
    for (s = 0; s < sels.length; s++) {
      try { list = q.querySelectorAll(sels[s]); } catch (e) { list = null; }
      if (list && list.length) {
        for (i = 0; i < list.length; i++) {
          if (list[i] && !isElHidden(list[i], q) && !isInsideFilterBar(list[i], q)) return list[i];
        }
      }
      try {
        single = q.querySelector(sels[s]);
        if (single && !isElHidden(single, q) && !isInsideFilterBar(single, q)) return single;
      } catch (e) {}
    }
    return null;
  }
  function injectGuide(q) {
    if (q.getAttribute('data-uip-form') === '1') return;
    if (!looksLikeForm(q)) return;
    if (!isInsideModal(q)) {
      var contentRoot = (typeof q.closest === 'function' && q.closest('#content')) ||
        (typeof document !== 'undefined' && document.getElementById ? document.getElementById('content') : null);
      if (contentRoot && contentRoot.querySelector && contentRoot.querySelector('.form-guide')) {
        q.setAttribute('data-uip-form', '1');
        return;
      }
    }
    q.setAttribute('data-uip-form', '1');
    var guide = document.createElement('div');
    guide.className = 'form-guide';
    guide.setAttribute('role', 'note');
    guide.innerHTML = GUIDE_HTML;
    var anchor = null, fg = findVisibleAnchor(q);
    if (fg) {
      anchor = fg;
      while (anchor && anchor.parentNode && anchor.parentNode !== q) anchor = anchor.parentNode;
      if (anchor && anchor.parentNode !== q) anchor = null;
    }
    try {
      if (anchor) q.insertBefore(guide, anchor);
      else q.insertBefore(guide, q.firstChild);
    } catch (e) { /* در صورت شکست، بی‌صدا رد شو */ }
  }

  /* ---------- ۳) نشان‌دارکردن دکمه‌های فرم ---------- */
  function markButtons(q) {
    var btns, i, b, oc;
    try { btns = q.querySelectorAll('button'); } catch (e) { return; }
    for (i = 0; i < btns.length && i < 60; i++) {
      b = btns[i]; oc = b.getAttribute('onclick') || '';
      if (/save|submit|store/i.test(oc)) {
        if (!b.classList.contains('form-submit')) b.classList.add('form-submit');
      } else if (/back|cancel|revert/i.test(oc)) {
        if (!b.classList.contains('form-cancel')) b.classList.add('form-cancel');
      }
    }
  }

  /* ---------- اجرای همه: اسکن خوشه‌ای با debounce ---------- */
  function run() {
    var boxes, i;
    try { polishLabels(document); } catch (e) { /* noop */ }
    try { boxes = document.querySelectorAll('.pbody, .modal-box'); } catch (e) { boxes = []; }
    for (i = 0; i < boxes.length; i++) {
      try { injectGuide(boxes[i]); } catch (e) { /* noop */ }
      try { markButtons(boxes[i]); } catch (e) { /* noop */ }
    }
  }
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; run(); }, 200);
  }

  function boot() {
    run();
    setTimeout(run, 700);
    setTimeout(run, 1800);
    try {
      var mo = new MutationObserver(function () { schedule(); });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* مرورگر قدیمی: بدون ناظر هم اجرای اولیه کافی است */ }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
