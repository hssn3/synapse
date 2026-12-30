'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const KARTABL_PATH = path.join(ROOT, 'public/js/views/collaboration/reports-kartabl.js');
const HUBS_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-hubs.js');
const UI_POLISH_PATH = path.join(ROOT, 'public/js/ui-polish.js');

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeProfileSandbox(userOverrides = {}, apiOverrides = {}) {
  const dom = {};
  const makeEl = (id) => {
    const classes = new Set();
    return {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      style: { display: '' },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
    };
  };
  const getEl = (id) => dom[id] || (dom[id] = makeEl(id));
  const toasts = [];
  const sandbox = {
    window: {},
    $: getEl,
    document: {
      getElementById: (id) => dom[id] || null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    S: {
      page: 'profile',
      user: Object.assign({
        id: 'role-qm-sample',
        full_name: 'کاربر نمونه مدیر بهبود کیفیت',
        username: 'qm_sample',
        role_code: 'quality_manager',
        role_title: 'مدیر بهبود کیفیت',
        hospital_name: 'مرکز نمونه',
        profile_fields_enabled: true,
        avatar_file: null,
      }, userOverrides),
    },
    ROLE_FA: { quality_manager: 'مدیر بهبود کیفیت' },
    esc: escHtml,
    fa: (n) => String(n),
    faDateTime: (s) => String(s || ''),
    getActiveRoleLabel: (u) => u.role_title || 'مدیر بهبود کیفیت',
    getUserTitlePrefix: () => '',
    getUserDashboardTitle: () => 'داشبورد',
    toast: (msg, isErr) => toasts.push({ msg: String(msg), isErr: !!isErr }),
    API: Object.assign({
      uploadAvatar: async () => ({ avatar_file: 'avatar-test-ok.webp' }),
      updateMyProfile: async (d) => ({ profile: d }),
      changePassword: async () => ({ ok: true }),
    }, apiOverrides),
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(KARTABL_PATH, 'utf8'), ctx, { filename: 'reports-kartabl.js' });
  return { ctx, dom, toasts, getEl };
}

function parsePanelsToMiniDom(profileHtml) {
  const panelChunks = profileHtml.split('<div class="pbody">').slice(1);
  const guidesInContent = [];
  const contentRoot = {
    id: 'content',
    querySelector: (sel) => (sel === '.form-guide' ? (guidesInContent[0] || null) : null),
  };

  const pbodies = panelChunks.map((chunk) => {
    const bodyHtml = chunk.split('<div class="panel g"')[0];
    const attrs = {};
    const children = [];
    const fgMatches = bodyHtml.match(/class="fg"/g) || [];
    const hasDocgrid = bodyHtml.includes('class="docgrid"');
    const hasTextarea = /<textarea\b/i.test(bodyHtml);

    const controls = [];
    const tagRe = /<(input|select|textarea)\b([^>]*)>/gi;
    let m;
    while ((m = tagRe.exec(bodyHtml)) !== null) {
      const attrStr = m[2] || '';
      const isDisabled = /\bdisabled\b/i.test(attrStr);
      const isReadOnly = /\breadonly\b/i.test(attrStr);
      const typeMatch = attrStr.match(/\btype="([^"]+)"/i);
      const typeVal = typeMatch ? typeMatch[1] : '';
      controls.push({
        disabled: isDisabled,
        readOnly: isReadOnly,
        type: typeVal,
        hasAttribute: (name) => (name === 'disabled' ? isDisabled : name === 'readonly' ? isReadOnly : false),
        getAttribute: (name) => (name === 'type' ? typeVal : null),
      });
    }

    const buttons = [];
    const btnRe = /<button\b([^>]*)>/gi;
    while ((m = btnRe.exec(bodyHtml)) !== null) {
      const attrStr = m[1] || '';
      const ocMatch = attrStr.match(/\bonclick="([^"]+)"/i);
      const oc = ocMatch ? ocMatch[1] : '';
      const cls = new Set();
      buttons.push({
        getAttribute: (name) => (name === 'onclick' ? oc : null),
        classList: {
          contains: (c) => cls.has(c),
          add: (c) => cls.add(c),
        },
      });
    }

    const pbody = {
      classList: { contains: () => false },
      getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      closest: (sel) => (sel === '#content' ? contentRoot : null),
      querySelectorAll: (sel) => {
        if (sel === '.fg') return fgMatches.map(() => ({}));
        if (sel === 'input, select, textarea') return controls;
        if (sel === 'button[onclick]') return buttons.filter((b) => b.getAttribute('onclick'));
        if (sel === 'button') return buttons;
        return [];
      },
      querySelector: (sel) => {
        if (sel === '.docgrid') return hasDocgrid ? { parentNode: pbody } : null;
        if (sel === 'textarea') return hasTextarea ? { parentNode: pbody } : null;
        if (sel === '.fg') return fgMatches.length ? { parentNode: pbody } : null;
        if (sel === '.tbl-wrap.ss-grid-wrap') return null;
        if (sel === '.form-guide') return children.find((c) => c.className === 'form-guide') || null;
        return null;
      },
      firstChild: null,
      insertBefore: (node) => {
        children.unshift(node);
        if (node.className === 'form-guide') guidesInContent.push(node);
        return node;
      },
      _guides: () => children.filter((c) => c.className === 'form-guide'),
    };
    return pbody;
  });

  return { contentRoot, pbodies, guidesInContent };
}

function runUiPolishOnProfile(profileHtml) {
  const { contentRoot, pbodies, guidesInContent } = parsePanelsToMiniDom(profileHtml);
  const scheduled = [];
  const win = {};
  const doc = {
    readyState: 'complete',
    documentElement: {},
    getElementById: (id) => (id === 'content' ? contentRoot : null),
    querySelectorAll: (sel) => {
      if (sel === '.pbody, .modal-box') return pbodies;
      if (sel === '.fg > label') return [];
      return [];
    },
    createElement: (tag) => ({
      tagName: String(tag).toUpperCase(),
      className: '',
      innerHTML: '',
      textContent: '',
      attrs: {},
      setAttribute(k, v) { this.attrs[k] = String(v); },
    }),
    addEventListener: () => {},
  };

  const ctx = vm.createContext({
    window: win,
    document: doc,
    setTimeout: (fn) => { scheduled.push(fn); return scheduled.length; },
    MutationObserver: function () { this.observe = () => {}; },
  });
  vm.runInContext(fs.readFileSync(UI_POLISH_PATH, 'utf8'), ctx, { filename: 'ui-polish.js' });
  // اجرای مجدد زمان‌بندی‌شده برای اثبات idempotent بودن و عدم تکرار بنر
  scheduled.forEach((fn) => fn());
  return { pbodies, guidesInContent };
}

describe('تست رگرسیون صفحه تنظیمات کاربر (بنر راهنما، خرده‌مسیر و ورودی فایل فارسی)', () => {
  it('تست ۱: بنر راهنمای فرم در صفحه تنظیمات کاربر فقط یک‌بار و روی فرم واقعی تزریق می‌شود', () => {
    const { ctx, dom } = makeProfileSandbox({ profile_fields_enabled: true });
    ctx.renderProfile();
    const { pbodies, guidesInContent } = runUiPolishOnProfile(dom.content.innerHTML);

    assert.equal(pbodies.length, 3, 'صفحه تنظیمات کاربر با فیلدهای پروفایل فعال باید ۳ پنل داشته باشد');
    assert.equal(pbodies[0]._guides().length, 0, 'پنل فقط‌خواندنی مشخصات کاربر نباید بنر راهنمای فرم بگیرد');
    assert.equal(pbodies[1]._guides().length, 1, 'اولین فرم قابل ویرایش (اطلاعات شخصی پروفایل) باید یک بنر راهنما بگیرد');
    assert.equal(pbodies[2]._guides().length, 0, 'پنل تغییر رمز نباید بنر راهنمای تکراری بگیرد');
    assert.equal(guidesInContent.length, 1, 'مجموع بنرهای راهنمای فرم در کل صفحه باید دقیقاً ۱ باشد');

    const disabledFields = makeProfileSandbox({ profile_fields_enabled: false });
    disabledFields.ctx.renderProfile();
    const resNoExtra = runUiPolishOnProfile(disabledFields.dom.content.innerHTML);
    assert.equal(resNoExtra.pbodies.length, 2, 'بدون فیلدهای اختیاری باید ۲ پنل رندر شود');
    assert.equal(resNoExtra.pbodies[0]._guides().length, 0, 'پنل فقط‌خواندنی همچنان نباید بنر راهنما بگیرد');
    assert.equal(resNoExtra.pbodies[1]._guides().length, 1, 'پنل تغییر رمز به عنوان تنها فرم فعال باید یک بنر راهنما بگیرد');
    assert.equal(resNoExtra.guidesInContent.length, 1, 'در این حالت هم مجموع بنر راهنما باید دقیقاً ۱ باشد');
  });

  it('تست ۲: خرده‌مسیر تنظیمات کاربر «تنظیمات کاربر» را نشان می‌دهد و «کارتابل» نمایش نمی‌دهد', () => {
    const navcrumb = { innerHTML: '', querySelector: () => null };
    const ctx = vm.createContext({
      window: {},
      $: (id) => (id === 'navcrumb' ? navcrumb : null),
      esc: escHtml,
      fa: (n) => String(n),
      ic: () => '',
      S: { page: 'profile', user: { role_code: 'quality_manager' } },
      ROLE_FA: {},
    });
    vm.runInContext(fs.readFileSync(HUBS_PATH, 'utf8'), ctx, { filename: 'dashboard-hubs.js' });

    const html = ctx.pageCrumbs('profile');
    ctx.renderPageCrumbs('profile');

    assert.ok(html.includes('داشبورد'), 'خرده‌مسیر باید ریشه داشبورد را داشته باشد');
    assert.ok(html.includes('تنظیمات کاربر'), 'خرده‌مسیر باید عنوان دقیق «تنظیمات کاربر» را نشان دهد');
    assert.equal(html.includes('کارتابل'), false, 'خرده‌مسیر تنظیمات کاربر نباید شامل «کارتابل» باشد');
    assert.equal(navcrumb.innerHTML, html, 'renderPageCrumbs باید همان خروجی را در #navcrumb قرار دهد');
    assert.notEqual(vm.runInContext('HUB_OF.profile', ctx), 'duties', 'صفحه profile نباید زیر هاب کارتابل (duties) نگاشت شده باشد');
  });

  it('تست ۳: ورودی فایل انگلیسی پنهان است، متن فارسی جایگزین نمایش داده می‌شود و آپلود عکس پروفایل سالم می‌ماند', async () => {
    let uploadCalls = 0;
    const { ctx, dom, getEl, toasts } = makeProfileSandbox(
      { profile_fields_enabled: true },
      {
        uploadAvatar: async () => {
          uploadCalls += 1;
          return { avatar_file: 'avatar-qm-saved.webp' };
        },
      }
    );

    ctx.renderProfile();
    const html = dom.content.innerHTML;
    const inputTagMatch = html.match(/<input\b[^>]*id="pf_avatar"[^>]*>/);

    assert.ok(inputTagMatch, 'فیلد آپلود عکس پروفایل (#pf_avatar) باید در صفحه وجود داشته باشد');
    assert.ok(/\bhidden\b/.test(inputTagMatch[0]), 'ورودی بومی فایل باید ویژگی hidden داشته باشد');
    assert.ok(/style="[^"]*display\s*:\s*none/i.test(inputTagMatch[0]), 'ورودی بومی فایل باید display:none صریح داشته باشد تا در هیچ تمی متن No file chosen دیده نشود');
    assert.equal(/No file chosen|Choose File/i.test(html), false, 'متن انگلیسی پیش‌فرض مرورگر نباید در HTML رندرشده وجود داشته باشد');
    assert.ok(html.includes('انتخاب فایل'), 'دکمه فارسی «انتخاب فایل» باید نمایش داده شود');
    assert.ok(html.includes('فایلی انتخاب نشده است'), 'متن فارسی جایگزین «فایلی انتخاب نشده است» باید نمایش داده شود');

    const nameEl = getEl('pf_avatar_name');
    const saveBtn = getEl('pf_avatar_save');
    const cancelBtn = getEl('pf_avatar_cancel');
    getEl('pf_avatar');

    ctx.onAvatarFileSelected({ name: 'profile.png', type: 'image/png', size: 48 * 1024 });
    assert.equal(uploadCalls, 0, 'انتخاب فایل نباید پیش از تأیید کاربر آپلود خودکار انجام دهد');
    assert.ok(nameEl.innerHTML.includes('آماده ذخیره:'));
    assert.equal(saveBtn.style.display, '');
    assert.equal(cancelBtn.style.display, '');

    await ctx.submitAvatarUpload();
    assert.equal(uploadCalls, 1, 'تأیید ذخیره باید آپلود عکس پروفایل را بدون خطا انجام دهد');
    assert.equal(ctx.S.user.avatar_file, 'avatar-qm-saved.webp');
    assert.equal(toasts[toasts.length - 1].isErr, false);
  });
});
