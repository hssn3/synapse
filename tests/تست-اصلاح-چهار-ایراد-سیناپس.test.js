'use strict';

const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const DASH_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-divisions.js');
const DIR_VIEW_PATH = path.join(ROOT, 'public/js/views/collaboration/directives-view.js');
const UI_POLISH_PATH = path.join(ROOT, 'public/js/ui-polish.js');
const CSS_PATH = path.join(ROOT, 'public/css/clinical-light.css');

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toFaDigits(n) {
  return String(n ?? '').replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

/* =========================================================================
 * تست ۱: جدول سنجه‌های ایمنی تکمیل‌نشده داشبورد
 * ========================================================================= */
describe('تست ۱: جدول ایمنی داشبورد (برچسب پویا، عنوان کامل خوانا و دکمه مشاهده همه)', () => {
  function makeDashSandbox(measures, statuses) {
    const dom = {};
    const navigated = [];
    const getEl = (id) => dom[id] || (dom[id] = { id, innerHTML: '', textContent: '' });

    const sandbox = {
      window: {},
      $: getEl,
      document: {
        getElementById: (id) => dom[id] || null,
        querySelector: () => null,
        querySelectorAll: () => [],
      },
      S: {
        page: 'dash',
        user: { role_code: 'quality_manager', full_name: 'کاربر نمونه' },
        measures,
      },
      ROLE_FA: {
        quality_manager: 'مدیر بهبود کیفیت',
        head_nurse: 'سرپرستار',
        infection_control: 'کنترل عفونت',
      },
      esc: escHtml,
      fa: toFaDigits,
      fixText: (t) => String(t || ''),
      statusOf: (id) => statuses[id] || 'not_reviewed',
      go: (page) => navigated.push(page),
      ic: () => '',
      help: () => '',
      roleScope: () => '*',
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(DASH_PATH, 'utf8'), ctx, { filename: 'dashboard-divisions.js' });
    return { ctx, dom, navigated, getEl };
  }

  it('برچسب «نمایش ۱۰ از ۳۷» را پویا از داده می‌سازد، عنوان‌ها را کامل با title رندر می‌کند و دکمه مشاهده همه کار می‌کند', () => {
    const measures = [];
    const statuses = {};
    const longStatement = 'پایش مستمر و مستندسازی کامل رعایت پنج موقعیت بهداشت دست در تمامی بخش‌های بستری و ویژه همراه با بازخورد ماهانه به سرپرستاران و تیم کنترل عفونت بیمارستان';

    // ۸۰ سنجه انطباق کامل + ۳۷ سنجه ناقص = ۱۱۷ سنجه قابل ارزیابی ایمنی + ۴ سنجه غیرقابل ارزیابی
    for (let i = 1; i <= 80; i++) {
      const id = `sf-ok-${i}`;
      measures.push({ id, code: `SF-OK-${i}`, statement: `سنجه ایمنی تکمیل‌شده ${i}`, patient_safety_flag: 1, responsible_role: 'quality_manager' });
      statuses[id] = 'full_compliant';
    }
    for (let i = 1; i <= 37; i++) {
      const id = `sf-pend-${i}`;
      measures.push({
        id,
        code: `SF-P-${i}`,
        statement: i === 1 ? longStatement : `سنجه ایمنی تکمیل‌نشده شماره ${i} با متن توضیحی برای بررسی خوانایی در جدول داشبورد`,
        patient_safety_flag: 1,
        responsible_role: i % 2 === 0 ? 'head_nurse' : 'infection_control',
      });
      statuses[id] = i % 3 === 0 ? 'partial' : (i % 3 === 1 ? 'non_compliant' : 'not_reviewed');
    }
    for (let i = 1; i <= 4; i++) {
      const id = `sf-na-${i}`;
      measures.push({ id, code: `SF-NA-${i}`, statement: `سنجه غیرقابل ارزیابی ${i}`, patient_safety_flag: 1, responsible_role: 'quality_manager' });
      statuses[id] = 'not_applicable';
    }

    const { ctx, getEl, navigated } = makeDashSandbox(measures, statuses);
    const allPend = measures.filter((m) => m.patient_safety_flag && !['full_compliant', 'not_applicable'].includes(statuses[m.id]));
    assert.equal(allPend.length, 37, 'باید دقیقاً ۳۷ سنجه ایمنی ناقص از ۱۱۷ سنجه قابل ارزیابی وجود داشته باشد');

    const host = getEl('dashSafetyPendingBody');
    host.innerHTML = ctx.renderDashSafetyPendingSection(allPend, false);

    assert.ok(host.innerHTML.includes('نمایش ۱۰ از ۳۷'), 'برچسب اولیه باید «نمایش ۱۰ از ۳۷» باشد');
    assert.equal((host.innerHTML.match(/<tr>/g) || []).length, 11, 'باید ۱ ردیف سرستون + ۱۰ ردیف داده در حالت اولیه باشد');
    assert.ok(host.innerHTML.includes(longStatement), 'متن کامل عنوان باید بدون برش ۸۵ کاراکتری نمایش داده شود');
    assert.ok(host.innerHTML.includes(`title="${escHtml(longStatement)}"`), 'ویژگی title باید متن کامل سنجه را داشته باشد');
    assert.ok(host.innerHTML.includes('white-space:normal'), 'عنوان باید امکان شکست خط خوانا داشته باشد');
    assert.ok(host.innerHTML.includes('مشاهده همه (۳۷)'), 'دکمه مشاهده همه با شمار واقعی باید موجود باشد');
    assert.ok(host.innerHTML.includes("onclick=\"go('measures')\""), 'دکمه رفتن به سنجه‌ها باید موجود باشد');

    // کلیک روی دکمه مشاهده همه
    ctx.toggleDashSafetyAll();
    assert.ok(host.innerHTML.includes('نمایش ۳۷ از ۳۷'), 'پس از مشاهده همه باید برچسب «نمایش ۳۷ از ۳۷» شود');
    assert.equal((host.innerHTML.match(/<tr>/g) || []).length, 38, 'پس از مشاهده همه باید هر ۳۷ ردیف داده رندر شود');
    assert.ok(host.innerHTML.includes('نمایش ۱۰ مورد اول'), 'دکمه باید به حالت بازگشت تغییر برچسب دهد');

    // بازگشت به ۱۰ مورد اول
    ctx.toggleDashSafetyAll();
    assert.ok(host.innerHTML.includes('نمایش ۱۰ از ۳۷'), 'پس از بازگشت باید مجدداً «نمایش ۱۰ از ۳۷» شود');
    assert.equal((host.innerHTML.match(/<tr>/g) || []).length, 11);

    // اثبات پویا بودن اعداد (نه هاردکد) با ۱۵ مورد و ۴ مورد
    const html15 = ctx.renderDashSafetyPendingSection(allPend.slice(0, 15), false);
    assert.ok(html15.includes('نمایش ۱۰ از ۱۵'), 'برای ۱۵ سنجه باید «نمایش ۱۰ از ۱۵» نمایش داده شود');
    const html4 = ctx.renderDashSafetyPendingSection(allPend.slice(0, 4), false);
    assert.ok(html4.includes('نمایش ۴ از ۴'), 'برای ۴ سنجه باید «نمایش ۴ از ۴» نمایش داده شود');
    assert.equal(html4.includes('dashSafetyToggleAll'), false, 'وقتی تعداد ≤ ۱۰ است دکمه مشاهده همه نباید نمایش داده شود');

    // بررسی کارکرد مسیر رفتن به سنجه‌ها
    ctx.go('measures');
    assert.deepEqual(navigated, ['measures']);
  });
});

/* =========================================================================
 * تست ۲: عدم نمایش بنر راهنمای فرم روی فهرست بخشنامه‌ها (directives)
 * ========================================================================= */
describe('تست ۲: بنر راهنمای فرم روی فهرست بخشنامه‌ها ظاهر نمی‌شود ولی روی فرم واقعی می‌آید', () => {
  function makeNode(tag, attrs = {}, parentNode = null) {
    const classSet = new Set(String(attrs.class || '').split(/\s+/).filter(Boolean));
    const styleObj = {};
    const styleAttr = String(attrs.style || '');
    const dispMatch = styleAttr.match(/display\s*:\s*([^;]+)/i);
    if (dispMatch) styleObj.display = dispMatch[1].trim();
    const node = {
      tagName: tag.toUpperCase(),
      nodeType: 1,
      id: attrs.id || '',
      get className() { return [...classSet].join(' '); },
      set className(val) {
        classSet.clear();
        String(val || '').split(/\s+/).filter(Boolean).forEach((c) => classSet.add(c));
      },
      attrs: { ...attrs },
      style: styleObj,
      hidden: Object.prototype.hasOwnProperty.call(attrs, 'hidden'),
      disabled: Object.prototype.hasOwnProperty.call(attrs, 'disabled'),
      readOnly: Object.prototype.hasOwnProperty.call(attrs, 'readonly'),
      type: attrs.type || '',
      parentNode,
      children: [],
      classList: {
        contains: (c) => classSet.has(c),
        add: (c) => classSet.add(c),
      },
      getAttribute(k) {
        return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null;
      },
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      hasAttribute(k) {
        return Object.prototype.hasOwnProperty.call(this.attrs, k);
      },
      closest(sel) {
        let cur = this;
        while (cur) {
          if (sel === '#content' && cur.id === 'content') return cur;
          if (sel === '.modal-box' && cur.classList.contains('modal-box')) return cur;
          cur = cur.parentNode;
        }
        return null;
      },
      querySelectorAll(sel) {
        const parts = sel.split(',').map((s) => s.trim());
        const out = [];
        const walk = (n) => {
          for (const ch of n.children) {
            const matched = parts.some((p) => {
              if (p === '.fg') return ch.classList.contains('fg');
              if (p === '.docgrid') return ch.classList.contains('docgrid');
              if (p === '.form-guide') return ch.classList.contains('form-guide');
              if (p === '.pbody') return ch.classList.contains('pbody');
              if (p === '.modal-box') return ch.classList.contains('modal-box');
              if (p === '.tbl-wrap.ss-grid-wrap') return ch.classList.contains('tbl-wrap') && ch.classList.contains('ss-grid-wrap');
              if (p === 'button[onclick]') return ch.tagName === 'BUTTON' && !!ch.getAttribute('onclick');
              if (p === 'input' || p === 'select' || p === 'textarea' || p === 'button') return ch.tagName === p.toUpperCase();
              return false;
            });
            if (matched) out.push(ch);
            walk(ch);
          }
        };
        walk(this);
        return out;
      },
      querySelector(sel) {
        return this.querySelectorAll(sel)[0] || null;
      },
      get firstChild() {
        return this.children[0] || null;
      },
      insertBefore(newNode, refNode) {
        newNode.parentNode = this;
        const idx = refNode ? this.children.indexOf(refNode) : 0;
        if (idx >= 0) this.children.splice(idx, 0, newNode);
        else this.children.unshift(newNode);
        return newNode;
      },
    };
    if (parentNode) parentNode.children.push(node);
    return node;
  }

  function parseHtmlToTree(html) {
    const root = makeNode('div', { id: 'content' }, null);
    const stack = [root];
    const voidTags = new Set(['input', 'br', 'hr', 'img', 'meta', 'link']);
    const cleaned = String(html || '').replace(/<style[\s\S]*?<\/style>/gi, '');
    const tokenRe = /<(\/?)([a-zA-Z0-9]+)([^>]*)>/g;
    let m;
    while ((m = tokenRe.exec(cleaned)) !== null) {
      const closing = m[1] === '/';
      const tag = m[2].toLowerCase();
      const attrStr = m[3] || '';
      if (closing) {
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tagName === tag.toUpperCase()) {
            stack.length = i;
            break;
          }
        }
        continue;
      }
      const attrs = {};
      const attrRe = /([a-zA-Z0-9_-]+)(?:="([^"]*)")?/g;
      let am;
      while ((am = attrRe.exec(attrStr)) !== null) {
        attrs[am[1].toLowerCase()] = am[2] !== undefined ? am[2] : '';
      }
      const parent = stack[stack.length - 1];
      const node = makeNode(tag, attrs, parent);
      const selfClosing = /\/\s*$/.test(attrStr) || voidTags.has(tag);
      if (!selfClosing) stack.push(node);
    }
    return root;
  }

  function runUiPolishOnTree(contentRoot) {
    const scheduled = [];
    const doc = {
      readyState: 'complete',
      documentElement: contentRoot,
      getElementById: (id) => (id === 'content' ? contentRoot : null),
      querySelectorAll: (sel) => {
        if (sel === '.pbody, .modal-box') return contentRoot.querySelectorAll('.pbody, .modal-box');
        return [];
      },
      createElement: (tag) => makeNode(tag, {}, null),
      addEventListener: () => {},
    };
    const ctx = vm.createContext({
      window: {},
      document: doc,
      setTimeout: (fn) => { scheduled.push(fn); return scheduled.length; },
      MutationObserver: function () { this.observe = () => {}; },
    });
    vm.runInContext(fs.readFileSync(UI_POLISH_PATH, 'utf8'), ctx, { filename: 'ui-polish.js' });
    scheduled.forEach((fn) => fn());
    return contentRoot.querySelectorAll('.form-guide');
  }

  it('فهرست بخشنامه‌ها با فرم مخفی #dirForm (display:none) هیچ بنر راهنمای فرمی دریافت نمی‌کند', async () => {
    const dom = {};
    const makeEl = (id) => ({
      id,
      innerHTML: '',
      textContent: '',
      style: { display: '' },
      onclick: null,
      addEventListener: () => {},
      querySelectorAll: () => [],
    });
    const getEl = (id) => dom[id] || (dom[id] = makeEl(id));

    const sandbox = {
      window: {},
      $: getEl,
      document: {
        getElementById: (id) => dom[id] || null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        removeEventListener: () => {},
      },
      S: { user: { id: 'u1', permissions: ['manage_directives'] } },
      esc: escHtml,
      fa: toFaDigits,
      faDateISO: (d) => String(d || ''),
      ic: () => '',
      toast: () => {},
      API: {
        get: async () => ({
          received: [
            { id: 'd1', title: 'ابلاغیه پایش ماهانه بهداشت دست و کنترل عفونت بخش‌ها (داده نمونه)', category: 'announcement', priority: 'normal', sender_name: 'ریاست', created_at: '2026-12-01', is_read: 0 },
          ],
          sent: [],
          unread: 1,
          roles: [{ code: 'head_nurse', title_fa: 'سرپرستار', users: 5 }],
          forms: [],
        }),
      },
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(DIR_VIEW_PATH, 'utf8'), ctx, { filename: 'directives-view.js' });
    ctx.renderDirectives();
    await new Promise((r) => setImmediate(r));

    const renderedHtml = dom.content.innerHTML;
    assert.ok(renderedHtml.includes('id="dirForm"'), 'فرم مخفی صدور ابلاغیه باید در HTML رندرشده وجود داشته باشد');
    assert.ok(renderedHtml.includes('style="display:none"'), 'فرم صدور ابلاغیه در حالت فهرست باید display:none باشد');

    const tree = parseHtmlToTree(renderedHtml);
    const guides = runUiPolishOnTree(tree);
    assert.equal(guides.length, 0, 'فهرست بخشنامه‌ها نباید هیچ بنر راهنمای فرم (.form-guide) بگیرد');
  });

  it('فرم واقعیِ قابل‌مشاهده همچنان دقیقاً ۱ بنر راهنمای فرم دریافت می‌کند', () => {
    const visibleFormHtml = `
      <div class="panel g"><div class="pbody">
        <div class="docgrid">
          <div class="fg"><label>عنوان *</label><input id="t1" type="text"></div>
          <div class="fg"><label>شرح</label><textarea id="t2"></textarea></div>
          <div class="fg"><label>دسته</label><select id="t3"></select></div>
        </div>
        <button onclick="saveItem()">ذخیره</button>
      </div></div>`;
    const tree = parseHtmlToTree(visibleFormHtml);
    const guides = runUiPolishOnTree(tree);
    assert.equal(guides.length, 1, 'فرم واقعی قابل‌مشاهده باید دقیقاً ۱ بنر راهنمای فرم بگیرد');
  });
});

/* =========================================================================
 * تست ۳: اصلاح بریدگی و عدم هم‌پوشانی دکمه شناور «حالت تیره» با داک منو و دستیار
 * ========================================================================= */
describe('تست ۳: دکمه شناور «حالت تیره» (.syn-theme-fab) در موبایل و دسکتاپ کامل و بدون هم‌پوشانی است', () => {
  it('قواعد CSS دکمه شناور حالت تیره بریدگی ندارد و در دسکتاپ و موبایل با فاصله امن از داک منو و دستیار قرار می‌گیرد', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8');
    const synapseThemeCss = fs.readFileSync(path.join(ROOT, 'public/css/synapse-theme.css'), 'utf8');
    const appNavCss = fs.readFileSync(path.join(ROOT, 'public/css/app-nav.css'), 'utf8');
    const appCss = fs.readFileSync(path.join(ROOT, 'public/css/app.css'), 'utf8');

    const fixIdx = css.indexOf('/* اصلاح بریدگی و هم‌پوشانی دکمه شناور «حالت تیره»');
    assert.ok(fixIdx !== -1, 'بخش اصلاح دکمه شناور حالت تیره باید در clinical-light.css وجود داشته باشد');
    const tailCss = css.slice(fixIdx);

    // اطمینان از حذف کامل قوانین قدیمیِ برش‌دهنده در موبایل
    assert.equal(/\.syn-theme-fab\s*\{[^}]*font-size\s*:\s*0\b/i.test(css), false, 'نباید هیچ قاعده‌ای font-size:0 روی .syn-theme-fab اعمال کند');
    assert.equal(/\.syn-theme-fab\s*\{[^}]*width\s*:\s*32px\b/i.test(css), false, 'نباید هیچ قاعده‌ای عرض ثابت 32px روی .syn-theme-fab اعمال کند');
    assert.equal(/\.syn-theme-fab\s*\{[^}]*overflow\s*:\s*hidden\b/i.test(css), false, 'نباید overflow:hidden متن دکمه .syn-theme-fab را ببرد');

    // محاسبه واقعی محدوده داک شناور منو + دستیار در دسکتاپ (>=1025px)
    const dockLeftMatch = synapseThemeCss.match(/body\.app-shell\s+\.floatdock\.in-side\s*\{[^}]*left:\s*(\d+)px/s);
    assert.ok(dockLeftMatch, 'موقعیت left داک شناور در synapse-theme.css باید مشخص باشد');
    const dockLeft = Number(dockLeftMatch[1]); // 18px

    const dockPadMatch = appNavCss.match(/body\.app-shell\s+\.floatdock\.in-side\s*\{[^}]*padding:\s*(\d+)px\s+(\d+)px/s);
    const dockGapMatch = appNavCss.match(/body\.app-shell\s+\.floatdock\.in-side\s*\{[^}]*gap:\s*(\d+)px/s);
    const dockBtnWMatch = appCss.match(/\.dock-btn\s*\{[^}]*width:\s*(\d+)px/s);
    const bubbleWMatch = synapseThemeCss.match(/\.ent-assistant-bubble\s*\{[^}]*width:\s*(\d+)px/s);
    assert.ok(dockPadMatch && dockGapMatch && dockBtnWMatch && bubbleWMatch, 'ابعاد دکمه‌های داک شناور باید قابل استخراج باشند');

    const dockPadX = Number(dockPadMatch[2]);
    const dockGap = Number(dockGapMatch[1]);
    const dockBtnW = Number(dockBtnWMatch[1]);
    const bubbleW = Number(bubbleWMatch[1]);
    const dockRightEdge = dockLeft + (2 * dockPadX) + bubbleW + dockGap + dockBtnW + 2; // 18 + 20 + 50 + 10 + 46 + 2 = 146px

    // استخراج موقعیت دسکتاپ دکمه حالت تیره و اثبات عدم هم‌پوشانی افقی و عمودی
    const fabDesktopBlock = tailCss.match(/body\.app-shell\s+\.syn-theme-fab\s*\{([^}]*)\}/s);
    assert.ok(fabDesktopBlock, 'بلوک دسکتاپ body.app-shell .syn-theme-fab باید وجود داشته باشد');
    const fabBody = fabDesktopBlock[1];

    const fabLeftMatch = fabBody.match(/left:\s*calc\((\d+)px\s*\+\s*env\(safe-area-inset-left/);
    const fabBottomMatch = fabBody.match(/bottom:\s*calc\((\d+)px\s*\+\s*env\(safe-area-inset-bottom/);
    assert.ok(fabLeftMatch && fabBottomMatch, 'دکمه حالت تیره در دسکتاپ باید left و bottom با safe-area داشته باشد');

    const fabLeft = Number(fabLeftMatch[1]);
    const fabBottom = Number(fabBottomMatch[1]);
    assert.ok(
      fabLeft >= dockRightEdge + 12,
      `دکمه حالت تیره (left=${fabLeft}px) باید حداقل ۱۲px فاصله امن از لبه راست داک منو و دستیار (${dockRightEdge}px) داشته باشد`
    );
    assert.ok(
      fabBottom >= 18 && (fabBottom + 36) < 96,
      `دکمه حالت تیره (bottom=${fabBottom}px) باید در نوار امن پایین و زیر پاپ‌آور منو/دستیار (96px) بماند`
    );

    assert.match(fabBody, /display:\s*inline-flex;/);
    assert.match(fabBody, /width:\s*auto;/);
    assert.match(fabBody, /overflow:\s*visible;/);
    assert.match(fabBody, /white-space:\s*nowrap;/);

    // در موبایل/تبلت (<=1024px) داک مخفی است و دکمه حالت تیره بالای نوار تب پایین قرار دارد
    assert.match(appNavCss, /@media\s*\(max-width:\s*1024px\)\s*\{[\s\S]*#floatDock\s*\{[^}]*display:\s*none\s*!important;/s);
    assert.match(tailCss, /@media\s*\(max-width:\s*1024px\)\s*\{[\s\S]*body\.app-shell\s+\.syn-theme-fab\s*\{[^}]*left:\s*calc\(14px\s*\+\s*env\(safe-area-inset-left[^}]*bottom:\s*calc\(76px\s*\+\s*env\(safe-area-inset-bottom/s);
    assert.match(tailCss, /@media\s*\(max-width:\s*767\.98px\)\s*\{[\s\S]*body\.app-shell\s+\.syn-theme-fab\s*\{[^}]*display:\s*inline-flex\s*!important;[^}]*left:\s*calc\(12px\s*\+\s*env\(safe-area-inset-left[^}]*bottom:\s*calc\(76px\s*\+\s*env\(safe-area-inset-bottom[^}]*width:\s*auto\s*!important;[^}]*font-size:\s*11\.5px\s*!important;[^}]*overflow:\s*visible\s*!important;/s);

    // اطمینان از حضور اصلاح در باندل تولیدی CSS
    const bundleCssPath = path.join(ROOT, 'public/dist/app.bundle.css');
    if (fs.existsSync(bundleCssPath)) {
      const bundleCss = fs.readFileSync(bundleCssPath, 'utf8');
      assert.ok(
        bundleCss.includes('left:calc(164px + env(safe-area-inset-left,0px))') ||
        bundleCss.includes('left: calc(164px + env(safe-area-inset-left, 0px))'),
        'باندل تولیدی public/dist/app.bundle.css باید شامل فاصله امن دسکتاپ دکمه حالت تیره باشد'
      );
    }
  });
});

/* =========================================================================
 * تست ۴: جستجوی سراسری بخشنامه‌ها (با رعایت محدوده دید کاربر روی دیتابیس موقت ایزوله)
 * ========================================================================= */
describe('تست ۴: جستجوی سراسری بخشنامه‌ها را با رعایت محدوده دید کاربر برمی‌گرداند', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-test-global-search-'));
  let dbModule = null;
  let searchHandler = null;

  after(() => {
    try {
      if (dbModule && dbModule.db && typeof dbModule.db.close === 'function') {
        dbModule.db.close();
      }
    } catch (_) {}
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch (_) {}
  });

  function setupIsolatedSearch() {
    if (searchHandler) return searchHandler;
    process.env.DATA_DIR = tmpDir;
    dbModule = require('../src/config/database-sqlite');
    const { db } = dbModule;

    db.exec(`
      CREATE TABLE IF NOT EXISTS directives (
        id TEXT PRIMARY KEY,
        hospital_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT,
        kind TEXT NOT NULL DEFAULT 'announcement',
        category TEXT NOT NULL DEFAULT 'directive',
        form_title TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS directive_recipients (
        id TEXT PRIMARY KEY,
        directive_id TEXT NOT NULL,
        user_id TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS accreditation_sections (
        id TEXT PRIMARY KEY,
        code TEXT,
        title TEXT,
        statement TEXT,
        detail_text TEXT,
        level_type TEXT
      );
      CREATE TABLE IF NOT EXISTS hospital_kpis (
        id TEXT PRIMARY KEY,
        hospital_id TEXT,
        code TEXT,
        title TEXT,
        numerator_description TEXT,
        denominator_description TEXT,
        indicator_type TEXT
      );
    `);

    db.prepare(`
      INSERT INTO directives (id, hospital_id, sender_id, title, body, kind, category, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'dir-hand-hygiene-1',
      'hosp-1',
      'user-sender',
      'ابلاغیه پایش ماهانه بهداشت دست و کنترل عفونت بخش‌ها (داده نمونه)',
      'پایش ماهانه رعایت بهداشت دست در تمام بخش‌های بستری و ویژه',
      'announcement',
      'announcement',
      '2026-12-20 10:00:00'
    );

    db.prepare(`
      INSERT INTO directive_recipients (id, directive_id, user_id)
      VALUES (?, ?, ?)
    `).run('dr-1', 'dir-hand-hygiene-1', 'user-recipient');

    db.prepare(`
      INSERT INTO accreditation_sections (id, code, title, statement, detail_text, level_type)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      'm-hand-1',
      'IC-01-01',
      'بهداشت دست',
      'پایش ماهانه بهداشت دست و کنترل عفونت بخش‌ها انجام می‌شود',
      '',
      'measure'
    );

    const overridesRouter = require('../src/modules/accreditation/overrides.routes');
    const layer = overridesRouter.stack.find((l) => l.route && l.route.path === '/search' && l.route.methods.get);
    assert.ok(layer, 'مسیر GET /search باید در overrides.routes.js وجود داشته باشد');
    searchHandler = layer.route.stack[layer.route.stack.length - 1].handle;
    return searchHandler;
  }

  function runSearch(q, { userId, hospitalId = 'hosp-1', permissions = [] }) {
    const handler = setupIsolatedSearch();
    let payload = null;
    const req = {
      query: { q },
      hospitalId,
      user: { id: userId, permissions },
    };
    const res = {
      json(data) { payload = data; return this; },
      status() { return this; },
    };
    const origErr = console.error;
    console.error = () => {};
    try {
      handler(req, res);
    } finally {
      console.error = origErr;
    }
    return payload;
  }

  it('عنوان دقیق «ابلاغیه پایش ماهانه بهداشت دست و کنترل عفونت بخش‌ها» خود بخشنامه را برای گیرنده و صادرکننده برمی‌گرداند', () => {
    const exactTitle = 'ابلاغیه پایش ماهانه بهداشت دست و کنترل عفونت بخش‌ها';

    const recRes = runSearch(exactTitle, { userId: 'user-recipient', hospitalId: 'hosp-1' });
    const recDirGroup = (recRes.groups || []).find((g) => g.key === 'directive');
    assert.ok(recDirGroup, 'گیرنده بخشنامه باید گروه directive را در نتایج جستجوی سراسری ببیند');
    assert.equal(recDirGroup.page, 'directives');
    assert.equal(recDirGroup.items.length, 1);
    assert.equal(recDirGroup.items[0].id, 'dir-hand-hygiene-1');
    assert.ok(recDirGroup.items[0].title.includes(exactTitle));
    assert.equal(recDirGroup.items[0].sub, 'ابلاغیه');

    const senderRes = runSearch(exactTitle, { userId: 'user-sender', hospitalId: 'hosp-1' });
    const senderDirGroup = (senderRes.groups || []).find((g) => g.key === 'directive');
    assert.ok(senderDirGroup, 'صادرکننده بخشنامه باید خود بخشنامه را در نتایج جستجوی سراسری ببیند');
    assert.equal(senderDirGroup.items[0].id, 'dir-hand-hygiene-1');

    // تست نرمال‌سازی نیم‌فاصله/فاصله در عنوان بخشنامه
    const normRes = runSearch('بهداشت دست بخشها', { userId: 'user-recipient', hospitalId: 'hosp-1' });
    const normDirGroup = (normRes.groups || []).find((g) => g.key === 'directive');
    assert.ok(normDirGroup && normDirGroup.items.some((it) => it.id === 'dir-hand-hygiene-1'), 'جستجو بدون نیم‌فاصله نیز باید بخشنامه را پیدا کند');
  });

  it('کاربری که نه گیرنده و نه صادرکننده بخشنامه است (یا از بیمارستان دیگر است) آن بخشنامه را در جستجوی سراسری نمی‌بیند', () => {
    const exactTitle = 'ابلاغیه پایش ماهانه بهداشت دست و کنترل عفونت بخش‌ها';

    const outsiderRes = runSearch(exactTitle, { userId: 'user-outsider', hospitalId: 'hosp-1' });
    const outsiderDirGroup = (outsiderRes.groups || []).find((g) => g.key === 'directive');
    assert.equal(outsiderDirGroup, undefined, 'کاربر خارج از فهرست گیرندگان/صادرکننده نباید بخشنامه را ببیند');

    const otherHospRes = runSearch(exactTitle, { userId: 'user-recipient', hospitalId: 'hosp-2' });
    const otherHospDirGroup = (otherHospRes.groups || []).find((g) => g.key === 'directive');
    assert.equal(otherHospDirGroup, undefined, 'کاربر بیمارستان دیگر نباید بخشنامه بیمارستان اول را ببیند');
  });
});
