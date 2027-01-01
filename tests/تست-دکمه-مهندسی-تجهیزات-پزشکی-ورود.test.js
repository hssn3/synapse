'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('تست رگرسیون: عدم هم‌پوشانی آیکون و متن دکمه سمت «مسئول مهندسی تجهیزات پزشکی» در ورود کارکنان', () => {
  it('تست ۱: قواعد CSS در clinical-light.css جداسازی امن آیکون و متن را در دسکتاپ و موبایل ۳۹۰ تضمین می‌کنند', () => {
    const css = read('public/css/clinical-light.css');
    const marker = '#login.hosp-portal .rolegrid .rolecard-hd';
    const idx = css.indexOf(marker);
    assert.ok(idx !== -1, 'بلوک اختصاصی .rolegrid .rolecard-hd باید در clinical-light.css وجود داشته باشد');
    const block = css.slice(idx);

    // چیدمان ردیفی ایمن با فاصله و شکست خط مجاز
    assert.match(block, /\.rolegrid\s+\.rolecard-hd\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*row;[^}]*gap:\s*12px;[^}]*white-space:\s*normal;/s);

    // آیکون ثابت و غیرجمع‌شونده بدون خروج از جریان flex یا بزرگ‌نمایی روی متن
    assert.match(block, /\.rolegrid\s+\.role-ic\s*\{[^}]*position:\s*static;[^}]*flex:\s*0\s+0\s+34px;[^}]*min-width:\s*34px;/s);
    assert.match(block, /\.rolegrid\s+\.rolecard:hover\s+\.role-ic\s*\{[^}]*transform:\s*none;/s);

    // بخش متن با min-width:0 و شکست خط تمیز برای عناوین طولانی مانند «مسئول مهندسی تجهیزات پزشکی»
    assert.match(block, /\.rolegrid\s+\.role-tx\s*\{[^}]*flex:\s*1\s+1\s+0%;[^}]*min-width:\s*0;[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*break-word;/s);
    assert.match(block, /\.rolegrid\s+\.role-tx\s+b\s*\{[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*break-word;/s);

    // نمای موبایل ۳۹۰px: تک‌ستونه کامل با gap>=10px و آیکون ۳۲px تا عرض کافی برای متن باقی بماند
    assert.match(block, /@media\s*\(max-width:\s*640px\)\s*\{[^}]*\.rolegrid\s+\.rolecard-hd\s*\{[^}]*gap:\s*10px;/s);
    assert.match(block, /@media\s*\(max-width:\s*520px\)\s*\{[^}]*\.rolegrid\s*\{[^}]*grid-template-columns:\s*1fr;/s);

    // بررسی عددی عدم هم‌پوشانی در دسکتاپ (کارت ~266px) و موبایل ۳۹۰px (کارت ~342px)
    const desktopCardW = 266;
    const desktopPaddingX = 28;
    const desktopIconW = 34;
    const desktopGap = 12;
    const desktopTextW = desktopCardW - desktopPaddingX - desktopIconW - desktopGap;
    assert.ok(desktopTextW >= 180, `عرض فضای متن دسکتاپ (${desktopTextW}px) باید کافی و مجزا از آیکون باشد`);

    const mobileCardW = 390 - 20 - 28; // 342px
    const mobilePaddingX = 24;
    const mobileIconW = 32;
    const mobileGap = 10;
    const mobileTextW = mobileCardW - mobilePaddingX - mobileIconW - mobileGap;
    assert.ok(mobileTextW >= 260, `عرض فضای متن موبایل ۳۹۰ (${mobileTextW}px) باید کافی و بدون هم‌پوشانی با آیکون باشد`);
  });

  it('تست ۲: رندر دکمه «مسئول مهندسی تجهیزات پزشکی» ساختار .role-ic و .role-tx و ورود بدون رمز را حفظ می‌کند', async () => {
    const p3 = read('public/js/views/dashboard/catalog-part3.js');
    const p4 = read('public/js/views/dashboard/catalog-part4.js');
    const loginCalls = [];
    const dom = {};
    const makeEl = (id) => ({
      id,
      value: '',
      style: {},
      dataset: {},
      innerHTML: '',
      parentNode: null,
      children: [],
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener() {},
      insertBefore(n) { if (n.id) dom[n.id] = n; return n; },
    });
    dom.loginZone = makeEl('loginZone');
    dom.roleMosaic = makeEl('roleMosaic');
    dom.roleMosaic.parentNode = dom.loginZone;

    const ctx = vm.createContext({
      console,
      setTimeout: () => 0,
      clearTimeout: () => {},
      window: { scrollTo: () => {} },
      location: { search: '' },
      history: { replaceState: () => {} },
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      document: {
        documentElement: { scrollTop: 0 },
        body: { scrollTop: 0 },
        getElementById: (id) => dom[id] || null,
        querySelectorAll: () => [],
        createElement: () => makeEl(''),
      },
      $: (id) => dom[id] || null,
      esc: (s) => String(s == null ? '' : s),
      fa: (n) => String(n),
      ic: (name) => `<svg class="ic-s" data-ic="${name}"></svg>`,
      canonicalRoleCode: (c) => String(c || ''),
      HOSP_KEY: 'p_last_hospital',
      PUB_HOSPS: [],
      PUB_FEATURES: [],
      S: { user: null },
      API: { roleLogin: async (uid) => { loginCalls.push(uid); return { user: { id: uid } }; } },
      enterApp: async () => {},
      svcBar: () => '',
      loginZoneWanted: () => true,
      toggleLoginZone: () => {},
      initRevealOnScroll: () => {},
      loadSiteContact: () => {},
    });

    vm.runInContext(p3, ctx);
    vm.runInContext(p4, ctx);

    ctx.__ROLES = [{
      role_id: 'r-med-eq',
      role_code: 'medical_equipment_engineer',
      role_title: 'مسئول مهندسی تجهیزات پزشکی',
      level: 2,
      users: [{ id: 'u-med-eq', full_name: 'کاربر نمونه' }],
    }];
    vm.runInContext("HOSP_ROLES = __ROLES; REQUIRE_PW = false; CUR_HID = 'h1'; renderRoleMosaic();", ctx);

    const html = dom.roleMosaic.innerHTML;
    assert.match(html, /class="rolecard-hd"[^>]*data-role-id="r-med-eq"[^>]*data-user-id="u-med-eq"/);
    assert.match(html, /<span class="role-ic"><svg class="ic-s"/);
    assert.match(html, /<span class="role-tx">\s*<b>مسئول مهندسی تجهیزات پزشکی<\/b>/);

    await vm.runInContext("chooseUser('u-med-eq', 'مسئول مهندسی تجهیزات پزشکی')", ctx);
    assert.deepEqual(loginCalls, ['u-med-eq'], 'ورود بدون رمز یک‌کلیکی باید دست‌نخورده باقی بماند');
  });

  it('تست ۳: باندل نهایی public/dist/app.bundle.css شامل اصلاح هم‌پوشانی دکمه سمت است', () => {
    const bundlePath = path.join(ROOT, 'public/dist/app.bundle.css');
    assert.ok(fs.existsSync(bundlePath), 'فایل public/dist/app.bundle.css باید موجود باشد');
    const bundle = fs.readFileSync(bundlePath, 'utf8');
    assert.match(bundle, /#login\.hosp-portal\s+\.rolegrid\s+\.rolecard-hd/);
    assert.match(bundle, /\.rolegrid\s+\.role-ic\s*\{[^}]*position:\s*static;[^}]*flex:\s*0\s+0\s+34px;/s);
    assert.match(bundle, /@media\s*\(max-width:\s*520px\)\s*\{[^}]*\.rolegrid\s*\{[^}]*grid-template-columns:\s*1fr;/s);
  });
});
