'use strict';

/**
 * Regression test: Patient safety measure count reconciliation (121 = 117 applicable + 4 NA)
 *
 * Ensures that wherever patient safety measure counts (121 book vs 117 applicable) are
 * computed or displayed (Learning path #learn, Academy tabs, Dashboard #dash, and
 * Accreditation Gen6 Executive panel/modal #acc):
 *   1) The two parts (applicable + not_applicable) always sum exactly to the total.
 *   2) Explicit Persian explanatory labels clarify the basis and reason (NA) without
 *      altering underlying data or scoring math.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const REGISTRY_PATH = path.join(ROOT, 'data/synapse-unified-registry.json');
const LEARNING_ROUTE_PATH = path.join(ROOT, 'src/modules/accreditation/learning.routes.js');
const LEARNING_VIEW_PATH = path.join(ROOT, 'public/js/views/accreditation/learning-view.js');
const ACADEMY_GUIDE_PATH = path.join(ROOT, 'public/js/views/accreditation/academy-guide.js');
const DASH_DIV_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-divisions.js');
const GEN6_EXEC_PATH = path.join(ROOT, 'public/js/gen6-executive.js');
const LIVE_DB_PATH = path.join(ROOT, 'database/hospital.db');

function toFa(v) {
  return String(v == null ? '' : v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

test('unified registry and read-only DB invariant: applicable + NA === total safety measures (117 + 4 === 121)', () => {
  const reg = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
  const sc = reg.synapse_counts;
  assert.equal(sc.safety_total_system, 121);
  assert.equal(sc.safety_applicable_general, 117);
  assert.equal(sc.safety_not_applicable_general, 4);
  assert.equal(
    sc.safety_applicable_general + sc.safety_not_applicable_general,
    sc.safety_total_system,
    'Registry safety_applicable_general + safety_not_applicable_general must equal safety_total_system'
  );

  if (fs.existsSync(LIVE_DB_PATH)) {
    const Database = require('better-sqlite3');
    const db = new Database(LIVE_DB_PATH, { readonly: true });
    try {
      const row = db.prepare(`
        SELECT
          COUNT(m.id) AS total_safety,
          SUM(CASE WHEN COALESCE(ms.status, 'not_reviewed') = 'not_applicable' THEN 1 ELSE 0 END) AS safety_na,
          SUM(CASE WHEN COALESCE(ms.status, 'not_reviewed') != 'not_applicable' THEN 1 ELSE 0 END) AS safety_applicable
        FROM accreditation_sections m
        LEFT JOIN measure_status ms
          ON ms.measure_id = m.id
         AND ms.hospital_id = (SELECT id FROM hospitals LIMIT 1)
         AND CAST(ms.year AS TEXT) = '1405'
        WHERE m.level_type = 'measure' AND m.patient_safety_flag = 1
      `).get();
      assert.equal(row.total_safety, 121, 'Book safety measures in DB must be 121');
      assert.equal(
        row.safety_applicable + row.safety_na,
        row.total_safety,
        'DB safety_applicable + safety_na must always equal total_safety'
      );
      if (row.safety_na > 0) {
        const naReasons = db.prepare(`
          SELECT m.code, ms.na_reason
          FROM accreditation_sections m
          JOIN measure_status ms ON ms.measure_id = m.id
          WHERE m.level_type = 'measure'
            AND m.patient_safety_flag = 1
            AND ms.hospital_id = (SELECT id FROM hospitals LIMIT 1)
            AND CAST(ms.year AS TEXT) = '1405'
            AND ms.status = 'not_applicable'
        `).all();
        assert.equal(naReasons.length, row.safety_na);
        for (const r of naReasons) {
          assert.ok(String(r.na_reason || '').trim().length > 0, `NA safety measure ${r.code} must have a documented na_reason`);
        }
      }
    } finally {
      db.close();
    }
  }
});

test('learning.routes.js computes reconciled safety_applicable + safety_not_applicable from measure_status', () => {
  const src = fs.readFileSync(LEARNING_ROUTE_PATH, 'utf8');
  assert.ok(src.includes('FROM measure_status'), 'learning.routes.js must query measure_status for NA status');
  assert.ok(src.includes("status = 'not_applicable'"), 'learning.routes.js must filter not_applicable status');
  assert.ok(src.includes('safety_applicable: safetyApplicableCount'), 'learning path stats must include safety_applicable');
  assert.ok(src.includes('safety_not_applicable: safetyNaCount'), 'learning path stats must include safety_not_applicable');
  assert.ok(src.includes('safety_na_reasons: [...safetyNaReasons]'), 'learning path stats must include safety_na_reasons');
  assert.ok(src.includes('not_applicable: isNa'), 'learning path measures must expose not_applicable flag');
});

test('learning-view.js renders explicit 121 (117 applicable + 4 NA) reconciliation and NA badge without breaking 0-NA mode', () => {
  const sandbox = {
    window: {},
    location: { hash: '' },
    navigator: {},
    document: {
      getElementById: () => null,
      querySelectorAll: () => [],
    },
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    $: () => null,
    S: { page: 'learn', user: { id: 'u-test', role_code: 'admin' } },
    API: {},
    fa: toFa,
    esc: escHtml,
    ic: () => '',
    go: () => {},
    syncRouteHash: () => {},
    setTimeout,
    clearTimeout,
    console,
  };
  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(LEARNING_VIEW_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'learning-view.js' });

  const measures = [];
  for (let i = 1; i <= 117; i++) {
    measures.push({
      id: `m-app-${i}`,
      code: `ب-1-1-${i}`,
      statement: `سنجه ایمنی قابل ارزیابی ${i}`,
      safety: true,
      not_applicable: false,
      na_reason: null,
      step_count: 2,
      extra_count: 0,
      unit_steps: 0,
      role_steps: 1,
      team_steps: 0,
      owners: ['پرستار'],
    });
  }
  const naCodes = ['ب-1-10-3', 'ب-1-10-5', 'ج-1-5-14', 'ج-1-5-8'];
  for (const code of naCodes) {
    measures.push({
      id: `m-na-${code}`,
      code,
      statement: `سنجه ایمنی روان‌پزشکی ${code}`,
      safety: true,
      not_applicable: true,
      na_reason: 'تخصصی مراکز روان‌پزشکی — غیرمرتبط با بیمارستان عمومی',
      step_count: 2,
      extra_count: 0,
      unit_steps: 0,
      role_steps: 0,
      team_steps: 0,
      owners: ['روان‌پزشکی'],
    });
  }

  const html = vm.runInContext(`
    LRN.path = {
      user: { id: 'u-test', role_title: 'مدیر سیستم', position_title: 'مدیر سیستم', wards: [] },
      scope: { kind: 'all', axes: [{ code: 'ب-1', title: 'مراقبت‌های عمومی بالینی', measures: 121 }], note: 'همه ۱۸ محور' },
      stats: {
        safety_measures: 121,
        safety_applicable: 117,
        safety_not_applicable: 4,
        safety_na_reasons: ['تخصصی مراکز روان‌پزشکی — غیرمرتبط با بیمارستان عمومی'],
        unit_measures: 0,
        team_measures: 0,
      },
      chapters: [{
        code: 'ب',
        title: 'مراقبت و درمان',
        axes: [{
          code: 'ب-1',
          title: 'مراقبت‌های عمومی بالینی',
          standards: [{ code: 'ب-1-1', title: 'استاندارد تست', measures: ${JSON.stringify(measures)} }],
        }],
      }],
    };
    lrnCatalogHtml();
  `, ctx);

  assert.ok(html.includes('>۱۲۱</b>'), 'Learning stat card must show total 121');
  assert.ok(
    html.includes('سنجه ایمنی بیمار (۱۱۷ قابل ارزیابی + ۴ غیرقابل‌ارزیابی/NA)'),
    'Learning stat card must explicitly show 117 applicable + 4 NA breakdown'
  );
  assert.ok(
    html.includes('تفکیک ایمنی بیمار: ۱۲۱ سنجه ایمنی (۱۱۷ قابل ارزیابی + ۴ غیرقابل‌ارزیابی/NA'),
    'Learning scope note must reconcile 121 = 117 + 4'
  );
  assert.ok(
    html.includes('تخصصی مراکز روان‌پزشکی — غیرمرتبط با بیمارستان عمومی'),
    'Learning scope note must display the real NA reason from DB'
  );

  const naRowHtml = vm.runInContext(`lrnMeasureRow(${JSON.stringify(measures[117])}, {}, {})`, ctx);
  assert.ok(naRowHtml.includes('غیرقابل‌ارزیابی (NA)'), 'NA measure row in learning must display NA badge');

  const allAppMeasures = measures.map((m) => ({ ...m, not_applicable: false, na_reason: null }));
  const htmlZeroNa = vm.runInContext(`
    LRN.path.stats.safety_applicable = 121;
    LRN.path.stats.safety_not_applicable = 0;
    LRN.path.stats.safety_na_reasons = [];
    LRN.path.chapters[0].axes[0].standards[0].measures = ${JSON.stringify(allAppMeasures)};
    lrnCatalogHtml();
  `, ctx);
  assert.ok(
    htmlZeroNa.includes('سنجه ایمنی بیمار (۱۲۱ قابل ارزیابی)'),
    'When NA is 0, learning card must show all 121 as applicable without NA suffix'
  );
  assert.ok(!htmlZeroNa.includes('۴ غیرقابل‌ارزیابی/NA'), '0-NA mode must not falsely mention 4 NA');
});

test('academy-guide.js clarifies 121 book vs 117 applicable + 4 NA wherever 121 safety measures are explained', () => {
  const src = fs.readFileSync(ACADEMY_GUIDE_PATH, 'utf8');
  assert.ok(
    src.includes('۱۲۱ سنجه ایمنی بیمار (★) کتاب (در بیمارستان عمومی: ۱۱۷ قابل ارزیابی + ۴ غیرقابل‌ارزیابی/NA اختصاصی روان‌پزشکی)'),
    'ACADEMY_BASICS must explain 121 = 117 applicable + 4 NA'
  );
  assert.ok(
    src.includes('۱۲۱ سنجه ایمنی کتاب با نشان ستاره (در بیمارستان عمومی: ۱۱۷ قابل ارزیابی + ۴ غیرقابل‌ارزیابی/NA اختصاصی روان‌پزشکی)'),
    'ACADEMY_GLOSSARY must explain 121 = 117 applicable + 4 NA'
  );
});

test('dashboard-divisions.js (#dash) and gen6-executive.js (#acc modal) explicitly reconcile applicable + NA = total', () => {
  const dashSrc = fs.readFileSync(DASH_DIV_PATH, 'utf8');
  const gen6Src = fs.readFileSync(GEN6_EXEC_PATH, 'utf8');

  assert.ok(
    dashSrc.includes("const sfNaCount = ms.filter(m => m.patient_safety_flag && statusOf(m.id) === 'not_applicable').length;"),
    '#dash must count NA safety measures from ms'
  );
  assert.ok(
    dashSrc.includes('const sfAllCount = st.sfT + sfNaCount;'),
    '#dash must guarantee sfAllCount === st.sfT + sfNaCount'
  );
  assert.ok(
    dashSrc.includes('از کل ${fa(sfAllCount)} سنجه ایمنی (${fa(st.sfT)} قابل ارزیابی + ${fa(sfNaCount)} غیرقابل‌ارزیابی/NA)'),
    '#dash KPI card must show explicit total = applicable + NA reconciliation'
  );
  assert.ok(
    dashSrc.includes('کل ${fa(sfAllCount)} سنجه ایمنی (${fa(st.sfT)} قابل ارزیابی + ${fa(sfNaCount)} غیرقابل‌ارزیابی/NA)'),
    '#dash donut summary must show explicit total = applicable + NA reconciliation'
  );

  assert.ok(
    gen6Src.includes('var ssBookS = Number(ss.total_safety_book != null ? ss.total_safety_book : (ssAppS + ssNaS));'),
    'gen6-executive.js safety modal body must compute ssBookS from ssAppS + ssNaS'
  );
  assert.ok(
    gen6Src.includes("'کل سنجه‌های ایمنی: <b>' + faNum(ssBookS) + '</b> (' + faNum(ssAppS) + ' قابل ارزیابی'"),
    'gen6-executive.js safety modal summary bar must show total + applicable + NA'
  );
  assert.ok(
    gen6Src.includes("faNum(ssBookH) + ' سنجه ایمنی بیمار (' + faNum(ssAppH) + ' قابل ارزیابی + ' + faNum(ssNaH) + ' غیرقابل‌ارزیابی/NA)'"),
    'gen6-executive.js safety modal header must reconcile book total with applicable + NA'
  );
});
