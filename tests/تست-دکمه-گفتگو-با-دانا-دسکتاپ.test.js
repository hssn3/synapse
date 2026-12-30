'use strict';

/**
 * تست رگرسیون ورودی دیده‌شدنی «گفتگو با دانا» در نمای دسکتاپ (عرض ۱۴۴۰px) برای سمت مدیر بهبود کیفیت
 * - در نوار بالا (.top) دکمه دیده‌شدنی #topDanaBtn با متن «گفتگو با دانا» رندر می‌شود.
 * - کلیک روی این دکمه همان کشوی موجود دستیار دانا (#ent-assistant-drawer) را بدون ارسال پیام باز می‌کند.
 * - در موبایل (≤1024px) این دکمه پنهان است و مسیر «بیشتر ← گفتگو با دانا» در app-nav.js کاملاً دست‌نخورده می‌ماند.
 * - باندل‌های public/dist/app.bundle.js و public/dist/app.bundle.css نیز شامل همین اصلاح هستند.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const ROUTER_JS_PATH = path.join(ROOT, 'public/js/core/08-router-routes.js');
const APP_NAV_JS_PATH = path.join(ROOT, 'public/js/app-nav.js');
const APP_NAV_CSS_PATH = path.join(ROOT, 'public/css/app-nav.css');
const PANEL_JS_PATH = path.join(ROOT, 'public/js/enterprise-assistant-panel.js');
const BUNDLE_JS_PATH = path.join(ROOT, 'public/dist/app.bundle.js');
const BUNDLE_CSS_PATH = path.join(ROOT, 'public/dist/app.bundle.css');

function extractMediaBlocks(cssText, queryRe) {
  const blocks = [];
  let match;
  while ((match = queryRe.exec(cssText)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    while (i < cssText.length && depth > 0) {
      if (cssText[i] === '{') depth += 1;
      else if (cssText[i] === '}') depth -= 1;
      i += 1;
    }
    blocks.push(cssText.slice(match.index, i));
  }
  return blocks.join('\n');
}

function makeFakeElement(tag) {
  const attrs = {};
  const listeners = {};
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    id: '',
    className: '',
    style: {},
    innerHTML: '',
    innerText: '',
    textContent: '',
    value: '',
    dataset: {},
    children: [],
    firstChild: null,
    classList: {
      _set: new Set(),
      add(...cls) { cls.forEach((c) => this._set.add(c)); },
      remove(...cls) { cls.forEach((c) => this._set.delete(c)); },
      toggle(c, force) {
        const next = force === undefined ? !this._set.has(c) : !!force;
        if (next) this._set.add(c);
        else this._set.delete(c);
        return next;
      },
      contains(c) { return this._set.has(c); },
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k] ?? null; },
    addEventListener(ev, fn) {
      if (!listeners[ev]) listeners[ev] = [];
      listeners[ev].push(fn);
    },
    appendChild(child) {
      this.children.push(child);
      if (!this.firstChild) this.firstChild = child;
      return child;
    },
    insertBefore(child) {
      this.children.unshift(child);
      this.firstChild = child;
      return child;
    },
    contains() { return false; },
    remove() {},
    focus() { this._focused = true; },
    querySelectorAll() { return []; },
  };
  return el;
}

describe('تست ورودی دیده‌شدنی «گفتگو با دانا» در نمای دسکتاپ (۱۴۴۰px) و حفظ رفتار موبایل', () => {
  const routerJs = fs.readFileSync(ROUTER_JS_PATH, 'utf8');
  const appNavJs = fs.readFileSync(APP_NAV_JS_PATH, 'utf8');
  const appNavCss = fs.readFileSync(APP_NAV_CSS_PATH, 'utf8');
  const panelJs = fs.readFileSync(PANEL_JS_PATH, 'utf8');

  it('رندر renderApp برای سمت مدیر بهبود کیفیت باید دکمه «گفتگو با دانا» (#topDanaBtn) را در نوار بالا بسازد', () => {
    const rootEl = { innerHTML: '' };
    const noopTrue = () => true;
    const noopFalse = () => false;
    const noop = () => {};
    const sandbox = {
      S: {
        user: {
          id: 901,
          full_name: 'کاربر تست مدیریت کیفیت',
          role_code: 'quality_control_manager',
          role_title: 'مدیر بهبود کیفیت',
          hospital_name: 'مرکز درمانی تست',
          permissions: ['view_indicator_slides', 'manage_indicators', 'manage_documents'],
          head_nurse_wards: [],
        },
        page: 'dash',
      },
      HUB_CARDS: {},
      NAV_GROUPS: [],
      HUB_OF: {},
      ROLE_FA: { quality_control_manager: 'مدیر بهبود کیفیت' },
      $: (id) => (id === 'root' ? rootEl : null),
      ic: (name) => `<svg data-ic="${name}"></svg>`,
      esc: (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;'),
      fa: (v) => String(v),
      canViewDocs: noopTrue,
      canViewLibrary: noopTrue,
      canViewCerts: noopTrue,
      canSubmitChecklists: noopTrue,
      canViewAudits: noopTrue,
      canViewWalks: noopTrue,
      fasCanView: noopFalse,
      phCanView: noopFalse,
      infectionCanView: noopFalse,
      bloodCanView: noopFalse,
      labCanView: noopFalse,
      imagingCanView: noopFalse,
      disasterCanView: noopFalse,
      occHealthCanView: noopFalse,
      nsupervisionCanView: noopFalse,
      patientFocusCanView: noopFalse,
      canSubmitErrors: noopTrue,
      canSubmitFmea: noopTrue,
      canViewSatisfactionResults: noopFalse,
      canViewFollowup: noopFalse,
      hrDevCanView: noopFalse,
      vendorsCanView: noopFalse,
      financeCanView: noopFalse,
      educationCanView: noopFalse,
      canViewBsc: noopFalse,
      canViewIndicators: noopTrue,
      canViewOrg: noopFalse,
      canViewNursing: noopFalse,
      canViewSupportDivision: noopFalse,
      canViewManagementDivision: noopFalse,
      canViewProcesses: noopFalse,
      canSeeActivities: noopFalse,
      canReview: noopFalse,
      canManageDocs: noopTrue,
      slidesCanView: noopTrue,
      getUserTitlePrefix: () => '',
      getActiveRoleLabel: () => 'مدیر بهبود کیفیت',
      featureEnabled: noopTrue,
      navGroupOpen: noopFalse,
      sideCollapseIconSvg: () => '<svg></svg>',
      getUserDashboardTitle: () => 'میزکار مدیر بهبود کیفیت',
      yearSelectHtml: () => '<select><option>۱۴۰۵</option></select>',
      canonicalRoleCode: (c) => c,
      localStorage: { getItem: () => null, setItem: noop },
      renderTree: noop,
      getInitialRoute: () => 'dash',
      handleRoute: noop,
      initHashRouting: noop,
      refreshNavBadges: noop,
      refreshShortcuts: noop,
      renderGuideWidget: noop,
      initFieldGuideObserver: noop,
      location: { hash: '#dash' },
      window: {
        innerWidth: 1440,
        history: { replaceState: noop },
        __synGlobalEscBound: true,
      },
      history: { replaceState: noop },
      document: {
        addEventListener: noop,
        querySelectorAll: () => [],
        getElementById: () => null,
      },
      console,
    };

    const ctx = vm.createContext(sandbox);
    vm.runInContext(routerJs, ctx, { filename: '08-router-routes.js' });
    vm.runInContext('renderApp()', ctx);

    assert.match(rootEl.innerHTML, /<button[^>]*id="topDanaBtn"[^>]*class="top-dana-btn"/);
    assert.ok(rootEl.innerHTML.includes('aria-label="گفتگو با دانا"'), 'ویژگی aria-label دکمه دانا یافت نشد');
    assert.ok(rootEl.innerHTML.includes('aria-controls="ent-assistant-drawer"'), 'اتصال aria-controls به کشوی دانا یافت نشد');
    assert.ok(rootEl.innerHTML.includes('<span class="top-dana-txt">گفتگو با دانا</span>'), 'متن دیده‌شدنی «گفتگو با دانا» یافت نشد');
    assert.ok(rootEl.innerHTML.includes('window.appNavOpenDana'), 'رویداد کلیک باید به appNavOpenDana متصل باشد');
  });

  it('اجرای رویداد کلیک دکمه #topDanaBtn باید کشوی موجود ent-assistant-drawer را بدون ارسال پیام باز کند', () => {
    const byId = new Map();
    const fetchCalls = [];
    const body = makeFakeElement('body');
    const registerTree = (el) => {
      if (el && el.id) byId.set(el.id, el);
      if (el && typeof el.innerHTML === 'string' && el.id === 'ent-assistant-drawer') {
        for (const subId of ['drawer-close-btn', 'drawer-reset-btn', 'drawer-send-btn', 'drawer-input', 'drawer-messages', 'drawer-chips-bar', 'drawer-persona-title', 'drawer-persona-role']) {
          if (!byId.has(subId)) byId.set(subId, makeFakeElement('div'));
        }
      }
    };
    const origAppend = body.appendChild.bind(body);
    body.appendChild = (child) => {
      registerTree(child);
      return origAppend(child);
    };

    const doc = {
      readyState: 'complete',
      body,
      documentElement: { style: { setProperty: () => {} } },
      createElement(tag) {
        const el = makeFakeElement(tag);
        return new Proxy(el, {
          set(target, prop, value) {
            target[prop] = value;
            if (prop === 'id' && value) byId.set(value, target);
            if (prop === 'innerHTML' && target.id === 'ent-assistant-drawer') registerTree(target);
            return true;
          },
        });
      },
      getElementById(id) { return byId.get(id) || null; },
      addEventListener() {},
      querySelectorAll() { return []; },
    };

    const win = {
      innerWidth: 1440,
      location: { hash: '#dash' },
      addEventListener() {},
    };
    const sandbox = {
      window: win,
      document: doc,
      S: {
        user: { id: 901, role_code: 'quality_control_manager', full_name: 'کاربر تست مدیریت کیفیت' },
        page: 'dash',
      },
      fetch: async (url) => {
        fetchCalls.push(url);
        return {
          ok: true,
          json: async () => ({ title: 'دستیار دانا', role_code: 'quality_control_manager' }),
        };
      },
      MutationObserver: class { observe() {} },
      requestAnimationFrame: (fn) => { fn(); return 1; },
      cancelAnimationFrame: () => {},
      setTimeout: () => 1,
      clearTimeout: () => {},
      console,
    };

    const ctx = vm.createContext(sandbox);
    vm.runInContext(panelJs, ctx, { filename: 'enterprise-assistant-panel.js' });
    vm.runInContext(appNavJs, ctx, { filename: 'app-nav.js' });

    const drawer = byId.get('ent-assistant-drawer');
    assert.ok(drawer, 'کشوی ent-assistant-drawer باید در DOM ایجاد شده باشد');
    assert.equal(drawer.style.display, 'none', 'کشوی دانا در ابتدا باید بسته باشد');

    const onclickMatch = routerJs.match(/id="topDanaBtn"[^>]*onclick="([^"]+)"/);
    assert.ok(onclickMatch, 'رویداد onclick دکمه #topDanaBtn باید تعریف شده باشد');
    vm.runInContext(onclickMatch[1], ctx);

    assert.equal(drawer.style.display, 'flex', 'کلیک روی «گفتگو با دانا» باید کشوی ent-assistant-drawer را باز کند');
    assert.ok(!fetchCalls.some((u) => String(u).includes('/chat')), 'باز کردن کشو نباید هیچ پیامی به اندپوینت چت دانا ارسال کند');
  });

  it('استایل‌های app-nav.css باید دکمه را فقط در دسکتاپ (>1024px) نمایش دهند و در موبایل (≤1024px) پنهان نگه دارند', () => {
    const desktopCss = extractMediaBlocks(appNavCss, /@media\s*\(\s*min-width\s*:\s*1025px\s*\)\s*\{/g);
    const mobileCss = extractMediaBlocks(appNavCss, /@media\s*\(\s*max-width\s*:\s*1024px\s*\)\s*\{/g);

    assert.match(appNavCss, /\.top-dana-btn\s*\{\s*display\s*:\s*none\s*;/);
    assert.match(desktopCss, /body\.app-shell\s+\.top\s+\.top-dana-btn\s*\{[^}]*display\s*:\s*inline-flex[^}]*white-space\s*:\s*nowrap/);
    assert.match(desktopCss, /html\[data-theme="dark"\]\s+body\.app-shell\s+\.top\s+\.top-dana-btn\s*\{/);
    assert.match(mobileCss, /body\.app-shell\s+\.top\s+\.top-dana-btn\s*\{\s*display\s*:\s*none\s*!important\s*;/);

    // مسیر موبایل «بیشتر ← گفتگو با دانا» و تب مرکزی دانا باید دست‌نخورده باشد
    assert.ok(appNavJs.includes('onclick="appNavCloseMore();appNavOpenDana()"'), 'مسیر موبایل «بیشتر ← گفتگو با دانا» نباید تغییر کند');
    assert.ok(appNavJs.includes('id="appTabDana"'), 'تب مرکزی دانا در موبایل نباید تغییر کند');
  });

  it('باندل‌های ساخته‌شده (app.bundle.js و app.bundle.css) باید شامل دکمه «گفتگو با دانا» دسکتاپ و نام «دستیار دانا» بدون «دستیار سیناپس» باشند', () => {
    const bundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    const bundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');

    assert.ok(bundleJs.includes('id="topDanaBtn"'), 'app.bundle.js باید پس از build شامل #topDanaBtn باشد');
    assert.ok(bundleJs.includes('گفتگو با دانا'), 'app.bundle.js باید شامل برچسب «گفتگو با دانا» باشد');
    assert.ok(bundleJs.includes('دستیار دانا'), 'app.bundle.js باید شامل نام «دستیار دانا» باشد');
    assert.ok(!bundleJs.includes('دستیار سیناپس'), 'app.bundle.js دیگر نباید حاوی عبارت «دستیار سیناپس» باشد');
    assert.ok(bundleCss.includes('.top-dana-btn'), 'app.bundle.css باید پس از build شامل استایل .top-dana-btn باشد');
  });

  it('سربرگ و متن خوش‌آمد کشوی دستیار باید «دستیار دانا» باشد، «دستیار سیناپس» نباشد، و خط نقش و چیپ‌ها دست‌نخورده بمانند', async () => {
    const { getPersonaForRole, DEFAULT_PERSONAS } = require('../src/modules/assistant/persona.registry');

    assert.ok(panelJs.includes('<h4 id="drawer-persona-title" class="drawer-title">دستیار دانا</h4>'), 'سربرگ پیش‌فرض کشو باید «دستیار دانا» باشد');
    assert.ok(panelJs.includes('alt="دستیار دانا"'), 'متن جایگزین آیکون دکمه شناور دستیار باید «دستیار دانا» باشد');
    assert.ok(!panelJs.includes('دستیار سیناپس'), 'فایل enterprise-assistant-panel.js دیگر نباید حاوی «دستیار سیناپس» باشد');

    for (const [key, persona] of Object.entries(DEFAULT_PERSONAS)) {
      assert.equal(persona.title, 'دستیار دانا', `عنوان پیش‌فرض پرسونای ${key} باید «دستیار دانا» باشد`);
    }

    // بررسی سه سمت مدیر بهبود کیفیت، مدیر پرستاری و ریاست بیمارستان در رجیستری و کشو
    const roleCases = [
      { role_code: 'quality_control_manager', role_title: 'مدیر بهبود کیفیت' },
      { role_code: 'nursing_manager', role_title: 'مدیر پرستاری' },
      { role_code: 'hospital_president', role_title: 'ریاست بیمارستان' },
    ];

    for (const rc of roleCases) {
      const persona = getPersonaForRole(rc.role_code);
      assert.equal(persona.title, 'دستیار دانا', `عنوان پرسونای سمت ${rc.role_title} باید «دستیار دانا» باشد`);
      assert.ok(!String(persona.title).includes('دستیار سیناپس'), `عنوان پرسونای سمت ${rc.role_title} نباید شامل «دستیار سیناپس» باشد`);

      const byId = new Map();
      const body = makeFakeElement('body');
      const registerTree = (el) => {
        if (el && el.id) byId.set(el.id, el);
        if (el && typeof el.innerHTML === 'string' && el.id === 'ent-assistant-drawer') {
          for (const subId of ['drawer-close-btn', 'drawer-reset-btn', 'drawer-send-btn', 'drawer-input', 'drawer-messages', 'drawer-chips-bar', 'drawer-persona-title', 'drawer-persona-role']) {
            if (!byId.has(subId)) byId.set(subId, makeFakeElement('div'));
          }
        }
      };
      const origAppend = body.appendChild.bind(body);
      body.appendChild = (child) => {
        registerTree(child);
        return origAppend(child);
      };

      const doc = {
        readyState: 'complete',
        body,
        createElement(tag) {
          const el = makeFakeElement(tag);
          return new Proxy(el, {
            set(target, prop, value) {
              target[prop] = value;
              if (prop === 'id' && value) byId.set(value, target);
              if (prop === 'innerHTML' && target.id === 'ent-assistant-drawer') registerTree(target);
              return true;
            },
          });
        },
        getElementById(id) { return byId.get(id) || null; },
        addEventListener() {},
        querySelectorAll() { return []; },
      };

      const win = { innerWidth: 1440, location: { hash: '#dash' }, addEventListener() {} };
      const sandbox = {
        window: win,
        document: doc,
        ROLE_FA: { [rc.role_code]: rc.role_title },
        S: { user: { id: 902, role_code: rc.role_code, role_title: rc.role_title } },
        fetch: async () => ({
          ok: true,
          json: async () => ({ title: persona.title, role_code: rc.role_code }),
        }),
        setTimeout: () => 1,
        clearTimeout: () => {},
        console,
      };

      const ctx = vm.createContext(sandbox);
      vm.runInContext(panelJs, ctx, { filename: 'enterprise-assistant-panel.js' });
      win.openEnterpriseAssistant();
      await new Promise((resolve) => setImmediate(resolve));

      const drawer = byId.get('ent-assistant-drawer');
      const titleEl = byId.get('drawer-persona-title');
      const roleEl = byId.get('drawer-persona-role');
      const messagesEl = byId.get('drawer-messages');

      assert.ok(drawer.innerHTML.includes('id="drawer-chips-bar"'), 'بخش چیپ‌های کشو باید دست‌نخورده بماند');
      assert.ok(drawer.innerHTML.includes('سنجه‌های ایمنی'), 'چیپ‌های آماده باید دست‌نخورده بمانند');
      assert.equal(titleEl.innerText, 'دستیار دانا', `سربرگ کشو برای سمت ${rc.role_title} باید «دستیار دانا» باشد`);
      assert.ok(!titleEl.innerText.includes('دستیار سیناپس'), `سربرگ کشو برای سمت ${rc.role_title} نباید «دستیار سیناپس» باشد`);
      assert.equal(roleEl.innerText, `نقش: ${rc.role_title}`, `خط نقش برای سمت ${rc.role_title} باید حفظ شود`);
      assert.ok(messagesEl.innerHTML.includes('دستیار دانا'), `متن خوش‌آمد کشو برای سمت ${rc.role_title} باید شامل «دستیار دانا» باشد`);
      assert.ok(!messagesEl.innerHTML.includes('دستیار سیناپس'), `متن خوش‌آمد کشو برای سمت ${rc.role_title} نباید شامل «دستیار سیناپس» باشد`);
    }
  });
});
