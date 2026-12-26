'use strict';
/**
 * تست عملی زنده و فقط-خواندنی روی https://hsssn.ir/synapse/ (فاز ۳ / ۸)
 * - هیچ نوشتنی در دیتابیس انجام نمی‌دهد
 * - هیچ پیامکی ارسال نمی‌کند
 * - هیچ پیش‌نمایش چاپی باز نمی‌کند
 */
const assert = require('node:assert/strict');
const { db } = require('../src/config/database-sqlite');

const BASE = (process.env.LIVE_BASE_URL || 'https://hsssn.ir/synapse').replace(/\/+$/, '');

async function roleLogin(roleCode) {
  const u = db.prepare(
    `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
     WHERE r.code = ? AND u.is_active = 1 LIMIT 1`
  ).get(roleCode);
  assert.ok(u && u.id, `کاربر فعال برای سمت ${roleCode} یافت نشد`);
  const r = await fetch(`${BASE}/api/entry/role-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: u.id }),
  });
  assert.equal(r.status, 200, `ورود بدون رمز برای ${roleCode} باید 200 باشد، شد: ${r.status}`);
  const data = await r.json();
  const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [])
    .map((c) => c.split(';')[0])
    .join('; ');
  assert.ok(cookie, `کوکی نشست برای ${roleCode} دریافت نشد`);
  return { cookie, user: data.user };
}

async function getJson(cookie, p) {
  const r = await fetch(`${BASE}${p}`, { headers: cookie ? { cookie } : {} });
  const text = await r.text();
  let data = null;
  try { data = JSON.parse(text); } catch (_) { data = text; }
  return { status: r.status, data };
}

(async () => {
  console.log(`Live read-only verification -> ${BASE}`);

  const hz = await getJson(null, '/healthz');
  assert.equal(hz.status, 200);
  assert.equal(hz.data.status, 'ok');
  console.log('PASS healthz:', JSON.stringify(hz.data));

  const idxRes = await fetch(`${BASE}/`);
  assert.equal(idxRes.status, 200);
  const idxHtml = await idxRes.text();
  assert.ok(idxHtml.includes('sw.js?v=45'), 'index.html must reference sw.js?v=45');
  assert.ok(idxHtml.includes('0ad2cf3b35') && idxHtml.includes('7dbe15e27b'), 'index.html must reference new bundle hashes');
  console.log('PASS index.html: HTTP 200, sw v45, bundle hashes verified');

  const swRes = await fetch(`${BASE}/sw.js`);
  assert.equal(swRes.status, 200);
  const swText = await swRes.text();
  assert.ok(swText.includes('hosp-v45-helium-parity'), 'sw.js must serve hosp-v45-helium-parity');
  console.log('PASS sw.js: hosp-v45-helium-parity');

  const reqPw = await getJson(null, '/api/entry/require-password');
  assert.equal(reqPw.status, 200);
  assert.equal(reqPw.data.require_password, false);
  console.log('PASS require-password: false');

  // پنل توسعه‌دهنده همچنان رمز می‌خواهد
  const superNoPw = await fetch(`${BASE}/api/auth/super-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'superadmin', password: '' }),
  });
  assert.equal(superNoPw.status, 400);
  console.log('PASS super-login empty password rejected: HTTP 400');

  // ورود بدون رمز سمت‌ها + چک مخرج موتور تصمیم
  const fin = await roleLogin('financial_manager');
  const finDec = await getJson(fin.cookie, '/api/duties/smart-decisions');
  assert.equal(finDec.status, 200);
  assert.equal(finDec.data.totalScopeCount, 89);
  assert.equal(finDec.data.applicableScopeCount, 77);
  console.log(`PASS financial_manager smart-decisions: applicable=${finDec.data.applicableScopeCount}/${finDec.data.totalScopeCount}`);

  const nut = await roleLogin('nutrition_manager');
  const nutDec = await getJson(nut.cookie, '/api/duties/smart-decisions');
  assert.equal(nutDec.status, 200);
  assert.equal(nutDec.data.totalScopeCount, 97);
  assert.equal(nutDec.data.applicableScopeCount, 80);
  console.log(`PASS nutrition_manager smart-decisions: applicable=${nutDec.data.applicableScopeCount}/${nutDec.data.totalScopeCount}`);

  const nur = await roleLogin('nursing_director');
  assert.equal(nur.user.role_code, 'nursing_director');
  console.log('PASS nursing_director passwordless login');

  // مدیر بهبود کیفیت: کارنامه وزنی 82.6٪، شمارش خطاهای 38 و 65، اسلاید شاخص‌ها و error_stats
  const qc = await roleLogin('quality_control_manager');
  const ready = await getJson(qc.cookie, '/api/accreditation/readiness-report');
  assert.equal(ready.status, 200);
  assert.equal(ready.data.overall.total, 378);
  assert.equal(ready.data.scoring.weighted_pct, 82.6);
  assert.equal(ready.data.patient_safety.total, 117);
  console.log(`PASS readiness-report: weighted_pct=${ready.data.scoring.weighted_pct}% total=${ready.data.overall.total} safety=${ready.data.patient_safety.total}`);

  const { jalaliYearRange } = require('../src/config/jalali');
  const yr1405 = jalaliYearRange(1405);
  const dbErr = db.prepare(
    `SELECT COUNT(*) AS total_all,
            SUM(CASE WHEN date(created_at) >= date(?) AND date(created_at) < date(?) THEN 1 ELSE 0 END) AS year_1405
     FROM medical_error_reports`
  ).get(yr1405.start, yr1405.end);

  const errs = await getJson(qc.cookie, '/api/users/medical-errors/list?year=1405');
  assert.equal(errs.status, 200);
  assert.equal(errs.data.reports.length, Number(dbErr.year_1405));
  assert.equal(errs.data.total_year, Number(dbErr.year_1405));
  assert.equal(errs.data.total_all, Number(dbErr.total_all));
  console.log(`PASS medical-errors parity: year_1405=${errs.data.total_year}, total_all=${errs.data.total_all}`);

  const slides = await getJson(qc.cookie, '/api/indicator-slides');
  assert.equal(slides.status, 200);
  assert.equal(slides.data.error_stats.year_count, errs.data.total_year);
  assert.equal(slides.data.error_stats.total_all, errs.data.total_all);
  console.log(`PASS indicator-slides parity: slides=${slides.data.total}, error_stats=${JSON.stringify(slides.data.error_stats)}`);

  const bundleRes = await fetch(`${BASE}/dist/app.bundle.js?v=7dbe15e27b`);
  assert.equal(bundleRes.status, 200);
  const bundleJs = await bundleRes.text();
  assert.ok(bundleJs.includes('accHubAxesWrap'), 'live app.bundle.js must contain axis cards');
  assert.ok(bundleJs.includes('خط میانگین ماهانه هدف ۱۴۰۵'), 'live app.bundle.js must contain 12-month avg fix');
  assert.ok(!bundleJs.includes('۶۸ گزارش خطای بدون آسیب'), 'live app.bundle.js must not contain hardcoded 68');
  console.log('PASS app.bundle.js live content verified');

  console.log('\nALL LIVE CHECKS PASSED');
})().catch((err) => {
  console.error('LIVE VERIFY FAILED:', err);
  process.exit(1);
});
