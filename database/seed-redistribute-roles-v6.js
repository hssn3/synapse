/**
 * Migration (Phase 5): بازتوزیع هوشمند مسئولیت ۳۹۵ سنجه نسل ششم بین کل نقش‌های تخصصی بیمارستان
 * ---------------------------------------------------------------------------
 * مبنای اول: برچسب رسمی مالک گام‌ها (`step_owners`) در کتاب ویرایش ششم وزارت بهداشت.
 * مبنای دوم (برای سنجه‌های فاقد مالک گام مثل بسته روان‌پزشکی): محور و کلیدواژه‌های تخصصی.
 * گارد ایمنی: هر نقش تخصیص‌یافته حتماً در جدول roles موجود و در ROLE_AXES مجاز برای آن محور است.
 */
'use strict';

const { db } = require('../src/config/database-sqlite');
const { ROLE_AXES, axisCodeOf } = require('../src/config/role-axes');

// نگاشت دقیق برچسب‌های مالک رسمی گام‌های کتاب نسل ششم به کدهای واقعی جدول roles
const OWNER_LABEL_TO_ROLE = {
  'بهبود کیفیت': 'quality_control_manager',
  'کارشناس هماهنگ کننده ایمنی بیمار': 'patient_safety_officer',
  'مدیر بیمارستان': 'hospital_president',
  'مدیر مالی': 'financial_manager',
  'اقتصاد درمان': 'financial_manager',
  'بیمه گری': 'financial_manager',
  'امور قرارداد ها': 'hr_manager',
  'مدیر اداری': 'hr_manager',
  'مدیریت بحران': 'admin',
  'تاسیسات': 'logistics_manager',
  'خدمات': 'logistics_manager',
  'انبار': 'logistics_manager',
  'بهداشت حرفه ای': 'occupational_health_officer',
  'بهداشت محیط': 'environmental_health_officer',
  'مدیر پرستاری': 'nursing_director',
  'سوپروایزر آموزش': 'education_supervisor',
  'سوپروایزر آموزش سلامت': 'education_supervisor',
  'IT': 'it_manager',
  'مدارک پزشکی': 'medical_records_manager',
  'تجهیزات پزشکی': 'medical_equipment_engineer',
  'تغذیه': 'nutrition_manager',
  'کنترل عفونت': 'infection_control_supervisor',
  'داروخانه': 'technical_officer',
  'آزمایشگاه': 'technical_officer',
  'تصویر برداری': 'technical_officer',
  'مدیر درمان': 'technical_officer',
  'اتاق عمل': 'clinical_supervisor',
  'درمانگاه': 'clinical_supervisor',
  'فیزیوتراپی': 'clinical_supervisor',
  'کارشناس شیر مادر': 'breastfeeding_specialist',
  'بلوک زایمان': 'breastfeeding_specialist',
  'NICU': 'breastfeeding_specialist',
  'مدد کاری': 'social_worker',
  'حقوق گیرنده خدمت': 'accreditation_manager',
  'رسیدگی به شکایات': 'accreditation_manager',
};

const AXIS_FALLBACK = {
  'الف-1': 'quality_control_manager',
  'الف-2': 'admin',
  'الف-3': 'hr_manager',
  'الف-4': 'nursing_director',
  'الف-5': 'medical_records_manager',
  'الف-6': 'environmental_health_officer',
  'الف-7': 'medical_equipment_engineer',
  'ب-1': 'nursing_director',
  'ب-2': 'clinical_supervisor',
  'ب-3': 'clinical_supervisor',
  'ب-4': 'breastfeeding_specialist',
  'ب-5': 'infection_control_supervisor',
  'ب-6': 'technical_officer',
  'ب-7': 'technical_officer',
  'ب-8': 'technical_officer',
  'ب-9': 'clinical_supervisor',
  'ج-1': 'logistics_manager',
  'ج-2': 'accreditation_manager',
};

function roleCanAccessAxis(roleCode, axisCode) {
  const sc = ROLE_AXES[roleCode];
  if (sc === '*') return true;
  return Array.isArray(sc) && sc.includes(axisCode);
}

function pickRoleFromStepOwners(stepOwnersRaw) {
  let arr = [];
  try {
    const parsed = JSON.parse(stepOwnersRaw || '[]');
    if (Array.isArray(parsed)) arr = parsed;
  } catch (e) { arr = []; }

  const counts = new Map();
  const firstOrder = [];
  for (const rawLabel of arr) {
    const label = String(rawLabel || '').trim();
    if (!label || label === 'NA') continue;
    const role = OWNER_LABEL_TO_ROLE[label];
    if (!role) continue;
    if (!counts.has(role)) firstOrder.push(role);
    counts.set(role, (counts.get(role) || 0) + 1);
  }
  if (!counts.size) return null;
  let best = firstOrder[0];
  let bestCnt = counts.get(best);
  for (const r of firstOrder) {
    const c = counts.get(r);
    if (c > bestCnt) { best = r; bestCnt = c; }
  }
  return best;
}

function pickFallbackRole(measure, axis) {
  const text = `${measure.statement || ''} ${measure.detail_text || ''}`;
  if (axis === 'الف-5') {
    if (/فناوری اطلاعات|شبکه|سایبری|پشتیبان|نرم‌افزار|امنیت اطلاعات|HIS|IT/i.test(text)) return 'it_manager';
    return 'medical_records_manager';
  }
  if (axis === 'الف-3' && /بهداشت حرفه‌ای|سلامت شغلی|معاینات ادواری|مواجهه شغلی/.test(text)) {
    return 'occupational_health_officer';
  }
  if (axis === 'الف-2' && /تأسیسات|تاسیسات|ساختمان|برق اضطراری|آب اضطراری/.test(text)) {
    return 'logistics_manager';
  }
  if (axis === 'ب-1' && /تغذیه|رژیم غذایی/.test(text)) return 'nutrition_manager';
  if (axis === 'ج-1' && /مددکاری|مددکار/.test(text)) return 'social_worker';
  if (axis === 'ج-1' && /تغذیه|آشپزخانه|غذا/.test(text)) return 'nutrition_manager';
  if (axis === 'ج-1' && /روان‌پزشکی|روانپزشکی|تسهیلات رفاهی/.test(text)) return 'logistics_manager';
  return AXIS_FALLBACK[axis] || 'quality_control_manager';
}

function runMigration() {
  const existingRoles = new Set(db.prepare('SELECT code FROM roles').all().map((r) => r.code));
  const measures = db.prepare(`
    SELECT id, code, statement, detail_text, step_owners, responsible_role
    FROM accreditation_sections
    WHERE level_type = 'measure'
  `).all();

  const upd = db.prepare('UPDATE accreditation_sections SET responsible_role = ? WHERE id = ?');
  let changed = 0;
  const dist = {};

  const tx = db.transaction(() => {
    for (const m of measures) {
      const axis = axisCodeOf(m.code);
      let target = pickRoleFromStepOwners(m.step_owners) || pickFallbackRole(m, axis);
      if (!existingRoles.has(target) || !roleCanAccessAxis(target, axis)) {
        const fb = AXIS_FALLBACK[axis] || 'quality_control_manager';
        target = (existingRoles.has(fb) && roleCanAccessAxis(fb, axis)) ? fb : 'quality_control_manager';
      }
      dist[target] = (dist[target] || 0) + 1;
      if (m.responsible_role !== target) {
        upd.run(target, m.id);
        changed++;
      }
    }
  });
  tx();

  console.log(`[RedistributeRolesV6] ✅ ${measures.length} سنجه بررسی و ${changed} سنجه به نقش تخصصی واقعی بازتوزیع شد (${Object.keys(dist).length} نقش فعال)`);
  return { total: measures.length, changed, roles_count: Object.keys(dist).length, distribution: dist };
}

module.exports = { runMigration, OWNER_LABEL_TO_ROLE };
if (require.main === module) { runMigration(); process.exit(0); }
