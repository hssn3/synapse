'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const GEN6_EXEC_PATH = path.join(ROOT, 'public/js/gen6-executive.js');
const DASH_DIV_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-divisions.js');
const DASH_HUBS_PATH = path.join(ROOT, 'public/js/views/dashboard/dashboard-hubs.js');

test('#acc (gen6-executive) patient safety KPI explicitly states hospital-wide weighted scope without altering calculations', () => {
  const src = fs.readFileSync(GEN6_EXEC_PATH, 'utf8');

  // Clear Persian scope label for both NA > 0 and NA === 0 branches
  assert.ok(
    src.includes("'انطباق ایمنی بیمار — درصد وزنی کل بیمارستان (' + faNum(safetyTotal) + ' قابل ارزیابی از ' + faNum(safetyBook) + ' کتاب · ' + faNum(safetyNa) + ' NA: کاربرد ندارد)'"),
    'gen6-executive.js must clarify hospital-wide weighted scope in safetyLabel (NA > 0 branch)'
  );
  assert.ok(
    src.includes("'انطباق ایمنی بیمار — درصد وزنی کل بیمارستان (' + faNum(safetyTotal) + ' سنجه)'"),
    'gen6-executive.js must clarify hospital-wide weighted scope in safetyLabel (NA === 0 branch)'
  );
  assert.ok(
    src.includes('دامنه: کل بیمارستان (وزنی: کامل=۱، نسبی=۰٫۵)'),
    'gen6-executive.js must clarify hospital-wide weighted basis in the patient safety KPI hint'
  );

  // Calculations and book denominator untouched
  assert.ok(src.includes('var safetyBook = 121;'), 'safetyBook constant must remain 121');
  assert.ok(src.includes('faNum(ps.weighted_pct)'), 'weighted_pct rendering must remain untouched');
});

test('#dash (dashboard-divisions) patient safety card explicitly states role/hospital scope and unweighted full-compliance basis without altering math', () => {
  const dashSrc = fs.readFileSync(DASH_DIV_PATH, 'utf8');
  const hubsSrc = fs.readFileSync(DASH_HUBS_PATH, 'utf8');

  // Scope detection based on roleScope() without changing calculation logic
  assert.ok(
    dashSrc.includes("const safetyIsFullScope = (typeof roleScope === 'function') && roleScope() === '*';"),
    'dashboard-divisions.js must detect hospital-wide vs role-scoped safety scope via roleScope()'
  );
  assert.ok(
    dashSrc.includes("const safetyScopeTag = safetyIsFullScope ? 'دامنه کل بیمارستان' : 'دامنه سمت شما';"),
    'dashboard-divisions.js must define Persian safetyScopeTag for full vs role scope'
  );
  assert.ok(
    dashSrc.includes("const safetyScopePath = safetyIsFullScope ? 'کل بیمارستان' : 'مسیر سمت شما';"),
    'dashboard-divisions.js must define Persian safetyScopePath for full vs role scope'
  );

  // Explicit scope + calculation basis labels in KPI card and donut summary
  assert.ok(
    dashSrc.includes('<span class="kpi-title">ایمنی بیمار (${safetyScopeTag}) ${help(\'safety\')}</span>'),
    '#dash safety KPI title must display safetyScopeTag'
  );
  assert.ok(
    dashSrc.includes('<span>سنجه‌های ایمنی قابل ارزیابی ${safetyScopePath} · فقط انطباق کامل (بدون وزن)</span>'),
    '#dash safety KPI footer must clarify scope path and unweighted full-compliance basis'
  );
  assert.ok(
    dashSrc.includes('سنجه‌های ایمنی بیمار (${safetyScopeTag}): <b style="color:var(--gdl)">${fa(st.sfF)} از ${fa(st.sfT)}</b> انطباق کامل (بدون وزن)'),
    '#dash donut safety line must clarify scope and unweighted full-compliance basis'
  );

  // Calculation logic remains completely untouched
  assert.ok(
    dashSrc.includes('const sfPct = st.sfT ? Math.round(st.sfF / st.sfT * 100) : 0;'),
    '#dash sfPct formula must remain untouched'
  );
  assert.ok(
    hubsSrc.includes("if(sf){ sfT++; if(s==='full_compliant') sfF++; }"),
    'dashboard-hubs.js calc() safety counting logic must remain untouched'
  );
});
