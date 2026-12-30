'use strict';

/**
 * Regression test: Indicators page (indicator-slides-view.js)
 * 1) Top KPI percentages must derive from actual slide/matrix data with explicit
 *    period/baseline beside each percentage, matching the matrix delta math
 *    (e.g. admissions 4475 -> 4850 = +8.4%, emergency 3964 -> 4200 = +6%,
 *    surgeries 1291 -> 1420 = +10%, deliveries 599 -> 650 = +8.5%,
 *    hand hygiene 64.5% -> 78% = +20.9%) and never show fabricated numbers
 *    (+5.9%, +4.8%, +5.1%, 94.2%, 96.4%) as real data.
 * 2) Sample/seeded indicator matrices must carry explicit «داده نمونه» labeling,
 *    while live error stats carry «داده زنده» and non-sample center data does not
 *    falsely display «داده نمونه».
 * 3) Mixed-scale bar charts (counts vs percentages like bed occupancy 76.5% / 82%
 *    next to 4475 / 4850) must NEVER share one Y-axis; they must render separated
 *    axes so percentage bars remain clearly visible and proportional on 0..100%.
 * 4) «شاخص ممتاز» and «حیاتی» badges must render a short inline explanation right
 *    beside them.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const VIEW_PATH = path.join(ROOT, 'public/js/views/quality/indicator-slides-view.js');
const CSS_PATH = path.join(ROOT, 'public/css/indicator-slides.css');

function toFaDigits(v) {
  return String(v == null ? '' : v).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
}

function createSandbox() {
  const dom = {
    content: { innerHTML: '' },
    ptitle: { textContent: '' },
  };
  const sandbox = {
    window: {
      addEventListener: () => {},
    },
    document: {
      getElementById: (id) => dom[id] || null,
      fullscreenElement: null,
    },
    $: (id) => dom[id] || null,
    S: {
      page: 'indicators',
      user: {
        role_code: 'quality_control_manager',
        hospital_name: 'مرکز درمانی نمونه',
        permissions: ['view_indicator_slides', 'manage_indicators'],
      },
    },
    API: {
      indicatorSlidesExcelUrl: () => '/api/indicator-slides/export/excel',
    },
    canonicalRoleCode: (c) => c,
    fa: toFaDigits,
    esc: (s) => String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;'),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
  };
  sandbox.window.S = sandbox.S;
  const ctx = vm.createContext(sandbox);
  const src = fs.readFileSync(VIEW_PATH, 'utf8');
  vm.runInContext(src, ctx, { filename: 'indicator-slides-view.js' });
  return { ctx, dom, src };
}

function sampleSlidesFixture() {
  return [
    {
      slide_number: 1,
      section_id: 'hospital_macro',
      section_title: 'شاخص‌های کلان و اورژانس',
      title: 'مرکز درمانی نمونه در یک نگاه - سال‌های ۱۴۰۴-۱۴۰۵',
      unit: 'تعداد / شاخص',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['کل پذیرش سالانه (نفر)', 4475, 4850],
        ['مراجعین اورژانس (نفر)', 3964, 4200],
        ['اعمال جراحی (مورد)', 1291, 1420],
        ['زایمان‌های انجام‌شده (مورد)', 599, 650],
        ['ترخیص با بهبودی کامل (نفر)', 4380, 4760],
        ['درصد اشغال تخت کل (٪)', 76.5, 82],
      ],
    },
    {
      slide_number: 3,
      section_id: 'hospital_macro',
      section_title: 'شاخص‌های کلان و اورژانس',
      title: 'نمودار مقایسه‌ای پذیرش شش‌ماهه ۱۴۰۴-۱۴۰۵',
      unit: 'تعداد',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['شش ماهه اول', '2173', '2282'],
        ['شش ماهه دوم', '2302', '2417'],
        ['کل بیماران', '4475', '4699'],
      ],
    },
    {
      slide_number: 19,
      section_id: 'surgical_maternity',
      section_title: 'جراحی، زایمان و پاراکلینیک',
      title: 'شاخص توصیفی جراحی و زایمان',
      unit: 'تعداد مورد',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['کل اعمال جراحی بیمارستان', 1291, 1420],
        ['اعمال جراحی الکتیو (برنامه‌ای)', 945, 1050],
        ['اعمال جراحی اورژانسی', 346, 370],
        ['زایمان طبیعی (بلوک زایمان)', 338, 380],
        ['سزارین (الکتیو و اورژانس)', 261, 270],
      ],
    },
    {
      slide_number: 57,
      section_id: 'patient_safety',
      section_title: 'ایمنی بیمار',
      title: 'شاخص‌های عملکردی ایمنی بیمار در یک نگاه',
      unit: 'درصد و شاخص',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['انطباق شناسایی صحیح هویت بیمار (٪)', 82, 94],
        ['گزارش‌دهی داوطلبانه وقایع ناخواسته (تعداد)', 118, 165],
        ['نرخ استفاده استاندارد از مهار فیزیکی (٪)', 4.2, 2.1],
      ],
    },
    {
      slide_number: 61,
      section_id: 'infection_control',
      section_title: 'کنترل عفونت',
      title: 'شاخص‌های عملکردی کنترل عفونت در یک نگاه',
      unit: 'درصد (٪)',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['نرخ کل عفونت‌های بیمارستانی HAIs (٪)', 1.8, 1.1],
        ['نرخ انطباق بهداشت دست کل پرسنل (٪)', 64.5, 78],
      ],
    },
    {
      slide_number: 64,
      section_id: 'infection_control',
      section_title: 'کنترل عفونت',
      title: 'پذیرش رعایت بهداشت دست به تفکیک گروه‌ها',
      unit: 'تعداد / سهم',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['گروه پزشکان', '0.25', '1.25'],
        ['گروه پرستاری', '0.42', '1.42'],
        ['گروه خدمات و تأسیساتی 44%', '0.32', '1.32'],
      ],
    },
  ];
}

test('top KPI percentages match matrix numbers with explicit period/baseline and remove hardcoded fake percentages', () => {
  const { ctx, dom, src } = createSandbox();

  // Source must not hardcode the old mismatched numbers
  for (const forbidden of ['+۵.۹٪', '+۴.۸٪', '+۵.۱٪', '۹۴.۲٪', '۹۶.۴٪', '۷۸.۵٪', '۰.۸۲٪']) {
    assert.ok(!src.includes(forbidden), `indicator-slides-view.js must not hardcode stale value ${forbidden}`);
  }

  vm.runInContext(`
    ISLIDE_STATE.slides = ${JSON.stringify(sampleSlidesFixture())};
    ISLIDE_STATE.sections = [
      { id: 'hospital_macro', title: 'کلان و اورژانس', count: 2 },
      { id: 'surgical_maternity', title: 'جراحی و زایمان', count: 1 },
      { id: 'patient_safety', title: 'ایمنی بیمار', count: 1 },
      { id: 'infection_control', title: 'کنترل عفونت', count: 2 },
    ];
    ISLIDE_STATE.errorStats = { total_all: 64, year_count: 19, sentinel_count: 0, current_year: 1405 };
    ISLIDE_STATE.hospitalName = 'مرکز درمانی نمونه';
    ISLIDE_STATE.currentSlideIndex = 0;
    ISLIDE_STATE.viewMode = 'slide';
    drawIndicatorSlidesView();
  `, ctx);

  const html = dom.content.innerHTML;
  const kpiBlock = html.slice(0, html.indexOf('islide-topbar'));

  // Admissions: 4475 -> 4850 = +8.4%
  assert.ok(kpiBlock.includes('۴٬۴۷۵'), 'Admissions base 4475 must render');
  assert.ok(kpiBlock.includes('۴٬۸۵۰'), 'Admissions target 4850 must render');
  assert.ok(kpiBlock.includes('+۸٫۴٪ ↗ · هدف ۱۴۰۵ نسبت به پایه ۱۴۰۴'), 'Admissions delta must be +8.4% with period/baseline');

  // Emergency: 3964 -> 4200 = +6%, share 3964/4475 = 88.6%
  assert.ok(kpiBlock.includes('۳٬۹۶۴'), 'Emergency base 3964 must render');
  assert.ok(kpiBlock.includes('۴٬۲۰۰'), 'Emergency target 4200 must render');
  assert.ok(kpiBlock.includes('۸۸٫۶٪'), 'Emergency share of total admissions must be 88.6%');
  assert.ok(kpiBlock.includes('+۶٪ ↗ · هدف ۱۴۰۵ نسبت به پایه ۱۴۰۴'), 'Emergency delta must be +6% with period/baseline');
  assert.ok(!kpiBlock.includes('۹۴.۲٪') && !kpiBlock.includes('۹۴٫۲٪'), 'Fabricated 94.2% must never appear');

  // Surgeries: 1291 -> 1420 = +10%
  assert.ok(kpiBlock.includes('۱٬۲۹۱'), 'Surgeries base 1291 must render');
  assert.ok(kpiBlock.includes('۱٬۴۲۰'), 'Surgeries target 1420 must render');
  assert.ok(kpiBlock.includes('+۱۰٪ ↗ · هدف ۱۴۰۵ نسبت به پایه ۱۴۰۴'), 'Surgeries delta must be +10% with period/baseline');

  // Deliveries: 599 -> 650 = +8.5%, NVD 338/599 = 56.4%
  assert.ok(kpiBlock.includes('۵۹۹'), 'Deliveries base 599 must render');
  assert.ok(kpiBlock.includes('۶۵۰'), 'Deliveries target 650 must render');
  assert.ok(kpiBlock.includes('۵۶٫۴٪'), 'NVD share 56.4% must render');
  assert.ok(kpiBlock.includes('+۸٫۵٪ ↗ · هدف ۱۴۰۵ نسبت به پایه ۱۴۰۴'), 'Deliveries delta must be +8.5% with period/baseline');

  // Infection control (Slide 61): Hand hygiene 64.5% -> 78% = +20.9%, HAI 1.8% -> 1.1%
  assert.ok(kpiBlock.includes('۶۴٫۵٪'), 'Hand hygiene base 64.5% from slide 61 must render');
  assert.ok(kpiBlock.includes('۷۸٪'), 'Hand hygiene target 78% from slide 61 must render');
  assert.ok(kpiBlock.includes('+۲۰٫۹٪ ↗ · هدف ۱۴۰۵ نسبت به پایه ۱۴۰۴'), 'Hand hygiene delta must be +20.9% with period/baseline');
  assert.ok(kpiBlock.includes('۱٫۸٪') && kpiBlock.includes('۱٫۱٪'), 'HAI 1.8% -> 1.1% from slide 61 must render');

  // Sample data labeling vs live error stats labeling
  assert.ok(kpiBlock.includes('داده نمونه'), 'Sample slide cards must clearly show «داده نمونه»');
  assert.ok(kpiBlock.includes('نمونه — داده واقعی این مرکز نیست'), 'Sample banner must include standard disclaimer');
  assert.ok(kpiBlock.includes('داده زنده'), 'Live error stats card must show «داده زنده»');
  assert.ok(kpiBlock.includes('۱۹') && kpiBlock.includes('۶۴'), 'Live error stats counts must render');

  // Badges «شاخص ممتاز» and «حیاتی» must have inline explanations right beside them
  assert.ok(kpiBlock.includes('شاخص ممتاز'), 'Excellent badge must render when NVD share >= 50%');
  assert.ok(kpiBlock.includes('سهم زایمان طبیعی بالاتر از ۵۰٪ از کل زایمان‌های ۱۴۰۴'), '«شاخص ممتاز» must have an inline explanation');
  assert.ok(kpiBlock.includes('حیاتی'), 'Critical badge must render on safety card');
  assert.ok(kpiBlock.includes('اولویت الزامی ایمنی بیمار و پیگیری فوری وقایع نگهبان'), '«حیاتی» must have an inline explanation');
});

test('non-sample center data does not show «داده نمونه», and missing errorStats never fabricates 96.4%', () => {
  const { ctx, dom } = createSandbox();

  vm.runInContext(`
    ISLIDE_STATE.slides = [{
      slide_number: 1,
      section_id: 'hospital_macro',
      section_title: 'کلان',
      title: 'گزارش رسمی سالانه ۱۴۰۴-۱۴۰۵',
      unit: 'تعداد / شاخص',
      year_from: 1404,
      year_to: 1405,
      data: [
        ['کل پذیرش سالانه (نفر)', 2000, 2200],
        ['مراجعین اورژانس (نفر)', 1000, 1100],
        ['اعمال جراحی (مورد)', 500, 550],
        ['زایمان‌های انجام‌شده (مورد)', 200, 220],
        ['درصد اشغال تخت کل (٪)', 70, 75]
      ]
    }];
    ISLIDE_STATE.sections = [{ id: 'hospital_macro', title: 'کلان', count: 1 }];
    ISLIDE_STATE.errorStats = null;
    ISLIDE_STATE.hospitalName = 'مرکز درمانی تست';
    ISLIDE_STATE.currentSlideIndex = 0;
    ISLIDE_STATE.viewMode = 'slide';
    drawIndicatorSlidesView();
  `, ctx);

  const html = dom.content.innerHTML;
  const kpiBlock = html.slice(0, html.indexOf('islide-topbar'));

  assert.ok(!kpiBlock.includes('داده نمونه'), 'Real non-sample center data must not be labeled «داده نمونه»');
  assert.ok(kpiBlock.includes('+۱۰٪ ↗ · هدف ۱۴۰۵ نسبت به پایه ۱۴۰۴'), 'Custom admissions 2000 -> 2200 must compute +10%');
  assert.ok(!kpiBlock.includes('۹۶.۴٪') && !kpiBlock.includes('۹۶٫۴٪'), 'Missing errorStats must never fall back to fake 96.4%');
  assert.ok(kpiBlock.includes('داده زنده خطا در دسترس نیست'), 'Missing errorStats must clearly state unavailability');
});

test('mixed-unit charts separate percentages from counts onto independent axes with visible proportional bars', () => {
  const { ctx } = createSandbox();
  const slides = sampleSlidesFixture();

  // Slide 1: 5 count rows (up to 4850) + 1 percent row (76.5%, 82%)
  const chart1Html = vm.runInContext(`
    ISLIDE_STATE.chartFilter = 'all';
    renderSvgChart(${JSON.stringify(slides[0])}, ISLIDE_THEMES.hospital_macro);
  `, ctx);

  assert.ok(chart1Html.includes('data-chart-axis="count"'), 'Slide 1 must render a dedicated count axis chart');
  assert.ok(chart1Html.includes('data-chart-axis="percent"'), 'Slide 1 must render a dedicated percent axis chart');
  assert.ok(chart1Html.includes('محور مستقل: ۰ تا ۱۰۰٪'), 'Percent chart must explicitly label 0..100% independent axis');
  assert.ok(chart1Html.includes('برای جلوگیری از تداخل مقیاس'), 'Mixed chart must explain axis separation');

  // Verify the percent SVG bars for bed occupancy (76.5% and 82%) are clearly visible (183.6px and 196.8px out of 240px), NOT squished to ~3px
  const pctSvgMatch = chart1Html.match(/<svg[^>]*data-chart-axis="percent"[\s\S]*?<\/svg>/);
  assert.ok(pctSvgMatch, 'Percent SVG element must exist');
  const pctSvg = pctSvgMatch[0];
  const rectHeights = [...pctSvg.matchAll(/<rect[^>]*height="([0-9.]+)"[^>]*>/g)].map((m) => parseFloat(m[1]));
  assert.equal(rectHeights.length, 2, 'Percent SVG for slide 1 must have 2 bars (1404 & 1405 bed occupancy)');
  assert.ok(rectHeights[0] >= 180 && rectHeights[0] <= 190, `76.5% bar height should be ~183.6px, got ${rectHeights[0]}`);
  assert.ok(rectHeights[1] >= 192 && rectHeights[1] <= 202, `82% bar height should be ~196.8px, got ${rectHeights[1]}`);
  assert.ok(pctSvg.includes('۷۶٫۵٪') && pctSvg.includes('۸۲٪'), 'Percent SVG must display Persian percent values');
  assert.ok(!pctSvg.includes('۴۴۷۵') && !pctSvg.includes('۴۸۵۰'), 'Percent SVG must not contain thousand-scale count rows');

  // Verify count SVG does not include the percent row
  const cntSvgMatch = chart1Html.match(/<svg[^>]*data-chart-axis="count"[\s\S]*?<\/svg>/);
  assert.ok(cntSvgMatch, 'Count SVG element must exist');
  assert.ok(!cntSvgMatch[0].includes('درصد اشغال تخت'), 'Count SVG must not include percentage bed occupancy row');

  // Verify zero duplicate SVG gradient/filter IDs across the two SVGs
  const defIds = [...chart1Html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(defIds).size, defIds.length, 'Separated SVGs must not share duplicate gradient/filter IDs');

  // Slide 57: mixed (٪) and (تعداد) must also split
  const chart57Html = vm.runInContext(`
    renderSvgChart(${JSON.stringify(slides[3])}, ISLIDE_THEMES.patient_safety);
  `, ctx);
  assert.ok(chart57Html.includes('data-chart-axis="count"'), 'Slide 57 must separate count row');
  assert.ok(chart57Html.includes('data-chart-axis="percent"'), 'Slide 57 must separate percent rows');

  // Slide 64: ratio rows with "44%" inside a group name must NOT false-split
  const chart64Html = vm.runInContext(`
    renderSvgChart(${JSON.stringify(slides[5])}, ISLIDE_THEMES.infection_control);
  `, ctx);
  assert.ok(!chart64Html.includes('islide-split-charts'), 'Slide 64 must not false-split on embedded 44% text');
});

test('CSS includes light-theme contrast rules and styles for sample/live badges, badge notes, and split charts', () => {
  const css = fs.readFileSync(CSS_PATH, 'utf8');
  for (const sel of [
    '.kpi-sample-tag',
    '.kpi-live-tag',
    '.islide-sample-banner',
    '.kpi-badge-explain-row',
    '.kpi-badge-note',
    '.islide-split-charts',
    'html[data-theme="light"] .kpi-sample-tag',
    'html[data-theme="light"] .islide-split-chart-card',
  ]) {
    assert.ok(css.includes(sel), `indicator-slides.css must define ${sel}`);
  }
});
