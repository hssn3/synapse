'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const { db } = require('../src/config/database-sqlite');
const gen6Scoring = require('../src/services/gen6-scoring');
const notify = require('../src/config/notify');

function hexToRgb(hex) {
  const clean = String(hex).replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relLuminance([r, g, b]) {
  const ch = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relLuminance(hexToRgb(fgHex));
  const l2 = relLuminance(hexToRgb(bgHex));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

describe('تست رگرسیون: دکمه شناور تیره ۳۹۰px، امتیاز ۸۲٫۶٪ و جلوگیری از ۴۰۱ پیش از لاگین', () => {
  it('تست ۱: دکمه شناور تیره در ۳۹۰×۸۴۴ همپوشانی ندارد و کنتراست حداقل ۴٫۵:۱ در تم روشن و تیره برقرار است', () => {
    const css = read('public/css/clinical-light.css');
    const mobBlockIdx = css.indexOf('@media (max-width: 767.98px)');
    assert.ok(mobBlockIdx !== -1, 'قواعد موبایل <=767.98px باید در clinical-light.css موجود باشد');
    const mobSection = css.slice(mobBlockIdx);

    // .syn-theme-fab در ۳۹۰px پنهان است تا همپوشانی نداشته باشد
    assert.match(
      mobSection,
      /body\.app-shell\s+\.syn-theme-fab[\s\S]*display:\s*none\s*!important;[\s\S]*visibility:\s*hidden\s*!important;[\s\S]*pointer-events:\s*none\s*!important;/
    );

    // دکمه شناور تیره .admin-gear بالای نوار تب پایین (۶۲px) قرار می‌گیرد (bottom >= 74px)
    assert.match(
      mobSection,
      /body\.app-shell\s+\.admin-gear[\s\S]*bottom:\s*calc\(74px\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\)\s*!important;/
    );

    // کنتراست WCAG AA >= 4.5:1 برای .syn-theme-fab و .admin-gear در هر دو تم روشن و تیره
    const lightFab = css.match(/html\[data-theme="light"\]\s+\.syn-theme-fab\s*\{[^}]*background:\s*(#[0-9a-fA-F]{3,6})[^}]*(?:^|[\s;])color:\s*(#[0-9a-fA-F]{3,6})/s);
    const darkFab = css.match(/html\[data-theme="dark"\]\s+\.syn-theme-fab\s*\{[^}]*background:\s*(#[0-9a-fA-F]{3,6})[^}]*(?:^|[\s;])color:\s*(#[0-9a-fA-F]{3,6})/s);
    const lightGear = css.match(/html\[data-theme="light"\]\s+\.admin-gear[\s\S]*?\{[^}]*background:\s*(#[0-9a-fA-F]{3,6})[^}]*(?:^|[\s;])color:\s*(#[0-9a-fA-F]{3,6})/s);
    const darkGear = css.match(/html\[data-theme="dark"\]\s+\.admin-gear[\s\S]*?\{[^}]*background:\s*(#[0-9a-fA-F]{3,6})[^}]*(?:^|[\s;])color:\s*(#[0-9a-fA-F]{3,6})/s);

    assert.ok(lightFab && darkFab && lightGear && darkGear, 'رنگ‌های صریح تم روشن و تیره باید برای دکمه‌های شناور تعریف شوند');
    assert.ok(contrastRatio(lightFab[2], lightFab[1]) >= 4.5, 'کنتراست .syn-theme-fab در تم روشن باید >= 4.5 باشد');
    assert.ok(contrastRatio(darkFab[2], darkFab[1]) >= 4.5, 'کنتراست .syn-theme-fab در تم تیره باید >= 4.5 باشد');
    assert.ok(contrastRatio(lightGear[2], lightGear[1]) >= 4.5, 'کنتراست .admin-gear در تم روشن باید >= 4.5 باشد');
    assert.ok(contrastRatio(darkGear[2], darkGear[1]) >= 4.5, 'کنتراست .admin-gear در تم تیره باید >= 4.5 باشد');

    // دسترسی به تغییر تم در منوی موبایل (#appSheet) پس از پنهان‌سازی FAB
    const appNavSrc = read('public/js/app-nav.js');
    assert.match(appNavSrc, /id="appSheetThemeToggle"/, 'تغییر تم باید داخل شیت موبایل (#appSheet) در دسترس باشد');
  });

  it('تست ۲: امتیاز وزنی در هر دو دامنه عمومی (۸۲٫۶٪ با ۴۶۷/۵۶۵٫۵ و ۳۷۸ سنجه) و روان‌پزشکی (۳۹۵ سنجه) دقیق است و ردیف‌های NA/غیرفعال از مخرج حذف می‌شوند', () => {
    const hosp = db.prepare('SELECT id FROM hospitals WHERE is_active = 1 LIMIT 1').get();
    assert.ok(hosp && hosp.id);

    const liveScope = gen6Scoring.getHospitalScope(hosp.id);
    assert.ok(liveScope === 'general' || liveScope === 'psychiatric', 'دامنه زنده بیمارستان باید general یا psychiatric باشد');

    // ۱) دامنه عمومی (general): حذف خودکار ۱۷ سنجه تخصصی روان‌پزشکی -> ۳۷۸ سنجه، ۴۶۷ / ۵۶۵٫۵ = ۸۲٫۶٪
    const repGeneral = gen6Scoring.computeGen6Readiness(hosp.id, '1405', { scope: 'general' });
    assert.equal(repGeneral.hospital_scope, 'general');
    assert.equal(repGeneral.overall.total_all, 395);
    assert.equal(repGeneral.overall.not_applicable, 17);
    assert.equal(repGeneral.overall.psychiatric_excluded_count, 17);
    assert.equal(repGeneral.overall.total, 378);
    assert.equal(repGeneral.scoring.earned_weight, 467);
    assert.equal(repGeneral.scoring.total_weight, 565.5);
    assert.equal(repGeneral.scoring.weighted_pct, 82.6);

    // ۲) دامنه روان‌پزشکی (psychiatric): عدم حذف اجباری ۱۷ سنجه روان‌پزشکی و حفظ دقیق مخرج و درصد وزنی
    const repPsych = gen6Scoring.computeGen6Readiness(hosp.id, '1405', { scope: 'psychiatric' });
    assert.equal(repPsych.hospital_scope, 'psychiatric');
    assert.equal(repPsych.overall.total_all, 395);
    assert.equal(repPsych.overall.total + repPsych.overall.not_applicable, 395);
    assert.ok(repPsych.overall.total >= repGeneral.overall.total, 'مخرج دامنه روان‌پزشکی نباید کمتر از دامنه عمومی باشد');
    assert.equal(
      repPsych.scoring.weighted_pct,
      Math.round((repPsych.scoring.earned_weight / repPsych.scoring.total_weight) * 1000) / 10
    );

    // ۳) فراخوانی پیش‌فرض بدون opts.scope دقیقاً از دامنه زنده دیتابیس پیروی می‌کند
    const rep = gen6Scoring.computeGen6Readiness(hosp.id, '1405');
    const expectedRep = liveScope === 'psychiatric' ? repPsych : repGeneral;
    assert.equal(rep.hospital_scope, liveScope);
    assert.equal(rep.overall.total_all, 395);
    assert.equal(rep.overall.total, expectedRep.overall.total);
    assert.equal(rep.overall.not_applicable, expectedRep.overall.not_applicable);
    assert.equal(rep.scoring.earned_weight, expectedRep.scoring.earned_weight);
    assert.equal(rep.scoring.total_weight, expectedRep.scoring.total_weight);
    assert.equal(rep.scoring.weighted_pct, expectedRep.scoring.weighted_pct);

    // بررسی حذف ردیف‌های غیرفعال/NA در computeFromData، dashboard-hubs.js و dashboard.routes.js
    const src = read('src/services/gen6-scoring.js');
    assert.match(src, /scope === 'general' && isPsych/, 'سنجه‌های تخصصی روان‌پزشکی باید در دامنه عمومی به NA نگاشت شوند');
    assert.match(src, /st === 'inactive' \|\| st === 'disabled'/, 'ردیف‌های غیرفعال باید از مخرج کنار گذاشته شوند');

    const hubsSrc = read('public/js/views/dashboard/dashboard-hubs.js');
    assert.match(hubsSrc, /s==='not_applicable' \|\| s==='inactive' \|\| s==='disabled'/, 'تابع calc در dashboard-hubs.js باید ردیف‌های NA/inactive/disabled را از مخرج حذف کند');

    const calcMatch = hubsSrc.match(/function calc\(list\)\{[\s\S]*?\n\}/);
    assert.ok(calcMatch, 'تابع calc باید در dashboard-hubs.js موجود باشد');
    const calcBox = {
      S: {
        statusMap: { m1: 'full_compliant', m2: 'partial', m3: 'not_applicable', m4: 'inactive', m5: 'disabled' },
        levelW: { 1: 1 },
      },
      statusOf: (id) => calcBox.S.statusMap[id] || 'not_reviewed',
    };
    vm.runInNewContext(calcMatch[0], calcBox);
    const calcRes = calcBox.calc([
      { id: 'm1', weight_multiplier: 2, measure_level: 1 },
      { id: 'm2', weight_multiplier: 1, measure_level: 1 },
      { id: 'm3', weight_multiplier: 2, measure_level: 1 },
      { id: 'm4', weight_multiplier: 2, measure_level: 1 },
      { id: 'm5', weight_multiplier: 2, measure_level: 1 },
    ]);
    assert.equal(calcRes.total, 2, 'مخرج calc باید ردیف‌های NA/inactive/disabled را حذف کند');
    assert.equal(calcRes.na, 3, 'هر سه ردیف NA/inactive/disabled باید در شمارش غیرقابل ارزیابی بیایند');
    assert.equal(calcRes.wpct, 83.3, 'درصد وزنی calc باید فقط از مخرج سنجه‌های فعال محاسبه شود');

    const dashRouteSrc = read('src/modules/core/dashboard.routes.js');
    assert.match(dashRouteSrc, /r\.status === 'not_applicable' \|\| r\.status === 'inactive' \|\| r\.status === 'disabled'/, 'مسیر /dashboard باید ردیف‌های NA/inactive/disabled را از مخرج حذف کند');
  });

  it('تست ۳: فراخوانی my-permissions پیش از لاگین یا در نشست سوپرادمین هرگز درخواست ۴۰۱ نمی‌فرستد و قفل ورود بدون رمز و SMS حفظ است', async () => {
    const guardSrc = read('public/js/rbac-guard.js');
    const calls = [];
    const sandbox = {
      document: {
        readyState: 'complete',
        addEventListener: () => {},
        querySelectorAll: () => [],
      },
      fetch: async (url, opts) => {
        calls.push({ url, opts });
        return {
          ok: true,
          status: 200,
          json: async () => ({ user_id: 'test-u-1', role_code: 'staff_nurse', permissions: ['view_own_dashboard'] }),
        };
      },
      console: { warn: () => {}, error: () => {}, log: () => {} },
      Set,
      Date,
      String,
    };
    sandbox.window = sandbox;
    vm.runInNewContext(guardSrc, sandbox);

    // ۱) پیش از ورود (S تعریف‌نشده)
    assert.equal(calls.length, 0);
    await sandbox.RbacGuard.sync(true);
    assert.equal(calls.length, 0, 'فراخوان مستقیم RbacGuard.sync() بدون S.user نباید fetch بزند');

    // ۲) نشست سوپرادمین بدون S.user
    sandbox.S = { superAdmin: { id: 'sa-test' }, user: null };
    await sandbox.RbacGuard.sync(true);
    assert.equal(calls.length, 0, 'در حالت سوپرادمین بدون S.user نباید درخواست /api/rbac/my-permissions ارسال شود');

    const cat4Src = read('public/js/views/dashboard/catalog-part4.js');
    assert.doesNotMatch(cat4Src, /renderSuperPanel\(\);\s*if\s*\(window\.RbacGuard\)\s*RbacGuard\.sync\(\)/);

    // ۳) پس از ورود واقعی کاربر بیمارستانی
    sandbox.S = { user: { id: 'test-u-1' } };
    await sandbox.RbacGuard.sync();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/rbac/my-permissions');

    // ۴) ورود نقش‌های بیمارستانی بدون رمز (require_password=0) و قفل SMS برقرار است
    const pwSetting = db.prepare("SELECT value FROM platform_settings WHERE key = 'require_password'").get();
    assert.equal(pwSetting && pwSetting.value, '0');

    const prevSafe = process.env.SMS_SAFE_MODE;
    try {
      process.env.SMS_SAFE_MODE = 'true';
      assert.equal(notify.smsConfigured(), false);
      const smsRes = await notify.sendSms('09120000000', 'پیام تست');
      assert.equal(smsRes.delivered, false);
      assert.equal(smsRes.reason, 'sms_safe_mode');
    } finally {
      if (prevSafe === undefined) delete process.env.SMS_SAFE_MODE;
      else process.env.SMS_SAFE_MODE = prevSafe;
    }
  });
});
