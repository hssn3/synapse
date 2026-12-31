'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const KARTABL_PATH = path.join(ROOT, 'public/js/views/collaboration/reports-kartabl.js');
const INDICATOR_SLIDES_PATH = path.join(ROOT, 'public/js/views/quality/indicator-slides-view.js');
const APP_BUNDLE_PATH = path.join(ROOT, 'public/dist/app.bundle.js');
const { db } = require('../src/config/database-sqlite');

function loadRolePermissions(code) {
  const row = db.prepare('SELECT code, title_fa, permissions FROM roles WHERE code = ?').get(code);
  assert.ok(row, `سمت ${code} باید در پایگاه داده موجود باشد`);
  return { code: row.code, title_fa: row.title_fa, permissions: JSON.parse(row.permissions || '[]') };
}

function createKnowledgeSandbox({ permissions = [], apiOverrides = {} } = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const calls = {
    knowledgeList: [],
    knowledgeApprove: [],
    knowledgeReject: [],
    knowledgeDelete: [],
  };
  const sandbox = {
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
    },
    S: {
      page: 'knowledge',
      year: 1405,
      user: { role: 'تست', permissions },
    },
    KNF: 'confirmed',
    canManageDocs: () => permissions.includes('manage_documents'),
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    fa: (n) => String(n),
    ic: () => '',
    faDateTime: (s) => String(s || '—'),
    toast: () => {},
    BTN: { confirmDanger: async () => true },
    API: Object.assign(
      {
        knowledgeList: async (status) => {
          calls.knowledgeList.push(status);
          return {
            items: [
              {
                id: 'kn_test_1',
                title: 'دانش تاییدشده تست اعتباربخشی',
                content: 'محتوای تست بانک دانش دانا برای بررسی دسترسی',
                status: 'confirmed',
                source_type: 'manual',
                author_label: 'تست مسئول کیفیت',
                created_at: '2026-12-31 06:00:00',
              },
            ],
            counts: { confirmed: 1, draft: 0, rejected: 0 },
          };
        },
        knowledgeApprove: async (id) => {
          calls.knowledgeApprove.push(id);
          return { ok: true };
        },
        knowledgeReject: async (id) => {
          calls.knowledgeReject.push(id);
          return { ok: true };
        },
        knowledgeDelete: async (id) => {
          calls.knowledgeDelete.push(id);
          return { ok: true };
        },
      },
      apiOverrides
    ),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(KARTABL_PATH, 'utf8');
  const startIdx = src.indexOf('function knAuthorLabel(');
  assert.ok(startIdx >= 0, 'تابع knAuthorLabel باید در reports-kartabl.js وجود داشته باشد');
  vm.runInContext(src.slice(startIdx), ctx, { filename: 'reports-kartabl.js#knowledge' });
  return { ctx, dom, calls };
}

function createIndicatorSlidesSandbox({ permissions = [], roleCode = 'تست', apiOverrides = {} } = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const calls = {
    indicatorSlides: 0,
    updateIndicatorSlideValues: [],
  };
  const SObj = {
    page: 'indicator_slides',
    year: 1405,
    user: {
      role: roleCode,
      role_code: roleCode,
      hospital_name: 'مرکز درمانی تست',
      permissions,
    },
  };
  const sandbox = {
    window: {
      S: SObj,
      addEventListener: () => {},
    },
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
      fullscreenElement: null,
    },
    S: SObj,
    canonicalRoleCode: (c) => c,
    esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    fa: (n) => String(n),
    ic: () => '',
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
    API: Object.assign(
      {
        indicatorSlides: async () => {
          calls.indicatorSlides += 1;
          return {
            total: 1,
            hospital_name: 'مرکز درمانی تست',
            error_stats: { total_all: 10, year_count: 4, sentinel_count: 0, current_year: 1405 },
            sections: [{ id: 'hospital_macro', title: 'کلان و اورژانس', count: 1 }],
            slides: [
              {
                id: 'sl_test_2',
                slide_number: 2,
                section_id: 'hospital_macro',
                section_title: 'کلان و اورژانس',
                title: 'شاخص تست پذیرش کل بیمارستان',
                slide_text: 'توضیح تست شاخص',
                chart_type: 'bar',
                unit: 'نفر',
                year_from: 1404,
                year_to: 1405,
                headers: ['شاخص', '۱۴۰۴', '۱۴۰۵'],
                data: [['کل پذیرش سالانه (نفر)', 4475, 4850]],
                corrective_actions: '',
              },
            ],
          };
        },
        indicatorSlidesExcelUrl: () => '/api/indicator-slides/export/excel',
        updateIndicatorSlideValues: async (num, body) => {
          calls.updateIndicatorSlideValues.push({ num, body });
          return { ok: true };
        },
      },
      apiOverrides
    ),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(INDICATOR_SLIDES_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'indicator-slides-view.js' });
  return { ctx, dom, calls };
}

describe('تست رگرسیون: جلوگیری از فراخوانی ۴۰۳ بخش‌های #knowledge و #indicator_slides برای سمت‌های فاقد دسترسی', () => {
  const NO_KNOWLEDGE_ROLES = [
    'hospital_president',
    'hr_manager',
    'financial_manager',
    'accounting_manager',
    'nutrition_manager',
    'patient_safety_officer',
    'pharmacist',
    'lab_manager',
    'imaging_manager',
    'blood_bank',
    'disaster_officer',
    'education_supervisor',
    'infection_control_supervisor',
    'nursing_office_assistant',
    'head_nurse',
    'breastfeeding_specialist',
    'social_worker',
  ];

  const NO_INDICATORS_ROLES = [
    'technical_officer',
    'hr_manager',
    'nutrition_manager',
    'occupational_health_officer',
    'environmental_health_officer',
    'patient_safety_officer',
    'medical_equipment_engineer',
    'it_manager',
    'medical_records_manager',
    'logistics_manager',
    'nursing_office_assistant',
    'breastfeeding_specialist',
    'social_worker',
  ];

  it('۱. هر ۱۷ سمت فاقد دسترسی #knowledge (و همه سمت‌های بدون manage_documents) هیچ فراخوانی به /api/assistant/knowledge نمی‌زنند و پنل «دسترسی ندارید» می‌بینند', async () => {
    for (const code of NO_KNOWLEDGE_ROLES) {
      const role = loadRolePermissions(code);
      assert.equal(role.permissions.includes('manage_documents'), false, `دسترسی manage_documents برای ${code} نباید تغییر کرده باشد`);
    }

    const allRoles = db.prepare('SELECT code, title_fa, permissions FROM roles ORDER BY code').all();
    const deniedRoles = allRoles.filter((r) => !JSON.parse(r.permissions || '[]').includes('manage_documents'));
    assert.ok(deniedRoles.length >= 17, `تعداد سمت‌های بدون دسترسی بانک دانش باید حداقل ۱۷ باشد (فعلی: ${deniedRoles.length})`);

    for (const r of deniedRoles) {
      const perms = JSON.parse(r.permissions || '[]');
      const { ctx, dom, calls } = createKnowledgeSandbox({
        permissions: perms,
        apiOverrides: {
          knowledgeList: async () => {
            calls.knowledgeList.push('FORBIDDEN_403');
            throw new Error('403 دسترسی ندارید');
          },
        },
      });

      ctx.renderKnowledge();
      await new Promise((resolve) => setImmediate(resolve));

      assert.equal(calls.knowledgeList.length, 0, `سمت ${r.code} نباید /api/assistant/knowledge را صدا بزند`);
      assert.match(dom.content.innerHTML, /id="knNoAccessPanel"/, `سمت ${r.code} باید پنل عدم دسترسی بانک دانش را ببیند`);
      assert.match(dom.content.innerHTML, /دسترسی ندارید/, `سمت ${r.code} باید پیام فارسی «دسترسی ندارید» را ببیند`);
      assert.equal(dom.content.innerHTML.includes('403'), false, `خطای خام ۴۰۳ نباید برای ${r.code} نمایش داده شود`);
    }
  });

  it('۲. سمت‌های دارای دسترسی #knowledge (مدیر بهبود کیفیت و مدیر پرستاری) دقیقاً مانند قبل کار می‌کنند', async () => {
    for (const code of ['quality_control_manager', 'nursing_director']) {
      const role = loadRolePermissions(code);
      assert.equal(role.permissions.includes('manage_documents'), true, `سمت ${code} باید دسترسی manage_documents داشته باشد`);

      const { ctx, dom, calls } = createKnowledgeSandbox({ permissions: role.permissions });
      ctx.renderKnowledge();
      await new Promise((resolve) => setImmediate(resolve));

      assert.deepEqual(calls.knowledgeList, ['confirmed'], `سمت ${code} باید فهرست بانک دانش را بارگذاری کند`);
      assert.ok(dom.content.innerHTML.includes('دانش تاییدشده تست اعتباربخشی'), `فهرست بانک دانش باید برای ${code} رندر شود`);
      assert.equal(dom.content.innerHTML.includes('knNoAccessPanel'), false, `پنل عدم دسترسی نباید برای ${code} نمایش داده شود`);
    }
  });

  it('۳. هر ۱۳ سمت فاقد دسترسی #indicator_slides (و همه سمت‌های بدون مجوز شاخص) هیچ فراخوانی به /api/indicator-slides نمی‌زنند و پنل «دسترسی ندارید» می‌بینند', async () => {
    const viewPerms = ['view_indicator_slides', 'view_indicators', 'view_bsc', 'manage_indicators'];
    for (const code of NO_INDICATORS_ROLES) {
      const role = loadRolePermissions(code);
      assert.equal(
        viewPerms.some((p) => role.permissions.includes(p)),
        false,
        `دسترسی شاخص‌ها برای ${code} نباید تغییر کرده باشد`
      );
    }

    const allRoles = db.prepare('SELECT code, title_fa, permissions FROM roles ORDER BY code').all();
    const deniedRoles = allRoles.filter((r) => {
      const p = JSON.parse(r.permissions || '[]');
      return !viewPerms.some((vp) => p.includes(vp));
    });
    assert.ok(deniedRoles.length >= 13, `تعداد سمت‌های بدون دسترسی شاخص‌ها باید حداقل ۱۳ باشد (فعلی: ${deniedRoles.length})`);

    for (const r of deniedRoles) {
      const perms = JSON.parse(r.permissions || '[]');
      const { ctx, dom, calls } = createIndicatorSlidesSandbox({
        permissions: perms,
        roleCode: r.code,
        apiOverrides: {
          indicatorSlides: async () => {
            calls.indicatorSlides += 1;
            throw new Error('403 دسترسی ندارید');
          },
        },
      });

      await ctx.renderIndicatorSlidesView();

      assert.equal(calls.indicatorSlides, 0, `سمت ${r.code} نباید /api/indicator-slides را صدا بزند`);
      assert.match(dom.content.innerHTML, /id="islideNoAccessPanel"/, `سمت ${r.code} باید پنل عدم دسترسی شاخص‌ها را ببیند`);
      assert.match(dom.content.innerHTML, /دسترسی ندارید/, `سمت ${r.code} باید پیام فارسی «دسترسی ندارید» را ببیند`);
      assert.equal(dom.content.innerHTML.includes('403'), false, `خطای خام ۴۰۳ نباید برای ${r.code} نمایش داده شود`);
    }
  });

  it('۴. سمت‌های دارای دسترسی #indicator_slides (مدیر بهبود کیفیت، مدیر پرستاری و ریاست بیمارستان) دقیقاً مانند قبل کار می‌کنند', async () => {
    const viewPerms = ['view_indicator_slides', 'view_indicators', 'view_bsc', 'manage_indicators'];
    for (const code of ['quality_control_manager', 'nursing_director', 'hospital_president']) {
      const role = loadRolePermissions(code);
      assert.equal(
        viewPerms.some((p) => role.permissions.includes(p)),
        true,
        `سمت ${code} باید دسترسی شاخص‌ها داشته باشد`
      );

      const { ctx, dom, calls } = createIndicatorSlidesSandbox({ permissions: role.permissions, roleCode: code });
      await ctx.renderIndicatorSlidesView();

      assert.equal(calls.indicatorSlides, 1, `سمت ${code} باید اسلایدهای شاخص را بارگذاری کند`);
      assert.ok(dom.content.innerHTML.includes('شاخص تست پذیرش کل بیمارستان'), `نمای شاخص‌ها باید برای ${code} رندر شود`);
      assert.equal(dom.content.innerHTML.includes('islideNoAccessPanel'), false, `پنل عدم دسترسی نباید برای ${code} نمایش داده شود`);
    }
  });

  it('۵. باندل تولیدی app.bundle.js شامل گارد دسترسی #knowledge و #indicator_slides است', () => {
    assert.ok(fs.existsSync(APP_BUNDLE_PATH), 'فایل public/dist/app.bundle.js باید وجود داشته باشد');
    const bundle = fs.readFileSync(APP_BUNDLE_PATH, 'utf8');
    assert.ok(bundle.includes('knNoAccessPanel'), 'app.bundle.js باید شامل پنل عدم دسترسی #knowledge باشد');
    assert.ok(bundle.includes('if(!canManage)'), 'app.bundle.js باید شامل گارد canManage در renderKnowledge باشد');
    assert.ok(bundle.includes('islideNoAccessPanel'), 'app.bundle.js باید شامل پنل عدم دسترسی #indicator_slides باشد');
    assert.ok(bundle.includes('if (!slidesCanView())'), 'app.bundle.js باید شامل گارد slidesCanView در renderIndicatorSlidesView باشد');
  });
});
