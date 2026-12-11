/**
 * Migration (Phase 10): جداول ذخیره پیشرفت یادگیری و آکادمی مبتدی تا ممیزی در دیتابیس
 * - user_learning_progress : پیشرفت مطالعه سنجه‌های نسل ششم به تفکیک کاربر و سنجه (همگام‌سازی بین دستگاه‌ها)
 * - user_academy_state     : پیشرفت دوره ۵ دقیقه‌ای الفبای اعتباربخشی، نتایج شبیه‌ساز مصاحبه ارزیاب و وضعیت کارت شروع سریع
 *
 * Idempotent: اجرای مجدد هیچ تغییری روی داده‌های موجود ایجاد نمی‌کند.
 */
'use strict';

const { db } = require('../src/config/database-sqlite');

function runMigration() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS user_learning_progress (
      user_id TEXT NOT NULL,
      hospital_id TEXT NOT NULL,
      measure_id TEXT NOT NULL,
      progress_json TEXT NOT NULL DEFAULT '{}',
      completed INTEGER NOT NULL DEFAULT 0,
      confidence INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, measure_id)
    );
    CREATE INDEX IF NOT EXISTS idx_ulp_hosp_user
      ON user_learning_progress (hospital_id, user_id, completed);

    CREATE TABLE IF NOT EXISTS user_academy_state (
      user_id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      basics_completed_json TEXT NOT NULL DEFAULT '[]',
      quiz_best_score INTEGER NOT NULL DEFAULT 0,
      quiz_attempts INTEGER NOT NULL DEFAULT 0,
      quick_start_dismissed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_uas_hosp
      ON user_academy_state (hospital_id);
  `);
  console.log('[Seed LearningProgress] ✅ جداول ذخیره پیشرفت یادگیری و آکادمی آماده است');
  return { ok: true };
}

module.exports = { runMigration };
if (require.main === module) { runMigration(); process.exit(0); }
