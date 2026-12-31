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

describe('تست رگرسیون: پنهان‌سازی دکمه شناور حالت تیره در موبایل 390px و یکسان‌سازی نمایش امتیاز وزنی کل', () => {
  it('۱. در موبایل (<=767.98px) .syn-theme-fab پنهان است، تغییر تم در منوی کناری موجود است و دسکتاپ سالم می‌ماند', () => {
    const css = read('public/css/clinical-light.css');
    const fixIdx = css.indexOf('/* اصلاح بریدگی و هم‌پوشانی دکمه شناور «حالت تیره»');
    assert.ok(fixIdx !== -1, 'بخش دکمه حالت تیره در clinical-light.css باید موجود باشد');
    const tailCss = css.slice(fixIdx);

    assert.match(
      tailCss,
      /body\.app-shell\s+\.syn-theme-fab\s*\{[^}]*display:\s*inline-flex;[^}]*left:\s*calc\(164px\s*\+\s*env\(safe-area-inset-left/s,
      'دکمه شناور حالت تیره در دسکتاپ باید سالم و در جای امن بماند'
    );
    assert.match(
      tailCss,
      /@media\s*\(max-width:\s*767\.98px\)\s*\{[\s\S]*body\.app-shell\s+\.syn-theme-fab[\s\S]*display:\s*none\s*!important;[\s\S]*visibility:\s*hidden\s*!important;[\s\S]*pointer-events:\s*none\s*!important;/s,
      'دکمه شناور .syn-theme-fab باید در موبایل (<=767.98px) کاملاً پنهان باشد'
    );

    const routerSrc = read('public/js/core/08-router-routes.js');
    assert.match(routerSrc, /id="sideThemeToggle"/, 'گزینه تغییر تم باید داخل منوی کناری در دسترس باشد');

    const bundleCssPath = path.join(ROOT, 'public/dist/app.bundle.css');
    if (fs.existsSync(bundleCssPath)) {
      const bundleCss = fs.readFileSync(bundleCssPath, 'utf8');
      assert.match(
        bundleCss,
        /@media\s*\(max-width:\s*767\.98px\)\s*\{[^}]*\.syn-theme-fab[^}]*display:\s*none\s*!important/s,
        'باندل CSS تولیدی باید شامل پنهان‌سازی .syn-theme-fab در موبایل باشد'
      );
    }
  });

  it('۲. تابع fmtWeightedPct دقت یک رقم اعشار را همیشه حفظ می‌کند (۸۲٫۰ و ۸۲٫۶)', () => {
    const coreSrc = read('public/js/core/01-roles-permissions.js');
    const fnMatch = coreSrc.match(/function fmtWeightedPct\(n\)\{[\s\S]*?\n\}/);
    assert.ok(fnMatch, 'تابع fmtWeightedPct باید در 01-roles-permissions.js تعریف شده باشد');

    const sandbox = {
      FA: '۰۱۲۳۴۵۶۷۸۹',
      NUM_STYLE: 'fa',
      faDigits: (n) => String(n).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]),
    };
    vm.runInNewContext(fnMatch[0], sandbox);

    assert.equal(sandbox.fmtWeightedPct(82), '۸۲٫۰');
    assert.equal(sandbox.fmtWeightedPct(82.048), '۸۲٫۰');
    assert.equal(sandbox.fmtWeightedPct(82.6), '۸۲٫۶');
    assert.equal(sandbox.fmtWeightedPct(82.582), '۸۲٫۶');
    assert.equal(sandbox.fmtWeightedPct(0), '۰٫۰');
  });

  it('۳. منبع واحد امتیاز وزنی کل در هر دو دامنه عمومی (۸۲٫۶٪) و زنده در #acc و #dash همگام می‌شود و دامنه‌های سمت برچسب صریح «دامنه سمت شما» دارند', () => {
    const hosp = db.prepare('SELECT id FROM hospitals WHERE is_active = 1 LIMIT 1').get();
    assert.ok(hosp && hosp.id);
    const liveScope = gen6Scoring.getHospitalScope(hosp.id);
    const repGeneral = gen6Scoring.computeGen6Readiness(hosp.id, '1405', { scope: 'general' });
    assert.equal(repGeneral.hospital_scope, 'general');
    assert.equal(repGeneral.scoring.weighted_pct, 82.6);

    const rep = gen6Scoring.computeGen6Readiness(hosp.id, '1405');
    assert.equal(rep.hospital_scope, liveScope);
    assert.equal(
      rep.scoring.weighted_pct,
      Math.round((rep.scoring.earned_weight / rep.scoring.total_weight) * 1000) / 10
    );

    const dashSrc = read('public/js/views/dashboard/dashboard-divisions.js');
    assert.match(dashSrc, /امتیاز وزنی و رتبه \(\$\{safetyScopeTag\}\)/, 'کارت امتیاز وزنی در #dash باید برچسب دامنه داشته باشد');
    assert.match(dashSrc, /ارزش‌گذاری وزنی \$\{safetyScopePath\}/, 'پانوشت کارت امتیاز وزنی در #dash باید مسیر دامنه را شفاف بگوید');
    assert.match(dashSrc, /id="dashWeightedKpiVal"[\s\S]*\$\{displayWpctFmt\}/, 'کارت امتیاز وزنی #dash باید با دقت اعشاری یکدست نمایش یابد');
    assert.match(dashSrc, /گیج رتبه تخمینی \(\$\{safetyScopeTag\}\)/, 'گیج رتبه در #dash باید برچسب دامنه داشته باشد');

    const accSrc = read('public/js/views/dashboard/dashboard-analytics.js');
    assert.match(accSrc, /id="accHubOverallPct"[\s\S]*\$\{fmtW\(overallPct\)\}٪/, 'حلقه امتیاز وزنی #acc باید با دقت اعشاری یکدست نمایش یابد');
    assert.match(accSrc, /id="accHubOverallLabel"/, 'برچسب حلقه امتیاز وزنی #acc باید قابل همگام‌سازی با منبع واحد نسل ۶ باشد');
    assert.match(accSrc, /امتیاز وزنی \(دامنه سمت شما\)/, 'حالت fallback نقش‌محور در #acc باید برچسب صریح دامنه سمت شما داشته باشد');
    assert.match(accSrc, /وزنی محور /, 'کارت محورهای #acc باید برچسب روشن «وزنی محور» داشته باشد');

    const gen6Src = read('public/js/gen6-executive.js');
    assert.match(gen6Src, /function syncOverallWeightedDisplays\(/, 'gen6-executive.js باید نمایش‌های امتیاز وزنی کل را از یک منبع واحد همگام کند');
    assert.match(gen6Src, /getElementById\('accHubOverallPct'\)/, 'gen6-executive.js باید حلقه #acc را با weighted_pct کل همگام کند');
    assert.match(gen6Src, /getElementById\('dashWeightedKpiVal'\)/, 'gen6-executive.js باید کارت #dash را برای دامنه کامل با weighted_pct کل همگام کند');
    assert.match(gen6Src, /fmtPct1\(sc\.weighted_pct\)/, 'نمایش امتیاز وزنی کل (نسل ۶) باید از fmtPct1 استفاده کند');
  });

  it('۴. بررسی کد rbac-guard.js: پیش از ورود و نبود نشست هیچ درخواستی به /api/rbac/my-permissions ارسال نمی‌شود', () => {
    const rbacSrc = read('public/js/rbac-guard.js');
    assert.match(rbacSrc, /if\s*\(window\.S\s*&&\s*window\.S\.user\)/, 'rbac-guard.js باید فقط در صورت وجود نشست فعال همگام‌سازی خودکار انجام دهد');
  });
});
