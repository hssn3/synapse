'use strict';
/**
 * آزمون خودکار ذخیره، ویرایش، اعتبارسنجی و بازخوانی فرم روی دیتابیس موقت جدا
 * (Isolated Temp SQLite DB)
 * ==============================================================================
 * هدف:
 *   - ساخت یک دیتابیس SQLite کاملاً مجزا در پوشه موقت سیستم (با VACUUM INTO از روی
 *     اتصال فقط‌خواندنی) تا هیچ رکوردی روی دیتابیس زنده ساخته یا حذف نشود.
 *   - ورود بدون رمز سمت سازمانی (مطابق سیاست محصول) و اجرای مسیر واقعی HTTP فرم.
 *   - ساخت فرم با نام «تست» و ثبت رکورد با نام «تست» و سمت فارسی («سرپرستار»)،
 *     ذخیره و بازخوانی از API و دیتابیس موقت و بررسی برابری دقیق فیلدهای کلیدی.
 *   - ویرایش ساختار فرم (نسخه ۲) و ویرایش وضعیت رکورد (بازبینی/تأیید توسط سمت دیگر)
 *     و بازخوانی دوباره از API و دیتابیس موقت.
 *   - بررسی رد شدن داده‌های نامعتبر (نبود فیلد الزامی، عدد خارج از بازه، تاریخ شمسی
 *     نامعتبر، client_token نامعتبر، و رد بازبینی بدون دلیل) بدون درج در دیتابیس.
 *   - پاکسازی کامل فقط داده‌های موقت همین آزمون و اثبات دست‌نخوردگی دیتابیس زنده.
 *
 * اجرا:
 *   npm run test:form-save
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { once } = require('node:events');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const REPO_ROOT = path.resolve(__dirname, '..');
const LIVE_DB = path.join(REPO_ROOT, 'database', 'hospital.db');

// ---------------------------------------------------------------------------
// ۱) ایزولاسیون کامل دیتابیس پیش از هر require از src/
// ---------------------------------------------------------------------------
const TEMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-form-save-'));
const TEMP_DB_DIR = path.join(TEMP_ROOT, 'database');
const TEMP_DB = path.join(TEMP_DB_DIR, 'hospital.db');

process.env.DATA_DIR = TEMP_ROOT;
process.env.DB_DIR = TEMP_DB_DIR;
process.env.UPLOAD_DIR = path.join(TEMP_ROOT, 'uploads');
process.env.BACKUP_DIR = path.join(TEMP_ROOT, 'backups');

function prepareIsolatedTempDb() {
  if (!fs.existsSync(LIVE_DB)) {
    throw new Error(`دیتابیس مبنا برای تهیه کپی موقت پیدا نشد: ${LIVE_DB}`);
  }
  fs.mkdirSync(TEMP_DB_DIR, { recursive: true });
  fs.mkdirSync(process.env.UPLOAD_DIR, { recursive: true });
  fs.mkdirSync(process.env.BACKUP_DIR, { recursive: true });

  const Database = require('better-sqlite3');
  const src = new Database(LIVE_DB, { readonly: true });
  try {
    const escaped = TEMP_DB.replace(/\\/g, '/').replace(/'/g, "''");
    src.exec(`VACUUM INTO '${escaped}'`);
  } finally {
    src.close();
  }
}

prepareIsolatedTempDb();

function getDb() {
  return require('../src/config/database-sqlite').db;
}

function extractCookie(res, cookieName) {
  const all = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')];
  const found = all
    .map((c) => String(c || '').split(';')[0])
    .find((c) => c.startsWith(`${cookieName}=`));
  if (!found) {
    throw new Error(`کوکی نشست (${cookieName}) در پاسخ ورود یافت نشد`);
  }
  return found;
}

function parseSubmissionList(json) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.submissions)) return json.submissions;
  if (json && Array.isArray(json.items)) return json.items;
  if (json && Array.isArray(json.data)) return json.data;
  return [];
}

function parseSubmissionData(entry) {
  if (!entry) return null;
  if (entry.data && typeof entry.data === 'object') return entry.data;
  if (typeof entry.data_json === 'string') return JSON.parse(entry.data_json);
  return null;
}

describe('ذخیره، ویرایش، اعتبارسنجی و بازخوانی فرم روی دیتابیس موقت جدا (Isolated Form Save)', () => {
  let server = null;
  let baseUrl = '';
  let sessionCookie = '';
  let reviewerCookie = '';
  let activeUser = null;
  let activeRole = '';
  let reviewerUser = null;
  let reviewerRole = '';
  let formService = null;

  let createdFormId = null;
  let firstSubmissionId = null;
  const createdFormIds = [];
  const createdSubmissionIds = [];
  const testSlug = `test-form-save-${process.pid}-${Date.now()}`;

  async function apiRequest(method, urlPath, { body, cookie } = {}) {
    const authCookie = cookie !== undefined ? cookie : sessionCookie;
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(authCookie ? { cookie: authCookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch (_) {
      json = null;
    }
    return { status: res.status, json, text };
  }

  before(async () => {
    // گارد fail-closed: اطمینان از اینکه مسیر دیتابیس قطعاً روی فایل موقت است نه دیتابیس زنده
    const paths = require('../src/config/paths');
    assert.equal(
      path.resolve(paths.dbPath),
      path.resolve(TEMP_DB),
      'ایزولاسیون دیتابیس برقرار نشد: مسیر فعال برابر با دیتابیس موقت نیست'
    );
    assert.notEqual(
      path.resolve(paths.dbPath),
      path.resolve(LIVE_DB),
      'خطای بحرانی: مسیر دیتابیس نباید به دیتابیس زنده اشاره کند'
    );

    formService = require('../src/modules/forms/form.service');

    require('express-async-errors');
    const express = require('express');
    const cookieParser = require('cookie-parser');
    const app = express();
    app.use(cookieParser());
    app.use(express.json({ limit: '2mb' }));
    app.use(express.urlencoded({ extended: true, limit: '2mb' }));
    app.use('/api/auth', require('../src/routes/auth'));
    app.use('/api/entry', require('../src/routes/entry'));
    app.use('/api', require('../src/modules'));

    // میان‌افزار خطا هم‌راستا با src/app.js برای بررسی دقیق پاسخ‌های اعتبارسنجی
    app.use((err, _req, res, _next) => {
      if (err && err.name === 'ZodError') {
        return res.status(400).json({ error: 'داده‌های ورودی نامعتبر است', issues: err.issues || err.errors });
      }
      if (err && Number.isInteger(err.status)) {
        return res.status(err.status).json({ error: err.message || 'خطای درخواست' });
      }
      const msg = String((err && err.message) || '');
      if (/همخوانی ندارند|معتبر نیست|باید .* باشد|الزامی|نامعتبر/.test(msg)) {
        return res.status(400).json({ error: msg });
      }
      return res.status(500).json({ error: msg || 'خطای داخلی سرور' });
    });

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // انتخاب کاربر سمت غیرتوسعه‌دهنده (ورود بدون رمز) مرتبط با دیتابیس موقت
    const db = getDb();
    const userCols = new Set(db.prepare('PRAGMA table_info(users)').all().map((c) => c.name));
    const hasHospitalId = userCols.has('hospital_id');
    const activeClause = userCols.has('is_active')
      ? 'AND u.is_active = 1'
      : (userCols.has('active') ? 'AND u.active = 1' : '');

    let joinClause = '';
    let roleExpr = "''";
    if (userCols.has('role_code')) {
      roleExpr = 'u.role_code';
    } else if (userCols.has('role')) {
      roleExpr = 'u.role';
    } else if (userCols.has('role_id')) {
      const roleCols = new Set(db.prepare('PRAGMA table_info(roles)').all().map((c) => c.name));
      const rc = roleCols.has('code')
        ? 'code'
        : (roleCols.has('role_code') ? 'role_code' : (roleCols.has('slug') ? 'slug' : 'name'));
      joinClause = 'JOIN roles r ON r.id = u.role_id';
      roleExpr = `r.${rc}`;
    }

    const monthlyForm = db.prepare("SELECT hospital_id FROM forms WHERE slug = 'monthly-program' LIMIT 1").get();
    const preferredHospitalId = monthlyForm ? monthlyForm.hospital_id : null;
    const hospitalSelect = hasHospitalId ? 'u.hospital_id' : 'NULL AS hospital_id';

    if (hasHospitalId && preferredHospitalId) {
      activeUser = db.prepare(`
        SELECT u.id, ${roleExpr} AS role_code, ${hospitalSelect}
        FROM users u
        ${joinClause}
        WHERE u.hospital_id = ?
          ${activeClause}
          AND ${roleExpr} IN ('admin', 'hospital_admin', 'quality_director', 'hospital_manager', 'head_nurse')
        ORDER BY CASE ${roleExpr}
          WHEN 'admin' THEN 1
          WHEN 'hospital_admin' THEN 2
          WHEN 'quality_director' THEN 3
          WHEN 'hospital_manager' THEN 4
          WHEN 'head_nurse' THEN 5
          ELSE 6
        END
        LIMIT 1
      `).get(preferredHospitalId);
    }

    if (!activeUser) {
      activeUser = db.prepare(`
        SELECT u.id, ${roleExpr} AS role_code, ${hospitalSelect}
        FROM users u
        ${joinClause}
        WHERE ${roleExpr} NOT IN ('super_admin', 'developer', 'anonymous_reporter')
          ${activeClause}
        ORDER BY CASE ${roleExpr}
          WHEN 'admin' THEN 1
          WHEN 'hospital_admin' THEN 2
          WHEN 'quality_director' THEN 3
          WHEN 'hospital_manager' THEN 4
          WHEN 'head_nurse' THEN 5
          ELSE 6
        END
        LIMIT 1
      `).get();
    }

    assert.ok(activeUser && activeUser.id, 'کاربر معتبر سمت سازمانی در دیتابیس موقت یافت نشد');

    const cookieName = require('../src/config/app').jwt.cookieName;

    // ورود بدون رمز (کاشی سمت) مطابق رفتار محصول
    const loginRes = await fetch(`${baseUrl}/api/entry/role-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_id: activeUser.id }),
    });
    assert.equal(loginRes.status, 200, 'ورود بدون رمز سمت سازمانی باید وضعیت ۲۰۰ برگرداند');
    sessionCookie = extractCookie(loginRes, cookieName);

    const meRes = await apiRequest('GET', '/api/auth/me');
    assert.equal(meRes.status, 200, 'مسیر /api/auth/me پس از ورود باید ۲۰۰ بدهد');
    const meUser = (meRes.json && meRes.json.user) || {};
    activeUser.hospital_id = meUser.hospital_id || activeUser.hospital_id || preferredHospitalId;
    activeRole = meUser.role_code || meUser.role || activeUser.role_code || 'admin';

    // انتخاب کاربر دوم (بازبین) در همان بیمارستان برای بررسی ویرایش وضعیت/بازبینی رکورد
    if (hasHospitalId && activeUser.hospital_id) {
      reviewerUser = db.prepare(`
        SELECT u.id, ${roleExpr} AS role_code, ${hospitalSelect}
        FROM users u
        ${joinClause}
        WHERE u.hospital_id = ?
          AND u.id != ?
          ${activeClause}
          AND ${roleExpr} NOT IN ('super_admin', 'developer', 'anonymous_reporter')
        ORDER BY CASE ${roleExpr}
          WHEN 'nursing_director' THEN 1
          WHEN 'quality_control_manager' THEN 2
          WHEN 'clinical_supervisor' THEN 3
          WHEN 'head_nurse' THEN 4
          ELSE 5
        END
        LIMIT 1
      `).get(activeUser.hospital_id, activeUser.id);
    }

    assert.ok(reviewerUser && reviewerUser.id, 'کاربر دوم برای بررسی بازبینی/ویرایش وضعیت در دیتابیس موقت یافت نشد');

    const reviewerLoginRes = await fetch(`${baseUrl}/api/entry/role-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_id: reviewerUser.id }),
    });
    assert.equal(reviewerLoginRes.status, 200, 'ورود بدون رمز سمت بازبین باید وضعیت ۲۰۰ برگرداند');
    reviewerCookie = extractCookie(reviewerLoginRes, cookieName);
    reviewerRole = reviewerUser.role_code;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      getDb().close();
    } catch (_) {}
    try {
      fs.rmSync(TEMP_ROOT, { recursive: true, force: true });
    } catch (_) {}
  });

  it('۱. ساخت فرم با نام «تست» و فیلد سمت فارسی روی دیتابیس موقت و بازخوانی ساختار آن', async () => {
    const schema = {
      title: 'تست',
      type: 'object',
      required: ['record_name', 'role_title'],
      properties: {
        record_name: { type: 'string', minLength: 1, title: 'نام فرم' },
        role_title: { type: 'string', minLength: 1, title: 'سمت' },
        unit_title: { type: 'string', title: 'واحد' },
        entry_date: { type: 'string', format: 'jalali-date', title: 'تاریخ ثبت' },
        notes: { type: 'string', title: 'توضیحات' },
        score: { type: 'number', minimum: 0, maximum: 100, title: 'امتیاز' },
      },
    };

    const created = await formService.createNewForm(activeUser.hospital_id, {
      slug: testSlug,
      title: 'تست',
      description: 'فرم آزمایشی برای بررسی ذخیره، ویرایش، اعتبارسنجی و بازخوانی کامل فیلدها',
      category: 'quality',
      createdBy: activeUser.id,
      initial_schema: schema,
    });

    assert.ok(created && created.id, 'ساخت فرم موقت «تست» باید شناسه معتبر برگرداند');
    createdFormId = created.id;
    createdFormIds.push(created.id);

    const aclRoles = Array.from(new Set([activeRole, reviewerRole, 'head_nurse']));
    await formService.updateFormAcl(
      created.id,
      aclRoles.map((roleCode) => ({
        role_code: roleCode,
        can_view: 1,
        can_fill: 1,
        can_edit: 1,
        can_approve: 1,
        can_delete: 1,
        field_rules: {},
      }))
    );

    const fetched = await apiRequest('GET', `/api/forms/${testSlug}`);
    assert.equal(fetched.status, 200, 'بازخوانی ساختار فرم ساخته‌شده باید وضعیت ۲۰۰ بدهد');
    assert.equal(fetched.json.slug, testSlug);
    assert.equal(fetched.json.title, 'تست');
    assert.equal(fetched.json.category, 'quality');
    assert.equal(fetched.json.version.version_number, 1);
    assert.equal(fetched.json.version.schema.title, 'تست');
    assert.deepEqual(fetched.json.version.schema.required, ['record_name', 'role_title']);
  });

  it('۲. ذخیره رکورد با نام «تست» و سمت فارسی («سرپرستار») و بررسی برابری دقیق در بازخوانی API و DB موقت', async () => {
    const payload = {
      record_name: 'تست',
      role_title: 'سرپرستار',
      unit_title: 'واحد آزمایشی',
      entry_date: '1405/10/08',
      notes: 'ذخیره و بازخوانی خودکار روی دیتابیس موقت',
      score: 95,
    };

    const submitRes = await apiRequest('POST', `/api/forms/${testSlug}/submit`, { body: payload });
    assert.equal(submitRes.status, 201, `ثبت فرم باید وضعیت ۲۰۱ بدهد (پاسخ: ${submitRes.text})`);
    assert.ok(submitRes.json && submitRes.json.submissionId, 'پاسخ ثبت باید submissionId داشته باشد');
    assert.equal(submitRes.json.status, 'submitted');
    assert.equal(submitRes.json.version, 1);

    firstSubmissionId = submitRes.json.submissionId;
    createdSubmissionIds.push(firstSubmissionId);

    // بازخوانی از مسیر HTTP
    const listRes = await apiRequest('GET', `/api/forms/${testSlug}/submissions`);
    assert.equal(listRes.status, 200, 'خواندن فهرست ثبت‌های فرم باید وضعیت ۲۰۰ بدهد');
    const entries = parseSubmissionList(listRes.json);
    const savedViaApi = entries.find((item) => String(item.id) === String(firstSubmissionId));
    assert.ok(savedViaApi, 'رکورد ذخیره‌شده باید در فهرست بازخوانی API موجود باشد');

    const apiData = parseSubmissionData(savedViaApi);
    assert.deepEqual(apiData, payload, 'تمام فیلدهای بازخوانی‌شده از API باید دقیقاً برابر داده ارسالی باشند');

    // بازخوانی مستقیم از دیتابیس موقت SQLite
    const dbRow = getDb()
      .prepare('SELECT id, form_id, status, data_json FROM form_submissions WHERE id = ?')
      .get(firstSubmissionId);
    assert.ok(dbRow, 'رکورد باید در جدول form_submissions دیتابیس موقت ذخیره شده باشد');
    assert.equal(dbRow.status, 'submitted');
    assert.deepEqual(
      JSON.parse(dbRow.data_json),
      payload,
      'تمام فیلدهای ذخیره‌شده در دیتابیس موقت باید دقیقاً برابر داده ارسالی باشند'
    );
  });

  it('۳. ویرایش و بازخوانی دوباره: انتشار نسخه ۲ فرم، ثبت رکورد جدید و ویرایش وضعیت بازبینی رکورد اول', async () => {
    // الف) ویرایش ساختار فرم (نسخه ۲) و بازخوانی از API
    const editedSchema = {
      title: 'تست — نسخه ویرایش‌شده',
      type: 'object',
      required: ['record_name', 'role_title', 'edit_reason'],
      properties: {
        record_name: { type: 'string', minLength: 1, title: 'نام فرم' },
        role_title: { type: 'string', minLength: 1, title: 'سمت' },
        unit_title: { type: 'string', title: 'واحد' },
        entry_date: { type: 'string', format: 'jalali-date', title: 'تاریخ ثبت' },
        edit_reason: { type: 'string', minLength: 2, title: 'علت ویرایش' },
        notes: { type: 'string', title: 'توضیحات' },
        score: { type: 'number', minimum: 0, maximum: 100, title: 'امتیاز' },
      },
    };

    const publishedV2 = await formService.publishNewVersion(createdFormId, {
      schema: editedSchema,
      ui_schema: { order: ['record_name', 'role_title', 'edit_reason', 'unit_title', 'entry_date', 'score', 'notes'] },
      createdBy: activeUser.id,
    });
    assert.equal(publishedV2.versionNumber, 2, 'انتشار ویرایش ساختار فرم باید نسخه ۲ را بسازد');

    const refetchedForm = await apiRequest('GET', `/api/forms/${testSlug}`);
    assert.equal(refetchedForm.status, 200, 'بازخوانی فرم پس از ویرایش باید ۲۰۰ بدهد');
    assert.equal(refetchedForm.json.version.version_number, 2, 'نسخه فعال فرم پس از ویرایش باید ۲ باشد');
    assert.equal(refetchedForm.json.version.schema.title, 'تست — نسخه ویرایش‌شده');
    assert.deepEqual(refetchedForm.json.version.schema.required, ['record_name', 'role_title', 'edit_reason']);
    assert.ok(refetchedForm.json.version.schema.properties.edit_reason, 'فیلد جدید edit_reason باید در نسخه ویرایش‌شده موجود باشد');

    // ثبت رکورد تحت نسخه ویرایش‌شده و بازخوانی مجدد
    const editedPayload = {
      record_name: 'تست ویرایش‌شده',
      role_title: 'مدیر پرستاری',
      unit_title: 'واحد کنترل کیفیت',
      entry_date: '1405/10/09',
      edit_reason: 'بروزرسانی فیلدها و آزمون بازخوانی مجدد',
      notes: 'ثبت روی نسخه ۲ فرم تست',
      score: 88,
    };

    const v2Submit = await apiRequest('POST', `/api/forms/${testSlug}/submit`, { body: editedPayload });
    assert.equal(v2Submit.status, 201, `ثبت رکورد روی نسخه ۲ باید ۲۰۱ بدهد (پاسخ: ${v2Submit.text})`);
    assert.equal(v2Submit.json.version, 2, 'پاسخ ثبت پس از ویرایش فرم باید نسخه ۲ باشد');
    const secondSubmissionId = v2Submit.json.submissionId;
    createdSubmissionIds.push(secondSubmissionId);

    const v2ListRes = await apiRequest('GET', `/api/forms/${testSlug}/submissions`);
    assert.equal(v2ListRes.status, 200);
    const v2SavedApi = parseSubmissionList(v2ListRes.json).find((item) => String(item.id) === String(secondSubmissionId));
    assert.ok(v2SavedApi, 'رکورد ثبت‌شده روی نسخه ویرایش‌شده باید در API دیده شود');
    assert.deepEqual(parseSubmissionData(v2SavedApi), editedPayload, 'فیلدهای نسخه ویرایش‌شده در بازخوانی API باید دقیقاً برابر باشند');

    const v2DbRow = getDb().prepare('SELECT status, data_json FROM form_submissions WHERE id = ?').get(secondSubmissionId);
    assert.ok(v2DbRow);
    assert.deepEqual(JSON.parse(v2DbRow.data_json), editedPayload, 'فیلدهای نسخه ویرایش‌شده در دیتابیس موقت باید دقیقاً برابر باشند');

    // ب) ویرایش وضعیت رکورد اول (بازبینی و تأیید توسط کاربر دوم) و بازخوانی مجدد
    const reviewRes = await apiRequest(
      'POST',
      `/api/forms/${testSlug}/submissions/${firstSubmissionId}/review`,
      { body: { status: 'approved' }, cookie: reviewerCookie }
    );
    assert.equal(reviewRes.status, 200, `تأیید رکورد توسط بازبین باید ۲۰۰ بدهد (پاسخ: ${reviewRes.text})`);
    assert.equal(reviewRes.json.success, true);
    assert.equal(reviewRes.json.status, 'approved');

    const afterReviewList = await apiRequest('GET', `/api/forms/${testSlug}/submissions`, { cookie: reviewerCookie });
    assert.equal(afterReviewList.status, 200);
    const updatedViaApi = parseSubmissionList(afterReviewList.json).find((item) => String(item.id) === String(firstSubmissionId));
    assert.ok(updatedViaApi, 'رکورد اول پس از ویرایش وضعیت باید در API موجود باشد');
    assert.equal(updatedViaApi.status, 'approved', 'وضعیت رکورد در بازخوانی API پس از ویرایش باید approved باشد');

    const updatedDbRow = getDb()
      .prepare('SELECT status, data_json FROM form_submissions WHERE id = ?')
      .get(firstSubmissionId);
    assert.equal(updatedDbRow.status, 'approved', 'وضعیت رکورد در دیتابیس موقت پس از ویرایش باید approved باشد');
  });

  it('۴. رد شدن داده‌های نامعتبر (نبود فیلد الزامی، عدد خارج از بازه، تاریخ نامعتبر، client_token و بازبینی نامعتبر)', async () => {
    const db = getDb();
    const countBefore = db
      .prepare('SELECT COUNT(*) AS n FROM form_submissions WHERE form_id = ?')
      .get(createdFormId).n;

    // الف) نبود فیلدهای الزامی (record_name، role_title، edit_reason)
    const missingReq = await apiRequest('POST', `/api/forms/${testSlug}/submit`, {
      body: { notes: 'داده ناقص بدون فیلدهای الزامی' },
    });
    assert.equal(missingReq.status, 400, `ارسال بدون فیلدهای الزامی باید ۴۰۰ بدهد (دریافتی: ${missingReq.status})`);

    // ب) مقدار عددی خارج از بازه مجاز (score > 100)
    const outOfRange = await apiRequest('POST', `/api/forms/${testSlug}/submit`, {
      body: {
        record_name: 'تست',
        role_title: 'سرپرستار',
        edit_reason: 'آزمون مقدار خارج از بازه',
        score: 250,
      },
    });
    assert.equal(outOfRange.status, 400, `امتیاز خارج از بازه (۲۵۰) باید ۴۰۰ بدهد (دریافتی: ${outOfRange.status})`);

    // پ) تاریخ شمسی نامعتبر
    const badDate = await apiRequest('POST', `/api/forms/${testSlug}/submit`, {
      body: {
        record_name: 'تست',
        role_title: 'سرپرستار',
        edit_reason: 'آزمون تاریخ نامعتبر',
        entry_date: '1405/15/40',
      },
    });
    assert.equal(badDate.status, 400, `تاریخ شمسی نامعتبر باید ۴۰۰ بدهد (دریافتی: ${badDate.status})`);

    // ت) شناسه ضدتکرار (client_token) با قالب نامعتبر
    const badToken = await apiRequest('POST', `/api/forms/${testSlug}/submit`, {
      body: {
        record_name: 'تست',
        role_title: 'سرپرستار',
        edit_reason: 'آزمون توکن نامعتبر',
        client_token: 'invalid token with spaces !!!',
      },
    });
    assert.equal(badToken.status, 400, `client_token نامعتبر باید ۴۰۰ بدهد (دریافتی: ${badToken.status})`);

    // ث) بازبینی نامعتبر: رد رکورد دوم بدون دلیل الزامی (۴۰۰) و بازبینی توسط خود ثبت‌کننده (۴۰۳)
    const secondSubmissionId = createdSubmissionIds[1];
    const rejectWithoutReason = await apiRequest(
      'POST',
      `/api/forms/${testSlug}/submissions/${secondSubmissionId}/review`,
      { body: { status: 'rejected', rejection_reason: '   ' }, cookie: reviewerCookie }
    );
    assert.equal(rejectWithoutReason.status, 400, `رد پاسخ بدون دلیل باید ۴۰۰ بدهد (دریافتی: ${rejectWithoutReason.status})`);

    const selfReview = await apiRequest(
      'POST',
      `/api/forms/${testSlug}/submissions/${secondSubmissionId}/review`,
      { body: { status: 'approved' }, cookie: sessionCookie }
    );
    assert.equal(selfReview.status, 403, `تأیید پاسخ توسط خود ثبت‌کننده باید ۴۰۳ بدهد (دریافتی: ${selfReview.status})`);

    // ج) بازبینی مجدد رکورد اول که قبلاً تأیید نهایی شده (۴۰۹)
    const doubleReview = await apiRequest(
      'POST',
      `/api/forms/${testSlug}/submissions/${firstSubmissionId}/review`,
      { body: { status: 'rejected', rejection_reason: 'تلاش برای تغییر پس از نهایی‌شدن' }, cookie: reviewerCookie }
    );
    assert.equal(doubleReview.status, 409, `تغییر وضعیت پاسخ نهایی‌شده باید ۴۰۹ بدهد (دریافتی: ${doubleReview.status})`);

    // اطمینان از اینکه هیچ رکورد نامعتبری در دیتابیس موقت درج نشده است
    const countAfter = db
      .prepare('SELECT COUNT(*) AS n FROM form_submissions WHERE form_id = ?')
      .get(createdFormId).n;
    assert.equal(countAfter, countBefore, 'داده‌های نامعتبر نباید هیچ رکوردی در دیتابیس موقت ثبت کرده باشند');
  });

  it('۵. ذخیره و بازخوانی روی فرم استاندارد موجود سامانه (monthly-program) در دیتابیس موقت', async () => {
    const db = getDb();
    const form = db
      .prepare("SELECT id, slug FROM forms WHERE slug = 'monthly-program' AND hospital_id = ? LIMIT 1")
      .get(activeUser.hospital_id);
    assert.ok(form, 'فرم استاندارد monthly-program باید در دیتابیس موقت موجود باشد');

    const published = db
      .prepare(
        "SELECT schema_json FROM form_versions WHERE form_id = ? AND status = 'published' ORDER BY version_number DESC LIMIT 1"
      )
      .get(form.id);
    assert.ok(published, 'فرم monthly-program باید نسخه منتشرشده داشته باشد');

    const schema = JSON.parse(published.schema_json);
    const wardValue = (schema.properties.ward_name && schema.properties.ward_name.enum && schema.properties.ward_name.enum[0]) || 'بخش آزمایشی';
    const monthValue = (schema.properties.month_jalali && schema.properties.month_jalali.enum && schema.properties.month_jalali.enum[0]) || 'مهر';
    const notesValue = 'تست — سرپرستار';

    const payload = {
      ward_name: wardValue,
      month_jalali: monthValue,
      head_nurse_notes: notesValue,
    };

    const submitRes = await apiRequest('POST', `/api/forms/${form.slug}/submit`, { body: payload });
    assert.equal(submitRes.status, 201, `ثبت روی monthly-program باید ۲۰۱ بدهد (پاسخ: ${submitRes.text})`);
    assert.ok(submitRes.json && submitRes.json.submissionId);

    const submissionId = submitRes.json.submissionId;
    createdSubmissionIds.push(submissionId);

    const listRes = await apiRequest('GET', `/api/forms/${form.slug}/submissions`);
    assert.equal(listRes.status, 200);
    const savedViaApi = parseSubmissionList(listRes.json).find((item) => String(item.id) === String(submissionId));
    assert.ok(savedViaApi, 'رکورد ثبت‌شده در monthly-program باید از API قابل بازخوانی باشد');

    const apiData = parseSubmissionData(savedViaApi);
    assert.equal(apiData.ward_name, wardValue);
    assert.equal(apiData.month_jalali, monthValue);
    assert.equal(apiData.head_nurse_notes, notesValue);

    const dbRow = db.prepare('SELECT data_json FROM form_submissions WHERE id = ?').get(submissionId);
    assert.ok(dbRow);
    const dbData = JSON.parse(dbRow.data_json);
    assert.equal(dbData.ward_name, wardValue);
    assert.equal(dbData.month_jalali, monthValue);
    assert.equal(dbData.head_nurse_notes, notesValue);
  });

  it('۶. پاکسازی فقط داده‌های موقت همین آزمون و اثبات دست‌نخوردگی کامل دیتابیس زنده', () => {
    const db = getDb();
    for (const sid of createdSubmissionIds) {
      db.prepare('DELETE FROM form_submissions WHERE id = ?').run(sid);
    }
    for (const fid of createdFormIds) {
      db.prepare('DELETE FROM form_submissions WHERE form_id = ?').run(fid);
      db.prepare('DELETE FROM form_permissions WHERE form_id = ?').run(fid);
      db.prepare('DELETE FROM form_versions WHERE form_id = ?').run(fid);
      db.prepare('DELETE FROM forms WHERE id = ?').run(fid);
    }

    // تأیید حذف کامل داده‌های موقت از دیتابیس موقت
    for (const sid of createdSubmissionIds) {
      const stillThere = db.prepare('SELECT id FROM form_submissions WHERE id = ?').get(sid);
      assert.equal(stillThere, undefined, `رکورد موقت ${sid} باید پاک شده باشد`);
    }
    const formStillThere = db.prepare('SELECT id FROM forms WHERE slug = ?').get(testSlug);
    assert.equal(formStillThere, undefined, 'فرم موقت «تست» باید پاک شده باشد');

    // تأیید دست‌نخوردگی سایر داده‌ها در دیتابیس موقت
    const builtinStillThere = db.prepare("SELECT id FROM forms WHERE slug = 'monthly-program' LIMIT 1").get();
    assert.ok(builtinStillThere, 'سایر فرم‌های دیتابیس نباید حذف شده باشند');

    // تأیید فقط‌خواندنی که هیچ رکورد یا فرمی روی دیتابیس زنده ساخته نشده است
    const Database = require('better-sqlite3');
    const liveReadOnly = new Database(LIVE_DB, { readonly: true });
    try {
      const liveFormCount = liveReadOnly
        .prepare('SELECT COUNT(*) AS n FROM forms WHERE slug = ?')
        .get(testSlug).n;
      assert.equal(liveFormCount, 0, 'هیچ فرم تستی نباید در دیتابیس زنده ساخته شده باشد');

      for (const sid of createdSubmissionIds) {
        const liveSubCount = liveReadOnly
          .prepare('SELECT COUNT(*) AS n FROM form_submissions WHERE id = ?')
          .get(sid).n;
        assert.equal(liveSubCount, 0, 'هیچ رکورد ثبتی نباید در دیتابیس زنده ساخته شده باشد');
      }
    } finally {
      liveReadOnly.close();
    }
  });
});
