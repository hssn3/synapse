'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const SHIFT_SCHEDULE_PATH = path.join(ROOT, 'public/js/shift-schedule.js');
const { db } = require('../src/config/database-sqlite');

function createShiftSandbox({ permissions = [], apiOverrides = {} } = {}) {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
    ssStaffForm: { innerHTML: '' },
  };
  const calls = {
    hnMyWards: 0,
    nursingHierarchy: 0,
    shiftUnits: 0,
    shiftStaffList: [],
    shiftSchedule: [],
  };
  const win = {};
  const sandbox = {
    window: win,
    $: (id) => dom[id] || (dom[id] = { innerHTML: '', textContent: '', value: '', style: {} }),
    document: {
      getElementById: (id) => dom[id] || null,
      querySelectorAll: () => [],
    },
    S: {
      user: {
        role: 'test',
        permissions,
      },
    },
    ic: () => '',
    fa: (n) => String(n),
    todayJalali: () => ({ jy: 1405, jm: 10, jd: 10 }),
    toGregorian: () => ({ gy: 2026, gm: 12, gd: 31 }),
    toast: () => {},
    API: Object.assign(
      {
        hnMyWards: async () => {
          calls.hnMyWards += 1;
          return { wards: [] };
        },
        nursingHierarchy: async () => {
          calls.nursingHierarchy += 1;
          return { wards: [{ id: 'w1', title: 'اورژانس' }] };
        },
        shiftUnits: async () => {
          calls.shiftUnits += 1;
          return {
            can_manage: permissions.includes('manage_nursing_hierarchy'),
            units: [{ id: 'u1', title: 'دفتر پرستاری', kind: 'ستادی' }],
          };
        },
        shiftStaffList: async (ward) => {
          calls.shiftStaffList.push(ward);
          return {
            ward,
            staff: [
              {
                id: 'st_test_1',
                first_name: 'تست',
                last_name: 'پرستار ۱',
                gender: 'زن',
                personnel_code: 'T-101',
                mobile: '09120001122',
                position: 'پرستار',
                years_experience: 4,
                monthly_hour_quota: 169,
              },
            ],
            can_edit: permissions.includes('manage_nursing_hierarchy'),
          };
        },
        shiftSchedule: async (ward, year, month) => {
          calls.shiftSchedule.push({ ward, year, month });
          return {
            schedule: { ward, jalali_year: year, jalali_month: month, days: 30, holidays: [], custom_rows: [] },
            staff: [],
            headcount: {},
            settings: { hour_m: 6, clock_m: '07-13', hour_e: 6, clock_e: '13-19', hour_n: 12, clock_n: '19-07', hour_h: 6 },
            can_edit: permissions.includes('manage_nursing_hierarchy'),
          };
        },
      },
      apiOverrides
    ),
  };

  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(SHIFT_SCHEDULE_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'shift-schedule.js' });
  return { win, dom, calls };
}

describe('تست رگرسیون: جلوگیری از فراخوانی ۴۰۳ بخش #staffshift برای مدیر بهبود کیفیت و سمت‌های فاقد دسترسی شیفت', () => {
  it('۱. مدیر بهبود کیفیت بدون دسترسی شیفت، هیچ فراخوانی به /shift/units، /shift/staff و /shift/schedule نمی‌زند و پیام فارسی روشن می‌بیند', async () => {
    const qcmRow = db.prepare('SELECT permissions FROM roles WHERE code = ?').get('quality_control_manager');
    assert.ok(qcmRow, 'سمت quality_control_manager باید در پایگاه داده موجود باشد');
    const qcmPerms = JSON.parse(qcmRow.permissions || '[]');
    assert.equal(qcmPerms.includes('manage_nursing_hierarchy'), false, 'دسترسی مدیر بهبود کیفیت نباید تغییر کرده باشد');
    assert.equal(qcmPerms.includes('view_nursing_hierarchy'), false, 'دسترسی مدیر بهبود کیفیت نباید تغییر کرده باشد');

    const { win, dom, calls } = createShiftSandbox({
      permissions: qcmPerms,
      apiOverrides: {
        shiftStaffList: async () => {
          calls.shiftStaffList.push('FORBIDDEN_CALL');
          throw new Error('403 دسترسی ندارید');
        },
        shiftSchedule: async () => {
          calls.shiftSchedule.push('FORBIDDEN_CALL');
          throw new Error('403 دسترسی ندارید');
        },
      },
    });

    await win.renderShiftSchedule();

    assert.equal(calls.hnMyWards, 1, 'فقط بررسی بخش‌های سرپرستاری کاربر انجام می‌شود');
    assert.equal(calls.nursingHierarchy, 0, 'نباید درخواست سلسله‌مراتب پرستاری زده شود');
    assert.equal(calls.shiftUnits, 0, 'نباید درخواست /shift/units برای سمت بدون manage_nursing_hierarchy زده شود');
    assert.equal(calls.shiftStaffList.length, 0, 'نباید هیچ درخواستی به /api/shift/staff زده شود');
    assert.equal(calls.shiftSchedule.length, 0, 'نباید هیچ درخواستی به /api/shift/schedule زده شود');

    assert.match(dom.content.innerHTML, /id="ssNoAccessPanel"/, 'پنل پیام عدم دسترسی باید رندر شود');
    assert.match(dom.content.innerHTML, /دسترسی به پرسنل و برنامه‌ی شیفت محدود است/, 'عنوان فارسی عدم دسترسی باید روشن باشد');
    assert.match(dom.content.innerHTML, /سمت شما دسترسی مشاهده یا مدیریت پرسنل و برنامه‌ی شیفت ندارد/, 'توضیح فارسی عدم دسترسی باید نمایش داده شود');
    assert.equal(dom.content.innerHTML.includes('403'), false, 'خطای خام ۴۰۳ نباید نمایش داده شود');
  });

  it('۲. مدیر پرستاری با دسترسی کامل شیفت، تمام بخش‌ها از جمله دفتر پرستاری و داده‌های پرسنل/برنامه را بدون خطا می‌بیند', async () => {
    const ndRow = db.prepare('SELECT permissions FROM roles WHERE code = ?').get('nursing_director');
    assert.ok(ndRow, 'سمت nursing_director باید در پایگاه داده موجود باشد');
    const ndPerms = JSON.parse(ndRow.permissions || '[]');
    assert.equal(ndPerms.includes('manage_nursing_hierarchy'), true, 'مدیر پرستاری باید manage_nursing_hierarchy داشته باشد');

    const { win, dom, calls } = createShiftSandbox({ permissions: ndPerms });
    await win.renderShiftSchedule();

    assert.equal(calls.nursingHierarchy, 1);
    assert.equal(calls.shiftUnits, 1);
    assert.equal(calls.shiftStaffList.length, 1);
    assert.equal(calls.shiftSchedule.length, 1);
    assert.ok(dom.content.innerHTML.includes('دفتر پرستاری'), 'دکمه واحد دفتر پرستاری باید برای مدیر پرستاری رندر شود');
    assert.ok(dom.content.innerHTML.includes('اورژانس'), 'دکمه بخش پرستاری باید برای مدیر پرستاری رندر شود');
    assert.equal(dom.content.innerHTML.includes('ssNoAccessPanel'), false);
  });

  it('۳. سمت دارای مشاهده خواندنی پرستاری (سوپروایزر بالینی) واحدهای دلخواه غیرمجاز را نمی‌گیرد تا ۴۰۳ نخورد', async () => {
    const supRow = db.prepare('SELECT permissions FROM roles WHERE code = ?').get('clinical_supervisor');
    assert.ok(supRow);
    const supPerms = JSON.parse(supRow.permissions || '[]');
    assert.equal(supPerms.includes('view_nursing_hierarchy'), true);
    assert.equal(supPerms.includes('manage_nursing_hierarchy'), false);

    const { win, dom, calls } = createShiftSandbox({ permissions: supPerms });
    await win.renderShiftSchedule();

    assert.equal(calls.nursingHierarchy, 1);
    assert.equal(calls.shiftUnits, 0, 'واحدهای دلخواه فقط ویژه manage_nursing_hierarchy است');
    assert.deepEqual(calls.shiftStaffList, ['اورژانس']);
    assert.equal(calls.shiftSchedule.length, 1);
    assert.equal(dom.content.innerHTML.includes('دفتر پرستاری'), false, 'واحد غیرمجاز نباید به دکمه‌های سوپروایزر اضافه شود');
  });

  it('۴. باندل تولیدی modules.bundle.js شامل اصلاح گارد دسترسی #staffshift است', () => {
    const bundlePath = path.join(ROOT, 'public/dist/modules.bundle.js');
    if (fs.existsSync(bundlePath)) {
      const bundle = fs.readFileSync(bundlePath, 'utf8');
      assert.ok(bundle.includes('ssNoAccessPanel'), 'modules.bundle.js باید شامل پیام دسترسی #staffshift باشد');
      assert.ok(bundle.includes('if (canManageNrs)'), 'modules.bundle.js باید شامل شرط canManageNrs برای shiftUnits باشد');
    }
  });
});
