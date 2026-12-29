'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CATALOG_P3_PATH = path.join(ROOT, 'public/js/views/dashboard/catalog-part3.js');
const CATALOG_P4_PATH = path.join(ROOT, 'public/js/views/dashboard/catalog-part4.js');

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    contains: (c) => set.has(c),
    toggle: (c, force) => {
      if (force === undefined) {
        if (set.has(c)) { set.delete(c); return false; }
        set.add(c); return true;
      }
      if (force) set.add(c); else set.delete(c);
      return !!force;
    },
  };
}

function makeElement(id, initialClasses = []) {
  const listeners = new Map();
  let _innerHTML = '';
  const el = {
    id,
    value: '',
    style: {},
    dataset: {},
    classList: makeClassList(initialClasses),
    focused: false,
    parentNode: null,
    children: [],
    focus() { this.focused = true; },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch(type, eventObj = {}) {
      for (const fn of listeners.get(type) || []) fn(eventObj);
    },
    get innerHTML() { return _innerHTML; },
    set innerHTML(val) { _innerHTML = String(val); },
  };
  return el;
}

function build30RolesAcross4Groups() {
  const defs = [
    // exec (6)
    ['hospital_president', 'ریاست مرکز'],
    ['technical_officer', 'مسئول فنی'],
    ['admin', 'مدیر داخلی'],
    ['nursing_director', 'مدیر پرستاری'],
    ['accreditation_manager', 'مدیر اعتباربخشی'],
    ['quality_control_manager', 'مدیر بهبود کیفیت'],
    // unit (14)
    ['hr_manager', 'مدیر منابع انسانی'],
    ['financial_manager', 'مدیر مالی'],
    ['accounting_manager', 'مدیر حسابداری'],
    ['nutrition_manager', 'مسئول تغذیه'],
    ['occupational_health_officer', 'مسئول بهداشت حرفه‌ای'],
    ['environmental_health_officer', 'مسئول بهداشت محیط'],
    ['patient_safety_officer', 'مسئول ایمنی بیمار'],
    ['medical_equipment_engineer', 'مسئول تجهیزات پزشکی'],
    ['pharmacist', 'مسئول داروخانه'],
    ['lab_manager', 'مسئول آزمایشگاه'],
    ['imaging_manager', 'مسئول تصویربرداری'],
    ['blood_bank', 'مسئول بانک خون'],
    ['medical_records_manager', 'مسئول مدارک پزشکی'],
    ['disaster_officer', 'مسئول مدیریت بحران'],
    // sup (5)
    ['clinical_supervisor', 'سوپروایزر بالینی'],
    ['education_supervisor', 'سوپروایزر آموزشی'],
    ['infection_control_supervisor', 'سوپروایزر کنترل عفونت'],
    ['nursing_office_assistant', 'کارشناس دفتر پرستاری'],
    ['head_nurse', 'سرپرستار بخش'],
    // care (5)
    ['staff_nurse', 'پرستار بخش'],
    ['breastfeeding_specialist', 'کارشناس ترویج تغذیه'],
    ['social_worker', 'مددکار اجتماعی'],
    ['midwife_care', 'ماما بخش'],
    ['triage_nurse', 'پرستار تریاژ'],
  ];
  return defs.map(([role_code, role_title], idx) => ({
    role_id: `role-${idx + 1}`,
    role_code,
    role_title,
    level: idx < 6 ? 1 : idx < 20 ? 2 : 3,
    users: [{ id: `u-${idx + 1}`, full_name: `کاربر نمونه ${idx + 1}` }],
  }));
}

function createRoleSearchSandbox() {
  const dom = {};
  const loginZone = makeElement('loginZone');
  const roleMosaic = makeElement('roleMosaic');
  roleMosaic.parentNode = loginZone;
  loginZone.children.push(roleMosaic);
  dom.loginZone = loginZone;
  dom.roleMosaic = roleMosaic;

  loginZone.insertBefore = (node, ref) => {
    node.parentNode = loginZone;
    const idx = loginZone.children.indexOf(ref);
    if (idx >= 0) loginZone.children.splice(idx, 0, node);
    else loginZone.children.push(node);
    if (node.id) dom[node.id] = node;
    if (node.innerHTML.includes('id="roleSearchInput"')) {
      dom.roleSearchInput = makeElement('roleSearchInput');
    }
    if (node.innerHTML.includes('id="roleSearchClear"')) {
      dom.roleSearchClear = makeElement('roleSearchClear', ['btn', 'btn-o', 'btn-sm', 'hide']);
    }
    return node;
  };

  const loginCalls = [];
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const sandbox = {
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
      createElement: () => makeElement(''),
    },
    $: (id) => dom[id] || null,
    esc,
    fa: (n) => String(n),
    ic: (name) => `<i data-ic="${name}"></i>`,
    canonicalRoleCode: (c) => String(c || ''),
    HOSP_KEY: 'p_last_hospital',
    PUB_HOSPS: [],
    PUB_FEATURES: [],
    S: { user: null },
    API: {
      roleLogin: async (userId) => {
        loginCalls.push(userId);
        return { user: { id: userId } };
      },
    },
    enterApp: async () => {},
    svcBar: () => '',
    loginZoneWanted: () => true,
    toggleLoginZone: () => {},
    initRevealOnScroll: () => {},
    loadSiteContact: () => {},
  };

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(CATALOG_P3_PATH, 'utf8'), ctx, { filename: 'catalog-part3.js' });
  vm.runInContext(fs.readFileSync(CATALOG_P4_PATH, 'utf8'), ctx, { filename: 'catalog-part4.js' });

  return { ctx, dom, loginZone, roleMosaic, loginCalls };
}

test('Persian role search renders above #roleMosaic, filters 30 roles across 4 groups live, hides empty groups, shows Persian empty state, and clears cleanly', () => {
  const { ctx, dom, loginZone, roleMosaic } = createRoleSearchSandbox();
  const roles = build30RolesAcross4Groups();
  assert.equal(roles.length, 30);

  ctx.__TEST_ROLES = roles;
  vm.runInContext("HOSP_ROLES = __TEST_ROLES; REQUIRE_PW = false; CUR_HID = 'sample-center-1'; renderRoleMosaic();", ctx);

  // 1) Search wrapper is inserted directly ABOVE #roleMosaic with clear Persian label and clear button
  assert.ok(dom.roleSearchWrap, '#roleSearchWrap must be mounted');
  assert.equal(loginZone.children.indexOf(dom.roleSearchWrap), 0, 'Search box must sit above #roleMosaic');
  assert.equal(loginZone.children.indexOf(roleMosaic), 1);
  assert.match(dom.roleSearchWrap.innerHTML, /<label[^>]*for="roleSearchInput"[^>]*>جست‌وجوی سمت<\/label>/);
  assert.match(dom.roleSearchWrap.innerHTML, /id="roleSearchClear"[^>]*>پاک‌کردن<\/button>/);
  assert.equal(dom.roleSearchClear.classList.contains('hide'), true, 'Clear button must be hidden when query is empty');

  // 2) Initial state renders all 4 groups and all 30 roles untouched
  const initBands = roleMosaic.innerHTML.match(/class="roleband"/g) || [];
  const initCards = roleMosaic.innerHTML.match(/class="rolecard /g) || [];
  assert.equal(initBands.length, 4, 'All 4 role groups must appear initially');
  assert.equal(initCards.length, 30, 'All 30 roles must appear initially');

  // 3) Live filtering by Persian role name hides empty groups
  dom.roleSearchInput.value = 'سوپروایزر';
  dom.roleSearchInput.dispatch('input');

  assert.equal(dom.roleSearchClear.classList.contains('hide'), false, 'Clear button must appear while query is non-empty');
  const supBands = roleMosaic.innerHTML.match(/data-band="([^"]+)"/g) || [];
  const supCards = roleMosaic.innerHTML.match(/class="rolecard /g) || [];
  assert.deepEqual(supBands, ['data-band="sup"'], 'Empty groups must be hidden when only supervisor group matches');
  assert.equal(supCards.length, 3, 'Exactly 3 supervisor roles should match');
  assert.match(roleMosaic.innerHTML, /سوپروایزر بالینی/);
  assert.doesNotMatch(roleMosaic.innerHTML, /ریاست و مدیریت ارشد/);
  assert.doesNotMatch(roleMosaic.innerHTML, /کادر درمان/);

  // 4) Arabic Yeh/Kaf normalization matches Persian role titles live
  dom.roleSearchInput.value = 'مدير بهبود كيفيت';
  dom.roleSearchInput.dispatch('input');
  const arCards = roleMosaic.innerHTML.match(/class="rolecard /g) || [];
  assert.equal(arCards.length, 1);
  assert.match(roleMosaic.innerHTML, /مدیر بهبود کیفیت/);
  assert.deepEqual(roleMosaic.innerHTML.match(/data-band="([^"]+)"/g), ['data-band="exec"']);

  // 5) No-match query displays clear Persian empty message with HTML escaping
  dom.roleSearchInput.value = '<سمت‌ناموجود>';
  dom.roleSearchInput.dispatch('input');
  assert.equal((roleMosaic.innerHTML.match(/class="roleband"/g) || []).length, 0);
  assert.equal((roleMosaic.innerHTML.match(/class="rolecard /g) || []).length, 0);
  assert.match(roleMosaic.innerHTML, /id="roleSearchEmpty"/);
  assert.match(roleMosaic.innerHTML, /سمتی با عنوان «&lt;سمت‌ناموجود&gt;» پیدا نشد/);

  // 6) Clicking Clear button resets input, hides button, restores all 4 groups & 30 roles, and focuses input
  dom.roleSearchInput.focused = false;
  dom.roleSearchClear.dispatch('click');
  assert.equal(dom.roleSearchInput.value, '');
  assert.equal(dom.roleSearchClear.classList.contains('hide'), true);
  assert.equal(dom.roleSearchInput.focused, true);
  assert.equal((roleMosaic.innerHTML.match(/class="roleband"/g) || []).length, 4);
  assert.equal((roleMosaic.innerHTML.match(/class="rolecard /g) || []).length, 30);

  // 7) Pressing Escape in search input also clears cleanly
  dom.roleSearchInput.value = 'پرستار';
  dom.roleSearchInput.dispatch('input');
  assert.ok((roleMosaic.innerHTML.match(/class="rolecard /g) || []).length < 30);
  dom.roleSearchInput.dispatch('keydown', { key: 'Escape', preventDefault: () => {} });
  assert.equal(dom.roleSearchInput.value, '');
  assert.equal((roleMosaic.innerHTML.match(/class="rolecard /g) || []).length, 30);
});

test('fixed invariants remain intact: 4 named groups, passwordless login, and sample-data disclaimer', async () => {
  const p3Src = fs.readFileSync(CATALOG_P3_PATH, 'utf8');
  assert.match(p3Src, /نمونه — داده واقعی این مرکز نیست/, 'Sample data banner must remain intact');

  const { ctx, loginCalls } = createRoleSearchSandbox();
  const coreBandKeys = Array.from(vm.runInContext("ROLE_BANDS.filter(b => b.k !== 'other').map(b => b.k)", ctx));
  assert.deepEqual(coreBandKeys, ['exec', 'unit', 'sup', 'care']);

  vm.runInContext("REQUIRE_PW = false;", ctx);
  await vm.runInContext("chooseUser('u-1', 'ریاست مرکز')", ctx);
  assert.deepEqual(loginCalls, ['u-1'], 'Passwordless one-click login must remain intact');
});
