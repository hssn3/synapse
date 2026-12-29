'use strict';

/**
 * تست رگرسیون خودکار یکدستی نام و ورود ۳۰ سمت سیناپس
 * کاملاً فقط‌خواندنی: بدون هرگونه نوشتن/حذف در پایگاه داده زنده، بدون ثبت فرم و بدون SMS/OTP.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Database = require('better-sqlite3');

const ROOT = path.resolve(__dirname, '..');
const DB_PATH = path.join(ROOT, 'database', 'hospital.db');

const roleRegistry = require('../src/config/role-registry');
const loginPolicy = require('../src/services/login-policy');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function loadFrontendRoleMap() {
  const src = readText('public/js/core/01-roles-permissions.js');
  const cut = src.indexOf('const PERM_GROUPS');
  assert.ok(cut > 0, 'PERM_GROUPS marker not found in 01-roles-permissions.js');
  const snippet = `${src.slice(0, cut)}\nthis.__OUT__ = { ROLE_FA, ROLE_ALIAS_TO_CANONICAL, canonicalRoleCode };`;
  const sandbox = {};
  vm.runInNewContext(snippet, sandbox, { filename: '01-roles-permissions.js' });
  return sandbox.__OUT__;
}

function extractObjectMapAround(src, anchorKey) {
  const idx = src.indexOf(anchorKey);
  if (idx < 0) return null;
  const openIdx = src.lastIndexOf('{', idx);
  if (openIdx < 0) return null;
  let depth = 0;
  let closeIdx = -1;
  for (let i = openIdx; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        closeIdx = i;
        break;
      }
    }
  }
  if (closeIdx < 0) return null;
  const block = src.slice(openIdx, closeIdx + 1);
  const map = {};
  const rx = /['"]?([a-z][a-z0-9_]*)['"]?\s*:\s*(['"])((?:\\.|(?!\2).)*)\2/g;
  let m;
  while ((m = rx.exec(block)) !== null) {
    map[m[1]] = m[3];
  }
  return map;
}

function extractDecisionEngineTitles(src, roleCodes) {
  const found = {};
  for (const code of roleCodes) {
    const rx = new RegExp(`\\b${code}\\s*:\\s*\\{([\\s\\S]{0,600}?)\\}`, 'm');
    const m = rx.exec(src);
    if (!m) continue;
    const titleMatch = /(?:title_fa|title|label|name_fa)\s*:\s*(['"])((?:\\.|(?!\1).)*)\1/.exec(m[1]);
    if (titleMatch) {
      found[code] = titleMatch[2];
    }
  }
  return found;
}

function extractQuickDemoLabels(src) {
  const found = [];
  const rx = /quickDemoEnter\(\s*'([a-z0-9_]+)'[^)]*\)[\s\S]{0,400}?<\/button>/g;
  let m;
  while ((m = rx.exec(src)) !== null) {
    const code = m[1];
    const block = m[0];
    const titleMatch = /<(?:strong|b|span[^>]*class="[^"]*title[^"]*")[^>]*>([^<]+)<\/(?:strong|b|span)>/i.exec(block);
    if (titleMatch) {
      const cleaned = titleMatch[1].replace(/^[^\u0600-\u06FFa-zA-Z0-9]+/, '').trim();
      found.push({ code, label: cleaned });
    }
  }
  return found;
}

describe('یکدستی نام و ورود ۳۰ سمت سیناپس (فقط‌خواندنی)', () => {
  const db = new Database(DB_PATH, { readonly: true, fileMustExist: true });

  const hospitals = db.prepare('SELECT id, name FROM hospitals WHERE is_active = 1 ORDER BY id').all();
  const allDbRoles = db.prepare('SELECT id, code, title_fa, hierarchy_order FROM roles ORDER BY COALESCE(hierarchy_order, 9999), rowid').all();
  const dbTitleByCode = Object.fromEntries(allDbRoles.map((r) => [r.code, r.title_fa]));

  const primaryHospital = hospitals[0];
  const activeSelectableRoles = primaryHospital
    ? db.prepare(
        `SELECT r.id AS role_id, r.code AS role_code, r.title_fa AS role_title, COUNT(u.id) AS active_users
         FROM users u
         JOIN roles r ON u.role_id = r.id
         WHERE u.hospital_id = ? AND u.is_active = 1
         GROUP BY r.id
         ORDER BY COALESCE(r.hierarchy_order, 9999), r.rowid`
      ).all(primaryHospital.id)
    : [];

  it('بیمارستان فعال دقیقاً ۳۰ سمت قابل‌انتخاب دارد و همه ۳۱ نقش رجیستری در جدول roles موجودند', () => {
    assert.ok(hospitals.length >= 1, 'هیچ بیمارستان فعالی در hospital.db یافت نشد');
    assert.equal(
      activeSelectableRoles.length,
      30,
      `تعداد سمت‌های فعال قابل‌انتخاب باید دقیقاً ۳۰ باشد اما ${activeSelectableRoles.length} است`
    );

    const activeCodes = new Set(activeSelectableRoles.map((r) => r.role_code));
    assert.equal(activeCodes.has('anonymous_reporter'), false, 'anonymous_reporter نباید در کارت ۳۰ سمت قابل‌انتخاب باشد');

    for (const r of activeSelectableRoles) {
      assert.ok(r.active_users >= 1, `سمت ${r.role_code} کاربر فعال ندارد`);
      assert.ok(r.role_title && r.role_title.trim().length > 0, `عنوان فارسی سمت ${r.role_code} خالی است`);
    }

    const dbCodes = new Set(allDbRoles.map((r) => r.code));
    const missingFromDb = roleRegistry.CANONICAL_ROLES.filter((c) => !dbCodes.has(c));
    assert.deepEqual(missingFromDb, [], `نقش‌های رجیستری غایب در جدول roles: ${missingFromDb.join(', ')}`);
  });

  it('نام نمایشی هر ۳۰ سمت در دیتابیس (کارت انتخاب سمت) و role-registry.js کاملاً یکسان است', () => {
    const mismatches = [];
    for (const r of activeSelectableRoles) {
      const regTitle = roleRegistry.ROLE_TITLES_FA[r.role_code];
      if (regTitle !== r.role_title) {
        mismatches.push({
          role_code: r.role_code,
          db_title: r.role_title,
          registry_title: regTitle,
        });
      }
    }
    assert.deepEqual(
      mismatches,
      [],
      `ناسازگاری نام سمت بین roles.title_fa و role-registry.js:\n${JSON.stringify(mismatches, null, 2)}`
    );
  });

  it('نام نمایشی هر ۳۰ سمت در ROLE_FA (سایدبار/سمت فعال/راهنما/ناوبری) با کارت انتخاب سمت یکسان است', () => {
    const { ROLE_FA, ROLE_ALIAS_TO_CANONICAL } = loadFrontendRoleMap();
    const mismatches = [];
    for (const r of activeSelectableRoles) {
      const uiTitle = ROLE_FA[r.role_code];
      if (uiTitle !== r.role_title) {
        mismatches.push({
          role_code: r.role_code,
          expected_db_card: r.role_title,
          actual_ROLE_FA: uiTitle,
        });
      }
    }
    for (const [alias, canonical] of Object.entries(ROLE_ALIAS_TO_CANONICAL)) {
      if (ROLE_FA[alias] !== dbTitleByCode[canonical]) {
        mismatches.push({
          role_code: `${alias} -> ${canonical}`,
          expected_db_card: dbTitleByCode[canonical],
          actual_ROLE_FA: ROLE_FA[alias],
        });
      }
    }
    assert.deepEqual(
      mismatches,
      [],
      `ناسازگاری نام سمت در public/js/core/01-roles-permissions.js (ROLE_FA):\n${JSON.stringify(mismatches, null, 2)}`
    );
  });

  it('نام نمایشی سمت‌ها در export.js، decision-engine.js و ROLES_AND_PERMISSIONS.json با نام مرجع یکسان است', () => {
    const mismatches = [];

    // 1) src/routes/export.js
    const exportSrc = readText('src/routes/export.js');
    const exportMap = extractObjectMapAround(exportSrc, 'nursing_director');
    assert.ok(exportMap && Object.keys(exportMap).length >= 10, 'جدول نام سمت در src/routes/export.js یافت نشد');
    for (const r of activeSelectableRoles) {
      if (Object.prototype.hasOwnProperty.call(exportMap, r.role_code)) {
        if (exportMap[r.role_code] !== r.role_title) {
          mismatches.push({
            source: 'src/routes/export.js',
            role_code: r.role_code,
            expected: r.role_title,
            actual: exportMap[r.role_code],
          });
        }
      }
    }

    // 2) src/services/decision-engine.js
    const deSrc = readText('src/services/decision-engine.js');
    const deTitles = extractDecisionEngineTitles(
      deSrc,
      activeSelectableRoles.map((r) => r.role_code)
    );
    for (const [code, title] of Object.entries(deTitles)) {
      if (title !== dbTitleByCode[code]) {
        mismatches.push({
          source: 'src/services/decision-engine.js',
          role_code: code,
          expected: dbTitleByCode[code],
          actual: title,
        });
      }
    }

    // 3) database/ROLES_AND_PERMISSIONS.json
    const rpJson = JSON.parse(readText('database/ROLES_AND_PERMISSIONS.json'));
    const rpList = Array.isArray(rpJson)
      ? rpJson
      : Array.isArray(rpJson.roles)
        ? rpJson.roles
        : Object.entries(rpJson.roles || {}).map(([code, v]) => ({ code, ...(v || {}) }));
    for (const item of rpList) {
      if (!item || !item.code || !item.title_fa) continue;
      const canon = roleRegistry.canonicalRole(item.code);
      if (canon && dbTitleByCode[canon] && item.title_fa !== dbTitleByCode[canon]) {
        mismatches.push({
          source: 'database/ROLES_AND_PERMISSIONS.json',
          role_code: item.code,
          expected: dbTitleByCode[canon],
          actual: item.title_fa,
        });
      }
    }

    // 4) public/js/views/dashboard/catalog-part3.js quickDemo buttons
    const catalog3Src = readText('public/js/views/dashboard/catalog-part3.js');
    for (const btn of extractQuickDemoLabels(catalog3Src)) {
      const canon = roleRegistry.canonicalRole(btn.code);
      if (canon && dbTitleByCode[canon] && btn.label !== dbTitleByCode[canon]) {
        mismatches.push({
          source: 'public/js/views/dashboard/catalog-part3.js (quickDemo)',
          role_code: btn.code,
          expected: dbTitleByCode[canon],
          actual: btn.label,
        });
      }
    }

    assert.deepEqual(
      mismatches,
      [],
      `ناسازگاری نام سمت در سایر منابع پروژه:\n${JSON.stringify(mismatches, null, 2)}`
    );
  });

  it('راهنمای نقش (ROLE_GUIDES) و نوار سمت فعال (07-router-nav.js / 08-router-routes.js) همه ۳۰ سمت را بدون fallback پوشش می‌دهند', () => {
    const usersMgmtSrc = readText('public/js/views/users/users-management.js');
    const missingGuides = [];
    for (const r of activeSelectableRoles) {
      const directRx = new RegExp(`\\b${r.role_code}\\s*:\\s*\\{`);
      const aliasRx = new RegExp(`ROLE_GUIDES\\.${r.role_code}\\s*=`);
      if (!directRx.test(usersMgmtSrc) && !aliasRx.test(usersMgmtSrc)) {
        missingGuides.push(r.role_code);
      }
    }
    assert.deepEqual(missingGuides, [], `سمت‌های فاقد راهنمای اختصاصی در ROLE_GUIDES: ${missingGuides.join(', ')}`);

    const routerNavSrc = readText('public/js/core/07-router-nav.js');
    assert.match(routerNavSrc, /function\s+getActiveRoleLabel\s*\(/, 'تابع getActiveRoleLabel در 07-router-nav.js یافت نشد');
    assert.match(routerNavSrc, /ROLE_FA/, 'getActiveRoleLabel باید از ROLE_FA استفاده کند');

    const routerRoutesSrc = readText('public/js/core/08-router-routes.js');
    assert.match(routerRoutesSrc, /getActiveRoleLabel/, 'سایدبار در 08-router-routes.js باید از getActiveRoleLabel استفاده کند');

    const catalog4Src = readText('public/js/views/dashboard/catalog-part4.js');
    assert.match(catalog4Src, /r\.role_title/, 'کارت انتخاب سمت باید r.role_title را نمایش دهد');
  });

  it('قانون ورود: همه ۳۰ سمت بدون رمز (require_password=false) و رمز منحصراً برای پنل توسعه‌دهنده (super-login)', () => {
    // 1) سیاست مرکزی ورود
    assert.equal(loginPolicy.passwordlessAllowedByEnv(), true, 'passwordlessAllowedByEnv باید true باشد');
    assert.equal(loginPolicy.effectivePasswordRequired('0'), false, 'effectivePasswordRequired("0") باید false باشد');
    assert.equal(loginPolicy.effectivePasswordRequired('1'), false, 'effectivePasswordRequired("1") باید false باشد');
    assert.equal(loginPolicy.effectivePasswordRequired(undefined), false, 'effectivePasswordRequired(undefined) باید false باشد');

    // 2) تنظیم دیتابیس زنده (فقط‌خواندنی)
    const pwRow = db.prepare("SELECT value FROM platform_settings WHERE key = 'require_password'").get();
    assert.ok(!pwRow || pwRow.value === '0', `مقدار require_password در platform_settings باید 0 باشد اما ${pwRow && pwRow.value} است`);

    // 3) مسیرهای ورود سمت‌ها در entry.js
    const entrySrc = readText('src/routes/entry.js');
    assert.match(entrySrc, /loginPolicy\.effectivePasswordRequired/, 'entry.js باید از loginPolicy.effectivePasswordRequired استفاده کند');
    assert.match(entrySrc, /router\.get\(['"]\/require-password['"]/, 'مسیر GET /require-password در entry.js یافت نشد');
    assert.match(entrySrc, /router\.post\(['"]\/role-login['"]/, 'مسیر POST /role-login در entry.js یافت نشد');

    // 4) پنل توسعه‌دهنده/سوپرادمین در auth.js الزاماً رمز دارد
    const authSrc = readText('src/routes/auth.js');
    const superIdx = authSrc.indexOf("router.post('/super-login'");
    assert.ok(superIdx >= 0, 'مسیر POST /super-login در src/routes/auth.js یافت نشد');
    const superBlock = authSrc.slice(superIdx, superIdx + 3500);
    assert.match(superBlock, /body\(['"]password['"]\)/, 'مسیر super-login باید فیلد password را الزامی کند');
    assert.match(superBlock, /bcrypt\.compare/, 'مسیر super-login باید رمز را با bcrypt.compare بررسی کند');
  });

  it('عنوان و نوار خوش‌آمد داشبورد برای همه ۳۰ سمت کوتاه و بدون تکرار نام سمت است و نام سمت یک‌جا در کارت پروفایل سایدبار می‌ماند', () => {
    const { ROLE_FA, canonicalRoleCode } = loadFrontendRoleMap();
    const routerNavSrc = readText('public/js/core/07-router-nav.js');
    const startIdx = routerNavSrc.indexOf('function getUserTitlePrefix');
    assert.ok(startIdx >= 0, 'توابع عنوان داشبورد در 07-router-nav.js یافت نشدند');
    const snippet = `${routerNavSrc.slice(startIdx)}\nthis.__OUT__ = { getActiveRoleLabel, getUserDashboardTitle };`;
    const sandbox = { S: { user: null }, ROLE_FA, canonicalRoleCode };
    vm.runInNewContext(snippet, sandbox, { filename: '07-router-nav.js' });
    const { getActiveRoleLabel, getUserDashboardTitle } = sandbox.__OUT__;

    const activeUsers = db.prepare(
      `SELECT u.id, u.full_name, r.code AS role_code, r.title_fa AS role_title, h.name AS hospital_name
       FROM users u
       JOIN roles r ON u.role_id = r.id
       LEFT JOIN hospitals h ON u.hospital_id = h.id
       WHERE u.hospital_id = ? AND u.is_active = 1`
    ).all(primaryHospital.id);

    assert.ok(activeUsers.length >= 30, 'کاربران فعال بیمارستان نمونه نباید کمتر از ۳۰ نفر باشد');

    const badTitles = [];
    for (const u of activeUsers) {
      sandbox.S.user = u;
      const roleLabel = getActiveRoleLabel(u, '');
      const title = getUserDashboardTitle(u);
      assert.ok(roleLabel && roleLabel.trim().length > 0, `نام سمت برای کارت پروفایل سایدبار نباید خالی باشد: ${u.role_code}`);
      if (title !== 'داشبورد' || (roleLabel && title.includes(roleLabel))) {
        badTitles.push({ role_code: u.role_code, full_name: u.full_name, roleLabel, title });
      }
    }
    assert.deepEqual(
      badTitles,
      [],
      `عنوان داشبورد برای همه سمت‌ها باید کوتاه («داشبورد») و بدون تکرار نام سمت باشد:\n${JSON.stringify(badTitles, null, 2)}`
    );

    // حتی با نام شخص مستقل یا سمت بخشی سرپرستار، عنوان سربرگ داشبورد کوتاه و تک‌خطی می‌ماند
    assert.equal(
      getUserDashboardTitle({
        role_code: 'pharmacist',
        role_title: 'داروساز',
        full_name: 'زهرا احمدی',
        title_prefix: 'دکتر',
        hospital_name: 'بیمارستان نمونه شماره یک',
      }),
      'داشبورد'
    );
    assert.equal(
      getUserDashboardTitle({
        role_code: 'head_nurse',
        role_title: 'سرپرستار بخش',
        full_name: 'سرپرستار بخش اورژانس بیمارستان نمونه شماره یک',
        hospital_name: 'بیمارستان نمونه شماره یک',
      }),
      'داشبورد'
    );

    // کارت پروفایل سایدبار همچنان نام سمت را واضح نمایش می‌دهد و برچسب «داده نمونه» حفظ شده است
    const routerRoutesSrc = readText('public/js/core/08-router-routes.js');
    assert.match(routerRoutesSrc, /class="side-user-role"[^>]*>\$\{esc\(typeof getActiveRoleLabel/, 'نام سمت باید واضح در .side-user-role کارت پروفایل سایدبار بماند');
    assert.match(routerRoutesSrc, /class="top-sample-badge"[^>]*>داده نمونه<\/span>/, 'برچسب «داده نمونه» در سربرگ باید حفظ شود');

    // نوار خوش‌آمدگویی داشبورد کوتاه و بدون تکرار نام سمت است
    const dashAnalyticsSrc = readText('public/js/views/dashboard/dashboard-analytics.js');
    const welcomeMatch = dashAnalyticsSrc.match(/<div class="acc-welcome-bar">[\s\S]*?<\/div>\s*<\/div>/);
    assert.ok(welcomeMatch, 'نوار خوش‌آمد .acc-welcome-bar در dashboard-analytics.js یافت نشد');
    assert.doesNotMatch(welcomeMatch[0], /سمت فعال/, 'نوار خوش‌آمد داشبورد نباید «سمت فعال» را تکرار کند');
    assert.doesNotMatch(welcomeMatch[0], /curRoleLabel|getActiveRoleLabel|role_title/, 'نوار خوش‌آمد داشبورد نباید نام سمت را تکرار کند');
    assert.match(welcomeMatch[0], /به سیناپس خوش آمدید/, 'پیام خوش‌آمد نوار داشبورد باید کوتاه باشد');

    // کارت شروع سریع داشبورد هم نام سمت را تکرار نمی‌کند
    const academySrc = readText('public/js/views/accreditation/academy-guide.js');
    const startCardMatch = academySrc.match(/<div class="acd-start-card">[\s\S]*?<\/h4>/);
    assert.ok(startCardMatch, 'کارت شروع سریع در academy-guide.js یافت نشد');
    assert.doesNotMatch(startCardMatch[0], /roleTitle|getActiveRoleLabel/, 'عنوان کارت شروع سریع داشبورد نباید نام سمت را تکرار کند');
  });

  it('بستن امن اتصال فقط‌خواندنی دیتابیس', () => {
    db.close();
    assert.equal(db.open, false);
  });
});
