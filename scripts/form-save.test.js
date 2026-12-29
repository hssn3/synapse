'use strict';
/**
 * آزمون خودکار ذخیره و بازخوانی فرم روی دیتابیس موقت جدا (Isolated Temp SQLite DB)
 * ==============================================================================
 * هدف:
 *   - ساخت یک دیتابیس SQLite کاملاً مجزا در پوشه موقت سیستم (با VACUUM INTO از روی
 *     اتصال فقط‌خواندنی) تا هیچ رکوردی روی دیتابیس زنده ساخته یا حذف نشود.
 *   - ورود بدون رمز سمت سازمانی (مطابق سیاست محصول) و اجرای مسیر واقعی HTTP ذخیره فرم.
 *   - ساخت فرم با نام «تست» و ثبت رکورد با نام «تست» و سمت فارسی («سرپرستار»)،
 *     ذخیره، بازخوانی از API و دیتابیس موقت، بررسی برابری دقیق تمام فیلدها،
 *     و پاکسازی کامل داده‌ها و فایل موقت در پایان.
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

describe('ذخیره و بازخوانی فرم روی دیتابیس موقت جدا (Isolated Form Save)', () => {
  let server = null;
  let baseUrl = '';
  let sessionCookie = '';
  let activeUser = null;
  let activeRole = '';
  let formService = null;

  const createdFormIds = [];
  const createdSubmissionIds = [];
  const testSlug = `test-form-save-${process.pid}-${Date.now()}`;

  async function apiRequest(method, urlPath, { body } = {}) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(sessionCookie ? { cookie: sessionCookie } : {}),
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

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    // انتخاب یک کاربر سمت غیرتوسعه‌دهنده (ورود بدون رمز) مرتبط با دیتابیس موقت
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
        WHERE ${roleExpr} NOT IN ('super_admin', 'developer')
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

    // ورود بدون رمز (کاشی سمت) مطابق رفتار محصول
    const loginRes = await fetch(`${baseUrl}/api/entry/role-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user_id: activeUser.id }),
    });
    assert.equal(loginRes.status, 200, 'ورود بدون رمز سمت سازمانی باید وضعیت ۲۰۰ برگرداند');

    const cookieName = require('../src/config/app').jwt.cookieName;
    sessionCookie = extractCookie(loginRes, cookieName);

    const meRes = await apiRequest('GET', '/api/auth/me');
    assert.equal(meRes.status, 200, 'مسیر /api/auth/me پس از ورود باید ۲۰۰ بدهد');
    const meUser = (meRes.json && meRes.json.user) || {};
    activeUser.hospital_id = meUser.hospital_id || activeUser.hospital_id || preferredHospitalId;
    activeRole = meUser.role_code || meUser.role || activeUser.role_code || 'admin';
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
        record_name: { type: 'string', title: 'نام فرم' },
        role_title: { type: 'string', title: 'سمت' },
        unit_title: { type: 'string', title: 'واحد' },
        notes: { type: 'string', title: 'توضیحات' },
        score: { type: 'number', minimum: 0, maximum: 100 },
      },
    };

    const created = await formService.createNewForm(activeUser.hospital_id, {
      slug: testSlug,
      title: 'تست',
      description: 'فرم آزمایشی برای بررسی ذخیره و بازخوانی کامل فیلدها',
      category: 'quality',
      createdBy: activeUser.id,
      initial_schema: schema,
    });

    assert.ok(created && created.id, 'ساخت فرم موقت «تست» باید شناسه معتبر برگرداند');
    createdFormIds.push(created.id);

    const aclRoles = Array.from(new Set([activeRole, 'head_nurse']));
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
      notes: 'ذخیره و بازخوانی خودکار روی دیتابیس موقت',
      score: 95,
    };

    const submitRes = await apiRequest('POST', `/api/forms/${testSlug}/submit`, { body: payload });
    assert.equal(submitRes.status, 201, `ثبت فرم باید وضعیت ۲۰۱ بدهد (پاسخ: ${submitRes.text})`);
    assert.ok(submitRes.json && submitRes.json.submissionId, 'پاسخ ثبت باید submissionId داشته باشد');
    assert.equal(submitRes.json.status, 'submitted');
    assert.equal(submitRes.json.version, 1);

    const submissionId = submitRes.json.submissionId;
    createdSubmissionIds.push(submissionId);

    // بازخوانی از مسیر HTTP
    const listRes = await apiRequest('GET', `/api/forms/${testSlug}/submissions`);
    assert.equal(listRes.status, 200, 'خواندن فهرست ثبت‌های فرم باید وضعیت ۲۰۰ بدهد');
    const entries = parseSubmissionList(listRes.json);
    const savedViaApi = entries.find((item) => String(item.id) === String(submissionId));
    assert.ok(savedViaApi, 'رکورد ذخیره‌شده باید در فهرست بازخوانی API موجود باشد');

    const apiData = parseSubmissionData(savedViaApi);
    assert.deepEqual(apiData, payload, 'تمام فیلدهای بازخوانی‌شده از API باید دقیقاً برابر داده ارسالی باشند');

    // بازخوانی مستقیم از دیتابیس موقت SQLite
    const dbRow = getDb()
      .prepare('SELECT id, form_id, status, data_json FROM form_submissions WHERE id = ?')
      .get(submissionId);
    assert.ok(dbRow, 'رکورد باید در جدول form_submissions دیتابیس موقت ذخیره شده باشد');
    assert.equal(dbRow.status, 'submitted');
    assert.deepEqual(
      JSON.parse(dbRow.data_json),
      payload,
      'تمام فیلدهای ذخیره‌شده در دیتابیس موقت باید دقیقاً برابر داده ارسالی باشند'
    );
  });

  it('۳. ذخیره و بازخوانی روی فرم استاندارد موجود سامانه (monthly-program) در دیتابیس موقت', async () => {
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

  it('۴. پاکسازی فقط داده‌های موقت همین آزمون و اثبات دست‌نخوردگی کامل دیتابیس زنده', () => {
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
