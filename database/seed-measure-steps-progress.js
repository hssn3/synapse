/**
 * Migration (Phase 4): جدول پیگیری گام‌های اجرایی سنجه‌های نسل ششم (measure_step_progress)
 * ---------------------------------------------------------------------------
 * هر یک از ۳۹۵ سنجه دارای گام‌های اجرایی مشخص در کتاب رسمی (۱٬۷۴۰ گام) است.
 * این جدول وضعیت تیک‌زدن هر گام را به تفکیک بیمارستان و سال اعتباربخشی ذخیره
 * می‌کند تا درصد پیشرفت واقعی اجرای سنجه پیش از ارزیابی مشخص باشد.
 */
'use strict';

const { db } = require('../src/config/database-sqlite');

function runMigration() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS measure_step_progress (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      measure_id TEXT NOT NULL,
      year TEXT NOT NULL DEFAULT '1405',
      step_index INTEGER NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_by TEXT,
      completed_at TEXT,
      note TEXT,
      UNIQUE(hospital_id, measure_id, year, step_index)
    );
    CREATE INDEX IF NOT EXISTS idx_msp_hosp_year
      ON measure_step_progress (hospital_id, year, measure_id);
  `);
  console.log('[Seed MeasureStepsProgress] ✅ جدول پیگیری گام‌های اجرایی سنجه‌ها آماده است');
  return { ok: true };
}

module.exports = { runMigration };
if (require.main === module) { runMigration(); process.exit(0); }
