/**
 * Assistant Tools Execution Layer (Phase 10 — Expanded Gen 6 Beginner Knowledge Base)
 * Clean tools with permission checks and internal citations.
 */
const { db } = require('../../config/database-sqlite');
const { evaluatePolicy } = require('../rbac/policy-engine');

const GEN6_KNOWLEDGE_RULES = [
  {
    keys: ['monthly_program', 'برنامه ماهانه', 'شیفت'],
    title: 'برنامه ماهانه شیفت',
    text: 'تدوین و ویرایش برنامه ماهانه شیفت در صلاحیت سرپرستار بخش است؛ تایید نهایی بر عهده سوپروایزر و مترون است. پرستار بالینی فقط مجاز به مشاهده و ثبت درخواست فردی است.',
  },
  {
    keys: ['error_report', 'خطای پزشکی', 'never event', 'وقایع ۲۸', 'رویداد هرگز', 'گزارش خطا'],
    title: 'گزارش خطای پزشکی و وقایع ۲۸گانه (Never Events)',
    text: 'ثبت خطاهای پزشکی و موارد نزدیک‌به‌خطا توسط همه کارکنان (حتی بدون نام) در چارچوب فرهنگ بدون سرزنش (No-Blame) مجاز و تشویق‌شده است. برای وقایع ۲۸گانه هرگز و خطاهای شدید، تحلیل ریشه‌ای (RCA) توسط تیم ایمنی بیمار الزامی است.',
  },
  {
    keys: ['patient_safety', 'ایمنی بیمار', '۱۲۱ سنجه', '121'],
    title: '۱۲۱ سنجه ایمنی بیمار (★)',
    text: 'در ویرایش ششم، ۱۲۱ سنجه با نشان ایمنی بیمار (★) دارای ضریب وزنی بالاتر (معمولاً ۱.۵ یا ۲) و یک حدنصاب جداگانه هستند؛ ضعف در ایمنی بیمار حتی با نمره بالای سایر محورها جبران نمی‌شود و مستقیم درجه بیمارستان را پایین می‌آورد.',
  },
  {
    keys: ['capa', 'کاپا', 'اقدام اصلاحی'],
    title: 'اقدام اصلاحی و پیشگیرانه (CAPA)',
    text: 'CAPA یعنی برنامه‌ای مکتوب برای رفع ریشه‌ای یک عدم‌انطباق تا دیگر تکرار نشود. هر CAPA باید چهار جز داشته باشد: علت ریشه‌ای، اقدام مشخص، مسئول و مهلت، و راستی‌آزمایی اثربخشی پس از اجرا.',
  },
  {
    keys: ['sop', 'اس او پی', 'روش اجرایی', 'خط مشی', 'خط‌مشی', 'دستورالعمل'],
    title: 'تفاوت خط‌مشی (Policy)، روش اجرایی (SOP) و دستورالعمل',
    text: 'خط‌مشی تصمیم کلان بیمارستان است (چه می‌خواهیم و چرا)؛ روش اجرایی (SOP) توالی گام‌های یک کار بین چند واحد است (چه کسی، چه زمانی، چه کاری)؛ دستورالعمل جزئیات فنی یک کار در یک واحد است. همه اسناد باید تاریخ بازنگری معتبر و امضای ابلاغ داشته باشند.',
  },
  {
    keys: ['na', 'not_applicable', 'غیرقابل ارزیابی', 'نامرتبط'],
    title: 'وضعیت «غیرقابل ارزیابی» (NA)',
    text: 'اگر بیمارستان شما اصلاً یک خدمت خاص را ندارد (مثلاً بخش روان‌پزشکی، رادیوتراپی یا دیالیز ندارد)، با ثبت دلیل رسمی و قابل ممیزی وضعیت آن سنجه «غیرقابل ارزیابی» می‌شود تا از مخرج امتیاز کنار گذاشته شود و جریمه نشوید.',
  },
  {
    keys: ['fmea', 'اف ام ای ای', 'تحلیل خطر', 'rpn'],
    title: 'تحلیل پیشگیرانه خطر (FMEA و RPN)',
    text: 'FMEA یعنی پیش از اینکه حادثه‌ای رخ دهد، نقاط آسیب‌پذیر یک فرآیند پرخطر را شناسایی و امتیاز ریسک آن (RPN) را حساب کنیم و اقدام پیشگیرانه تعریف کنیم؛ برعکس RCA که پس از وقوع حادثه انجام می‌شود.',
  },
  {
    keys: ['rca', 'تحلیل ریشه', 'آر سی ای'],
    title: 'تحلیل ریشه‌ای (RCA)',
    text: 'روش ساختاریافته بررسی «چرا این خطا رخ داد؟» پس از وقوع حادثه. هدف RCA پیدا کردن مقصر نیست؛ بلکه کشف نقص سیستمی (کمبود نیرو، نبود برچسب LASA، نبود چک‌لیست) و اصلاح آن است.',
  },
  {
    keys: ['kpi', 'شاخص', 'bsc', 'کارت امتیازی'],
    title: 'شاخص کلیدی عملکرد (KPI) و کارت امتیازی متوازن (BSC)',
    text: 'KPI عددی است که نشان می‌دهد یک فرآیند چقدر خوب کار می‌کند (مثلاً درصد بهداشت دست یا زمان انتظار اورژانس) و هر ماه با حد هدف (Target) مقایسه می‌شود. BSC این شاخص‌ها را در ۴ منظر مالی، مشتری، فرآیند و رشد جمع‌بندی می‌کند.',
  },
  {
    keys: ['sbar', 'اسبار', 'تحویل شیفت', 'تحویل بیمار'],
    title: 'تحویل ایمن بیمار با روش SBAR',
    text: 'روش استاندارد انتقال اطلاعات بالینی بین شیفت‌ها یا هنگام تماس با پزشک: وضعیت فعلی (Situation)، پیشینه (Background)، ارزیابی شما (Assessment) و پیشنهاد/درخواست (Recommendation).',
  },
  {
    keys: ['eop', 'hva', 'بلایا', 'مانور', 'بحران'],
    title: 'برنامه واکنش در بلایا (EOP) و تحلیل مخاطرات (HVA)',
    text: 'HVA فهرست اولویت‌بندی‌شده تهدیدهای بیمارستان (زلزله، آتش‌سوزی، قطعی برق/آب) است و EOP نقشه عملیات و تقسیم نقش کارکنان هنگام بحران است که باید سالانه با مانور تمرین شود.',
  },
  {
    keys: ['واکراند', 'walkaround', 'بازدید مدیریتی'],
    title: 'بازدید مدیریتی ایمنی بیمار (واکراند)',
    text: 'حضور منظم تیم رهبری بیمارستان در بخش‌ها برای گفت‌وگوی مستقیم با پرسنل درباره خطرات ایمنی بیمار، ثبت یافته‌ها و تعیین مسئول و مهلت برای رفع آن‌ها.',
  },
  {
    keys: ['lasa', 'لاسا', 'adr', 'داروهای مشابه', 'عوارض دارویی'],
    title: 'داروهای مشابه (LASA) و عوارض دارویی (ADR)',
    text: 'LASA داروهایی با نام یا شکل ظاهری شبیه هم هستند که باید با برچسب هشدار و چیدمان جداگانه نگهداری شوند. ADR هر عارضه ناخواسته دارویی است که باید در فرم زرد گزارش شود.',
  },
  {
    keys: ['hai', 'cssd', 'عفونت بیمارستانی', 'بهداشت دست'],
    title: 'عفونت بیمارستانی (HAI)، بهداشت دست و CSSD',
    text: 'HAI عفونتی است که ۴۸ ساعت پس از بستری ایجاد می‌شود. مهم‌ترین راه پیشگیری، رعایت ۵ موقعیت بهداشت دست (WHO) و پایش تست‌های شیمیایی و بیولوژیک دستگاه‌های استریلیزاسیون در CSSD است.',
  },
  {
    keys: ['۵ مزیت', 'پنج مزیت', 'رتبه', 'درجه عالی', 'درجه برتر', 'سوابق نظارتی'],
    title: 'درجه‌بندی رسمی نسل ششم (۵ مزیت و سوابق نظارتی)',
    text: 'در نسل ششم کسب نمره عددی به‌تنهایی کافی نیست: برای درجه «عالی» (۸۵٪ کل / ۸۰٪ ایمنی و کف محورها) و «برتر» (۷۵٪ کل / ۷۰٪ ایمنی و کف محورها)، تأیید ۵ مزیت منحصر‌به‌فرد و نداشتن سابقه نظارتی مؤثر فعال نیز الزامی است.',
  },
  {
    keys: ['ارزیاب', 'بازرس', 'مصاحبه', 'روز ممیزی', 'روش ارزیابی', 'مستندات'],
    title: 'ارزیاب در روز ممیزی چه ۳ کاری انجام می‌دهد؟',
    text: 'تیم ارزیاب وزارت بهداشت هر سنجه را با ۳ روش می‌سنجد: ۱) بررسی مستندات (خط‌مشی/SOP امضاشده و فایل شاهد آپلودشده در سامانه)، ۲) مشاهده میدانی در بخش (برچسب‌ها، ترالی احیا، بهداشت دست)، ۳) مصاحبه با کارکنان و بیماران برای اطمینان از اجرای واقعی در عمل.',
  },
  {
    keys: ['ارزیابی سه‌لایه', 'خودارزیابی', 'داخلی', 'بیرونی'],
    title: 'ارزیابی سه‌لایه در سیناپس',
    text: 'هر سنجه ۳ نمره مستقل دارد: ۱) خودارزیابی (ثبت توسط مسئول سنجه در بخش)، ۲) ارزیابی داخلی (توسط تیم ممیزی بیمارستان/دانشگاه برای کشف خوش‌بینی قبل از روز اصلی)، ۳) ارزیابی بیرونی (نمره رسمی وزارت بهداشت).',
  },
  {
    keys: ['اعتباربخشی چیست', 'اعتباربخشی چیه', 'سنجه چیست', 'محور چیست', 'استاندارد چیست'],
    title: 'الفبای اعتباربخشی نسل ششم (محور، استاندارد، سنجه)',
    text: 'اعتباربخشی یعنی اطمینان از اینکه خدمات بیمارستان ایمن، باکیفیت و مستند انجام می‌شود. کتاب نسل ششم ۳ فصل کلان (الف: مدیریت، ب: مراقبت، ج: حمایت از بیمار)، ۱۸ محور، ۱۰۲ استاندارد و ۳۹۵ سنجه (۳۷۸ ملی + ۱۷ روان‌پزشکی) دارد.',
  },
];

function matchKnowledgeRule(queryText) {
  const norm = String(queryText || '').toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').trim();
  if (!norm) return null;
  for (const r of GEN6_KNOWLEDGE_RULES) {
    if (r.keys.some((k) => norm.includes(k.toLowerCase()))) return r;
  }
  return null;
}

const TOOLS = {
  // ۱. جستجوی فرم‌های در دسترس بیمارستان
  search_forms: async ({ query }, user) => {
    const q = query ? `%${query}%` : '%';
    const forms = db.prepare(`
      SELECT id, slug, title, description, category FROM forms
      WHERE hospital_id = ? AND (title LIKE ? OR description LIKE ? OR slug LIKE ?)
      LIMIT 10
    `).all(user.hospital_id, q, q, q);

    return {
      results: forms.map(f => ({
        slug: f.slug,
        title: f.title,
        category: f.category,
        citation: `فرم سازمانی [${f.title}] (${f.slug})`
      }))
    };
  },

  // ۲. دریافت ساختار فیلدهای فرم جهت راهنمایی کاربر
  fetch_form_schema: async ({ form_slug }, user) => {
    const form = db.prepare('SELECT id, title, slug FROM forms WHERE hospital_id = ? AND slug = ?').get(user.hospital_id, form_slug);
    if (!form) return { error: `فرم با شناسه ${form_slug} یافت نشد.` };

    const ver = db.prepare('SELECT schema_json FROM form_versions WHERE form_id = ? ORDER BY version_number DESC LIMIT 1').get(form.id);
    if (!ver) return { error: 'نسخه فعالی برای این فرم موجود نیست.' };

    const schema = JSON.parse(ver.schema_json);
    return {
      title: form.title,
      fields: Object.keys(schema.properties || {}),
      required: schema.required || [],
      citation: `اسکیمای فرم [${form.title}] نسخه رسمی`
    };
  },

  // ۳. بررسی صلاحیت اقدام برای کاربر
  check_permission: async ({ resource, action }, user) => {
    const evalRes = evaluatePolicy(user, resource, action);
    return {
      resource,
      action,
      allowed: evalRes.allowed,
      reason: evalRes.reason || 'اقدام مجاز است.',
      citation: `سیاست دسترسی NIST RBAC: ${evalRes.permissionKey || resource + ':' + action}`
    };
  },

  // ۴. تشریح و استناد به قوانین و اصطلاحات اعتباربخشی نسل ششم (مخصوص تازه‌کارها)
  explain_rule: async ({ topic }) => {
    const hit = matchKnowledgeRule(topic);
    if (hit) {
      return {
        matched: true,
        title: hit.title,
        explanation: `${hit.title}: ${hit.text}`,
        citation: 'کتاب استانداردهای اعتباربخشی ملی بیمارستان‌های ایران (ویرایش ششم) و واژه‌نامه سیناپس'
      };
    }
    return {
      matched: false,
      explanation: `قانون مربوط به ${topic} در بخش «آموزش سنجه‌ها ← واژه‌نامه و الفبای ۵ دقیقه‌ای» سامانه سیناپس توضیح داده شده است.`,
      citation: 'کتاب استانداردهای اعتباربخشی ملی بیمارستان‌های ایران (ویرایش ششم)'
    };
  },

  // ۵. استعلام شاخص‌های عملکردی کلان
  query_kpi: async ({ metric }, user) => {
    const roleCode = user.role_code || user.role;
    if (roleCode === 'nurse' || roleCode === 'staff_nurse') {
      return { error: 'دسترسی به شاخص‌های کلیدی کلان فقط برای سرپرستاران و مدیران مجاز است.' };
    }
    const measuresTotal = db.prepare("SELECT COUNT(*) c FROM measure_status WHERE hospital_id = ? AND status <> 'not_applicable'").get(user.hospital_id)?.c || 395; // نسل۶
    const measuresDone = db.prepare("SELECT COUNT(*) c FROM measure_status WHERE hospital_id = ? AND status = 'full_compliant'").get(user.hospital_id)?.c || 0;
    return {
      metric: metric || 'accreditation_compliance',
      total_measures: measuresTotal,
      compliant_measures: measuresDone,
      compliance_rate: `${measuresTotal > 0 ? Math.round((measuresDone / measuresTotal) * 100) : 0}%`,
      citation: 'داشبورد رسمی ارزیابی اعتباربخشی بیمارستان'
    };
  }
};

module.exports = { TOOLS, GEN6_KNOWLEDGE_RULES, matchKnowledgeRule };
