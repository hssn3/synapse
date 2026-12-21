/**
 * رجیستری واحد نقش‌ها — گام یکسان‌سازی منبع نقش‌ها.
 *
 * شمارش‌های متناقض قبلی (۱۹ در ROLES_AND_PERMISSIONS.json، ۲۱ در
 * seed-management-roles، ۴۲ کلید در role-axes) از این‌جا می‌آمد که هر منبع
 * فهرست خودش را داشت و نام‌های مستعار سازگاری کنار نقش‌های اصلی شمرده
 * می‌شدند. این ماژول تنها مرجع طبقه‌بندی است: هر کد شناخته‌شده یا نقش
 * اصلی (canonical) است یا نام مستعارِ یک نقش اصلی. دامنه محورها همچنان
 * در role-axes.js است و این ماژول رفتار دسترسی را تغییر نمی‌دهد.
 */
const CANONICAL_ROLES = [
  'admin', 'quality_control_manager', 'hospital_president',
  'accreditation_manager', 'technical_officer', 'hr_manager',
  'occupational_health_officer', 'environmental_health_officer',
  'nutrition_manager', 'financial_manager', 'accounting_manager',
  'patient_safety_officer', 'medical_equipment_engineer', 'it_manager',
  'medical_records_manager', 'social_worker', 'logistics_manager',
  'nursing_director', 'nursing_office_assistant', 'education_supervisor',
  'clinical_supervisor', 'infection_control_supervisor', 'head_nurse',
  'breastfeeding_specialist', 'pharmacist', 'lab_manager',
  'imaging_manager', 'blood_bank', 'disaster_officer', 'staff_nurse',
  'anonymous_reporter',
];

/** نام مستعار سازگاری -> نقش اصلی */
const ROLE_ALIASES = {
  hospital_admin: 'admin',
  quality_manager: 'quality_control_manager',
  supervisor_clinical: 'clinical_supervisor',
  infection_supervisor: 'infection_control_supervisor',
  breastfeeding: 'breastfeeding_specialist',
  nurse: 'staff_nurse',
  safety_officer: 'patient_safety_officer',
  env_health: 'environmental_health_officer',
  equipment: 'medical_equipment_engineer',
  him_officer: 'medical_records_manager',
  hr_officer: 'hr_manager',
};

/** نام فارسی سمت‌های کلیدی (فقط سمت، بدون نام شخص/بیمارستان) */
const ROLE_TITLES_FA = {
  nursing_director: 'مدیر پرستاری',
  quality_control_manager: 'مدیر بهبود کیفیت',
  hospital_president: 'ریاست بیمارستان',
  accreditation_manager: 'مدیر اعتباربخشی',
  technical_officer: 'مسئول فنی',
};

function canonicalRole(code) {
  if (CANONICAL_ROLES.includes(code)) return code;
  return ROLE_ALIASES[code] || null;
}

/** همه کدهایی که به یک نقش اصلی حل می‌شوند: خود نقش + نام‌های مستعارش.
 * برای پرس‌وجوهای SQL که باید هر دو شکل کد را بگیرند/حذف کنند. */
function codesForCanonical(canonical) {
  if (!CANONICAL_ROLES.includes(canonical)) return [];
  return [canonical, ...Object.keys(ROLE_ALIASES).filter(a => ROLE_ALIASES[a] === canonical)];
}

/** همه کدهای هم‌معنا با یک کد ورودی (اصلی یا مستعار) برای پرس‌وجوهایی که
 * کد ذخیره‌شده ممکن است شکل دیگر باشد؛ کد ناشناخته تنها خودش برمی‌گردد. */
function codesForAny(code) {
  const canonical = canonicalRole(code);
  return canonical ? codesForCanonical(canonical) : [code];
}

module.exports = { CANONICAL_ROLES, ROLE_ALIASES, ROLE_TITLES_FA, canonicalRole, codesForCanonical, codesForAny };
