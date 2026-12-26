'use strict';
/**
 * تست رگرسیون فاز ۵: یکپارچگی مخرج‌های موتور تصمیم، کارت‌های محور، درصدهای سطح،
 * سه ایراد Helium (گرد کردن 82.6%، شمارش خطاهای 38/65/68، میانگین نمودار 393.4)،
 * تاریخ‌های شمسی، قوانین ورود بدون رمز و قفل SMS.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { db } = require('../src/config/database-sqlite');
const { getSmartDecisions } = require('../src/services/decision-engine');
const gen6Scoring = require('../src/services/gen6-scoring');
const loginPolicy = require('../src/services/login-policy');
const notify = require('../src/config/notify');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

describe('تست یکپارچگی محاسبات، Helium و قوانین سامانه', () => {
  const hosp = db.prepare('SELECT id FROM hospitals WHERE is_active = 1 LIMIT 1').get();
  assert.ok(hosp && hosp.id, 'بیمارستان فعال باید در دیتابیس موجود باشد');

  it('۱. مخرج سنجه‌های قابل ارزیابی در موتور تصمیم (مالی ۷۷ و تغذیه ۸۰)', () => {
    const fin = getSmartDecisions('financial_manager', hosp.id, 'test-fin');
    const nut = getSmartDecisions('nutrition_manager', hosp.id, 'test-nut');
    assert.equal(fin.totalScopeCount, 89);
    assert.equal(fin.applicableScopeCount, 77);
    assert.equal(nut.totalScopeCount, 97);
    assert.equal(nut.applicableScopeCount, 80);
  });

  it('۲. یکسان‌سازی گرد کردن امتیاز وزنی (دقت ۱ رقم اعشار — 82.6٪)', () => {
    const rep = gen6Scoring.computeGen6Readiness(hosp.id, '1405');
    assert.equal(rep.overall.total, 378);
    assert.equal(rep.scoring.weighted_pct, 82.6);
    const hubsSrc = read('public/js/views/dashboard/dashboard-hubs.js');
    assert.match(hubsSrc, /Math\.round\(\(wE\/wT\)\*1000\)\/10/);
  });

  it('۳. حذف عدد ثابت ۶۸ در کارت ایمنی اسلایدها و اتصال به داده زنده', () => {
    const slidesView = read('public/js/views/quality/indicator-slides-view.js');
    assert.doesNotMatch(slidesView, /۶۸ گزارش خطای بدون آسیب/);
    assert.match(slidesView, /ISLIDE_STATE\.errorStats/);
    const slidesRoute = read('src/modules/quality/indicator-slides.routes.js');
    assert.match(slidesRoute, /error_stats:\s*errorStats/);
  });

  it('۴. محاسبه میانگین نمودار شاخص فقط روی ۱۲ ماه پیوسته (۳۹۳.۴ به‌جای ۵۹۰.۱)', () => {
    const slide2 = db.prepare('SELECT data_json FROM hospital_indicator_slides WHERE hospital_id = ? AND slide_number = 2').get(hosp.id);
    assert.ok(slide2, 'اسلاید ۲ باید موجود باشد');
    const rows = JSON.parse(slide2.data_json);
    const isSummary = (lbl) => /سه ماهه|شش ماهه|کل|سالانه|جمع/.test(String(lbl || ''));
    const monthly1405 = rows.filter(r => !isSummary(r[0])).map(r => parseFloat(r[2])).filter(v => !isNaN(v) && v > 0);
    assert.equal(monthly1405.length, 12);
    const avg = Math.round((monthly1405.reduce((a, b) => a + b, 0) / monthly1405.length) * 10) / 10;
    assert.equal(avg, 393.4);

    const slidesView = read('public/js/views/quality/indicator-slides-view.js');
    assert.match(slidesView, /خط میانگین ماهانه هدف ۱۴۰۵/);
  });

  it('۵. وجود کارت‌های محور زیر سه بخش اصلی و برچسب روشن درصد وزنی سطوح', () => {
    const analytics = read('public/js/views/dashboard/dashboard-analytics.js');
    assert.match(analytics, /id="accHubAxesWrap"/);
    assert.match(analytics, /hub-axes-grid/);
    const gen6 = read('public/js/gen6-executive.js');
    assert.match(gen6, /انطباق کامل:/);
    assert.match(gen6, /gen6-pct-lbl/);
  });

  it('۶. یکدست‌سازی تاریخ‌های شمسی در نماهای کلیدی', () => {
    assert.match(read('public/js/gen6-executive.js'), /fmtDateFa\(m\.last_activity\)/);
    assert.match(read('public/js/gen6-executive.js'), /fmtDateFa\(d\.review_date\)/);
    assert.match(read('public/js/views/accreditation/evidence-corrective.js'), /faDateISO\(a\.due_date\)/);
    assert.match(read('public/js/views/users/form-filler.js'), /faDateTime\(s\.submitted_at\)/);
    assert.match(read('public/js/views/dashboard/catalog-part4.js'), /faDateTime\(e\.created_at\)/);
  });

  it('۷. قوانین ثابت: ورود بدون رمز نقش‌ها و قفل SMS در حالت ایمن', async () => {
    assert.equal(loginPolicy.effectivePasswordRequired('1'), false);
    assert.equal(loginPolicy.effectivePasswordRequired('0'), false);
    const prev = process.env.SMS_SAFE_MODE;
    process.env.SMS_SAFE_MODE = 'true';
    try {
      const res = await notify.sendSms('09120000000', 'پیام تست');
      assert.equal(res.delivered, false);
      assert.equal(res.reason, 'sms_safe_mode');
    } finally {
      if (prev === undefined) delete process.env.SMS_SAFE_MODE;
      else process.env.SMS_SAFE_MODE = prev;
    }
  });
});
