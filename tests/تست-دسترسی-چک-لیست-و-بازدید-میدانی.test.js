'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const CHECKLISTS_PATH = path.join(ROOT, 'public/js/views/quality/checklists-bank.js');
const WALKAROUNDS_PATH = path.join(ROOT, 'public/js/views/quality/walkarounds-library.js');
const APP_BUNDLE_PATH = path.join(ROOT, 'public/dist/app.bundle.js');
const { db } = require('../src/config/database-sqlite');

function loadRolePermissions(code) {
  const row = db.prepare('SELECT code, title_fa, permissions FROM roles WHERE code = ?').get(code);
  assert.ok(row, `سمت ${code} باید در پایگاه داده موجود باشد`);
  return { code: row.code, title_fa: row.title_fa, permissions: JSON.parse(row.permissions || '[]') };
}

function createChecklistsSandbox({ permissions = [], apiOverrides = {} } = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const calls = {
    checklists: [],
    checklist: [],
    checklistSubmissions: [],
  };
  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
    },
    S: {
      page: 'checklists',
      year: 1405,
      sections: [],
      user: { role: 'تست', permissions },
    },
    CL_STATUS_FA: { draft: 'پیش‌نویس', active: 'فعال', archived: 'بایگانی' },
    CL_STATUS_BDG: { draft: 'b2', active: 'b1', archived: 'b3' },
    CL_COMPLETION_FA: { per_department: 'بخش‌محور' },
    CL_CADENCE_SHORT: { ondemand: 'موردی', monthly: 'ماهانه' },
    CL_CADENCE_FA: { ondemand: 'موردی', monthly: 'ماهانه' },
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    jsArg: (s) => String(s == null ? '' : s),
    fa: (n) => String(n),
    ic: () => '',
    help: () => '',
    drowNext: () => 'd1',
    drowBtn: () => '',
    drowRow: () => '',
    dp: () => '',
    exBdg: () => '',
    exBanner: () => '',
    chkDueBadge: () => '',
    faDateISO: (s) => String(s || '—'),
    toast: () => {},
    API: Object.assign(
      {
        checklists: async (qs) => {
          calls.checklists.push(qs);
          return {
            checklists: [
              {
                id: 'chk_test_1',
                checklist_code: 'CL-T1',
                title: 'چک‌لیست تست پایش ایمنی',
                status: 'active',
                cadence: 'monthly',
                completion_type: 'per_department',
                item_count: 5,
                domain_count: 1,
                submission_count: 2,
              },
            ],
          };
        },
        checklist: async (id) => {
          calls.checklist.push(id);
          return { checklist: { id, title: 'چک‌لیست تست' }, domains: [], items: [], measurers: [] };
        },
        checklistSubmissions: async (id) => {
          calls.checklistSubmissions.push(id);
          return { submissions: [] };
        },
      },
      apiOverrides
    ),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(CHECKLISTS_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'checklists-bank.js' });
  return { ctx, dom, calls };
}

function createWalkaroundsSandbox({ permissions = [], apiOverrides = {} } = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const calls = {
    walkarounds: [],
    walkaroundSummary: [],
    walkaround: [],
  };
  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
    },
    S: {
      page: 'walkarounds',
      year: 1405,
      user: { role: 'تست', permissions },
    },
    todayISO: () => '2026-12-31',
    todayJalali: () => ({ jy: 1405, jm: 10, jd: 10 }),
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    fa: (n) => String(n),
    ic: () => '',
    help: () => '',
    drowNext: () => 'w1',
    drowBtn: () => '',
    drowRow: () => '',
    dp: () => '',
    exBdg: () => '',
    exBanner: () => '',
    faDateISO: (s) => String(s || '—'),
    toast: () => {},
    API: Object.assign(
      {
        walkarounds: async (qs) => {
          calls.walkarounds.push(qs);
          return {
            walkarounds: [
              {
                id: 'wa_test_1',
                title: 'بازدید میدانی تست بخش اورژانس',
                department: 'اورژانس',
                visit_date: '2026-12-20',
                status: 'done',
                resolution_count: 2,
                resolution_done_count: 1,
              },
            ],
          };
        },
        walkaroundSummary: async (qs) => {
          calls.walkaroundSummary.push(qs);
          return {
            scope: 'year',
            year: 1405,
            walkaround_count: 1,
            totals: { total: 2, done: 1, in_progress: 1, not_done: 0, overdue: 0, completion_pct: 50 },
            by_department: [{ name: 'اورژانس', done: 1, total: 2, completion_pct: 50 }],
            by_responsible: [{ name: 'تست مسئول', done: 1, total: 2, completion_pct: 50 }],
            attendance: { present: 4, absent: 1, total: 5, present_pct: 80 },
          };
        },
        walkaround: async (id) => {
          calls.walkaround.push(id);
          return { walkaround: { id, title: 'بازدید تست' }, resolutions: [] };
        },
      },
      apiOverrides
    ),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(WALKAROUNDS_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'walkarounds-library.js' });
  return { ctx, dom, calls };
}

describe('تست رگرسیون: جلوگیری از فراخوانی ۴۰۳ بخش‌های #checklists و #walkarounds برای سمت‌های فاقد دسترسی', () => {
  const NO_CHECKLIST_ROLES = [
    'hospital_president',
    'technical_officer',
    'hr_manager',
    'financial_manager',
    'accounting_manager',
    'patient_safety_officer',
    'it_manager',
    'medical_records_manager',
    'logistics_manager',
    'nursing_office_assistant',
    'social_worker',
  ];

  it('۱. هر ۱۱ سمت فاقد دسترسی #checklists هیچ فراخوانی به /api/checklists نمی‌زنند و پنل فارسی «دسترسی ندارید» می‌بینند', async () => {
    for (const code of NO_CHECKLIST_ROLES) {
      const role = loadRolePermissions(code);
      assert.equal(role.permissions.includes('submit_checklists'), false, `دسترسی submit_checklists برای ${code} نباید تغییر کرده باشد`);
      assert.equal(role.permissions.includes('manage_checklists'), false, `دسترسی manage_checklists برای ${code} نباید تغییر کرده باشد`);

      const { ctx, dom, calls } = createChecklistsSandbox({
        permissions: role.permissions,
        apiOverrides: {
          checklists: async () => {
            calls.checklists.push('FORBIDDEN_403');
            throw new Error('403 دسترسی ندارید');
          },
        },
      });

      await ctx.renderChecklists();

      assert.equal(calls.checklists.length, 0, `سمت ${code} نباید /api/checklists را صدا بزند`);
      assert.equal(calls.checklist.length, 0, `سمت ${code} نباید جزئیات چک‌لیست را صدا بزند`);
      assert.match(dom.content.innerHTML, /id="chkNoAccessPanel"/, `سمت ${code} باید پنل عدم دسترسی چک‌لیست را ببیند`);
      assert.match(dom.content.innerHTML, /دسترسی ندارید/, `سمت ${code} باید پیام فارسی «دسترسی ندارید» را ببیند`);
      assert.equal(dom.content.innerHTML.includes('403'), false, `خطای خام ۴۰۳ نباید برای ${code} نمایش داده شود`);
    }
  });

  it('۲. سمت‌های دارای دسترسی #checklists (از جمله مدیر بهبود کیفیت و مدیر پرستاری) دقیقاً مانند قبل کار می‌کنند', async () => {
    for (const code of ['quality_control_manager', 'nursing_director']) {
      const role = loadRolePermissions(code);
      assert.equal(
        role.permissions.includes('submit_checklists') || role.permissions.includes('manage_checklists'),
        true,
        `سمت ${code} باید دسترسی چک‌لیست داشته باشد`
      );

      const { ctx, dom, calls } = createChecklistsSandbox({ permissions: role.permissions });
      await ctx.renderChecklists();

      assert.equal(calls.checklists.length, 1, `سمت ${code} باید فهرست چک‌لیست‌ها را بارگذاری کند`);
      assert.ok(dom.content.innerHTML.includes('چک‌لیست تست پایش ایمنی'), `جدول چک‌لیست باید برای ${code} رندر شود`);
      assert.equal(dom.content.innerHTML.includes('chkNoAccessPanel'), false, `پنل عدم دسترسی نباید برای ${code} نمایش داده شود`);
    }
  });

  it('۳. تمام سمت‌های فاقد مجوز #walkarounds در پایگاه داده هیچ فراخوانی به /api/walkarounds و /api/walkarounds/summary نمی‌زنند', async () => {
    const allRoles = db.prepare('SELECT code, title_fa, permissions FROM roles ORDER BY code').all();
    const deniedRoles = allRoles.filter((r) => {
      const p = JSON.parse(r.permissions || '[]');
      return !p.includes('view_walkarounds') && !p.includes('manage_walkarounds');
    });
    assert.ok(deniedRoles.length >= 19, `تعداد سمت‌های بدون دسترسی بازدید میدانی باید حداقل ۱۹ باشد (فعلی: ${deniedRoles.length})`);

    for (const r of deniedRoles) {
      const perms = JSON.parse(r.permissions || '[]');
      const { ctx, dom, calls } = createWalkaroundsSandbox({
        permissions: perms,
        apiOverrides: {
          walkarounds: async () => {
            calls.walkarounds.push('FORBIDDEN_403');
            throw new Error('403 دسترسی ندارید');
          },
          walkaroundSummary: async () => {
            calls.walkaroundSummary.push('FORBIDDEN_403');
            throw new Error('403 دسترسی ندارید');
          },
        },
      });

      await ctx.renderWalkarounds();

      assert.equal(calls.walkarounds.length, 0, `سمت ${r.code} نباید /api/walkarounds را صدا بزند`);
      assert.equal(calls.walkaroundSummary.length, 0, `سمت ${r.code} نباید /api/walkarounds/summary را صدا بزند`);
      assert.match(dom.content.innerHTML, /id="waNoAccessPanel"/, `سمت ${r.code} باید پنل عدم دسترسی بازدید میدانی را ببیند`);
      assert.match(dom.content.innerHTML, /دسترسی ندارید/, `سمت ${r.code} باید پیام فارسی «دسترسی ندارید» را ببیند`);
      assert.equal(dom.content.innerHTML.includes('403'), false, `خطای خام ۴۰۳ نباید برای ${r.code} نمایش داده شود`);
    }
  });

  it('۴. سمت‌های دارای دسترسی #walkarounds (مدیر بهبود کیفیت، مدیر پرستاری و سوپروایزر بالینی) دقیقاً مانند قبل کار می‌کنند', async () => {
    for (const code of ['quality_control_manager', 'nursing_director', 'clinical_supervisor']) {
      const role = loadRolePermissions(code);
      assert.equal(
        role.permissions.includes('view_walkarounds') || role.permissions.includes('manage_walkarounds'),
        true,
        `سمت ${code} باید دسترسی بازدید میدانی داشته باشد`
      );

      const { ctx, dom, calls } = createWalkaroundsSandbox({ permissions: role.permissions });
      await ctx.renderWalkarounds();

      assert.deepEqual(calls.walkarounds, ['year=1405'], `سمت ${code} باید فهرست بازدیدهای سال فعال را دریافت کند`);
      assert.deepEqual(calls.walkaroundSummary, ['year=1405'], `سمت ${code} باید خلاصه بازدیدهای سال فعال را دریافت کند`);
      assert.ok(dom.content.innerHTML.includes('بازدید میدانی تست بخش اورژانس'), `فهرست بازدید باید برای ${code} رندر شود`);
      assert.equal(dom.content.innerHTML.includes('waNoAccessPanel'), false, `پنل عدم دسترسی نباید برای ${code} نمایش داده شود`);
    }
  });

  it('۵. باندل تولیدی app.bundle.js شامل گارد دسترسی #checklists و #walkarounds است', () => {
    assert.ok(fs.existsSync(APP_BUNDLE_PATH), 'فایل public/dist/app.bundle.js باید وجود داشته باشد');
    const bundle = fs.readFileSync(APP_BUNDLE_PATH, 'utf8');
    assert.ok(bundle.includes('chkNoAccessPanel'), 'app.bundle.js باید شامل پنل عدم دسترسی #checklists باشد');
    assert.ok(bundle.includes('if(!canSubmitChecklists())'), 'app.bundle.js باید شامل گارد canSubmitChecklists در renderChecklists باشد');
    assert.ok(bundle.includes('waNoAccessPanel'), 'app.bundle.js باید شامل پنل عدم دسترسی #walkarounds باشد');
    assert.ok(bundle.includes('if(!canViewWalks())'), 'app.bundle.js باید شامل گارد canViewWalks در renderWalkarounds باشد');
  });
});
