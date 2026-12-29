'use strict';
/**
 * آزمون خودکار پیش‌نمایش فقط‌خواندنی پاک‌سازی رکوردهای QA روی دیتابیس موقت جدا
 * =========================================================================
 * - دیتابیس SQLite کاملاً ایزوله با VACUUM INTO از روی اتصال فقط‌خواندنی ساخته می‌شود.
 * - بدون احراز هویت یا با کاربر غیرتوسعه‌دهنده -> 401.
 * - با احراز هویت پنل توسعه‌دهنده (superAdminRequired) -> 200 با شمارش دقیق رکوردهای «تست»،
 *   عدم شمارش رکوردهای عادی، عدم افشای محتوا/نام شخص/بیمارستان، و اثبات نبود مسیر حذف
 *   و عدم حذف هیچ رکوردی در کل دیتابیس.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { once } = require('node:events');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const REPO_ROOT = path.resolve(__dirname, '..');
const LIVE_DB = path.join(REPO_ROOT, 'database', 'hospital.db');

const TEMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-qa-preview-'));
const TEMP_DB_DIR = path.join(TEMP_ROOT, 'database');
const TEMP_DB = path.join(TEMP_DB_DIR, 'hospital.db');

process.env.DATA_DIR = TEMP_ROOT;
process.env.DB_DIR = TEMP_DB_DIR;
process.env.UPLOAD_DIR = path.join(TEMP_ROOT, 'uploads');
process.env.BACKUP_DIR = path.join(TEMP_ROOT, 'backups');

function prepareIsolatedTempDb() {
  if (!fs.existsSync(LIVE_DB)) {
    throw new Error(`دیتابیس مبنا برای کپی موقت یافت نشد: ${LIVE_DB}`);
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

function snapshotAllTableRowCounts(db) {
  const rows = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
    .all();
  const counts = {};
  for (const r of rows) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(r.name)) continue;
    counts[r.name] = Number(db.prepare(`SELECT COUNT(*) AS c FROM "${r.name}"`).get().c) || 0;
  }
  return counts;
}

describe('پیش‌نمایش فقط‌خواندنی پاک‌سازی رکوردهای QA روی دیتابیس موقت جدا', () => {
  let server = null;
  let baseUrl = '';
  let db = null;
  let superToken = '';
  let regularUserToken = '';
  let baselinePreview = null;
  let rowCountsAfterSeed = null;

  const SENTINEL_PERSON = 'شخص_محرمانه_آزمایشی_۹۸۷۶۵';
  const SENTINEL_HOSPITAL = 'بیمارستان_محرمانه_آزمایشی_۵۴۳۲۱';
  const SENTINEL_ID_PREFIX = `qa-preview-isolated-${process.pid}-${Date.now()}`;

  async function apiRequest(method, urlPath, { token = null } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { method, headers });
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
    const paths = require('../src/config/paths');
    assert.equal(
      path.resolve(paths.dbPath),
      path.resolve(TEMP_DB),
      'ایزولاسیون دیتابیس برقرار نشد: مسیر فعال برابر دیتابیس موقت نیست'
    );
    assert.notEqual(
      path.resolve(paths.dbPath),
      path.resolve(LIVE_DB),
      'خطای بحرانی: مسیر دیتابیس نباید به دیتابیس زنده اشاره کند'
    );

    const jwt = require('jsonwebtoken');
    const config = require('../src/config/app');
    db = require('../src/config/database-sqlite').db;
    const { buildQaCleanupPreview } = require('../src/services/qa-cleanup-preview');

    // گرفتن شمارش پایه از اسنپ‌شات فقط‌خواندنی دیتابیس زنده پیش از درج رکوردهای آزمون
    baselinePreview = buildQaCleanupPreview(db);

    const hospital = db.prepare('SELECT id FROM hospitals LIMIT 1').get();
    const hospitalId = (hospital && hospital.id) || 'hosp-temp-test';

    let superAdmin = db.prepare('SELECT id FROM super_admins WHERE is_active = 1 LIMIT 1').get();
    if (!superAdmin) {
      const saId = `${SENTINEL_ID_PREFIX}-sa`;
      db.prepare(
        "INSERT INTO super_admins (id, username, password_hash, full_name, is_active) VALUES (?, ?, ?, ?, 1)"
      ).run(saId, `qa_super_${process.pid}`, 'not-used-in-jwt-test', 'مدیر آزمون');
      superAdmin = { id: saId };
    }
    superToken = jwt.sign({ id: superAdmin.id, type: 'super_admin' }, config.jwt.secret, {
      expiresIn: '1h',
    });

    const regularUser = db.prepare('SELECT id FROM users WHERE is_active = 1 LIMIT 1').get();
    regularUserToken = jwt.sign(
      { id: (regularUser && regularUser.id) || 'regular-user-id' },
      config.jwt.secret,
      { expiresIn: '1h' }
    );

    // درج ۵ رکورد با نشان QA صریح («تست») و ۵ رکورد عادی در دیتابیس موقت
    const insertNote = db.prepare(
      'INSERT INTO clinical_notes (id, hospital_id, topic, summary) VALUES (?, ?, ?, ?)'
    );
    insertNote.run(`${SENTINEL_ID_PREFIX}-cn-qa-1`, hospitalId, 'تست', `یادداشت ${SENTINEL_PERSON}`);
    insertNote.run(`${SENTINEL_ID_PREFIX}-cn-qa-2`, hospitalId, 'تست واحد کیفیت', `متن ${SENTINEL_HOSPITAL}`);
    insertNote.run(`${SENTINEL_ID_PREFIX}-cn-norm-1`, hospitalId, 'پایش ایمنی بیمار', 'گزارش سیستم پایش دوره‌ای');
    insertNote.run(`${SENTINEL_ID_PREFIX}-cn-norm-2`, hospitalId, 'بررسی دستیار پرستاری', 'ارزیابی منظم بخش داخلی');

    const insertLearning = db.prepare(
      'INSERT INTO incident_learning (id, hospital_id, title, source, lesson, action) VALUES (?, ?, ?, ?, ?, ?)'
    );
    insertLearning.run(
      `${SENTINEL_ID_PREFIX}-il-qa-1`,
      hospitalId,
      'تست',
      'واحد آزمایشی',
      `درس‌آموخته ${SENTINEL_PERSON}`,
      `اقدام ${SENTINEL_HOSPITAL}`
    );
    insertLearning.run(
      `${SENTINEL_ID_PREFIX}-il-norm-1`,
      hospitalId,
      'درس‌آموخته کنترل عفونت',
      'کمیته کنترل عفونت',
      'تاکید بر بهداشت دست',
      'بازآموزی کارکنان'
    );

    const insertAdminForm = db.prepare(
      'INSERT INTO admin_forms (id, hospital_id, form_code, title, category, fields_json, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    insertAdminForm.run(
      `${SENTINEL_ID_PREFIX}-af-qa-1`,
      hospitalId,
      'QA-001',
      'تست',
      'عمومی',
      '[]',
      'active'
    );
    insertAdminForm.run(
      `${SENTINEL_ID_PREFIX}-af-norm-1`,
      hospitalId,
      'FRM-999',
      'فرم ارزیابی ماهانه',
      'عمومی',
      '[]',
      'active'
    );

    const insertAdminSub = db.prepare(
      'INSERT INTO admin_form_submissions (id, hospital_id, form_id, data_json) VALUES (?, ?, ?, ?)'
    );
    insertAdminSub.run(
      `${SENTINEL_ID_PREFIX}-afs-qa-1`,
      hospitalId,
      `${SENTINEL_ID_PREFIX}-af-norm-1`,
      JSON.stringify({ title: 'تست', person: SENTINEL_PERSON, hospital: SENTINEL_HOSPITAL })
    );
    insertAdminSub.run(
      `${SENTINEL_ID_PREFIX}-afs-norm-1`,
      hospitalId,
      `${SENTINEL_ID_PREFIX}-af-norm-1`,
      JSON.stringify({ title: 'گزارش عادی ماهانه', status: 'تاییدشده' })
    );

    require('express-async-errors');
    const express = require('express');
    const cookieParser = require('cookie-parser');
    const app = express();
    app.use(cookieParser());
    app.use(express.json({ limit: '2mb' }));
    app.use('/api/super', require('../src/routes/super'));

    rowCountsAfterSeed = snapshotAllTableRowCounts(db);

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      if (db && db.open) db.close();
    } catch (_) {
      // ignore
    }
    try {
      fs.rmSync(TEMP_ROOT, { recursive: true, force: true });
    } catch (_) {
      // ignore
    }
  });

  it('بدون احراز هویت یا با نشست غیرتوسعه‌دهنده ۴۰۱/۴۰۳ برمی‌گرداند', async () => {
    const unauth = await apiRequest('GET', '/api/super/qa-cleanup-preview');
    assert.ok(
      unauth.status === 401 || unauth.status === 403,
      `انتظار ۴۰۱ یا ۴۰۳ بدون احراز هویت، دریافتی: ${unauth.status}`
    );

    const regular = await apiRequest('GET', '/api/super/qa-cleanup-preview', {
      token: regularUserToken,
    });
    assert.ok(
      regular.status === 401 || regular.status === 403,
      `انتظار ۴۰۱ یا ۴۰۳ برای کاربر غیرتوسعه‌دهنده، دریافتی: ${regular.status}`
    );
  });

  it('با احراز هویت پنل توسعه‌دهنده شمارش دقیق رکوردهای «تست» را بدون محتوا/نام و بدون حذف برمی‌گرداند', async (t) => {
    t.diagnostic(
      `LIVE_SNAPSHOT_BASELINE=${JSON.stringify({
        summary: baselinePreview.summary,
        counts_by_table: baselinePreview.counts_by_table,
      })}`
    );

    const res = await apiRequest('GET', '/api/super/qa-cleanup-preview', {
      token: superToken,
    });
    assert.equal(res.status, 200, `پاسخ غیرمنتظره: ${res.status} ${res.text}`);
    assert.ok(res.json && typeof res.json === 'object');

    assert.equal(res.json.mode, 'read_only_count_preview');
    assert.equal(res.json.read_only, true);
    assert.equal(res.json.deletion_supported, false);
    assert.equal(res.json.safe_for_bulk_delete, false);
    assert.equal(res.json.requires_human_review, true);
    assert.match(res.json.disclaimer_fa, /تقریبی/);
    assert.match(res.json.disclaimer_fa, /بازبینی انسانی/);
    assert.match(res.json.disclaimer_fa, /پاک‌سازی دسته‌ای امن نیست/);

    const baseCounts = baselinePreview.counts_by_table || {};
    const actualCounts = res.json.counts_by_table || {};

    assert.equal((actualCounts.clinical_notes || 0) - (baseCounts.clinical_notes || 0), 2);
    assert.equal((actualCounts.incident_learning || 0) - (baseCounts.incident_learning || 0), 1);
    assert.equal((actualCounts.admin_forms || 0) - (baseCounts.admin_forms || 0), 1);
    assert.equal(
      (actualCounts.admin_form_submissions || 0) - (baseCounts.admin_form_submissions || 0),
      1
    );
    assert.equal(
      res.json.summary.total_matched_records - baselinePreview.summary.total_matched_records,
      5
    );

    // اطمینان از نبود هیچ‌گونه محتوای رکورد، شناسه رکورد، نام شخص یا نام بیمارستان در خروجی
    assert.equal(res.text.includes(SENTINEL_PERSON), false);
    assert.equal(res.text.includes(SENTINEL_HOSPITAL), false);
    assert.equal(res.text.includes(SENTINEL_ID_PREFIX), false);
    for (const item of res.json.tables) {
      assert.deepEqual(Object.keys(item).sort(), ['matched_count', 'table', 'total_rows']);
    }
  });

  it('هیچ مسیر حذفی وجود ندارد و هیچ رکوردی در کل دیتابیس حذف نمی‌شود', async () => {
    const delRes = await apiRequest('DELETE', '/api/super/qa-cleanup-preview', {
      token: superToken,
    });
    assert.equal(delRes.status, 404);

    const postRes = await apiRequest('POST', '/api/super/qa-cleanup-preview', {
      token: superToken,
    });
    assert.equal(postRes.status, 404);

    const rowCountsAfterCalls = snapshotAllTableRowCounts(db);
    assert.deepEqual(
      rowCountsAfterCalls,
      rowCountsAfterSeed,
      'تعداد ردیف‌های جدول‌ها پس از اجرای پیش‌نمایش نباید هیچ تغییری کرده باشد'
    );
  });
});
