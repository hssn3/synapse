'use strict';

/**
 * تست رگرسیون یکدست‌سازی نام «دستیار دانا» در کشوی دستیار سیناپس
 * - بررسی می‌کند سربرگ کشوی دستیار (#drawer-persona-title) در کد منبع و زمان اجرا «دستیار دانا» است.
 * - بررسی می‌کند عبارت قدیمی «دستیار سیناپس» در فایل‌های منبع مرتبط (از جمله enterprise-assistant-panel.js،
 *   04-floating-assistant.js و در صورت وجود public/app.js) و تمامی باندل‌های ساخته‌شده وجود ندارد.
 * - بررسی می‌کند رجیستری پرسونا و تابع نرمال‌سازی عنوان همیشه «دستیار دانا» برمی‌گردانند.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.resolve(__dirname, '..');
const PANEL_JS_PATH = path.join(ROOT, 'public/js/enterprise-assistant-panel.js');
const FLOATING_JS_PATH = path.join(ROOT, 'public/js/core/04-floating-assistant.js');
const LEGACY_APP_JS_PATH = path.join(ROOT, 'public/app.js');
const BUNDLE_JS_PATH = path.join(ROOT, 'public/dist/app.bundle.js');
const MODULES_BUNDLE_JS_PATH = path.join(ROOT, 'public/dist/modules.bundle.js');
const BUNDLE_CSS_PATH = path.join(ROOT, 'public/dist/app.bundle.css');
const MANIFEST_PATH = path.join(ROOT, 'public/dist/manifest.json');

const EXPECTED_TITLE = 'دستیار دانا';
const FORBIDDEN_TITLE = 'دستیار سیناپس';

function makeFakeElement(tag) {
  const attrs = {};
  const listeners = {};
  return {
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
}

describe('تست نام «دستیار دانا» در سربرگ کشوی دستیار و حذف «دستیار سیناپس» از فایل‌ها و باندل‌ها', () => {
  it('فایل منبع کشوی دستیار باید سربرگ «دستیار دانا» داشته باشد و فاقد «دستیار سیناپس» باشد', () => {
    const panelJs = fs.readFileSync(PANEL_JS_PATH, 'utf8');

    assert.ok(
      panelJs.includes('<h4 id="drawer-persona-title" class="drawer-title">دستیار دانا</h4>'),
      'سربرگ کشوی دستیار در enterprise-assistant-panel.js باید دقیقاً «دستیار دانا» باشد'
    );
    assert.ok(
      panelJs.includes('alt="دستیار دانا"'),
      'متن جایگزین آیکون دکمه دستیار باید «دستیار دانا» باشد'
    );
    assert.ok(
      !panelJs.includes(FORBIDDEN_TITLE),
      'عبارت «دستیار سیناپس» نباید در public/js/enterprise-assistant-panel.js وجود داشته باشد'
    );

    if (fs.existsSync(FLOATING_JS_PATH)) {
      const floatingJs = fs.readFileSync(FLOATING_JS_PATH, 'utf8');
      assert.ok(
        !floatingJs.includes(FORBIDDEN_TITLE),
        'عبارت «دستیار سیناپس» نباید در public/js/core/04-floating-assistant.js وجود داشته باشد'
      );
    }

    if (fs.existsSync(LEGACY_APP_JS_PATH)) {
      const legacyAppJs = fs.readFileSync(LEGACY_APP_JS_PATH, 'utf8');
      assert.ok(
        !legacyAppJs.includes(FORBIDDEN_TITLE),
        'عبارت «دستیار سیناپس» نباید در public/app.js وجود داشته باشد'
      );
    }
  });

  it('باندل‌های ساخته‌شده (app.bundle.js، modules.bundle.js و app.bundle.css) باید شامل «دستیار دانا» و فاقد «دستیار سیناپس» باشند', () => {
    assert.ok(fs.existsSync(MANIFEST_PATH), 'فایل public/dist/manifest.json باید موجود باشد');
    assert.ok(fs.existsSync(BUNDLE_JS_PATH), 'فایل public/dist/app.bundle.js باید موجود باشد');
    assert.ok(fs.existsSync(MODULES_BUNDLE_JS_PATH), 'فایل public/dist/modules.bundle.js باید موجود باشد');
    assert.ok(fs.existsSync(BUNDLE_CSS_PATH), 'فایل public/dist/app.bundle.css باید موجود باشد');

    const appBundleJs = fs.readFileSync(BUNDLE_JS_PATH, 'utf8');
    const modulesBundleJs = fs.readFileSync(MODULES_BUNDLE_JS_PATH, 'utf8');
    const appBundleCss = fs.readFileSync(BUNDLE_CSS_PATH, 'utf8');

    assert.ok(
      appBundleJs.includes('<h4 id="drawer-persona-title" class="drawer-title">دستیار دانا</h4>'),
      'باندل public/dist/app.bundle.js باید شامل سربرگ «دستیار دانا» باشد'
    );
    assert.ok(
      !appBundleJs.includes(FORBIDDEN_TITLE),
      'باندل public/dist/app.bundle.js نباید حاوی عبارت «دستیار سیناپس» باشد'
    );
    assert.ok(
      !modulesBundleJs.includes(FORBIDDEN_TITLE),
      'باندل public/dist/modules.bundle.js نباید حاوی عبارت «دستیار سیناپس» باشد'
    );
    assert.ok(
      !appBundleCss.includes(FORBIDDEN_TITLE),
      'باندل public/dist/app.bundle.css نباید حاوی عبارت «دستیار سیناپس» باشد'
    );
  });

  it('در اجرای واقعی کشو، سربرگ و خوش‌آمد حتی در برابر عنوان قدیمی یا خالی به «دستیار دانا» یکدست می‌شوند', async () => {
    const panelJs = fs.readFileSync(PANEL_JS_PATH, 'utf8');

    for (const incomingTitle of [EXPECTED_TITLE, FORBIDDEN_TITLE, '']) {
      const byId = new Map();
      const body = makeFakeElement('body');

      const registerTree = (el) => {
        if (el && el.id) byId.set(el.id, el);
        if (el && typeof el.innerHTML === 'string' && el.id === 'ent-assistant-drawer') {
          for (const subId of [
            'drawer-close-btn',
            'drawer-reset-btn',
            'drawer-send-btn',
            'drawer-input',
            'drawer-messages',
            'drawer-chips-bar',
            'drawer-persona-title',
            'drawer-persona-role',
          ]) {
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
        ROLE_FA: { quality_control_manager: 'مدیر بهبود کیفیت' },
        S: { user: { id: 905, role_code: 'quality_control_manager', role_title: 'مدیر بهبود کیفیت' } },
        fetch: async () => ({
          ok: true,
          json: async () => ({ title: incomingTitle, role_code: 'quality_control_manager' }),
        }),
        setTimeout: () => 1,
        clearTimeout: () => {},
        console,
      };

      const ctx = vm.createContext(sandbox);
      vm.runInContext(panelJs, ctx, { filename: 'enterprise-assistant-panel.js' });

      const drawer = byId.get('ent-assistant-drawer');
      assert.ok(drawer, 'کشوی دستیار باید در DOM ایجاد شود');
      assert.ok(
        drawer.innerHTML.includes('<h4 id="drawer-persona-title" class="drawer-title">دستیار دانا</h4>'),
        'ساختار اولیه کشو باید سربرگ «دستیار دانا» داشته باشد'
      );

      win.openEnterpriseAssistant();
      await new Promise((resolve) => setImmediate(resolve));

      const titleEl = byId.get('drawer-persona-title');
      const messagesEl = byId.get('drawer-messages');
      assert.equal(titleEl.innerText, EXPECTED_TITLE, 'عنوان نهایی کشو باید «دستیار دانا» باشد');
      assert.ok(!titleEl.innerText.includes(FORBIDDEN_TITLE), 'عنوان کشو نباید «دستیار سیناپس» باشد');
      assert.ok(messagesEl.innerHTML.includes(EXPECTED_TITLE), 'پیام خوش‌آمد باید حاوی «دستیار دانا» باشد');
      assert.ok(!messagesEl.innerHTML.includes(FORBIDDEN_TITLE), 'پیام خوش‌آمد نباید حاوی «دستیار سیناپس» باشد');
    }
  });

  it('رجیستری پرسونای دستیار باید عنوان پیش‌فرض و خروجی نرمال‌سازی را «دستیار دانا» برگرداند', () => {
    const {
      DEFAULT_ASSISTANT_TITLE,
      DEFAULT_PERSONAS,
      normalizeAssistantTitle,
    } = require('../src/modules/assistant/persona.registry');

    assert.equal(DEFAULT_ASSISTANT_TITLE, EXPECTED_TITLE);
    assert.equal(normalizeAssistantTitle(FORBIDDEN_TITLE), EXPECTED_TITLE);
    assert.equal(normalizeAssistantTitle(''), EXPECTED_TITLE);
    assert.equal(normalizeAssistantTitle(EXPECTED_TITLE), EXPECTED_TITLE);

    for (const [roleKey, persona] of Object.entries(DEFAULT_PERSONAS)) {
      assert.equal(persona.title, EXPECTED_TITLE, `عنوان پیش‌فرض نقش ${roleKey} باید «دستیار دانا» باشد`);
      assert.ok(!String(persona.title).includes(FORBIDDEN_TITLE), `عنوان نقش ${roleKey} نباید شامل «دستیار سیناپس» باشد`);
    }
  });
});
