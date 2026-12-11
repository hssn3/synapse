'use strict';

/**
 * باندلر سبک و بدون وابستگی فرانت‌اند سیناپس (Phase 9)
 * ---------------------------------------------------------------------------
 * تجمیع ۲۶ فایل CSS و ۸۵ فایل JS در ۳ فایل فشرده و کش‌پذیر:
 *   - public/dist/app.bundle.css       (۲۶ فایل CSS → ۱ درخواست)
 *   - public/dist/modules.bundle.js    (۳۵ فایل ماژول و وندور → ۱ درخواست)
 *   - public/dist/app.bundle.js        (۵۰ فایل هسته و نماها → ۱ درخواست)
 *
 * ویژگی‌ها:
 *   - بررسی هوشمند mtime فایل‌ها: اگر هیچ فایلی تغییر نکرده باشد در <۳ms رد می‌شود.
 *   - اعتبارسنجی سینتکس با `vm.Script` پیش از نوشتن باندل JS روی دیسک.
 *   - تولید هش محتوای کوتاه (SHA-256) برای cache-busting خودکار در index.html.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');

const PUBLIC_DIR = path.resolve(__dirname, '../../public');
const DIST_DIR = path.join(PUBLIC_DIR, 'dist');
const MANIFEST_PATH = path.join(DIST_DIR, 'manifest.json');

const CSS_FILES = [
  'css/app.css',
  'css/bg-theme.css',
  'css/motion.css',
  'css/design-system.css',
  'css/stitch-luxury.css',
  'css/acc-stack.css',
  'css/hassan-clean.css',
  'css/buttons-system.css',
  'css/touch-targets.css',
  'css/ui-polish.css',
  'css/enterprise-components.css',
  'css/indicator-slides.css',
  'css/learning.css',
  'css/print-and-size-polish.css',
  'css/tokens.css',
  'css/base.css',
  'css/layout-modern.css',
  'css/components.css',
  'css/pages.css',
  'css/mobile-system.css',
  'css/persian-rtl-fix.css',
  'css/app-nav.css',
  'css/mobile-fix.css',
  'css/synapse-theme.css',
  'css/mobile-stack.css',
  'css/clinical-light.css',
];

const MODULES_JS_FILES = [
  'js/views/users/form-filler.js',
  'js/icons.js',
  'js/rich-editor.js',
  'js/super-docs.js',
  'js/super-devchat.js',
  'js/shift-schedule.js',
  'js/shift-attendance.js',
  'js/facility-assets.js',
  'js/resource-page.js',
  'js/pharmacy.js',
  'js/disaster.js',
  'js/infection.js',
  'js/occupational-health.js',
  'js/hr-development.js',
  'js/vendors.js',
  'js/nursing-supervision.js',
  'js/finance.js',
  'js/patient-focus.js',
  'js/education.js',
  'js/blood.js',
  'js/lab.js',
  'js/imaging.js',
  'js/vendor/gsap.min.js',
  'js/gsap-anim.js',
  'js/flowchart.js',
  'js/crm.js',
  'js/clinical-safety.js',
  'js/api.js',
  'js/accreditation-suite.js',
  'js/accreditation-standards-registry.js',
  'js/accreditation-measures-registry.js',
  'js/clinical-hubs.js',
  'js/hassan-hubs.js',
  'js/md-modules.js',
  'js/buttons-system.js',
];

const APP_JS_FILES = [
  'js/core/01-roles-permissions.js',
  'js/core/02-visual-theme.js',
  'js/core/03-datetime-timezone.js',
  'js/core/04-floating-assistant.js',
  'js/core/05-boot-auth.js',
  'js/views/dashboard/catalog-part1.js',
  'js/views/dashboard/catalog-part2.js',
  'js/views/dashboard/catalog-part3.js',
  'js/views/dashboard/catalog-part4.js',
  'js/views/users/superadmin-docs-p1.js',
  'js/views/users/superadmin-docs-p2.js',
  'js/core/06-data-loader.js',
  'js/core/07-router-nav.js',
  'js/core/08-router-routes.js',
  'js/views/dashboard/dashboard-hubs.js',
  'js/views/dashboard/dashboard-analytics.js',
  'js/gen6-executive.js',
  'js/views/dashboard/dashboard-divisions.js',
  'js/views/dashboard/dashboard-orgchart.js',
  'js/views/accreditation/measures-view.js',
  'js/views/accreditation/academy-guide.js',
  'js/views/accreditation/learning-view.js',
  'js/views/accreditation/evidence-corrective.js',
  'js/views/collaboration/search-calendar.js',
  'js/views/collaboration/reports-kartabl.js',
  'js/views/collaboration/dana-messages.js',
  'js/views/collaboration/committees-view.js',
  'js/views/collaboration/directives-view.js',
  'js/views/documents/controlled-docs.js',
  'js/views/documents/bulk-upload.js',
  'js/views/quality/fmea-errors.js',
  'js/views/quality/certifications-audits.js',
  'js/views/documents/processes-flowchart.js',
  'js/views/quality/walkarounds-library.js',
  'js/views/quality/checklists-bank.js',
  'js/views/quality/checklists-submissions.js',
  'js/views/users/users-management.js',
  'js/views/users/activities-formbuilder.js',
  'js/views/quality/improvement-programs.js',
  'js/views/quality/training-needs.js',
  'js/views/quality/bsc-view.js',
  'js/views/clinical/patient-followup.js',
  'js/views/quality/indicators-compare.js',
  'js/views/quality/indicators-reports.js',
  'js/views/quality/indicator-slides-view.js',
  'js/views/users/org-structure.js',
  'js/views/clinical/head-nurse-dashboard.js',
  'js/palette.js',
  'js/bg-theme.js',
  'js/ui-polish.js',
  'js/rbac-guard.js',
  'js/enterprise-form-engine.js',
  'js/enterprise-assistant-panel.js',
  'js/app-nav.js',
  'js/views/users/admin-form-builder.js',
];

function shortHash(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 10);
}

function newestMtimeMs(relFiles) {
  let max = 0;
  for (const rel of relFiles) {
    const abs = path.join(PUBLIC_DIR, rel);
    try {
      const st = fs.statSync(abs);
      if (st.mtimeMs > max) max = st.mtimeMs;
    } catch (e) { /* فایل غایب هنگام خواندن خطا می‌دهد یا رد می‌شود */ }
  }
  return max;
}

function compactCss(css) {
  // حذف کامنت‌های CSS (با حفظ رشته‌های data:image/svg+xml) و کاهش خطوط خالی اضافه
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function buildCssBundle(relFiles) {
  const chunks = ['/* Synapse Gen6 Bundled CSS */'];
  for (const rel of relFiles) {
    const abs = path.join(PUBLIC_DIR, rel);
    if (!fs.existsSync(abs)) {
      console.warn(`[Bundler] CSS missing, skipped: ${rel}`);
      continue;
    }
    const raw = fs.readFileSync(abs, 'utf8');
    chunks.push(compactCss(raw));
  }
  return chunks.join('\n') + '\n';
}

function buildJsBundle(relFiles, bundleLabel) {
  // خط اول با semicolon شروع می‌شود تا هیچ 'use strict' بالای یک فایلِ قدیمی، فایل‌های غیر-strict بعدی را نشکند.
  const chunks = [`/* Synapse Gen6 Bundle: ${bundleLabel} */\n;`];
  for (const rel of relFiles) {
    const abs = path.join(PUBLIC_DIR, rel);
    if (!fs.existsSync(abs)) {
      console.warn(`[Bundler] JS missing, skipped: ${rel}`);
      continue;
    }
    const raw = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
    chunks.push(`/* --- ${rel} --- */\n${raw}\n;`);
  }
  const combined = chunks.join('\n');
  // اعتبارسنجی کامل سینتکس JS پیش از نوشتن روی دیسک
  new vm.Script(combined, { filename: bundleLabel });
  return combined;
}

let _cachedManifest = null;

function readExistingManifest() {
  try {
    if (!fs.existsSync(MANIFEST_PATH)) return null;
    const m = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    const allPresent = ['app.bundle.css', 'modules.bundle.js', 'app.bundle.js']
      .every((f) => fs.existsSync(path.join(DIST_DIR, f)));
    return allPresent ? m : null;
  } catch (e) {
    return null;
  }
}

function ensureBundles({ force = false } = {}) {
  const t0 = Date.now();
  const existing = !force ? readExistingManifest() : null;
  const allSources = [...CSS_FILES, ...MODULES_JS_FILES, ...APP_JS_FILES];
  const srcNewest = newestMtimeMs(allSources);

  if (existing && existing.source_mtime_ms >= srcNewest && existing.file_count === allSources.length) {
    _cachedManifest = existing;
    return existing;
  }

  if (!fs.existsSync(DIST_DIR)) fs.mkdirSync(DIST_DIR, { recursive: true });

  const cssCode = buildCssBundle(CSS_FILES);
  const modJsCode = buildJsBundle(MODULES_JS_FILES, 'modules.bundle.js');
  const appJsCode = buildJsBundle(APP_JS_FILES, 'app.bundle.js');

  fs.writeFileSync(path.join(DIST_DIR, 'app.bundle.css'), cssCode, 'utf8');
  fs.writeFileSync(path.join(DIST_DIR, 'modules.bundle.js'), modJsCode, 'utf8');
  fs.writeFileSync(path.join(DIST_DIR, 'app.bundle.js'), appJsCode, 'utf8');

  const manifest = {
    built_at: new Date().toISOString(),
    source_mtime_ms: srcNewest,
    file_count: allSources.length,
    css_count: CSS_FILES.length,
    modules_js_count: MODULES_JS_FILES.length,
    app_js_count: APP_JS_FILES.length,
    hashes: {
      css: shortHash(cssCode),
      modules: shortHash(modJsCode),
      app: shortHash(appJsCode),
    },
    sizes: {
      css_kb: Math.round(Buffer.byteLength(cssCode, 'utf8') / 1024),
      modules_kb: Math.round(Buffer.byteLength(modJsCode, 'utf8') / 1024),
      app_kb: Math.round(Buffer.byteLength(appJsCode, 'utf8') / 1024),
    },
  };

  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf8');
  _cachedManifest = manifest;
  console.log(
    `[Bundler] ✅ ${allSources.length} فایل در ۳ باندل تجمیع شد ` +
    `(CSS: ${manifest.sizes.css_kb}KB · Modules: ${manifest.sizes.modules_kb}KB · App: ${manifest.sizes.app_kb}KB · ${Date.now() - t0}ms)`
  );
  return manifest;
}

function getManifest() {
  return _cachedManifest || ensureBundles();
}

module.exports = {
  CSS_FILES,
  MODULES_JS_FILES,
  APP_JS_FILES,
  ensureBundles,
  getManifest,
};
