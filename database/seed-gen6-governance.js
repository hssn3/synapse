/**
 * Migration (Phase 3): جداول حاکمیتی اعتباربخشی نسل ششم
 * - gen6_unique_advantages : ثبت و تأیید ۵ مزیت منحصر‌به‌فرد (شرط درجات عالی و برتر)
 * - gen6_regulatory_records: ثبت و پیگیری سوابق نظارتی مؤثر (شرط درجات سطوح ۱ تا ۴ و عالی/برتر)
 *
 * Idempotent: اجرای مجدد هیچ تغییری روی داده‌های موجود ایجاد نمی‌کند.
 */
'use strict';

const crypto = require('crypto');
const { db } = require('../src/config/database-sqlite');

const SAMPLE_ADVANTAGES = [
  {
    title: 'استقرار پرونده الکترونیک یکپارچه و سامانه هشدار زودهنگام بالینی (EWS)',
    category: 'digital_health',
    description: 'ثبت برخط علائم حیاتی، محاسبه خودکار امتیاز خطر و ارسال هشدار فوری به تیم احیا پیش از بروز ایست قلبی-تنفسی.',
    impact_metric: 'کاهش ۳۴٪ کدهای احیای غیرمنتظره در بخش‌های بستری',
    evidence_ref: 'گزارش کمیته فناوری اطلاعات سلامت — شماره ۱۴۰۵/۱۱۲',
    status: 'approved',
  },
  {
    title: 'برنامه بیمارستان سبز و تفکیک هوشمند پسماندهای دارویی و عفونی',
    category: 'green_hospital',
    description: 'کاهش مصرف انرژی، استقرار سیستم بی‌خطرسازی کم‌خطر پسماند و پایش ماهانه شاخص‌های زیست‌محیطی.',
    impact_metric: 'کاهش ۲۲٪ حجم پسماند ویژه و صرفه‌جویی ۱۸٪ در مصرف آب',
    evidence_ref: 'گواهی پایش محیط زیست و کمیته بهداشت محیط — ۱۴۰۵/۰۴',
    status: 'approved',
  },
  {
    title: 'کلینیک پیگیری پس از ترخیص بیماران پرخطر قلبی و مادران باردار',
    category: 'patient_experience',
    description: 'پیگیری تلفنی ۷۲ ساعته پس از ترخیص، تلفیق دارویی مجدد و ارجاع سریع به پزشک معالج در صورت علائم هشدار.',
    impact_metric: 'کاهش ۲۸٪ بستری مجدد ۳۰ روزه و رضایت ۹۴٪ بیماران',
    evidence_ref: 'صورت‌جلسه کمیته بهبود کیفیت — ۱۴۰۵/۰۶/۱۲',
    status: 'approved',
  },
];

function runMigration() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS gen6_unique_advantages (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      year TEXT NOT NULL DEFAULT '1405',
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'clinical_excellence',
      description TEXT,
      impact_metric TEXT,
      evidence_ref TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      approved_by TEXT,
      approved_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_gen6_adv_hosp_year ON gen6_unique_advantages (hospital_id, year, status);

    CREATE TABLE IF NOT EXISTS gen6_regulatory_records (
      id TEXT PRIMARY KEY,
      hospital_id TEXT NOT NULL,
      year TEXT NOT NULL DEFAULT '1405',
      title TEXT NOT NULL,
      authority TEXT NOT NULL DEFAULT 'معاونت درمان دانشگاه',
      severity TEXT NOT NULL DEFAULT 'effective',
      rank_penalty INTEGER NOT NULL DEFAULT 1,
      issue_date TEXT,
      resolution_note TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      resolved_at TEXT,
      created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_gen6_reg_hosp_year ON gen6_regulatory_records (hospital_id, year, status);
  `);

  // ثبت ۳ نمونه اولیه فقط برای بیمارستان‌هایی که هنوز هیچ مزیتی ثبت نکرده‌اند
  const hospitals = db.prepare('SELECT id FROM hospitals').all();
  const countStmt = db.prepare('SELECT COUNT(*) AS c FROM gen6_unique_advantages WHERE hospital_id = ?');
  const insStmt = db.prepare(`
    INSERT INTO gen6_unique_advantages
      (id, hospital_id, year, title, category, description, impact_metric, evidence_ref, status, approved_at)
    VALUES (?, ?, '1405', ?, ?, ?, ?, ?, ?, datetime('now'))
  `);

  let seeded = 0;
  const tx = db.transaction(() => {
    for (const h of hospitals) {
      if ((countStmt.get(h.id)?.c || 0) > 0) continue;
      for (const a of SAMPLE_ADVANTAGES) {
        insStmt.run(
          crypto.randomUUID(), h.id, a.title, a.category,
          a.description, a.impact_metric, a.evidence_ref, a.status
        );
        seeded++;
      }
    }
  });
  tx();

  console.log(`[Seed Gen6Governance] ✅ جداول مزیت‌های منحصر‌به‌فرد و سوابق نظارتی آماده است (نمونه افزوده: ${seeded})`);
  return { seeded };
}

module.exports = { runMigration };
if (require.main === module) { runMigration(); process.exit(0); }
