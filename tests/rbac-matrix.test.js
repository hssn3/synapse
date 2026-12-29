/**
 * RBAC Matrix Self-Test Suite — NIST Model & Explicit Acceptance Criteria
 * Tests role × resource × action matrix
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { evaluatePolicy, getUserPermissionSet } = require('../src/modules/rbac/policy-engine');

describe('🛡️ RBAC / ABAC Matrix Enforcement Tests', () => {

  const nurseUser = { id: 'test-nurse-1', role_code: 'nurse', hospital_id: 'hosp-1' };
  const headNurseUser = { id: 'test-hn-1', role_code: 'head_nurse', hospital_id: 'hosp-1' };
  const supervisorUser = { id: 'test-sup-1', role_code: 'supervisor_clinical', hospital_id: 'hosp-1' };
  const adminUser = { id: 'test-adm-1', role_code: 'admin', hospital_id: 'hosp-1' };

  it('۱. پرستار: مشاهده فرم برنامه ماهانه مجاز است (view)', () => {
    const res = evaluatePolicy(nurseUser, 'monthly_program', 'view');
    assert.equal(res.allowed, true);
  });

  it('۲. پرستار: پر کردن فرم برنامه ماهانه مجاز است (fill)', () => {
    const res = evaluatePolicy(nurseUser, 'monthly_program', 'fill');
    assert.equal(res.allowed, true);
  });

  it('۳. پرستار: ویرایش برنامه ماهانه اکیداً ممنوع است (edit -> 403 / DENIED)', () => {
    const res = evaluatePolicy(nurseUser, 'monthly_program', 'edit');
    assert.equal(res.allowed, false, 'پرستار نباید مجوز edit برنامه ماهانه داشته باشد');
  });

  it('۴. پرستار: تایید برنامه ماهانه اکیداً ممنوع است (approve -> 403 / DENIED)', () => {
    const res = evaluatePolicy(nurseUser, 'monthly_program', 'approve');
    assert.equal(res.allowed, false, 'پرستار نباید مجوز approve برنامه ماهانه داشته باشد');
  });

  it('۵. پرستار: حذف برنامه ماهانه اکیداً ممنوع است (delete -> 403 / DENIED)', () => {
    const res = evaluatePolicy(nurseUser, 'monthly_program', 'delete');
    assert.equal(res.allowed, false, 'پرستار نباید مجوز delete برنامه ماهانه داشته باشد');
  });

  it('۶. سرپرستار: ویرایش برنامه ماهانه مجاز است (edit -> ALLOWED)', () => {
    const res = evaluatePolicy(headNurseUser, 'monthly_program', 'edit');
    assert.equal(res.allowed, true);
  });

  it('۷. سرپرستار: تایید برنامه ماهانه مجاز است (approve -> ALLOWED)', () => {
    const res = evaluatePolicy(headNurseUser, 'monthly_program', 'approve');
    assert.equal(res.allowed, true);
  });

  it('۸. سرپرستار: حذف برنامه ماهانه اکیداً ممنوع است (delete -> DENIED)', () => {
    const res = evaluatePolicy(headNurseUser, 'monthly_program', 'delete');
    assert.equal(res.allowed, false, 'سرپرستار نباید مجوز delete برنامه ماهانه داشته باشد');
  });

  it('۹. سوپروایزر بالینی: تایید برنامه ماهانه مجاز است (approve -> ALLOWED)', () => {
    const res = evaluatePolicy(supervisorUser, 'monthly_program', 'approve');
    assert.equal(res.allowed, true);
  });

  it('۱۰. مدیر / ادمین: دسترسی کامل مدیریتی دارد', () => {
    const res = evaluatePolicy(adminUser, 'monthly_program', 'edit');
    assert.equal(res.allowed, true);
  });

  it('۱۱. رفتار Fail-Closed: درخواست منبع تعریف‌نشده حتماً رد می‌شود', () => {
    const res = evaluatePolicy(nurseUser, 'unknown_secret_vault', 'read');
    assert.equal(res.allowed, false);
    assert.ok(res.reason);
  });

  it('۱۲. کاربر بدون لاگین: سریعاً رد می‌شود (Fail-Closed)', () => {
    const res = evaluatePolicy(null, 'monthly_program', 'view');
    assert.equal(res.allowed, false);
  });

  it('۱۳. دریافت کلیدهای مجوز پرستار (getUserPermissionSet): حاوی view و fill و فاقد edit و approve', () => {
    const perms = getUserPermissionSet(nurseUser);
    assert.ok(perms.includes('form:monthly_program:view') || perms.includes('form:monthly-program:view'));
    assert.ok(perms.includes('form:monthly_program:fill') || perms.includes('form:monthly-program:fill'));
    assert.equal(perms.includes('form:monthly_program:edit'), false);
    assert.equal(perms.includes('form:monthly_program:approve'), false);
  });

  it('۱۴. سوپرادمین: دریافت علامت وایلدکارد *', () => {
    const perms = getUserPermissionSet({ id: 'sa-1', role_code: 'superadmin', is_super_admin: 1 });
    assert.deepEqual(perms, ['*']);
  });

  it('۱۵. اندپوینت /api/rbac/my-permissions بدون نشست همچنان 401 برمی‌گرداند و با authRequired محافظت می‌شود', () => {
    const fs = require('fs');
    const path = require('path');
    const { authRequired } = require('../src/middleware/auth');
    const routeSrc = fs.readFileSync(path.join(__dirname, '../src/modules/rbac/rbac.routes.js'), 'utf8');
    assert.match(routeSrc, /router\.get\(['"]\/my-permissions['"]\s*,\s*authRequired\b/);

    let statusCode = null;
    let payload = null;
    let nextCalled = false;
    const req = { cookies: {}, headers: {} };
    const res = {
      status(code) { statusCode = code; return this; },
      json(body) { payload = body; return this; },
    };
    authRequired(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(statusCode, 401);
    assert.ok(payload && payload.error);
  });

  it('۱۶. رگرسیون 401: rbac-guard.js پیش از ورود fetch نمی‌زند و پس از ورود در enterApp همگام می‌شود', async () => {
    const fs = require('fs');
    const path = require('path');
    const vm = require('vm');

    const guardSrc = fs.readFileSync(path.join(__dirname, '../public/js/rbac-guard.js'), 'utf8');
    const loaderSrc = fs.readFileSync(path.join(__dirname, '../public/js/core/06-data-loader.js'), 'utf8');
    assert.match(loaderSrc, /if\s*\(window\.RbacGuard\)\s*RbacGuard\.sync\(\)/);

    const calls = [];
    const sandbox = {
      document: {
        readyState: 'complete',
        addEventListener: () => {},
        querySelectorAll: () => [],
      },
      fetch: async (url, opts) => {
        calls.push({ url, opts });
        return {
          ok: true,
          status: 200,
          json: async () => ({
            user_id: 'u-role-1',
            role_code: 'nurse',
            permissions: ['form:monthly_program:view'],
          }),
        };
      },
      console,
      Set,
      Date,
      String,
    };
    sandbox.window = sandbox;

    vm.runInNewContext(guardSrc, sandbox);
    assert.equal(calls.length, 0, 'پیش از وجود نشست نباید به /api/rbac/my-permissions درخواست ارسال شود');

    sandbox.S = { user: { id: 'u-role-1' } };
    await sandbox.RbacGuard.sync();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/rbac/my-permissions');
    assert.equal(sandbox.can('monthly_program', 'view'), true);
    assert.equal(sandbox.can('monthly_program', 'edit'), false);

    // فراخوان تکراری بلافاصله بعد از enterApp نباید درخواست دوم بی‌مورد بفرستد
    await sandbox.RbacGuard.sync();
    assert.equal(calls.length, 1);
  });
});

