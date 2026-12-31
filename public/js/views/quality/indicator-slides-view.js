/**
 * Hospital Indicators Presentation, Analytics & Data Entry Suite (1404-1405)
 * Comprehensive Interactive KPI Tool — Project 313
 * Zero Monolith — Zero Vertical Stacking — Luxury Health-Tech Theme
 */

function hasPerm(p) {
  const st = (typeof S !== 'undefined' && S) ? S : (typeof window !== 'undefined' ? window.S : null);
  return !!(st && st.user && Array.isArray(st.user.permissions) && st.user.permissions.includes(p));
}

// مجوز دیدن «شاخص‌ها» — دقیقاً همان چیزی که روت /indicator-slides می‌خواهد.
// قبل از این، منوی اصلی این صفحه را به همه نشان می‌داد و برای نقش‌های بدون
// مجوز (مثل پرستار) صفحه با «دسترسی ندارید» بالا می‌آمد.
function slidesCanView() {
  return hasPerm('view_indicator_slides') || hasPerm('view_indicators') || hasPerm('view_bsc') || hasPerm('manage_indicators');
}

function islideNoAccessHtml() {
  const I = (n, c) => (typeof ic === 'function' ? ic(n, c) : '');
  return `<div class="panel g" id="islideNoAccessPanel">
    <div class="phd">${I('lock', 'lg')}<div><h3>دسترسی ندارید</h3><div class="sub">دسترسی به بخش شاخص‌ها بر اساس سطح دسترسی سمت فعلی شما محدود است</div></div></div>
    <div class="pbody">
      <div class="empty" style="text-align:right;padding:12px 4px">
        <p style="margin:0 0 8px;font-weight:700">سمت شما دسترسی مشاهدهٔ سامانه شاخص‌ها را ندارد.</p>
        <p style="margin:0;color:var(--td);font-size:13px;line-height:1.8">مشاهده یا مدیریت شاخص‌های بیمارستان ویژهٔ سمت‌های دارای مجوز شاخص‌ها است. در صورت نیاز به دسترسی، با مدیر بهبود کیفیت یا مدیر سامانه هماهنگ کنید.</p>
      </div>
    </div>
  </div>`;
}

function getHospitalName() {
  return (ISLIDE_STATE && ISLIDE_STATE.hospitalName) || (window.S && S.user && S.user.hospital_name) || 'بیمارستان';
}

function cleanSlideTitle(str) {
  if (!str) return '';
  return String(str)
    .replace(/\{HOSPITAL_NAME\}/g, getHospitalName())
    .replace(/ب[یي]مارستان\s*ام[یي]د/g, getHospitalName())
    .replace(/ب[یي]مارستان\s*اميد/g, getHospitalName())
    .replace(/به\s*ام[یي]دارتقاء/g, 'در جهت ارتقاء')
    .replace(/به\s*امید\s*ارتقاء/g, 'در جهت ارتقاء');
}

let ISLIDE_STATE = {
  slides: [],
  sections: [],
  currentSlideIndex: 0, // Start on slide 1 (overview)
  activeSection: 'all',
  viewMode: 'slide', // 'slide', 'grid', 'editor', 'national'
  chartFilter: 'all', // 'all', 'quarters', 'months'
  searchQuery: '',
  isPlaying: false,
  playTimer: null,
  selectedEditorSlide: 2,
  editorValues: {},
  loading: false
};

// پالت رنگ‌های حرفه‌ای و تفکیک‌شده برای سرفصل‌ها و نمودارها
const ISLIDE_THEMES = {
  hospital_macro: { primary: '#38bdf8', secondary: '#f59e0b', bg: 'rgba(56, 189, 248, 0.1)', border: '#0284c7', label: 'کلان و اورژانس', icon: '🏥' },
  surgical_maternity: { primary: '#a855f7', secondary: '#ec4899', bg: 'rgba(168, 85, 247, 0.1)', border: '#7e22ce', label: 'جراحی، زایمان و پاراکلینیک', icon: '🩺' },
  nursing_office: { primary: '#10a0b9', secondary: '#06b6d4', bg: 'rgba(16,160,185,0.1)', border: '#1b6580', label: 'دفتر پرستاری', icon: '👩‍⚕️' },
  patient_safety: { primary: '#ef4444', secondary: '#f97316', bg: 'rgba(239, 68, 68, 0.1)', border: '#dc2626', label: 'ایمنی بیمار', icon: '🛡️' },
  infection_control: { primary: '#149fb8', secondary: '#16b1cc', bg: 'rgba(20,159,184,0.1)', border: '#1c6985', label: 'کنترل عفونت', icon: '🦠' },
  patient_education: { primary: '#0ea5e9', secondary: '#8b5cf6', bg: 'rgba(14, 165, 233, 0.1)', border: '#0284c7', label: 'آموزش بیمار', icon: '📖' },
  staff_education: { primary: '#f59e0b', secondary: '#10a0b9', bg: 'rgba(245, 158, 11, 0.1)', border: '#d97706', label: 'آموزش کارکنان', icon: '🎓' }
};

// نگاشت دقیق به سنجه‌ها و فصول اعتباربخشی ملی بیمارستان‌های ایران
function getAccreditationStandardForSlide(slide) {
  if (!slide) return null;
  const sec = slide.section_id || '';
  const title = slide.title || '';

  if (sec === 'patient_safety' || /ایمنی|سقوط|زخم\s*بستر|خطا|دارویی|ترانسفوزیون|سنتینل/.test(title)) {
    return {
      code: 'الف-۳-۱',
      title: 'مدیریت ایمنی بیمار و خطاهای بالینی',
      clause: 'سنجه ۱ و ۲ ایمنی بیمار (الزامی و حیاتی)',
      target: 'صفر رساندن حوادث تهدیدکننده حیات، گزارش‌دهی فعال وقایع ناخواسته',
      level: 'حیاتی'
    };
  }
  if (sec === 'infection_control' || /عفونت|بهداشت\s*دست|نیدل|استریل|ایزولاسیون/.test(title)) {
    return {
      code: 'ب-۷-۱',
      title: 'پیشگیری و کنترل عفونت‌های بیمارستانی (IP&C)',
      clause: 'سنجه‌های ۱ تا ۴ کنترل عفونت و نظام مراقبت میکروبی',
      target: 'انطباق بالای ۸۰٪ بهداشت دست و نرخ عفونت بیمارستانی کمتر از ۱.۵٪',
      level: 'حیاتی'
    };
  }
  if (sec === 'surgical_maternity' || /جراحی|سزارین|زایمان|بیهوشی|پاتولوژی|ریکاوری/.test(title)) {
    if (/زایمان|سزارین/.test(title)) {
      return {
        code: 'ب-۵-۱',
        title: 'سلامت مادر و نوزاد و ترویج زایمان طبیعی',
        clause: 'سنجه کاهش سالانه سزارین بار اول و زایمان بدون درد',
        target: 'کاهش نرخ سزارین بار اول و توانمندسازی مادران باردار',
        level: 'توسعه‌ای'
      };
    }
    return {
      code: 'ب-۲-۱',
      title: 'خدمات جراحی ایمن و مراقبت‌های بیهوشی',
      clause: 'سنجه چک‌لیست جراحی ایمن WHO و نظارت بر ریکاوری',
      target: 'تکمیل ۱۰۰٪ چک‌لیست سه مرحله‌ای جراحی ایمن و کنترل عوارض حین عمل',
      level: 'حیاتی'
    };
  }
  if (sec === 'nursing_office' || /پرستار|تخت|ترخیص|اشغال|بستری/.test(title)) {
    return {
      code: 'ب-۳-۱',
      title: 'مدیریت خدمات پرستاری و مراقبت‌های بالینی',
      clause: 'سنجه استاندارد نسبت کادر پرستاری به تخت فعال',
      target: 'پایش فرآیندهای بالینی، استانداردسازی شیفت‌ها و کاهش زمان ترخیص',
      level: 'پایه‌ای'
    };
  }
  if (sec === 'patient_education' || /آموزش\s*بیمار|رضایت/.test(title)) {
    return {
      code: 'الف-۲-۱',
      title: 'حقوق گیرنده خدمت و آموزش سلامت به بیمار',
      clause: 'سنجه آموزش حین بستری و زمان ترخیص و ارزیابی اثربخشی',
      target: 'پوشش بالای ۹۰٪ آموزش چهره به چهره و ارتقای رضایت‌مندی مراجعین',
      level: 'توسعه‌ای'
    };
  }
  if (sec === 'staff_education' || /آموزش\s*کارکنان|توانمندسازی|پودمان/.test(title)) {
    return {
      code: 'الف-۲-۲',
      title: 'آموزش و توانمندسازی مداوم منابع انسانی',
      clause: 'سنجه سرانه آموزش ضمن خدمت و اثربخشی کرک‌پاتریک',
      target: 'تحقق حداقل ۴۰ ساعت آموزش سالانه برای هر پرسنل و پایش مهارت‌ها',
      level: 'توسعه‌ای'
    };
  }
  return {
    code: 'ب-۱-۱',
    title: 'مدیریت خدمات طب اورژانس و پذیرش بیمارستان',
    clause: 'سنجه تعیین تکلیف ۶ ساعته و پایش سطوح تریاژ ESI',
    target: 'تعیین تکلیف بالای ۹۲٪ بیماران زیر ۶ ساعت و ساماندهی تخت‌های حاد',
    level: 'حیاتی'
  };
}

// محاسبه معیارهای آماری ۴‌گانه برای نوار خلاصه اجرایی
function calculateSlideMetrics(slide) {
  const rows = slide.data || [];
  if (!rows.length) return null;

  const monthlyRows = rows.filter(r => {
    const lbl = r[0] || '';
    return !lbl.includes('سه ماهه') && !lbl.includes('شش ماهه') && !lbl.includes('کل');
  });

  const calcTargetRows = monthlyRows.length > 0 ? monthlyRows : rows;

  let total1404 = 0;
  let total1405 = 0;
  let count4 = 0;
  let count5 = 0;
  let peakMonth = '—';
  let peakVal = -Infinity;

  calcTargetRows.forEach(r => {
    const lbl = r[0] || '';
    const v4 = parseFloat(r[1]);
    const v5 = parseFloat(r[2]);
    if (!isNaN(v4)) {
      total1404 += v4;
      count4++;
      if (v4 > peakVal) {
        peakVal = v4;
        peakMonth = lbl;
      }
    }
    if (!isNaN(v5)) {
      total1405 += v5;
      count5++;
    }
  });

  const avg1404 = count4 ? Math.round((total1404 / count4) * 10) / 10 : 0;
  const avg1405 = count5 ? Math.round((total1405 / count5) * 10) / 10 : 0;

  const isRate = (slide.unit && (slide.unit.includes('درصد') || slide.unit.includes('٪'))) ||
                 (avg1404 <= 100 && avg1404 > 0 && (String(slide.title).includes('نرخ') || String(slide.title).includes('درصد')));

  const displayTotal1404 = isRate ? avg1404 : Math.round(total1404 * 10) / 10;
  const displayTotal1405 = isRate ? avg1405 : Math.round(total1405 * 10) / 10;

  let deltaPct = 0;
  if (displayTotal1404 > 0) {
    deltaPct = Math.round(((displayTotal1405 - displayTotal1404) / displayTotal1404) * 1000) / 10;
  }

  return {
    avgMonthly: avg1404,
    peakMonth: peakMonth,
    peakVal: peakVal > -Infinity ? peakVal : 0,
    total1404: displayTotal1404,
    total1405: displayTotal1405,
    deltaPct: deltaPct,
    isRate: isRate
  };
}

// بج رنگی انحراف و تغییرات عملکرد با تشخیص جهت بهینه شاخص
function getDeltaBadge(v1404, v1405, slideTitle) {
  const num4 = parseFloat(v1404);
  const num5 = parseFloat(v1405);
  if (isNaN(num4) || isNaN(num5) || num4 === 0) {
    if (v1405 && v1405 !== '—') {
      return `<span class="diff-badge diff-neutral">ثبت‌شده</span>`;
    }
    return `<span class="diff-badge diff-neutral">—</span>`;
  }

  const diffPct = Math.round(((num5 - num4) / num4) * 1000) / 10;
  if (diffPct === 0) {
    return `<span class="diff-badge diff-stable">۰.۰٪ ＝ بدون انحراف</span>`;
  }

  // در خطاهای بالینی، سقوط، عفونت، زخم بستر و مرگ‌ومیر، کاهش شاخص مطلوب است
  const isAdverse = /خطا|سقوط|عفونت|مرگ|میر|زخم|عارضه|شکایت|تاخیر|طولانی|تلفات/.test(slideTitle || '');

  if (diffPct > 0) {
    const isGood = !isAdverse;
    const cls = isGood ? 'diff-good' : 'diff-warn';
    const arrow = isGood ? '↗ رشد مطلوب' : '⚠️ افزایش نامطلوب';
    return `<span class="diff-badge ${cls}">+${fa(diffPct)}٪ ${arrow}</span>`;
  } else {
    const isGood = isAdverse;
    const cls = isGood ? 'diff-good' : 'diff-warn';
    const arrow = isGood ? '↘ کاهش مطلوب' : '🔻 افت عملکرد';
    return `<span class="diff-badge ${cls}">${fa(diffPct)}٪ ${arrow}</span>`;
  }
}

async function renderIndicatorSlidesView() {
  const c = $('content');
  if (!c) return;

  const pt = $('ptitle');
  if (pt) pt.textContent = 'شاخص‌های بیمارستان (سامانه جامع تحلیلی و پرزنتیشن)';

  if (!slidesCanView()) {
    ISLIDE_STATE.slides = [];
    ISLIDE_STATE.sections = [];
    ISLIDE_STATE.errorStats = null;
    c.innerHTML = islideNoAccessHtml();
    return;
  }

  c.innerHTML = `
    <div class="islide-wrap" id="islideWrap">
      <div class="islide-loading" style="padding:56px;text-align:center;color:#94a3b8">
        <div class="spin" style="width:44px;height:44px;border:3px solid rgba(56,189,248,.2);border-top-color:#38bdf8;border-radius:50%;margin:0 auto 16px;animation:spin .8s linear infinite"></div>
        در حال واکشی و آماده‌سازی ماتریس جامع ۷۶ شاخص بیمارستان (۱۴۰۴ - ۱۴۰۵)…
      </div>
    </div>
  `;

  try {
    const res = await API.indicatorSlides();
    ISLIDE_STATE.slides = res.slides || [];
    ISLIDE_STATE.sections = res.sections || [];
    ISLIDE_STATE.errorStats = res.error_stats || null;
    ISLIDE_STATE.hospitalName = res.hospital_name || (window.S && S.user && S.user.hospital_name) || 'بیمارستان';
    drawIndicatorSlidesView();
  } catch (err) {
    c.innerHTML = `
      <div class="panel g" style="padding:36px;text-align:center">
        <h3 style="color:#ef4444;margin-bottom:8px">خطا در بارگذاری سامانه شاخص‌ها</h3>
        <p style="color:#94a3b8">${esc(err.message || 'ارتباط با سرور برقرار نشد')}</p>
        <button class="btn btn-g btn-sm" style="margin-top:16px" onclick="renderIndicatorSlidesView()">تلاش مجدد</button>
      </div>
    `;
  }
}

function getFilteredSlides() {
  return ISLIDE_STATE.slides.filter(s => {
    const secMatch = ISLIDE_STATE.activeSection === 'all' || s.section_id === ISLIDE_STATE.activeSection;
    const q = ISLIDE_STATE.searchQuery.trim().toLowerCase();
    const searchMatch = !q || (s.title && s.title.toLowerCase().includes(q)) || (s.slide_text && s.slide_text.toLowerCase().includes(q));
    return secMatch && searchMatch;
  });
}

function getAccredLevelExplain(level) {
  if (level === 'حیاتی') return 'الزامی برای ایمنی بیمار و اعتباربخشی';
  if (level === 'پایه‌ای') return 'الزام استاندارد عملکرد واحد';
  if (level === 'توسعه‌ای') return 'اولویت ارتقای مستمر کیفیت';
  return '';
}

function parseSlideNum(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = parseFloat(String(val).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function calcSlideDeltaPct(baseVal, targetVal) {
  const b = parseSlideNum(baseVal);
  const t = parseSlideNum(targetVal);
  if (b === null || t === null || b === 0) return null;
  return Math.round(((t - b) / b) * 1000) / 10;
}

function fmtSlideCount(val) {
  const n = parseSlideNum(val);
  if (n === null) return '—';
  const str = Number.isInteger(n) ? n.toLocaleString('en-US') : String(Math.round(n * 100) / 100);
  return fa(str).replace(/,/g, '٬').replace(/\./g, '٫');
}

function fmtSlidePct(val) {
  const n = parseSlideNum(val);
  if (n === null) return '—';
  return `${fa(String(Math.round(n * 100) / 100).replace('.', '٫'))}٪`;
}

function fmtSignedSlidePct(val) {
  const n = parseSlideNum(val);
  if (n === null) return '—';
  const sign = n > 0 ? '+' : '';
  return `${sign}${fa(String(Math.round(n * 10) / 10).replace('.', '٫'))}٪`;
}

function findSlideRowByPattern(slide, regex) {
  const rows = (slide && Array.isArray(slide.data)) ? slide.data : [];
  return rows.find(r => regex.test(String(r && r[0] || ''))) || null;
}

function isIndicatorsDataSample(slides, hospitalName) {
  const list = Array.isArray(slides) ? slides : [];
  const s1 = list.find(s => Number(s.slide_number) === 1) || list[0] || null;
  if (s1 && s1.is_example) return true;
  if (/نمونه/.test(String(hospitalName || '')) || /نمونه/.test(String((s1 && s1.title) || ''))) {
    return true;
  }
  // تطبیق دقیق با مقادیر بذر نمونه اولیه در صورت نبود تغییر توسط مرکز
  if (s1 && Array.isArray(s1.data)) {
    const adm = findSlideRowByPattern(s1, /پذیرش/);
    const occ = findSlideRowByPattern(s1, /اشغال\s*تخت/);
    if (adm && occ && parseSlideNum(adm[1]) === 4475 && parseSlideNum(adm[2]) === 4850 &&
        parseSlideNum(occ[1]) === 76.5 && parseSlideNum(occ[2]) === 82) {
      return true;
    }
  }
  return false;
}

function buildExecutiveKpiSummary(slides, errorStats, hospitalName) {
  const list = Array.isArray(slides) ? slides : [];
  const slide1 = list.find(s => Number(s.slide_number) === 1) || null;
  const slide3 = list.find(s => Number(s.slide_number) === 3) || null;
  const slide19 = list.find(s => Number(s.slide_number) === 19) || null;
  const slide61 = list.find(s => Number(s.slide_number) === 61) || null;

  const yearFrom = (slide1 && slide1.year_from) || 1404;
  const yearTo = (slide1 && slide1.year_to) || 1405;
  const yFromFa = fa(yearFrom);
  const yToFa = fa(yearTo);
  const deltaBasis = `هدف ${yToFa} نسبت به پایه ${yFromFa}`;
  const isSample = isIndicatorsDataSample(list, hospitalName);

  const admRow = findSlideRowByPattern(slide1, /پذیرش\s*سالانه|کل\s*پذیرش/);
  const erRow = findSlideRowByPattern(slide1, /مراجعین\s*اورژانس|اورژانس/);
  const surgRow = findSlideRowByPattern(slide1, /اعمال\s*جراحی|جراحی/);
  const delivRow = findSlideRowByPattern(slide1, /زایمان/);

  const h1Row = findSlideRowByPattern(slide3, /شش\s*ماهه\s*اول/);
  const h2Row = findSlideRowByPattern(slide3, /شش\s*ماهه\s*دوم/);
  const electiveRow = findSlideRowByPattern(slide19, /الکتیو/);
  const emergSurgRow = findSlideRowByPattern(slide19, /اورژانسی/);
  const nvdRow = findSlideRowByPattern(slide19, /زایمان\s*طبیعی/);
  const csRow = findSlideRowByPattern(slide19, /سزارین/);

  const handRow = findSlideRowByPattern(slide61, /بهداشت\s*دست/);
  const haiRow = findSlideRowByPattern(slide61, /عفونت.*بیمارستانی|HAI/i);

  const admBase = admRow ? parseSlideNum(admRow[1]) : null;
  const admTarget = admRow ? parseSlideNum(admRow[2]) : null;
  const admDelta = calcSlideDeltaPct(admBase, admTarget);
  const h1Base = h1Row ? parseSlideNum(h1Row[1]) : null;
  const h2Base = h2Row ? parseSlideNum(h2Row[1]) : null;
  const hParts = (h1Base !== null && h2Base !== null && admBase !== null && Math.abs((h1Base + h2Base) - admBase) < 1)
    ? ` · نیمه اول ${yFromFa}: ${fmtSlideCount(h1Base)} | دوم: ${fmtSlideCount(h2Base)}`
    : '';

  const erBase = erRow ? parseSlideNum(erRow[1]) : null;
  const erTarget = erRow ? parseSlideNum(erRow[2]) : null;
  const erDelta = calcSlideDeltaPct(erBase, erTarget);
  const erShare = (erBase !== null && admBase && admBase > 0)
    ? Math.round((erBase / admBase) * 1000) / 10
    : null;

  const surgBase = surgRow ? parseSlideNum(surgRow[1]) : null;
  const surgTarget = surgRow ? parseSlideNum(surgRow[2]) : null;
  const surgDelta = calcSlideDeltaPct(surgBase, surgTarget);
  const elecBase = electiveRow ? parseSlideNum(electiveRow[1]) : null;
  const emSurgBase = emergSurgRow ? parseSlideNum(emergSurgRow[1]) : null;
  const surgBreakdown = (elecBase !== null && emSurgBase !== null)
    ? ` · الکتیو: ${fmtSlideCount(elecBase)} | اورژانسی: ${fmtSlideCount(emSurgBase)} (${yFromFa})`
    : '';

  const delivBase = delivRow ? parseSlideNum(delivRow[1]) : null;
  const delivTarget = delivRow ? parseSlideNum(delivRow[2]) : null;
  const delivDelta = calcSlideDeltaPct(delivBase, delivTarget);
  const nvdBase = nvdRow ? parseSlideNum(nvdRow[1]) : null;
  const csBase = csRow ? parseSlideNum(csRow[1]) : null;
  const nvdShare = (nvdBase !== null && delivBase && delivBase > 0)
    ? Math.round((nvdBase / delivBase) * 1000) / 10
    : null;

  const handBase = handRow ? parseSlideNum(handRow[1]) : null;
  const handTarget = handRow ? parseSlideNum(handRow[2]) : null;
  const handDelta = calcSlideDeltaPct(handBase, handTarget);
  const haiBase = haiRow ? parseSlideNum(haiRow[1]) : null;
  const haiTarget = haiRow ? parseSlideNum(haiRow[2]) : null;

  const hasLiveErrors = !!(errorStats && typeof errorStats === 'object');

  return {
    isSample,
    yearFrom,
    yearTo,
    deltaBasis,
    cards: [
      {
        key: 'admissions',
        icon: '🏥',
        color: '#38bdf8',
        glow: 'rgba(56,189,248,0.25)',
        title: 'کل پذیرش و مراجعین سالانه',
        valueHtml: admBase !== null ? `${fmtSlideCount(admBase)} <span class="kpi-unit">بیمار (پایه ${yFromFa})</span>` : '— <span class="kpi-unit">ثبت‌نشده</span>',
        subText: admTarget !== null ? `هدف ${yToFa}: ${fmtSlideCount(admTarget)} بیمار${hParts}` : 'مبنای مقایسه‌ای در ماتریس ثبت نشده است',
        deltaPill: admDelta !== null ? `${fmtSignedSlidePct(admDelta)} ${admDelta >= 0 ? '↗' : '↘'} · ${deltaBasis}` : null,
        isSampleCard: isSample,
        badge: null
      },
      {
        key: 'emergency',
        icon: '🚨',
        color: '#f59e0b',
        glow: 'rgba(245,158,11,0.25)',
        title: 'مراجعین بخش اورژانس',
        valueHtml: erBase !== null ? `${fmtSlideCount(erBase)} <span class="kpi-unit">مراجعه (پایه ${yFromFa})</span>` : '— <span class="kpi-unit">ثبت‌نشده</span>',
        subText: erTarget !== null
          ? `هدف ${yToFa}: ${fmtSlideCount(erTarget)} مراجعه${erShare !== null ? ` · سهم از کل پذیرش ${yFromFa}: ${fmtSlidePct(erShare)}` : ''}`
          : 'مبنای مقایسه‌ای در ماتریس ثبت نشده است',
        deltaPill: erDelta !== null ? `${fmtSignedSlidePct(erDelta)} ${erDelta >= 0 ? '↗' : '↘'} · ${deltaBasis}` : null,
        pillTone: 'amber',
        isSampleCard: isSample,
        badge: null
      },
      {
        key: 'surgeries',
        icon: '🩺',
        color: '#a855f7',
        glow: 'rgba(168,85,247,0.25)',
        title: 'اعمال جراحی اتاق عمل',
        valueHtml: surgBase !== null ? `${fmtSlideCount(surgBase)} <span class="kpi-unit">عمل جراحی (پایه ${yFromFa})</span>` : '— <span class="kpi-unit">ثبت‌نشده</span>',
        subText: surgTarget !== null ? `هدف ${yToFa}: ${fmtSlideCount(surgTarget)} مورد${surgBreakdown}` : 'مبنای مقایسه‌ای در ماتریس ثبت نشده است',
        deltaPill: surgDelta !== null ? `${fmtSignedSlidePct(surgDelta)} ${surgDelta >= 0 ? '↗' : '↘'} · ${deltaBasis}` : null,
        isSampleCard: isSample,
        badge: null
      },
      {
        key: 'deliveries',
        icon: '👶',
        color: '#10a0b9',
        glow: 'rgba(16,160,185,0.25)',
        title: 'ترویج زایمان طبیعی و ایمن',
        valueHtml: delivBase !== null ? `${fmtSlideCount(delivBase)} <span class="kpi-unit">زایمان (پایه ${yFromFa})</span>` : '— <span class="kpi-unit">ثبت‌نشده</span>',
        subText: delivBase !== null
          ? `${nvdBase !== null && csBase !== null ? `طبیعی: ${fmtSlideCount(nvdBase)} (${fmtSlidePct(nvdShare)} کل ${yFromFa}) | سزارین: ${fmtSlideCount(csBase)}` : `عملکرد پایه ${yFromFa}`}${delivTarget !== null ? ` · هدف ${yToFa}: ${fmtSlideCount(delivTarget)}` : ''}`
          : 'مبنای مقایسه‌ای در ماتریس ثبت نشده است',
        deltaPill: delivDelta !== null ? `${fmtSignedSlidePct(delivDelta)} ${delivDelta >= 0 ? '↗' : '↘'} · ${deltaBasis}` : null,
        isSampleCard: isSample,
        badge: (nvdShare !== null && nvdShare >= 50)
          ? { label: 'شاخص ممتاز', tone: 'excellent', explain: `سهم زایمان طبیعی بالاتر از ۵۰٪ از کل زایمان‌های ${yFromFa}` }
          : null
      },
      {
        key: 'safety',
        icon: '🛡️',
        color: '#ef4444',
        glow: 'rgba(239,68,68,0.25)',
        title: 'شاخص ایمنی بیمار و وقایع',
        valueHtml: hasLiveErrors
          ? `${fa(errorStats.year_count)} <span class="kpi-unit">گزارش (سال ${fa(errorStats.current_year)})</span>`
          : '— <span class="kpi-unit">داده زنده خطا در دسترس نیست</span>',
        subText: hasLiveErrors
          ? `کل تاریخچه سامانه خطا: ${fa(errorStats.total_all)} مورد | واقعه نگهبان (Sentinel): ${fa(errorStats.sentinel_count)}`
          : 'آمار زنده از سامانه گزارش خطا دریافت نشد',
        deltaPill: null,
        isSampleCard: false,
        isLiveCard: hasLiveErrors,
        badge: {
          label: 'حیاتی',
          tone: 'critical',
          explain: 'اولویت الزامی ایمنی بیمار و پیگیری فوری وقایع نگهبان (Sentinel)'
        }
      },
      {
        key: 'infection',
        icon: '🧼',
        color: '#149fb8',
        glow: 'rgba(20,159,184,0.25)',
        title: 'کنترل عفونت و بهداشت دست',
        valueHtml: handBase !== null ? `${fmtSlidePct(handBase)} <span class="kpi-unit">بهداشت دست (پایه ${yFromFa})</span>` : '— <span class="kpi-unit">ثبت‌نشده</span>',
        subText: handTarget !== null
          ? `هدف ${yToFa}: ${fmtSlidePct(handTarget)}${haiBase !== null && haiTarget !== null ? ` · عفونت بیمارستانی (HAI): پایه ${yFromFa}: ${fmtSlidePct(haiBase)} ← هدف ${yToFa}: ${fmtSlidePct(haiTarget)}` : ''}`
          : 'مبنای مقایسه‌ای در ماتریس کنترل عفونت ثبت نشده است',
        deltaPill: handDelta !== null ? `${fmtSignedSlidePct(handDelta)} ${handDelta >= 0 ? '↗' : '↘'} · ${deltaBasis}` : null,
        isSampleCard: isSample,
        badge: null
      }
    ]
  };
}

function renderExecutiveKpiDeckHtml() {
  const summary = buildExecutiveKpiSummary(ISLIDE_STATE.slides, ISLIDE_STATE.errorStats, getHospitalName());
  const sampleBanner = summary.isSample ? `
    <div class="islide-sample-banner" role="note">
      <span class="kpi-sample-tag">داده نمونه</span>
      <span>مقادیر ماتریس شاخص‌های ${fa(summary.yearFrom)}–${fa(summary.yearTo)} در کارت‌ها و اسلایدها نمونه — داده واقعی این مرکز نیست؛ آمار گزارش خطا به‌صورت زنده از سامانه خوانده می‌شود.</span>
    </div>
  ` : '';

  const cardsHtml = summary.cards.map(card => {
    const sourcePill = card.isSampleCard
      ? '<span class="kpi-sample-tag" title="نمونه — داده واقعی این مرکز نیست">داده نمونه</span>'
      : (card.isLiveCard ? '<span class="kpi-live-tag">داده زنده</span>' : '');
    const pillCls = card.pillTone === 'amber' ? 'kpi-trend-pill kpi-pill-amber' : 'kpi-trend-pill';
    const badgeCls = card.badge && card.badge.tone === 'critical'
      ? 'kpi-trend-pill kpi-pill-critical'
      : 'kpi-trend-pill kpi-pill-excellent';
    return `
      <div class="islide-kpi-card" data-kpi-key="${card.key}" style="--kpi-col:${card.color};--kpi-glow:${card.glow}">
        <div class="kpi-icon">${card.icon}</div>
        <div class="kpi-body">
          <div class="kpi-title-row">
            <div class="kpi-title">${esc(card.title)}</div>
            ${sourcePill}
          </div>
          <div class="kpi-val">${card.valueHtml}</div>
          <div class="kpi-sub">
            <span>${esc(card.subText)}</span>
            ${card.deltaPill ? `<span class="${pillCls}">${esc(card.deltaPill)}</span>` : ''}
          </div>
          ${card.badge ? `
            <div class="kpi-badge-explain-row">
              <span class="${badgeCls}">${esc(card.badge.label)}</span>
              <span class="kpi-badge-note">${esc(card.badge.explain)}</span>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  return `${sampleBanner}<div class="islide-kpi-summary-row">${cardsHtml}</div>`;
}

function drawIndicatorSlidesView() {
  const c = $('content');
  if (!c) return;

  const filtered = getFilteredSlides();
  const totalCount = ISLIDE_STATE.slides.length;
  
  if (ISLIDE_STATE.currentSlideIndex >= filtered.length) {
    ISLIDE_STATE.currentSlideIndex = 0;
  }
  const currentSlide = filtered[ISLIDE_STATE.currentSlideIndex] || filtered[0] || null;

  c.innerHTML = `
    <div class="islide-container" id="islideContainer">
      
      <!-- ۱. کارت‌های کلان ۶‌گانه مدیریتی بیمارستان (محاسبه‌شده مستقیم از ماتریس همین صفحه و آمار زنده) -->
      ${renderExecutiveKpiDeckHtml()}

      <!-- ۲. نوار کنترل و تب‌های ابزاری اصلی سامانه -->
      <div class="islide-topbar panel g">
        <div class="islide-header-info">
          <div class="islide-badge-chip">◈ سامانه جامع پایش، تحلیل و ثبت شاخص‌های ${esc(getHospitalName())}</div>
          <h2 class="islide-page-title">داشبورد تحلیلی و ابزار جامع شاخص‌ها (۱۴۰۴ - ۱۴۰۵)</h2>
          <div class="islide-page-sub">تحلیل خط‌به‌خط، داده‌های ماهانه، نمودارهای مقایسه‌ای و ثبت مقادیر ۷۶ شاخص در ۷ سرفصل کلان</div>
        </div>

        <div class="islide-top-actions">
          <div class="islide-search-box">
            <input type="text" placeholder="جستجو در ۷۶ شاخص…" value="${esc(ISLIDE_STATE.searchQuery)}" oninput="onSlideSearch(this.value)">
            <span class="search-icon-hint">🔍</span>
          </div>

          <!-- کلیدهای سوئیچ ابزار -->
          <div class="btn-group">
            <button class="btn btn-o btn-sm ${ISLIDE_STATE.viewMode === 'slide' ? 'btn-active' : ''}" onclick="setSlideViewMode('slide')" title="پرزنتیشن و اسلایدهای تحلیلی">
              📽️ پرزنتیشن و اسلایدها
            </button>
            <button class="btn btn-o btn-sm ${ISLIDE_STATE.viewMode === 'grid' ? 'btn-active' : ''}" onclick="setSlideViewMode('grid')" title="گالری تمام ۷۶ شاخص">
              ▦ گالری شاخص‌ها (${fa(totalCount)})
            </button>
            <button class="btn btn-o btn-sm ${ISLIDE_STATE.viewMode === 'editor' ? 'btn-active' : ''}" onclick="setSlideViewMode('editor')" title="ابزار ورود و ویرایش داده‌های ماهانه اکسل">
              ✏️ ابزار ورود مقادیر ماهانه
            </button>
            <button class="btn btn-o btn-sm ${ISLIDE_STATE.viewMode === 'national' ? 'btn-active' : ''}" onclick="setSlideViewMode('national')" title="شناسنامه شاخص‌های ملی اعتباربخشی">
              📋 ۶۱ شاخص اعتباربخشی
            </button>
          </div>

          <a href="${API.indicatorSlidesExcelUrl()}" class="btn btn-g btn-sm" download title="دانلود فایل اکسل کامل شاخص‌ها">
            📥 خروجی اکسل
          </a>

          <button class="btn btn-o btn-sm" onclick="printSlidePresentation()" title="چاپ رسمی و گزارش‌گیری">
            🖨️ چاپ
          </button>
        </div>
      </div>

      <!-- ۳. نوار فیلتر سرفصل‌های هفت‌گانه (Horizontal RTL Flow طبق Rule 11) -->
      ${ISLIDE_STATE.viewMode !== 'national' ? `
        <div class="islide-sections-bar">
          <button class="islide-sec-tab ${ISLIDE_STATE.activeSection === 'all' ? 'on' : ''}" onclick="setSlideSection('all')">
            همه سرفصل‌ها <span class="sec-cnt">(${fa(totalCount)})</span>
          </button>
          ${ISLIDE_STATE.sections.map(sec => {
            const theme = ISLIDE_THEMES[sec.id] || { primary: '#38bdf8', icon: '📊' };
            return `
              <button class="islide-sec-tab ${ISLIDE_STATE.activeSection === sec.id ? 'on' : ''}" onclick="setSlideSection('${sec.id}')" style="--theme-col:${theme.primary}">
                ${theme.icon || ''} ${esc(sec.title)} <span class="sec-cnt">(${fa(sec.count)})</span>
              </button>
            `;
          }).join('')}
        </div>
      ` : ''}

      <!-- ۴. محتوای فعال بر اساس حالت ابزار -->
      ${renderActiveViewMode(currentSlide, filtered)}
    </div>
  `;
}

function renderActiveViewMode(currentSlide, filtered) {
  if (ISLIDE_STATE.viewMode === 'national') {
    return renderNationalIndicatorsTab();
  }
  if (ISLIDE_STATE.viewMode === 'grid') {
    return renderSlideGrid(filtered);
  }
  if (ISLIDE_STATE.viewMode === 'editor') {
    return renderExcelEditor();
  }
  return renderSlidePlayer(currentSlide, filtered);
}

// --------------------------------------------------------------------------
// حالت ۱: پرزنتیشن و اسلاید تحلیلی (Presentation Mode)
// --------------------------------------------------------------------------
function renderSlidePlayer(slide, list) {
  if (!slide) {
    return `<div class="panel g empty" style="padding:48px;text-align:center">شاخصی با فیلترهای انتخابی یافت نشد.</div>`;
  }

  const idx = list.indexOf(slide);
  const total = list.length;
  const theme = ISLIDE_THEMES[slide.section_id] || { primary: '#38bdf8', secondary: '#f59e0b', bg: 'rgba(56,189,248,0.08)', border: '#0284c7' };
  const canEdit = hasPerm('manage_indicators') || hasPerm('manage_indicator_slides') || hasPerm('manage_bsc') || (S.user && ['admin', 'nursing_director', 'hospital_president', 'quality_control_manager'].includes(canonicalRoleCode(S.user.role_code)));
  const accred = getAccreditationStandardForSlide(slide);
  const metrics = calculateSlideMetrics(slide);

  // اگر اسلاید ۱ (کاور بیمارستان) باشد، کاور لوکس نشان می‌دهیم
  if (slide.slide_number === 1) {
    return renderSlide1Cover(slide, theme, list);
  }

  return `
    <div class="islide-player-card panel g" style="--card-border:${theme.border};--card-glow:${theme.primary}">
      <!-- نوار ناوبری بالای اسلاید -->
      <div class="islide-nav-header">
        <div class="islide-meta-tags">
          <span class="islide-sec-tag" style="background:${theme.bg};color:${theme.primary};border:1px solid ${theme.border}">
            ${theme.icon || '📌'} ${esc(slide.section_title)}
          </span>
          <span class="islide-num-tag">اسلاید ${fa(slide.slide_number)} از ۷۶ (شاخص ${fa(idx + 1)} از ${fa(total)})</span>
          ${slide.unit ? `<span class="islide-unit-tag">واحد سنجش: ${esc(slide.unit)}</span>` : ''}
          ${accred ? `
            <span class="islide-accred-badge" title="${esc(accred.title)}">
              🏅 سنجه ملی: <strong>${esc(accred.code)}</strong> (${esc(accred.level)}${getAccredLevelExplain(accred.level) ? ` — ${esc(getAccredLevelExplain(accred.level))}` : ''})
            </span>
          ` : ''}
        </div>

        <div class="islide-nav-controls">
          <button class="btn btn-o btn-sm" onclick="navPrevSlide()" ${idx === 0 ? 'disabled' : ''} title="اسلاید قبلی">
            ‹ قبلی
          </button>
          
          <div class="islide-progress-pill">
            <input type="range" min="0" max="${total - 1}" value="${idx}" oninput="jumpToSlide(this.value)">
          </div>

          <button class="btn btn-o btn-sm" onclick="navNextSlide()" ${idx === total - 1 ? 'disabled' : ''} title="اسلاید بعدی">
            بعدی ›
          </button>

          <button class="btn btn-o btn-sm islide-play-btn ${ISLIDE_STATE.isPlaying ? 'on' : ''}" onclick="toggleSlidePlay()" title="${ISLIDE_STATE.isPlaying ? 'توقف پخش' : 'پخش خودکار'}">
            ${ISLIDE_STATE.isPlaying ? '⏸ توقف' : '▶ پخش خودکار'}
          </button>

          <button class="btn btn-o btn-sm" onclick="toggleFullscreenPresentation()" title="حالت تمام صفحه">
            ⛶ تمام‌صفحه
          </button>

          ${canEdit ? `
            <button class="btn btn-g btn-sm" onclick="openDirectEditorForSlide(${slide.slide_number})" title="ورود و اصلاح داده‌های این شاخص">
              ✏️ ورود/ویرایش مقادیر
            </button>
          ` : ''}
        </div>
      </div>

      <!-- صفحه نمایش اصلی اسلاید (Screen) -->
      <div class="islide-screen" id="islideScreen">
        
        <!-- عنوان شاخص -->
        <div class="islide-title-box">
          <div class="islide-title-badge">شاخص شماره ${fa(slide.slide_number)}</div>
          <h3 class="islide-main-title" style="color:${theme.primary}">
            ${esc(cleanSlideTitle(slide.title))}
          </h3>
          ${slide.slide_text && slide.slide_text !== slide.title ? `
            <div class="islide-text-banner">${esc(cleanSlideTitle(slide.slide_text))}</div>
          ` : ''}
        </div>

        <!-- نوار ۴ متری خلاصه عملکرد اجرایی این شاخص -->
        ${metrics ? `
          <div class="islide-exec-strip">
            <div class="islide-metric-pill" style="--m-color:#38bdf8">
              <span class="m-label">میانگین عملکرد ماهانه</span>
              <span class="m-value">
                ${fa(metrics.avgMonthly)}
                <span class="sub">${esc(slide.unit || '')}</span>
              </span>
              <span class="m-detail">عملکرد پایه ۱۴۰۴ بر اساس دوره‌های ماهانه</span>
            </div>

            <div class="islide-metric-pill" style="--m-color:#f59e0b">
              <span class="m-label">بیشترین مقدار ثبت‌شده (پیک)</span>
              <span class="m-value">
                ${fa(metrics.peakVal)}
                <span class="sub">(${esc(metrics.peakMonth)})</span>
              </span>
              <span class="m-detail">ماه اوج فعالیت و بار مراجعات بیمارستان</span>
            </div>

            <div class="islide-metric-pill" style="--m-color:#10a0b9">
              <span class="m-label">${metrics.isRate ? 'هدف میانگین سال ۱۴۰۵' : 'مجموع هدف‌گذاری سال ۱۴۰۵'}</span>
              <span class="m-value">
                ${fa(metrics.total1405)}
                <span class="sub">${esc(slide.unit || '')}</span>
              </span>
              <span class="m-detail">پایه ۱۴۰۴: ${fa(metrics.total1404)} ${esc(slide.unit || '')}</span>
            </div>

            <div class="islide-metric-pill" style="--m-color:${metrics.deltaPct >= 0 ? '#34bbd3' : '#f87171'}">
              <span class="m-label">نرخ رشد / تغییر هدف (Δ٪)</span>
              <span class="m-value">
                ${metrics.deltaPct >= 0 ? '+' + fa(metrics.deltaPct) + '٪' : fa(metrics.deltaPct) + '٪'}
                <span class="sub">${metrics.deltaPct >= 0 ? '↗ رشد' : '↘ کاهش'}</span>
              </span>
              <span class="m-detail">محاسبه انحراف هدف ۱۴۰۵ نسبت به مرجع ۱۴۰۴</span>
            </div>
          </div>
        ` : ''}

        <!-- نمودار برداری SVG تمام رنگی و شارپ -->
        <div class="islide-chart-viewport">
          ${renderSvgChart(slide, theme)}
        </div>

        <!-- ۴ کارت تحلیلی، اصلاحی، افق استراتژیک و اعتباربخشی (Horizontal RTL Flow) -->
        <div class="islide-insights-row">
          <div class="islide-insight-card analysis">
            <div class="ins-title">💡 تحلیل بالینی و مدیریتی شاخص</div>
            <div class="ins-body">
              ${slide.analysis_note ? esc(cleanSlideTitle(slide.analysis_note)) : `بررسی روندهای عددی سال ۱۴۰۴ نشان‌دهنده انضباط عملکردی در بخش مربوطه است. پایش مستمر این شاخص در کمیته پایش کیفیت و اعتباربخشی مطرح و گلوگاه‌های اجرایی بررسی می‌گردد.`}
            </div>
          </div>

          <div class="islide-insight-card corrective">
            <div class="ins-title">⚡ اقدامات اصلاحی و پایش مصوب</div>
            <div class="ins-body">
              ${slide.corrective_actions ? esc(slide.corrective_actions) : getDefaultCorrectiveAction(slide)}
            </div>
          </div>

          <div class="islide-insight-card strategic">
            <div class="ins-title">🎯 افق استراتژیک و هدف‌گذاری ۱۴۰۵</div>
            <div class="ins-body">
              هدف‌گذاری سال ۱۴۰۵ با رویکرد ارتقای بهره‌وری و بهبود بالینی تدوین شده و ماتریس فصلی آن جهت تحقق ۱۰۰ درصدی در کارتابل مسئولین بخش‌ها قرار گرفته است.
            </div>
          </div>

          ${accred ? `
            <div class="islide-insight-card accreditation">
              <div class="ins-title">🏅 سنجه اعتباربخشی ملی (${esc(accred.code)})</div>
              <div class="ins-body">
                <strong>${esc(accred.title)}</strong><br>
                <span>${esc(accred.clause)} — الزامات: ${esc(accred.target)}</span>
              </div>
            </div>
          ` : ''}
        </div>

        <!-- جدول داده‌های عددی ماهانه و فصلی خط‌به‌خط -->
        <div class="islide-table-section">
          <div class="islide-table-hd">
            <span class="hd-title">📋 جدول داده‌های عددی و مقایسه عملکرد سال‌های ۱۴۰۴ و ۱۴۰۵</span>
            <div class="hd-actions">
              <span class="sub-txt" style="color:#94adb2;font-size:12.5px;margin-left:12px">واحد سنجش: <strong>${esc(slide.unit || 'عدد')}</strong></span>
              ${canEdit ? `<button class="btn btn-o btn-sm" onclick="openDirectEditorForSlide(${slide.slide_number})">✏️ ویرایش مقادیر جدول</button>` : ''}
            </div>
          </div>
          <div class="islide-table-wrap">
            ${renderSlideDataTable(slide)}
          </div>
        </div>

      </div>
    </div>
  `;
}

// تولید اقدامات اصلاحی بالینی متناسب در صورت خالی بودن
function getDefaultCorrectiveAction(slide) {
  const sec = slide.section_id || '';
  if (sec === 'patient_safety') {
    return '۱. ثبت به‌موقع وقایع در سامانه ۲. برگزاری تحلیل ریشه‌ای (RCA) خطاهای با شدت بالا ۳. برگزاری راندهای ماهانه ایمنی بیمار و آموزش سرپرستاران';
  }
  if (sec === 'infection_control') {
    return '۱. پایش گام‌های پنج‌گانه بهداشت دست طبق استاندارد WHO ۲. نظارت مداوم بر ایزولاسیون و ضدعفونی سطوح ۳. غربالگری میکروبی بخش‌های پرخطر';
  }
  if (sec === 'surgical_maternity') {
    return '۱. ممیزی مستمر چک‌لیست جراحی ایمن ۲. کلاس‌های آمادگی برای زایمان طبیعی فیزیولوژیک ۳. بهینه‌سازی زمان انتقال بیمار از ریکاوری به بخش';
  }
  if (sec === 'nursing_office') {
    return '۱. پایش استاندارد نسبت کادر پرستاری به تخت ۲. بهینه‌سازی فرآیند ترخیص بالینی ۳. ارزیابی مهارت‌های بالینی در تحویل شیفت';
  }
  if (sec === 'patient_education') {
    return '۱. ارائه پمفلت‌ها و آموزش‌های چندرسانه‌ای حین بستری ۲. پیگیری تلفنی بیماران پس از ترخیص ۳. سنجش اثربخشی آموزش‌های ارائه‌شده';
  }
  if (sec === 'staff_education') {
    return '۱. برگزاری کارگاه‌های عملی مبتنی بر شبیه‌سازی ۲. سنجش اثربخشی دوره‌ها بر اساس الگوی کرک‌پاتریک ۳. جبران ساعات آموزشی کادر درمان';
  }
  return '۱. پایش منظم زمان تریاژ و تعیین تکلیف ۲. تسهیل پذیرش بستری و ترخیص ۳. گزارش‌دهی دوره‌ای به ریاست و تیم رهبری بیمارستان';
}

// رندر کاور شکیل اسلاید ۱ (بیمارستان در یک نگاه)
function renderSlide1Cover(slide, theme, list) {
  return `
    <div class="islide-player-card panel g" style="--card-border:${theme.border};--card-glow:${theme.primary}">
      <div class="islide-cover-hero">
        <div class="cover-badge">◈ گزارش جامع و تحلیلی شاخص‌های ${esc(getHospitalName())}</div>
        <h1 class="cover-title">${esc(getHospitalName())} در یک نگاه</h1>
        <h2 class="cover-years">ارزیابی، مقایسه و تحلیل عملکرد سال‌های ۱۴۰۴ - ۱۴۰۵</h2>
        <p class="cover-desc">
          سامانه پایش هوشمند ۷۶ شاخص عملکردی، بالینی، ایمنی و اعتباربخشی در ۷ حوزه کلان بیمارستانی به همراه ماتریس داده‌های ۱۲ ماهه، فصلی و اقدامات اصلاحی مصوب.
        </p>

        <div class="cover-sections-grid">
          ${ISLIDE_STATE.sections.map(sec => {
            const th = ISLIDE_THEMES[sec.id] || { primary: '#38bdf8', icon: '📊' };
            return `
              <div class="cover-sec-item" onclick="jumpToSection('${sec.id}')" style="--c-col:${th.primary}">
                <div class="cs-icon">${th.icon || '📌'}</div>
                <div class="cs-title">${esc(sec.title)}</div>
                <div class="cs-count">${fa(sec.count)} شاخص</div>
              </div>
            `;
          }).join('')}
        </div>

        <div class="islide-chart-viewport" style="margin-top:24px;border-radius:18px;background:rgba(15,23,42,0.7);padding:20px;border:1px solid rgba(56,189,248,0.25)">
          <div style="font-weight:800;color:#38bdf8;margin-bottom:14px;display:flex;align-items:center;gap:8px;font-size:15px">
            📊 نمودار مقایسه‌ای شاخص‌های کلان عملکردی بیمارستان سال‌های ۱۴۰۴ و ۱۴۰۵
          </div>
          ${renderSvgChart(slide, theme)}
        </div>

        <div class="islide-table-section" style="margin-top:22px">
          <div class="islide-table-hd">
            <span class="hd-title">📋 ماتریس مقایسه‌ای شاخص‌های کلان بیمارستان</span>
            <span class="sub-txt" style="color:#94adb2">عملکرد پایه ۱۴۰۴ و اهداف استراتژیک ۱۴۰۵</span>
          </div>
          <div class="islide-table-wrap">
            ${renderSlideDataTable(slide)}
          </div>
        </div>

        <div class="cover-action-bar" style="margin-top:26px">
          <button class="btn btn-g btn-lg" onclick="navNextSlide()">
            ورود و مشاهده شاخص‌های کلان بیمارستان (اسلاید ۲) ‹
          </button>
          <button class="btn btn-o btn-lg" onclick="setSlideViewMode('grid')">
            نمایش گالری همه ۷۶ شاخص ▦
          </button>
          <button class="btn btn-o btn-lg" onclick="setSlideViewMode('editor')">
            ابزار ورود و ویرایش مقادیر ماهانه ✏️
          </button>
        </div>
      </div>
    </div>
  `;
}

// ————— چیدمان هوشمند برچسب‌های محور افقی نمودار (Anti-Overlap Labels) —————
// چرا: برچسب‌های بلند فارسی (مثل عناوین اسلایدهای «در یک نگاه») تک‌خطی و روی هم می‌افتادند.
// تخمین عمداً محافظه‌کارانه (کمی بزرگ‌تر از واقعیت) تا متن هرگز در هم فرونرود.
function svgTextWidth(str, fs) {
  let w = 0;
  for (const ch of String(str || '')) {
    if (ch === ' ') w += fs * 0.28;
    else if (/[0-9]/.test(ch)) w += fs * 0.56;
    else if (/[a-zA-Z]/.test(ch)) w += fs * 0.56;
    else if ('()%٪،,؛:«»-–—/.'.includes(ch)) w += fs * 0.38;
    else w += fs * 0.55;
  }
  return w;
}

// شکستن متن به سطرهای «متوازن» (کمینه‌کردن بیشینه‌ی پهنا) با حداکثر maxK سطر.
// چرا حریصانه نه: شکستن حریصانه سطر اول را لبریز و سطر آخر را لاغر می‌کرد و
// همان سطر لبریز، الگوریتم را به چرخش می‌انداخت. اینجا کوچک‌ترین k سطری که
// «همه‌ی سطرهایش» جا می‌شوند انتخاب می‌شود؛ اگر هیچ‌کدام جا نشود null برمی‌گردد.
function balanceWrapSvgLabel(text, fs, maxW, maxK) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const n = words.length;
  const w = words.map(x => svgTextWidth(x, fs));
  const sp = svgTextWidth(' ', fs);
  const segW = (i, j) => { let s = 0; for (let k = i; k < j; k++) s += w[k] + (k > i ? sp : 0); return s; };

  for (let k = 1; k <= Math.min(maxK, n); k++) {
    const INF = Infinity;
    // dp[j][t] = کمینه‌ی بیشینه‌پهنای ممکن برای t سطر روی j کلمه اول
    const dp = Array.from({ length: n + 1 }, () => Array(k + 1).fill(INF));
    const cut = Array.from({ length: n + 1 }, () => Array(k + 1).fill(0));
    dp[0][0] = 0;
    for (let t = 1; t <= k; t++) {
      for (let j = t; j <= n; j++) {
        for (let i = t - 1; i < j; i++) {
          if (dp[i][t - 1] === INF) continue;
          const cand = Math.max(dp[i][t - 1], segW(i, j));
          if (cand < dp[j][t]) { dp[j][t] = cand; cut[j][t] = i; }
        }
      }
    }
    if (dp[n][k] === INF || dp[n][k] > maxW) continue;
    const lines = [];
    let j = n;
    for (let t = k; t >= 1; t--) { const i = cut[j][t]; lines.unshift(words.slice(i, j).join(' ')); j = i; }
    return lines;
  }
  return null;
}

// انتخاب بهترین چیدمان برچسب‌ها بر پایه پهنای هر گروه و بلندی متن‌ها:
// ۱) تک‌خطی افقی  ۲) شکستن متوازن به ۲-۳ سطر (عناوین بلند «در یک نگاه»)
// ۳) دو ردیف پله‌ای برای گروه‌های پرتعداد (۱۲ ماه + فصول)  ۴) چرخش — آخرین سنگر
function planCategoryLabels(categories, groupW, fs) {
  const MARGIN = 1.03; // حاشیه اطمینان سبک روی تخمین پهنای متن
  const avail = groupW - 8;
  const widthOf = (s, size) => svgTextWidth(s, size) * MARGIN;
  const asLines = c => [c];

  // ۱) همه برچسب‌ها تک‌خطی جا می‌شوند
  if (categories.every(c => widthOf(c, fs) <= avail)) {
    return { mode: 'single', fs, lineH: 13.5, wrapped: categories.map(asLines), padBottom: 58, categories };
  }

  // ۲) شکستن متوازن سطرها — ابتدا با اندازه پایه، در صورت نیاز یک پله کوچک‌تر
  for (const size of [fs, fs - 1]) {
    const wrapped = [];
    let ok = true;
    let maxLines = 1;
    for (const c of categories) {
      const lines = balanceWrapSvgLabel(c, size, avail / MARGIN, 3);
      if (!lines) { ok = false; break; }
      wrapped.push(lines);
      maxLines = Math.max(maxLines, lines.length);
    }
    if (ok) {
      return { mode: 'wrap', fs: size, lineH: 13.5, wrapped, padBottom: 26 + maxLines * 13.5 + 8, categories };
    }
  }

  // ۳) دو ردیف پله‌ای: هر برچسب عملاً دو برابر پهنای گروه را در اختیار دارد
  //    (اگر با اندازه پایه جا نشد، یک پله کوچک‌تر هم امتحان می‌شود تا از چرخش پرهیز کنیم)
  const staggerAvail = groupW * 2 - 12;
  if (categories.length >= 5) {
    for (const size of [fs, fs - 1]) {
      if (categories.every(c => svgTextWidth(c, size) * MARGIN <= staggerAvail)) {
        return { mode: 'stagger', fs: size, lineH: 0, staggerOffset: 16, wrapped: categories.map(asLines), padBottom: 60, categories };
      }
    }
  }

  // ۴) چرخش ۳۲ درجه — آخرین راه‌حل برای داده‌های غیرمنتظره
  const maxW = Math.max(...categories.map(c => svgTextWidth(c, fs)));
  return {
    mode: 'rotate', fs: fs - 0.5, rotate: 32, wrapped: categories.map(asLines),
    padBottom: Math.max(72, Math.min(maxW * 0.53 + 30, 132)), categories
  };
}

// رندر یک برچسب محور طبق پلن چیدمان (تک/چند خطی، پله‌ای یا چرخیده)
function renderCategoryLabel(plan, i, groupX, labelTop, labelCol, labelWeight) {
  const base = `fill="${labelCol}" font-size="${plan.fs}" font-weight="${labelWeight}" text-anchor="middle"`;
  const cat = plan.categories[i];

  if (plan.mode === 'stagger') {
    const y = labelTop + (i % 2) * plan.staggerOffset;
    return `<text x="${groupX}" y="${y}" ${base}>${esc(cat)}</text>`;
  }

  if (plan.mode === 'rotate') {
    // «چرا ‎+14‎»: دُمِ بالایی متنِ چرخیده چند پیکسل بالا می‌زند؛ این فاصله
    // تضمین می‌کند حتی بلندترین برچسب هم به محور افقی/میله‌ها نچسبد.
    const y = labelTop + 14;
    return `<text x="${groupX}" y="${y}" ${base} transform="rotate(${plan.rotate}, ${groupX}, ${y})">${esc(cat)}</text>`;
  }

  // single / wrap: سطرها از بالا به پایین، وسط‌چین روی مرکز گروه
  const lines = plan.wrapped[i] || [cat];
  const tspans = lines
    .map((ln, li) => `<tspan x="${groupX}"${li === 0 ? '' : ` dy="${plan.lineH}"`}>${esc(ln)}</tspan>`)
    .join('');
  return `<text x="${groupX}" y="${labelTop}" ${base}>${tspans}</text>`;
}

function isPercentRowLabel(label) {
  const s = String(label || '').trim();
  return /\(\s*[%٪]\s*\)/.test(s) || /^درصد\b/.test(s) || /\bدرصد\b/.test(s) || /نرخ\s/.test(s);
}

function inferNonPercentUnitLabel(rows, fallbackUnit) {
  const labels = (rows || []).map(r => String((r && r[0]) || ''));
  if (labels.length && labels.every(l => /\(\s*ساعت\s*\)/.test(l))) return 'ساعت';
  if (labels.some(l => /\(\s*نفر\s*\)/.test(l)) && labels.some(l => /\(\s*مورد\s*\)/.test(l))) {
    return 'تعداد (نفر / مورد)';
  }
  if (labels.length && labels.every(l => /\(\s*تعداد\s*\)/.test(l))) return 'تعداد';
  return fallbackUnit && !/[%٪]|درصد/.test(fallbackUnit) ? fallbackUnit : 'تعداد / شمارش';
}

function renderSingleSvgPlot(rows, opts) {
  const {
    axisMode = 'count', // 'count' | 'percent'
    unitLabel = 'تعداد',
    filter = 'all',
    idSuffix = 'main',
    showTargetAvg = true
  } = opts || {};

  const isPct = axisMode === 'percent';
  const categories = [];
  const vals1404 = [];
  const vals1405 = [];

  rows.forEach(r => {
    const label = r[0] || '';
    if (!label.trim()) return;
    categories.push(label);
    vals1404.push(r[1] !== null && r[1] !== undefined && r[1] !== '' ? parseFloat(r[1]) : 0);
    vals1405.push(r[2] !== null && r[2] !== undefined && r[2] !== '' ? parseFloat(r[2]) : null);
  });

  if (!categories.length) {
    return `<div class="islide-chart-empty">داده‌ای برای ترسیم نمودار یافت نشد.</div>`;
  }

  const has1405 = vals1405.some(v => v !== null && v > 0);
  const W = 900;
  const padLeft = 65;
  const padRight = 35;
  const padTop = 35;
  const chartH = 240;
  const chartW = W - padLeft - padRight;

  const rawMax = Math.max(
    ...vals1404,
    ...vals1405.filter(v => v !== null),
    1
  );
  const maxVal = isPct ? Math.max(100, rawMax * 1.1) : rawMax * 1.15;

  const barCount = categories.length;
  const groupW = chartW / barCount;
  const barW = Math.min(groupW * (has1405 ? 0.38 : 0.55), barCount <= 2 ? 44 : 32);

  const labelPlan = planCategoryLabels(categories, groupW, 11);
  const labelTop = padTop + chartH + 24;
  const padBottom = labelPlan.padBottom;
  const H = padTop + chartH + padBottom;

  const fmtTick = (v) => {
    const rounded = Math.round(v * 10) / 10;
    return isPct ? `${fa(String(rounded).replace('.', '٫'))}٪` : fa(String(rounded).replace('.', '٫'));
  };

  const gridLines = [];
  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i++) {
    const val = (maxVal / gridSteps) * i;
    const y = padTop + chartH - (val / maxVal) * chartH;
    gridLines.push(`
      <line x1="${padLeft}" y1="${y}" x2="${W - padRight}" y2="${y}" stroke="rgba(148,163,184,0.14)" stroke-dasharray="3,3" />
      <text x="${padLeft - 10}" y="${y + 4}" fill="#64748b" font-size="11" text-anchor="end">${fmtTick(val)}</text>
    `);
  }

  let targetLineSvg = '';
  if (showTargetAvg && categories.length >= 2) {
    const isSummaryLabel = (lbl) => {
      const t = String(lbl || '');
      return t.includes('سه ماهه') || t.includes('شش ماهه') || t.includes('کل') || t.includes('سالانه') || t.includes('جمع');
    };
    const isTotalOnlyLabel = (lbl) => {
      const t = String(lbl || '');
      return t.includes('کل') || t.includes('سالانه') || t.includes('جمع');
    };
    let avgCandidates = [];
    let avgLineLabel = 'خط میانگین هدف ۱۴۰۵';
    if (filter === 'quarters') {
      const qOnly = rows
        .filter(r => !isTotalOnlyLabel(r[0]))
        .map(r => (r[2] !== null && r[2] !== undefined && r[2] !== '' ? parseFloat(r[2]) : null))
        .filter(v => v !== null && !isNaN(v) && v > 0);
      avgCandidates = qOnly.length ? qOnly : vals1405.filter(v => v !== null && v > 0);
      avgLineLabel = 'خط میانگین فصلی هدف ۱۴۰۵';
    } else {
      const monthlyOnly = rows
        .filter(r => !isSummaryLabel(r[0]))
        .map(r => (r[2] !== null && r[2] !== undefined && r[2] !== '' ? parseFloat(r[2]) : null))
        .filter(v => v !== null && !isNaN(v) && v > 0);
      if (monthlyOnly.length > 0) {
        avgCandidates = monthlyOnly;
        avgLineLabel = 'خط میانگین ماهانه هدف ۱۴۰۵';
      } else {
        avgCandidates = vals1405.filter(v => v !== null && v > 0);
      }
    }
    if (avgCandidates.length > 0) {
      const avgTarget = avgCandidates.reduce((a, b) => a + b, 0) / avgCandidates.length;
      const yTarget = padTop + chartH - (avgTarget / maxVal) * chartH;
      if (yTarget >= padTop && yTarget <= padTop + chartH) {
        targetLineSvg = `
          <line x1="${padLeft}" y1="${yTarget}" x2="${W - padRight}" y2="${yTarget}" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="6,4" class="chart-target-line" opacity="0.85" />
          <text x="${W - padRight - 6}" y="${yTarget - 6}" fill="#f59e0b" font-size="10.5" font-weight="800" text-anchor="end">${avgLineLabel} (${fmtTick(avgTarget)})</text>
        `;
      }
    }
  }

  const gid = (name) => `${name}_${idSuffix}`;
  const barsSvg = categories.map((cat, i) => {
    const v1404 = vals1404[i] || 0;
    const v1405 = vals1405[i];

    const h1404 = Math.round(((v1404 / maxVal) * chartH) * 10) / 10;
    const y1404 = padTop + chartH - h1404;

    const groupX = padLeft + i * groupW + groupW / 2;
    let barsBlock = '';

    const isQuarter = cat.includes('سه ماهه') || cat.includes('شش ماهه');
    const isYear = cat.includes('کل') || cat.includes('سالانه');

    const fill1404 = isYear ? `url(#${gid('gradY1404')})` : isQuarter ? `url(#${gid('gradQ1404')})` : `url(#${gid('grad1404')})`;
    const fill1405 = isYear ? `url(#${gid('gradY1405')})` : isQuarter ? `url(#${gid('gradQ1405')})` : `url(#${gid('grad1405')})`;

    const textCol1404 = isYear ? '#c084fc' : isQuarter ? '#34bbd3' : '#38bdf8';
    const textCol1405 = isYear ? '#a855f7' : isQuarter ? '#10a0b9' : '#f59e0b';

    const disp4 = fmtTick(v1404);
    const disp5 = v1405 !== null ? fmtTick(v1405) : '';

    if (has1405 && v1405 !== null) {
      const h1405 = Math.round(((v1405 / maxVal) * chartH) * 10) / 10;
      const y1405 = padTop + chartH - h1405;

      const x1 = groupX - barW - 2;
      const x2 = groupX + 2;

      barsBlock = `
        <!-- 1404 Bar -->
        <rect x="${x1}" y="${y1404}" width="${barW}" height="${Math.max(h1404, 2)}" rx="4" fill="${fill1404}" filter="url(#${gid('glassGlow')})" opacity="0.85" class="chart-bar" data-bar-series="1404" data-bar-label="${esc(cat)}">
          <title>${esc(cat)} - پایه ۱۴۰۴: ${disp4}</title>
        </rect>
        ${v1404 > 0 ? `<text x="${x1 + barW / 2}" y="${y1404 - 6}" fill="${textCol1404}" font-size="10" font-weight="700" text-anchor="middle">${disp4}</text>` : ''}

        <!-- 1405 Bar -->
        <rect x="${x2}" y="${y1405}" width="${barW}" height="${Math.max(h1405, 2)}" rx="4" fill="${fill1405}" filter="url(#${gid('glassGlow')})" opacity="0.85" class="chart-bar" data-bar-series="1405" data-bar-label="${esc(cat)}">
          <title>${esc(cat)} - هدف ۱۴۰۵: ${disp5}</title>
        </rect>
        ${v1405 > 0 ? `<text x="${x2 + barW / 2}" y="${y1405 - 6}" fill="${textCol1405}" font-size="10" font-weight="700" text-anchor="middle">${disp5}</text>` : ''}
      `;
    } else {
      const x = groupX - barW / 2;
      barsBlock = `
        <rect x="${x}" y="${y1404}" width="${barW}" height="${Math.max(h1404, 2)}" rx="4" fill="${fill1404}" filter="url(#${gid('glassGlow')})" opacity="0.85" class="chart-bar" data-bar-series="1404" data-bar-label="${esc(cat)}">
          <title>${esc(cat)}: ${disp4}</title>
        </rect>
        ${v1404 > 0 ? `<text x="${x + barW / 2}" y="${y1404 - 6}" fill="${textCol1404}" font-size="10" font-weight="700" text-anchor="middle">${disp4}</text>` : ''}
      `;
    }

    const isSpecialPeriod = cat.includes('سه ماهه') || cat.includes('شش ماهه') || cat.includes('کل');
    const labelCol = isSpecialPeriod ? '#38bdf8' : '#94a3b8';
    const labelWeight = isSpecialPeriod ? '800' : '500';
    const catLabel = renderCategoryLabel(labelPlan, i, groupX, labelTop, labelCol, labelWeight);

    return `<g class="chart-group">${barsBlock}${catLabel}</g>`;
  }).join('');

  return `
    <div class="islide-svg-wrap" data-chart-axis="${axisMode}" data-chart-unit="${esc(unitLabel)}">
      <svg viewBox="0 0 ${W} ${H}" class="islide-svg" preserveAspectRatio="xMidYMid meet" data-chart-axis="${axisMode}">
        <defs>
          <linearGradient id="${gid('grad1404')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8" stop-opacity="1" />
            <stop offset="100%" stop-color="#0284c7" stop-opacity="0.85" />
          </linearGradient>
          <linearGradient id="${gid('grad1405')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#fbbf24" stop-opacity="1" />
            <stop offset="100%" stop-color="#d97706" stop-opacity="0.85" />
          </linearGradient>
          
          <linearGradient id="${gid('gradQ1404')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#34bbd3" stop-opacity="1" />
            <stop offset="100%" stop-color="#1b6580" stop-opacity="0.85" />
          </linearGradient>
          <linearGradient id="${gid('gradQ1405')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#10a0b9" stop-opacity="1" />
            <stop offset="100%" stop-color="#165166" stop-opacity="0.85" />
          </linearGradient>
          
          <linearGradient id="${gid('gradY1404')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#c084fc" stop-opacity="1" />
            <stop offset="100%" stop-color="#7e22ce" stop-opacity="0.85" />
          </linearGradient>
          <linearGradient id="${gid('gradY1405')}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#a855f7" stop-opacity="1" />
            <stop offset="100%" stop-color="#6b21a8" stop-opacity="0.85" />
          </linearGradient>

          <filter id="${gid('glassGlow')}" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur in="SourceAlpha" stdDeviation="2.5" result="blur" />
            <feComposite in2="SourceAlpha" operator="arithmetic" k2="-1" k3="1" result="shadowDiff" />
            <feFlood flood-color="white" flood-opacity="0.3" />
            <feComposite in2="shadowDiff" operator="in" />
            <feComposite in2="SourceGraphic" operator="over" />
          </filter>
        </defs>

        <!-- خطوط راهنما -->
        ${gridLines.join('')}

        <!-- خط مبنای افقی -->
        <line x1="${padLeft}" y1="${padTop + chartH}" x2="${W - padRight}" y2="${padTop + chartH}" stroke="rgba(148,163,184,0.3)" stroke-width="1.5" />

        <!-- خط مبنای هدف سال ۱۴۰۵ -->
        ${targetLineSvg}

        <!-- میله‌ها و برچسب‌های متنی -->
        ${barsSvg}
      </svg>
    </div>
  `;
}

// رندر نمودار SVG برداری پیشرفته با فیلتر دوره‌ها، خط مبنای هدف و جداسازی محور درصد از شمارش
function renderSvgChart(slide, theme) {
  const allRows = slide.data || [];
  if (!allRows || !allRows.length) {
    return `
      <div class="islide-chart-empty">
        <div style="font-size:36px;margin-bottom:8px">📄</div>
        <div style="font-size:15px;font-weight:700;color:#94a3b8">اسلاید عنوان و بدون نمودار عددی مستقیم</div>
        <div style="font-size:13px;color:#64748b;margin-top:6px">${esc(slide.slide_text || slide.title)}</div>
      </div>
    `;
  }

  // اعمال فیلتر دوره‌ها (همه، فقط فصول، ۱۲ ماهه)
  let rows = allRows;
  const filter = ISLIDE_STATE.chartFilter || 'all';

  if (filter === 'quarters') {
    const qRows = allRows.filter(r => (r[0] || '').includes('سه ماهه') || (r[0] || '').includes('شش ماهه') || (r[0] || '').includes('کل'));
    if (qRows.length > 0) rows = qRows;
  } else if (filter === 'months') {
    const mRows = allRows.filter(r => !(r[0] || '').includes('سه ماهه') && !(r[0] || '').includes('شش ماهه') && !(r[0] || '').includes('کل'));
    if (mRows.length > 0) rows = mRows;
  }

  const validRows = rows.filter(r => String((r && r[0]) || '').trim());
  if (!validRows.length) {
    return `<div class="islide-chart-empty">داده‌ای برای ترسیم نمودار یافت نشد.</div>`;
  }

  const has1405 = validRows.some(r => r[2] !== null && r[2] !== undefined && r[2] !== '' && parseFloat(r[2]) > 0);
  const percentRows = validRows.filter(r => isPercentRowLabel(r[0]));
  const nonPercentRows = validRows.filter(r => !isPercentRowLabel(r[0]));
  const isMixedScale = percentRows.length > 0 && nonPercentRows.length > 0;
  const isAllPercent = !isMixedScale && (percentRows.length === validRows.length || /درصد|[%٪]/.test(String(slide.unit || '')));

  const controlsBarHtml = `
    <div class="islide-chart-controls-bar">
      <div class="islide-legend-bar">
        <div class="leg-item"><span class="leg-dot" style="background:#38bdf8"></span> عملکرد سال ۱۴۰۴ (پایه)</div>
        ${has1405 ? `<div class="leg-item"><span class="leg-dot" style="background:#f59e0b"></span> هدف / عملکرد سال ۱۴۰۵</div>` : ''}
        <div class="leg-item"><span class="sub-pill" style="background:rgba(212,175,90,0.15);color:#fce7b0;padding:2px 8px;border-radius:6px;font-size:11.5px">${isMixedScale ? 'محورها: تفکیک‌شده (شمارش و درصد جدا)' : `واحد: ${esc(slide.unit || 'تعداد')}`}</span></div>
      </div>

      <div class="islide-chart-filter-pills">
        <button class="islide-chart-filter-btn ${filter === 'all' ? 'active' : ''}" onclick="setChartPeriodFilter('all')">
          همه دوره‌ها (${fa(allRows.length)})
        </button>
        <button class="islide-chart-filter-btn ${filter === 'quarters' ? 'active' : ''}" onclick="setChartPeriodFilter('quarters')">
          فقط فصول و تجمیعی
        </button>
        <button class="islide-chart-filter-btn ${filter === 'months' ? 'active' : ''}" onclick="setChartPeriodFilter('months')">
          ۱۲ ماهه پیوسته
        </button>
      </div>
    </div>
  `;

  if (isMixedScale) {
    const countUnit = inferNonPercentUnitLabel(nonPercentRows, slide.unit);
    const sNum = slide.slide_number || 'x';
    return `
      ${controlsBarHtml}
      <div class="islide-split-notice" role="note">
        <span>⚖️</span>
        <span>برای جلوگیری از تداخل مقیاس، شاخص‌های شمارشی (${esc(countUnit)}) و شاخص‌های درصدی (۰ تا ۱۰۰٪) در دو نمودار با محورهای مجزا رسم شده‌اند.</span>
      </div>
      <div class="islide-split-charts">
        <div class="islide-split-chart-card">
          <div class="islide-split-chart-hd">
            <span>📊 شاخص‌های شمارشی</span>
            <span class="islide-axis-pill">محور مستقل: ${esc(countUnit)}</span>
          </div>
          ${renderSingleSvgPlot(nonPercentRows, {
            axisMode: 'count',
            unitLabel: countUnit,
            filter,
            idSuffix: `s${sNum}_cnt`,
            showTargetAvg: false
          })}
        </div>
        <div class="islide-split-chart-card">
          <div class="islide-split-chart-hd">
            <span>📈 شاخص‌های درصدی</span>
            <span class="islide-axis-pill">محور مستقل: ۰ تا ۱۰۰٪</span>
          </div>
          ${renderSingleSvgPlot(percentRows, {
            axisMode: 'percent',
            unitLabel: 'درصد (٪)',
            filter,
            idSuffix: `s${sNum}_pct`,
            showTargetAvg: percentRows.length >= 2
          })}
        </div>
      </div>
    `;
  }

  return `
    ${controlsBarHtml}
    ${renderSingleSvgPlot(validRows, {
      axisMode: isAllPercent ? 'percent' : 'count',
      unitLabel: slide.unit || (isAllPercent ? 'درصد (٪)' : 'تعداد'),
      filter,
      idSuffix: `s${slide.slide_number || 'main'}`,
      showTargetAvg: true
    })}
  `;
}

function setChartPeriodFilter(filter) {
  ISLIDE_STATE.chartFilter = filter;
  drawIndicatorSlidesView();
}

// رندر جدول داده‌های ماهانه خط‌به‌خط
function renderSlideDataTable(slide) {
  const rows = slide.data || [];
  if (!rows || !rows.length) {
    return `<div class="empty" style="padding:16px;text-align:center">جدول داده‌ای برای این اسلاید ثبت نشده است.</div>`;
  }

  const tableRowsHtml = rows.map((r, i) => {
    const period = r[0] || '';
    const v1404 = r[1] !== null && r[1] !== undefined && r[1] !== '' ? r[1] : '—';
    const v1405 = r[2] !== null && r[2] !== undefined && r[2] !== '' ? r[2] : '—';

    const diffBadge = getDeltaBadge(v1404, v1405, slide.title);
    const isQuarter = period.includes('سه ماهه') || period.includes('شش ماهه');
    const isAnnual = period.includes('کل') || period.includes('سالانه');

    let rowClass = '';
    if (isAnnual) rowClass = 'tr-annual';
    else if (isQuarter) rowClass = 'tr-summary';

    return `
      <tr class="${rowClass}">
        <td class="td-period">
          ${isAnnual ? '🌟 ' : isQuarter ? '📊 ' : ''}
          ${esc(period)}
        </td>
        <td class="td-val val-1404">${v1404 !== '—' ? fa(v1404) : '—'}</td>
        <td class="td-val val-1405">${v1405 !== '—' ? fa(v1405) : '<span style="color:#64748b;font-size:12px">ثبت نشده</span>'}</td>
        <td class="td-diff">${diffBadge}</td>
      </tr>
    `;
  }).join('');

  return `
    <table class="islide-table">
      <thead>
        <tr>
          <th>دوره زمانی / ماه</th>
          <th class="th-1404">عملکرد سال ۱۴۰۴ (مرجع پایه)</th>
          <th class="th-1405">هدف / عملکرد سال ۱۴۰۵</th>
          <th class="th-diff">تغییرات و انحراف عملکرد (Δ٪)</th>
        </tr>
      </thead>
      <tbody>
        ${tableRowsHtml}
      </tbody>
    </table>
  `;
}

// --------------------------------------------------------------------------
// حالت ۲: گالری تمام ۷۶ شاخص (Grid Mode)
// --------------------------------------------------------------------------
function renderSlideGrid(list) {
  if (!list.length) {
    return `<div class="panel g empty" style="padding:48px;text-align:center">شاخصی با این فیلترها یافت نشد.</div>`;
  }

  const cardsHtml = list.map(s => {
    const theme = ISLIDE_THEMES[s.section_id] || { primary: '#38bdf8', icon: '📊', border: '#0284c7', bg: 'rgba(56,189,248,0.1)' };
    const rows = s.data || [];
    
    // خلاصه عملکرد ۱۴۰۴ و ۱۴۰۵
    let sum1404 = '—';
    let sum1405 = '—';
    const sumRow = rows.find(r => (r[0]||'').includes('کل') || (r[0]||'').includes('شش ماهه اول'));
    if (sumRow) {
      if (sumRow[1]) sum1404 = fa(sumRow[1]);
      if (sumRow[2]) sum1405 = fa(sumRow[2]);
    } else if (rows.length) {
      sum1404 = `${fa(rows.length)} دوره`;
    }

    const diffBadge = getDeltaBadge(sumRow ? sumRow[1] : null, sumRow ? sumRow[2] : null, s.title);

    return `
      <div class="islide-grid-card panel g" onclick="jumpToSlideByNumber(${s.slide_number})" style="--card-border:${theme.border}">
        <div class="card-head">
          <span class="card-sec-badge" style="background:${theme.bg};color:${theme.primary}">${theme.icon || ''} ${esc(s.section_title)}</span>
          <span class="card-num-badge">#${fa(s.slide_number)}</span>
        </div>
        <h4 class="card-title">${esc(cleanSlideTitle(s.title))}</h4>
        ${s.slide_text && s.slide_text !== s.title ? `<div class="card-sub">${esc(cleanSlideTitle(s.slide_text.slice(0, 80)))}…</div>` : ''}
        
        <div class="card-metrics-row">
          <div class="cm-item">
            <span class="cm-lbl">عملکرد ۱۴۰۴:</span>
            <span class="cm-val" style="color:#38bdf8">${sum1404}</span>
          </div>
          <div class="cm-item">
            <span class="cm-lbl">هدف ۱۴۰۵:</span>
            <span class="cm-val" style="color:#f59e0b">${sum1405}</span>
          </div>
          <div class="cm-item">
            ${diffBadge}
          </div>
        </div>

        <div class="card-footer">
          <div class="card-stat">
            <span class="lbl" style="font-size:11px;color:#94a3b8">واحد:</span>
            <span class="val" style="font-size:12px;font-weight:700;color:#e2e8f0">${esc(s.unit || 'تعداد')}</span>
          </div>
          <button class="btn btn-o btn-sm" onclick="event.stopPropagation();jumpToSlideByNumber(${s.slide_number})">
            مشاهده اسلاید ‹
          </button>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="islide-grid-container">
      <div class="islide-grid-hd" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
        <span style="font-size:16px;font-weight:800;color:#ffffff">گالری تمام شاخص‌ها (${fa(list.length)} مورد فعال)</span>
        <button class="btn btn-o btn-sm" onclick="setSlideViewMode('slide')">بازگشت به پرزنتیشن 📽️</button>
      </div>
      <div class="islide-cards-grid">
        ${cardsHtml}
      </div>
    </div>
  `;
}

// --------------------------------------------------------------------------
// حالت ۳: ابزار ورود داده و ویرایش مقادیر ماهانه اکسل (Excel Grid Editor)
// --------------------------------------------------------------------------
function renderExcelEditor() {
  const currentSlideNum = ISLIDE_STATE.selectedEditorSlide || 2;
  const slide = ISLIDE_STATE.slides.find(s => s.slide_number === currentSlideNum) || ISLIDE_STATE.slides[1] || ISLIDE_STATE.slides[0];
  if (!slide) return '<div class="panel g">اسلایدی یافت نشد.</div>';

  const theme = ISLIDE_THEMES[slide.section_id] || { primary: '#38bdf8', icon: '📊' };
  const rows = slide.data || [];

  // عنوان اسلاید از دیتابیس می‌آید (مسیر نوشتن: src/modules/quality/indicator-slides.routes.js
  // → PUT /indicator-slides/:slideNumber/values ستون title را از body می‌نویسد). پس داخل
  // <option> هم باید مثل ۹ جای دیگر همین فایل با esc() بیاید؛ cleanSlideTitle فقط نرمال‌سازِ
  // متن است (جانشینی نام بیمارستان)، نه اسکیپر — بدون esc عنوانِ آلوده از <select> بیرون می‌زند.
  return `
    <div class="islide-editor-container panel g">
      <div class="editor-top-bar">
        <div class="editor-select-box">
          <label style="font-weight:700;color:#cbd5e1">انتخاب شاخص جهت ورود یا اصلاح داده‌های ماهانه:</label>
          <select class="form-ctrl" onchange="onEditorSlideSelect(this.value)">
            ${ISLIDE_STATE.slides.filter(s => s.slide_number > 1 && s.slide_number <= 76).map(s => `
              <option value="${s.slide_number}" ${s.slide_number === slide.slide_number ? 'selected' : ''}>
                اسلاید ${s.slide_number}: ${esc(cleanSlideTitle(s.title))}
              </option>
            `).join('')}
          </select>
        </div>

        <div class="editor-quick-info">
          <span class="badge" style="background:${theme.bg};color:${theme.primary};padding:6px 12px;border-radius:10px">${esc(slide.section_title)}</span>
          <span class="unit-tag" style="background:rgba(212,175,90,0.15);color:#fce7b0;padding:6px 12px;border-radius:10px;font-weight:700">واحد: ${esc(slide.unit || 'تعداد')}</span>
        </div>
      </div>

      <div class="editor-sheet-box">
        <div class="sheet-title-row" style="margin-bottom:14px">
          <h3 style="font-size:18px;font-weight:800;color:#38bdf8;margin:0 0 4px 0">${esc(cleanSlideTitle(slide.title))}</h3>
          <p style="color:#94a3b8;font-size:13px;margin:0">مقادیر سال ۱۴۰۴ به عنوان مرجع پایه قفل شده است. مقادیر هدف یا عملکرد ۱۴۰۵ را وارد نموده یا از ابزارهای هوشمند زیر استفاده کنید:</p>
        </div>

        <!-- ابزارهای هوشمند ورود سریع داده‌ها -->
        <div class="editor-quick-helpers">
          <span style="font-size:12px;font-weight:800;color:#d4af5a;margin-left:8px">⚡ ابزارهای سریع محاسباتی:</span>
          <button type="button" class="editor-helper-btn" onclick="autoCalculateEditorQuarters()">
            ⚡ محاسبه خودکار مجموع فصول (Q1 تا Q4 و کل)
          </button>
          <button type="button" class="editor-helper-btn" onclick="applyEditorPreset(1.05)" style="background:rgba(56,189,248,0.15);border-color:rgba(56,189,248,0.4);color:#7dd3fc">
            📈 اعمال افزایش ۵٪ هدف نسبت به ۱۴۰۴
          </button>
          <button type="button" class="editor-helper-btn" onclick="applyEditorPreset(0.90)" style="background:rgba(245,158,11,0.15);border-color:rgba(245,158,11,0.4);color:#fcd34d">
            📉 اعمال کاهش ۱۰٪ نسبت به ۱۴۰۴ (کاهش خطاها)
          </button>
          <button type="button" class="editor-helper-btn" onclick="resetEditorForm()" style="background:rgba(239,68,68,0.15);border-color:rgba(239,68,68,0.4);color:#fca5a5">
            🔄 بازنشانی فرم
          </button>
        </div>

        <form id="slideDataEntryForm" onsubmit="saveSlideDataEntry(event, ${slide.slide_number})">
          <table class="islide-table islide-editor-table">
            <thead>
              <tr>
                <th style="width:25%">دوره / ماه</th>
                <th style="width:25%">عملکرد سال ۱۴۰۴ (مرجع پایه)</th>
                <th style="width:30%">عملکرد / هدف سال ۱۴۰۵ (ورود داده)</th>
                <th style="width:20%">محاسبه خودکار انحراف (Δ٪)</th>
              </tr>
            </thead>
            <tbody>
              ${rows.map((r, idx) => {
                const label = r[0] || '';
                const v1404 = r[1] !== null && r[1] !== undefined ? r[1] : '';
                const v1405 = r[2] !== null && r[2] !== undefined ? r[2] : '';
                const isSum = label.includes('سه ماهه') || label.includes('شش ماهه') || label.includes('کل');

                return `
                  <tr class="${isSum ? 'tr-summary' : ''}">
                    <td>
                      <input type="hidden" name="period_${idx}" value="${esc(label)}">
                      <strong>${isSum ? '📊 ' : ''}${esc(label)}</strong>
                    </td>
                    <td>
                      <input type="number" step="any" class="form-ctrl input-readonly" name="val1404_${idx}" id="val1404_${idx}" value="${v1404}" readonly title="مقدار ثبت‌شده ۱۴۰۴">
                    </td>
                    <td>
                      <input type="number" step="any" class="form-ctrl input-editable" name="val1405_${idx}" id="val1405_${idx}" value="${v1405}" placeholder="مقدار ۱۴۰۵…" oninput="onEditorInputChanged(${idx})" ${isSum ? 'style="border-color:#10a0b9;font-weight:900"' : ''}>
                    </td>
                    <td class="td-calc" id="calcDiff_${idx}">
                      ${getDeltaBadge(v1404, v1405, slide.title)}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>

          <div class="editor-actions-row" style="margin-top:20px;display:flex;gap:12px;justify-content:flex-end">
            <button type="submit" class="btn btn-g btn-lg">
              💾 ذخیره تغییرات مقادیر شاخص در پایگاه‌داده
            </button>
            <button type="button" class="btn btn-o btn-lg" onclick="setSlideViewMode('slide')">
              انصراف و بازگشت به پرزنتیشن
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
}

// به‌روزرسانی زنده تغییرات انحراف حین تایپ کاربر
function onEditorInputChanged(idx) {
  const v4Input = document.getElementById(`val1404_${idx}`);
  const v5Input = document.getElementById(`val1405_${idx}`);
  const calcEl = document.getElementById(`calcDiff_${idx}`);
  if (!v4Input || !v5Input || !calcEl) return;

  const currentSlideNum = ISLIDE_STATE.selectedEditorSlide || 2;
  const slide = ISLIDE_STATE.slides.find(s => s.slide_number === currentSlideNum);
  const title = slide ? slide.title : '';

  calcEl.innerHTML = getDeltaBadge(v4Input.value, v5Input.value, title);
}

// محاسبه خودکار فصول در فرم اکسل
function autoCalculateEditorQuarters() {
  const form = document.getElementById('slideDataEntryForm');
  if (!form) return;

  const currentSlideNum = ISLIDE_STATE.selectedEditorSlide || 2;
  const slide = ISLIDE_STATE.slides.find(s => s.slide_number === currentSlideNum);
  if (!slide || !slide.data) return;

  const rows = slide.data;
  let q1Sum = 0, q2Sum = 0, q3Sum = 0, q4Sum = 0;
  let hasQ = false;

  rows.forEach((r, idx) => {
    const period = r[0] || '';
    const v5El = document.getElementById(`val1405_${idx}`);
    if (!v5El) return;
    const val = parseFloat(v5El.value) || 0;

    if (period.includes('فروردین') || period.includes('اردیبهشت') || period.includes('خرداد')) q1Sum += val;
    else if (period.includes('تیر') || period.includes('مرداد') || period.includes('شهریور')) q2Sum += val;
    else if (period.includes('مهر') || period.includes('آبان') || period.includes('آذر')) q3Sum += val;
    else if (period.includes('دی') || period.includes('بهمن') || period.includes('اسفند')) q4Sum += val;

    if (period.includes('سه ماهه اول')) { v5El.value = Math.round(q1Sum * 10) / 10; onEditorInputChanged(idx); hasQ = true; }
    else if (period.includes('سه ماهه دوم')) { v5El.value = Math.round(q2Sum * 10) / 10; onEditorInputChanged(idx); hasQ = true; }
    else if (period.includes('سه ماهه سوم')) { v5El.value = Math.round(q3Sum * 10) / 10; onEditorInputChanged(idx); hasQ = true; }
    else if (period.includes('سه ماهه چهارم')) { v5El.value = Math.round(q4Sum * 10) / 10; onEditorInputChanged(idx); hasQ = true; }
    else if (period.includes('کل سال') || period.includes('جمع کل')) {
      v5El.value = Math.round((q1Sum + q2Sum + q3Sum + q4Sum) * 10) / 10;
      onEditorInputChanged(idx);
      hasQ = true;
    }
  });

  if (hasQ) {
    alert('مجموع فصول چهارگانه و جمع کل سال با موفقیت محاسبه و در فیلدها درج شد.');
  } else {
    alert('این شاخص ساختار ماهانه استاندارد ندارد یا فیلدهای فصلی تفکیک نشده است.');
  }
}

// اعمال ضریب افزایشی یا کاهشی هدف نسبت به سال پایه
function applyEditorPreset(factor) {
  const currentSlideNum = ISLIDE_STATE.selectedEditorSlide || 2;
  const slide = ISLIDE_STATE.slides.find(s => s.slide_number === currentSlideNum);
  if (!slide || !slide.data) return;

  slide.data.forEach((r, idx) => {
    const v4El = document.getElementById(`val1404_${idx}`);
    const v5El = document.getElementById(`val1405_${idx}`);
    if (v4El && v5El && v4El.value !== '') {
      const v4 = parseFloat(v4El.value);
      if (!isNaN(v4)) {
        v5El.value = Math.round(v4 * factor * 10) / 10;
        onEditorInputChanged(idx);
      }
    }
  });
}

function resetEditorForm() {
  const currentSlideNum = ISLIDE_STATE.selectedEditorSlide || 2;
  const slide = ISLIDE_STATE.slides.find(s => s.slide_number === currentSlideNum);
  if (!slide || !slide.data) return;

  slide.data.forEach((r, idx) => {
    const v5El = document.getElementById(`val1405_${idx}`);
    if (v5El) {
      v5El.value = r[2] !== null && r[2] !== undefined ? r[2] : '';
      onEditorInputChanged(idx);
    }
  });
}

function onEditorSlideSelect(val) {
  ISLIDE_STATE.selectedEditorSlide = parseInt(val, 10);
  drawIndicatorSlidesView();
}

function openDirectEditorForSlide(slideNum) {
  ISLIDE_STATE.selectedEditorSlide = slideNum;
  ISLIDE_STATE.viewMode = 'editor';
  drawIndicatorSlidesView();
}

async function saveSlideDataEntry(e, slideNum) {
  e.preventDefault();
  const form = e.target;
  const slide = ISLIDE_STATE.slides.find(s => s.slide_number === slideNum);
  if (!slide) return;

  const rows = slide.data || [];
  const updatedRows = [];

  rows.forEach((r, idx) => {
    const period = form[`period_${idx}`].value;
    const v1404 = form[`val1404_${idx}`].value;
    const v1405 = form[`val1405_${idx}`].value;
    updatedRows.push([
      period,
      v1404 !== '' ? v1404 : null,
      v1405 !== '' ? v1405 : null
    ]);
  });

  try {
    await API.updateIndicatorSlideValues(slideNum, {
      rows: updatedRows
    });
    
    slide.data = updatedRows;
    alert('مقادیر شاخص با موفقیت در پایگاه‌داده بیمارستان ذخیره شد.');
    setSlideViewMode('slide');
  } catch (err) {
    alert('خطا در ذخیره مقادیر: ' + (err.message || 'خطای سرور'));
  }
}

// --------------------------------------------------------------------------
// حالت ۴: شناسنامه شاخص‌های استاندارد اعتباربخشی (۶۱ شاخص)
// --------------------------------------------------------------------------
function renderNationalIndicatorsTab() {
  setTimeout(() => {
    if (typeof renderIndicators === 'function') {
      renderIndicators();
    }
  }, 50);
  return `
    <div class="panel g" style="padding:24px;text-align:center">
      <div class="spin" style="width:32px;height:32px;border:3px solid rgba(56,189,248,.2);border-top-color:#38bdf8;border-radius:50%;margin:0 auto 12px;animation:spin .8s linear infinite"></div>
      در حال انتقال به شناسنامه ۶۱ شاخص استاندارد اعتباربخشی…
    </div>
  `;
}

// --------------------------------------------------------------------------
// تعویض نما، فیلترها و کلیدهای ناوبری
// --------------------------------------------------------------------------
function setSlideViewMode(mode) {
  ISLIDE_STATE.viewMode = mode;
  drawIndicatorSlidesView();
}

function setSlideSection(secId) {
  ISLIDE_STATE.activeSection = secId;
  ISLIDE_STATE.currentSlideIndex = 0;
  drawIndicatorSlidesView();
}

function onSlideSearch(val) {
  ISLIDE_STATE.searchQuery = val;
  ISLIDE_STATE.currentSlideIndex = 0;
  drawIndicatorSlidesView();
}

function navPrevSlide() {
  if (ISLIDE_STATE.currentSlideIndex > 0) {
    ISLIDE_STATE.currentSlideIndex--;
    drawIndicatorSlidesView();
  }
}

function navNextSlide() {
  const filtered = getFilteredSlides();
  if (ISLIDE_STATE.currentSlideIndex < filtered.length - 1) {
    ISLIDE_STATE.currentSlideIndex++;
    drawIndicatorSlidesView();
  }
}

function jumpToSlide(idx) {
  ISLIDE_STATE.currentSlideIndex = parseInt(idx, 10);
  drawIndicatorSlidesView();
}

function jumpToSlideByNumber(slideNum) {
  const filtered = getFilteredSlides();
  const target = filtered.find(s => s.slide_number === slideNum);
  if (target) {
    ISLIDE_STATE.currentSlideIndex = filtered.indexOf(target);
  } else {
    ISLIDE_STATE.activeSection = 'all';
    ISLIDE_STATE.searchQuery = '';
    const all = getFilteredSlides();
    const t = all.find(s => s.slide_number === slideNum);
    ISLIDE_STATE.currentSlideIndex = t ? all.indexOf(t) : 0;
  }
  ISLIDE_STATE.viewMode = 'slide';
  drawIndicatorSlidesView();
}

function jumpToSection(secId) {
  ISLIDE_STATE.activeSection = secId;
  ISLIDE_STATE.currentSlideIndex = 0;
  ISLIDE_STATE.viewMode = 'slide';
  drawIndicatorSlidesView();
}

function toggleSlidePlay() {
  ISLIDE_STATE.isPlaying = !ISLIDE_STATE.isPlaying;
  if (ISLIDE_STATE.isPlaying) {
    ISLIDE_STATE.playTimer = setInterval(() => {
      const filtered = getFilteredSlides();
      if (ISLIDE_STATE.currentSlideIndex < filtered.length - 1) {
        ISLIDE_STATE.currentSlideIndex++;
      } else {
        ISLIDE_STATE.currentSlideIndex = 0;
      }
      drawIndicatorSlidesView();
    }, 5000);
  } else {
    clearInterval(ISLIDE_STATE.playTimer);
    ISLIDE_STATE.playTimer = null;
  }
  drawIndicatorSlidesView();
}

function toggleFullscreenPresentation() {
  const el = document.getElementById('islideContainer');
  if (!el) return;
  if (!document.fullscreenElement) {
    el.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
}

function printSlidePresentation() {
  window.print();
}

// کیبوردهای ناوبری اسلاید (کلیدهای جهت‌نما راست و چپ)
window.addEventListener('keydown', (e) => {
  if (S.page !== 'indicator_slides' && S.page !== 'indicators') return;
  if (ISLIDE_STATE.viewMode !== 'slide') return;
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
    navPrevSlide();
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === ' ') {
    navNextSlide();
  }
});

// اکسپورت‌های سراسری
window.getHospitalName = getHospitalName;
window.cleanSlideTitle = cleanSlideTitle;
window.renderIndicatorSlidesView = renderIndicatorSlidesView;
window.ISLIDE_STATE = ISLIDE_STATE;
window.jumpToSlideByNumber = jumpToSlideByNumber;
window.jumpToSlide = jumpToSlide;
window.navNextSlide = navNextSlide;
window.navPrevSlide = navPrevSlide;
window.setSlideViewMode = setSlideViewMode;
window.setSlideSection = setSlideSection;
window.onSlideSearch = onSlideSearch;
window.onEditorSlideSelect = onEditorSlideSelect;
window.openDirectEditorForSlide = openDirectEditorForSlide;
window.saveSlideDataEntry = saveSlideDataEntry;
window.toggleSlidePlay = toggleSlidePlay;
window.toggleFullscreenPresentation = toggleFullscreenPresentation;
window.printSlidePresentation = printSlidePresentation;
window.setChartPeriodFilter = setChartPeriodFilter;
window.autoCalculateEditorQuarters = autoCalculateEditorQuarters;
window.applyEditorPreset = applyEditorPreset;
window.resetEditorForm = resetEditorForm;
window.onEditorInputChanged = onEditorInputChanged;
