/**
 * Core SPA Router & History API
 * Part of Modular Frontend Architecture (Zero-Monolith)
 */
function restoreSubRouteState(p, params){
  params = params || {};
  if(p === 'measures'){
    let saved = null;
    try {
      const raw = sessionStorage.getItem('p_measures_state');
      if(raw) saved = JSON.parse(raw);
    } catch(e){}

    if(params.sec) S.openSec = params.sec;
    else if(saved && saved.openSec) S.openSec = saved.openSec;

    if(params.axis) S.axis = params.axis;
    else if(saved && saved.axis) S.axis = saved.axis;

    if(params.depth !== undefined) S.accDepth = parseInt(params.depth, 10);
    else if(saved && saved.accDepth !== undefined) S.accDepth = saved.accDepth;

    if(params.tab) S.accCurrentTab = params.tab;
    else if(saved && saved.accCurrentTab) S.accCurrentTab = saved.accCurrentTab;
  }
  if((typeof HassanHub !== 'undefined' && typeof HassanHub.restoreState === 'function')){
    if(typeof HassanHub !== 'undefined') HassanHub.restoreState(); else if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined')) HassanHub.restoreState();
  }
}

function syncRouteHash(p, opts = {}){
  p = p || S.page || defaultLanding();
  if(typeof resolveAppPageAlias === 'function') p = resolveAppPageAlias(p);
  let targetHash = '#' + encodeURIComponent(p);
  if(p === 'measures'){
    if(S.accDepth === 1){
      if((typeof HassanState !== 'undefined') && HassanState.currentSubView === 'measure_checklists' && HassanState.selectedMeasureCode){
        targetHash = '#acc/measure/' + encodeURIComponent(HassanState.selectedMeasureCode) + '/checklists';
      } else if((typeof HassanState !== 'undefined') && HassanState.currentSubView === 'measure_page' && HassanState.selectedMeasureCode){
        targetHash = '#acc/measure/' + encodeURIComponent(HassanState.selectedMeasureCode);
      } else if((typeof HassanState !== 'undefined') && HassanState.currentSubView === 'safety_hub'){
        targetHash = '#acc/management/safety';
      } else if((typeof HassanState !== 'undefined') && HassanState.currentSubView === 'safety_measures'){
        targetHash = '#acc/management/safety-measures';
      } else if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined') && HassanState.currentSubView === 'standard_page' && HassanState.selectedStandardCode){
        targetHash = '#acc/standard/' + encodeURIComponent(HassanState.selectedStandardCode);
      } else if(S.openSec === 'ب'){
        if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined') && HassanState.currentSubView === 'procedures_flow'){
          targetHash = '#acc/care/procedures';
        } else if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined') && HassanState.currentSubView === 'general_care_sub'){
          targetHash = '#acc/care/general';
        } else if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined') && HassanState.currentSubView === 'sub_axis' && HassanState.selectedAxisCode){
          targetHash = '#acc/care/axis/' + encodeURIComponent(HassanState.selectedAxisCode);
        } else {
          targetHash = '#acc/care';
        }
      } else if(S.openSec === 'الف'){
        if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined') && HassanState.currentSubView === 'sub_axis' && HassanState.selectedAxisCode){
          targetHash = '#acc/management/axis/' + encodeURIComponent(HassanState.selectedAxisCode);
        } else {
          targetHash = '#acc/management';
        }
      } else if(S.openSec === 'ج'){
        if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined') && HassanState.currentSubView === 'sub_axis' && HassanState.selectedAxisCode){
          targetHash = '#acc/support/axis/' + encodeURIComponent(HassanState.selectedAxisCode);
        } else {
          targetHash = '#acc/support';
        }
      }
    } else if(S.accDepth === 2){
      targetHash = '#measures?sec=' + encodeURIComponent(S.openSec || '') + '&axis=' + encodeURIComponent(S.axis || '') + '&depth=2';
    } else {
      targetHash = '#measures';
    }
  }
  if(p === 'learn'){
    targetHash = (typeof LRN !== 'undefined' && LRN.view === 'lesson' && LRN.measureId)
      ? '#learn?id=' + encodeURIComponent(LRN.measureId)
      : '#learn';
  }
  if(location.hash !== targetHash){
    if(opts.skipHashUpdate || opts.fromHistory) return;
    window.__navigatingViaGo = true;
    if(opts.replaceState || opts.isInitialBoot){
      if(window.history && history.replaceState) history.replaceState(null, '', targetHash);
      else location.hash = targetHash;
    } else {
      if(window.history && history.pushState) history.pushState(null, '', targetHash);
      else location.hash = targetHash;
    }
    setTimeout(()=>{ window.__navigatingViaGo = false; }, 60);
  }
}

function handleRoute(route, opts = {}){
  if(!route || !route.page){
    go(defaultLanding(), { replaceState: true });
    return;
  }

  const normCode = (s) => (typeof window.hassanNormCode === 'function' ? window.hassanNormCode(s) : String(s||'').replace(/[۰-۹]/g, d=>'0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)]).replace(/[٠-٩]/g, d=>'0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)]).replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, '').trim());

  // ۱. مسیرهای ساختاریافته اعتباربخشی (طراحی اولیه حسن)
  if(route.page === 'acc'){
    const HState = window.HassanState || window.HassanState;
    const HHub = window.HassanHub || window.HassanHub;

    if(route.subPath && route.subPath.startsWith('measure/') && route.subPath.endsWith('/checklists')){
      const rawM = decodeURIComponent(route.subPath.replace(/^measure\//, '').replace(/\/checklists$/, '').trim());
      const mCode = normCode(rawM);
      let secCode = 'ب', secName = 'care';
      if(mCode.startsWith('الف-') || mCode.startsWith('الف')) { secCode = 'الف'; secName = 'management'; }
      else if(mCode.startsWith('ج-') || mCode.startsWith('ج')) { secCode = 'ج'; secName = 'support'; }
      S.page = 'measures'; S.openSec = secCode; S.accDepth = 1;
      if(HState) HState.currentSection = secName;
      if(HState){
        HState.currentSubView = 'measure_checklists';
        HState.selectedMeasureCode = mCode;
        if(HHub && HHub.saveState) HHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }

    if(route.subPath && route.subPath.startsWith('measure/')){
      const rawM = decodeURIComponent(route.subPath.replace(/^measure\//, '').trim());
      const mCode = normCode(rawM);
      let secCode = 'ب', secName = 'care';
      if(mCode.startsWith('الف-') || mCode.startsWith('الف')) { secCode = 'الف'; secName = 'management'; }
      else if(mCode.startsWith('ج-') || mCode.startsWith('ج')) { secCode = 'ج'; secName = 'support'; }
      S.page = 'measures'; S.openSec = secCode; S.accDepth = 1;
      if(HState) HState.currentSection = secName;
      if(HState){
        HState.currentSubView = 'measure_page';
        HState.selectedMeasureCode = mCode;
        if(HHub && HHub.saveState) HHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }

    if(route.subPath === 'management/safety'){
      S.page = 'measures'; S.openSec = 'الف'; S.accDepth = 1;
      if(HState){
        HState.currentSection = 'management';
        HState.currentSubView = 'safety_hub';
        if(HHub && HHub.saveState) HHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }

    if(route.subPath === 'management/safety-measures'){
      S.page = 'measures'; S.openSec = 'الف'; S.accDepth = 1;
      if(HState){
        HState.currentSection = 'management';
        HState.currentSubView = 'safety_measures';
        if(HHub && HHub.saveState) HHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath && route.subPath.startsWith('standard/')){
      const rawStd = decodeURIComponent(route.subPath.replace(/^standard\//, '').trim());
      const stdCode = normCode(rawStd);
      let secCode = 'ب';
      let secName = 'care';
      if(stdCode.startsWith('الف-')){
        secCode = 'الف';
        secName = 'management';
      } else if(stdCode.startsWith('ج-')){
        secCode = 'ج';
        secName = 'support';
      }
      S.page = 'measures'; S.openSec = secCode; S.accDepth = 1;
      if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined')){
        HassanState.currentSection = secName;
        HassanState.currentSubView = 'standard_page';
        HassanState.selectedStandardCode = stdCode;
        if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined') && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath === 'care/procedures'){
      S.page = 'measures'; S.openSec = 'ب'; S.accDepth = 1;
      if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined')){
        HassanState.currentSection = 'care';
        HassanState.currentSubView = 'procedures_flow';
        if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined') && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath === 'care/general'){
      S.page = 'measures'; S.openSec = 'ب'; S.accDepth = 1;
      if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined')){
        HassanState.currentSection = 'care';
        HassanState.currentSubView = 'general_care_sub';
        if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined') && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath && route.subPath.startsWith('care/axis/')){
      const rawAxis = decodeURIComponent(route.segments[3] || route.params.axis || '');
      const axisCode = normCode(rawAxis);
      S.page = 'measures'; S.openSec = 'ب'; S.accDepth = 1;
      if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined')){
        HassanState.currentSection = 'care';
        HassanState.currentSubView = 'sub_axis';
        if(axisCode) HassanState.selectedAxisCode = axisCode;
        if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined') && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath && route.subPath.startsWith('management/axis/')){
      const rawAxis = decodeURIComponent(route.segments[3] || route.params.axis || '');
      const axisCode = normCode(rawAxis);
      S.page = 'measures'; S.openSec = 'الف'; S.accDepth = 1;
      if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined')){
        HassanState.currentSection = 'management';
        HassanState.currentSubView = 'sub_axis';
        if(axisCode) HassanState.selectedAxisCode = axisCode;
        if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined') && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath && route.subPath.startsWith('support/axis/')){
      const rawAxis = decodeURIComponent(route.segments[3] || route.params.axis || '');
      const axisCode = normCode(rawAxis);
      S.page = 'measures'; S.openSec = 'ج'; S.accDepth = 1;
      if((typeof HassanState !== 'undefined' || typeof HassanState !== 'undefined')){
        HassanState.currentSection = 'support';
        HassanState.currentSubView = 'sub_axis';
        if(axisCode) HassanState.selectedAxisCode = axisCode;
        if((typeof HassanHub !== 'undefined' || typeof HassanHub !== 'undefined') && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath === 'care'){
      S.page = 'measures'; S.openSec = 'ب'; S.accDepth = 1;
      if(typeof HassanState !== 'undefined'){
        HassanState.currentSection = 'care';
        HassanState.currentSubView = 'grid';
        HassanState.selectedAxisCode = null;
        HassanState.selectedAxisTitle = '';
        HassanState.selectedStandardCode = null;
        HassanState.selectedStandardTitle = '';
        HassanState.selectedMeasureCode = null;
        HassanState.selectedMeasureTitle = '';
        if(typeof HassanHub !== 'undefined' && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath === 'management'){
      S.page = 'measures'; S.openSec = 'الف'; S.accDepth = 1;
      if(typeof HassanState !== 'undefined'){
        HassanState.currentSection = 'management';
        HassanState.currentSubView = 'grid';
        HassanState.selectedAxisCode = null;
        HassanState.selectedAxisTitle = '';
        HassanState.selectedStandardCode = null;
        HassanState.selectedStandardTitle = '';
        HassanState.selectedMeasureCode = null;
        HassanState.selectedMeasureTitle = '';
        if(typeof HassanHub !== 'undefined' && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }
    if(route.subPath === 'support'){
      S.page = 'measures'; S.openSec = 'ج'; S.accDepth = 1;
      if(typeof HassanState !== 'undefined'){
        HassanState.currentSection = 'support';
        HassanState.currentSubView = 'grid';
        HassanState.selectedAxisCode = null;
        HassanState.selectedAxisTitle = '';
        HassanState.selectedStandardCode = null;
        HassanState.selectedStandardTitle = '';
        HassanState.selectedMeasureCode = null;
        HassanState.selectedMeasureTitle = '';
        if(typeof HassanHub !== 'undefined' && HassanHub.saveState) HassanHub.saveState();
      }
      go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
      return;
    }

    go('acc', { skipHashUpdate: true, fromHistory: opts.fromHistory });
    return;
  }

  // ۲. مسیر آموزش سنجه‌ها — با شناسهٔ سنجه مستقیم درس همان سنجه باز می‌شود
  if(route.page === 'learn'){
    const id = String((route.params && route.params.id) || '').trim();
    if(typeof LRN !== 'undefined'){
      LRN.view = id ? 'lesson' : 'catalog';
      LRN.measureId = id || null;
      LRN.stage = 0;
      if(LRN.measureId && LRN.lesson && String(LRN.lessonKey) !== id){
        LRN.lesson = null;
        LRN.lessonKey = '';
      }
    }
    go('learn', { skipHashUpdate: true, fromHistory: opts.fromHistory });
    return;
  }

  // ۳. مسیر مستقیم سنجه‌ها
  if(route.page === 'measures'){
    const p = route.params || {};
    if(!p.sec && !p.axis && p.depth === undefined && !p.tab){
      S.accDepth = 0;
      S.accCurrentTab = 'measures';
    } else {
      restoreSubRouteState('measures', p);
    }
    go('measures', { skipHashUpdate: true, fromHistory: opts.fromHistory });
    return;
  }

  // ۳. کلیه صفحات مجزای دیگر سامانه
  const resolvedPage = (typeof resolveAppPageAlias === 'function') ? resolveAppPageAlias(route.page) : route.page;
  if(isValidAppPage(resolvedPage)){
    restoreSubRouteState(resolvedPage, route.params);
    go(resolvedPage, { skipHashUpdate: true });
    return;
  }

  // ۴. در غیر این صورت: بازگشت به صفحه اصلی اعتباربخشی
  go(defaultLanding(), { replaceState: true });
}

function getInitialRoute(){
  const hashRoute = parseHashRoute();
  if(hashRoute && hashRoute.page && (hashRoute.page === 'acc' || isValidAppPage(hashRoute.page))){
    return hashRoute;
  }

  try {
    const rawLastPage = sessionStorage.getItem('p_last_page');
    const lastPage = (typeof resolveAppPageAlias === 'function') ? resolveAppPageAlias(rawLastPage) : rawLastPage;
    if(lastPage && (lastPage === 'acc' || isValidAppPage(lastPage))){
      return { raw: '#' + lastPage, page: lastPage, segments: [lastPage], subPath: '', params: {} };
    }
  } catch(e){}

  return { raw: '#acc', page: 'acc', segments: ['acc'], subPath: '', params: {} };
}

function initHashRouting(){
  if(window.__hashRoutingInitialized) return;
  window.__hashRoutingInitialized = true;

  const onNavChange = () => {
    if(window.__navigatingViaGo) return;
    if(!S.user){
      if(typeof closeAllModalsAndDrawers === 'function') closeAllModalsAndDrawers();
      if(typeof renderLogin === 'function') renderLogin();
      return;
    }
    const r = parseHashRoute();
    handleRoute(r, { fromHistory: true });
  };

  window.addEventListener('hashchange', onNavChange);
  window.addEventListener('popstate', onNavChange);
}

// تولید پیشوند احترامی کاربر (خانم / آقای / دکتر / مهندس / سرکار خانم / جناب آقای / استاد)
function getUserTitlePrefix(u = S.user){
  if(!u) return '';
  if(u.title_prefix && u.title_prefix.trim()) return u.title_prefix.trim();
  if(u.gender==='female'||u.gender==='زن') return 'خانم';
  if(u.gender==='male'||u.gender==='مرد') return 'آقای';
  return '';
}

// استخراج عنوان مشخص بخشی برای سرپرستار / جانشین سرپرستار بخش از full_name
// (با حذف پیشوند اختیاری خانم/آقای و پسوند بیمارستان/مرکز درمانی)
function extractWardRoleLabel(fullName, hospitalName = ''){
  const raw = String(fullName || '').replace(/\s+/g, ' ').trim();
  if(!raw) return '';
  const m = raw.match(
    /^(?:(?:(?:سرکار\s+)?خانم|(?:جناب\s+)?آقا[یي])(?:\s*\/\s*(?:خانم|آقا[یي]))?\s+)?((?:جانشین\s+)?سرپرستار\s+بخش\s+.+?)(?:(?:\s*[-–—·|،]\s*|\s+)(?:بیمارستان|مرکز)(?:\s+.*)?)?$/
  );
  if(!m || !m[1]) return '';
  let label = m[1].trim();
  const hName = String(hospitalName || '').replace(/\s+/g, ' ').trim();
  if(hName && label.endsWith(hName)){
    label = label.slice(0, label.length - hName.length).replace(/[\s\-–—·|،]+$/, '').trim();
  }
  return label;
}

// نام نمایشی نقش فعال داخل پنل: برای سرپرستار/جانشین سرپرستار بخش همان عنوان مشخص بخشی
// استخراج‌شده از full_name نشان داده می‌شود؛ برای بقیه کاربران همان عنوان استاندارد نقش حفظ می‌شود.
function getActiveRoleLabel(u = S.user, fallback = ''){
  if(!u) return fallback;
  const wardRole = extractWardRoleLabel(u.full_name, u.hospital_name);
  if(wardRole) return wardRole;
  const code = (typeof canonicalRoleCode === 'function') ? canonicalRoleCode(u.role_code) : u.role_code;
  return (typeof ROLE_FA === 'object' && (ROLE_FA[u.role_code] || ROLE_FA[code])) || u.role_title || fallback;
}

// نرمال‌سازی سبک متن فارسی برای تشخیص تکرار نام سمت در نام نمایشی کاربر
function normalizeTitleText(str){
  return String(str || '')
    .replace(/[\u200c\u200f\u200e]/g, ' ')
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[()（）\[\]«»"'،,:؛\-–—·|\/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// استخراج نام شخصِ مستقل (در صورت وجود)؛ اگر full_name صرفاً تکرار/زیرمجموعه عنوان سمت یا نام نمونه بیمارستان باشد، خالی برمی‌گرداند
function extractDistinctPersonName(fullName, roleName, hospitalName){
  let raw = String(fullName || '').replace(/\s+/g, ' ').trim();
  if(!raw) return '';

  // ۱. حذف پیشوندهای عمومی جایگاه نمونه (مثل «خانم/آقای») و صفت «محترم»
  let cleaned = raw
    .replace(/^(?:(?:سرکار\s+)?خانم|(?:جناب\s+)?آقا[یي])\s*\/\s*(?:خانم|آقا[یي])\s+/u, '')
    .replace(/\s+محترم(?=\s|$)/gu, '')
    .trim();

  // ۲. حذف نام بیمارستان از متن (دقیق یا الگوی عمومی «بیمارستان ...» / «مرکز درمانی ...»)
  const hName = String(hospitalName || '').replace(/\s+/g, ' ').trim();
  if(hName){
    const idx = cleaned.indexOf(hName);
    if(idx >= 0){
      cleaned = `${cleaned.slice(0, idx)} ${cleaned.slice(idx + hName.length)}`.replace(/\s+/g, ' ').trim();
    }
  }
  cleaned = cleaned
    .replace(/(?:^|\s*[-–—·|،:]\s*|\s+)(?:بیمارستان|مرکز\s+درمانی)(?:\s+.*)?$/u, '')
    .replace(/^[\s\-–—·|،:]+|[\s\-–—·|،:]+$/g, '')
    .trim();

  if(!cleaned) return '';

  // ۳. اگر متن باقی‌مانده با نام سمت شروع می‌شود، نام سمت را از ابتدا جدا کن
  const normRole = normalizeTitleText(roleName);
  const roleBase = String(roleName || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  for(const candidate of [String(roleName || '').trim(), roleBase]){
    if(candidate && cleaned.startsWith(candidate)){
      cleaned = cleaned.slice(candidate.length).replace(/^[\s\-–—·|،:]+/, '').trim();
      break;
    }
  }

  // حذف شماره ردیف نمونه در انتهای عنوان سمت (مثل «شماره یک» در «سوپروایزر بالینی شماره یک»)
  cleaned = cleaned.replace(/^شماره\s+(?:یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده|[۰-۹0-9]+)$/u, '').trim();
  if(!cleaned) return '';

  // ۴. اگر متن باقی‌مانده صرفاً برچسب عمومی نقش/ادمین یا زیرمجموعه‌ای از کلمات خودِ نام سمت است، تکرار محسوب می‌شود
  const normCleaned = normalizeTitleText(cleaned);
  if(!normCleaned) return '';
  if(/^(?:ادمین|کاربر|مسئول|مدیر|سرپرستار|پرستار|داروساز|سوپروایزر|کارشناس|سیستم|نمونه)(?:\s+(?:سیستم|بیمارستان|نمونه|اصلی|ارشد))?$/u.test(normCleaned)){
    return '';
  }
  if(normRole){
    const roleTokens = new Set(normRole.split(' ').filter(Boolean));
    const cleanedTokens = normCleaned.split(' ').filter(Boolean);
    if(cleanedTokens.length > 0 && cleanedTokens.every(t => roleTokens.has(t))){
      return '';
    }
  }

  return cleaned;
}

// ساخت عنوان پویای سربرگ: «داشبورد [سمت]» و در صورت وجود نام شخص مستقل «داشبورد [سمت] — [پیشوند] [نام شخص]»
function getUserDashboardTitle(u = S.user){
  if(!u) return 'داشبورد';
  const roleName = getActiveRoleLabel(u, '');
  const rawName = (u.full_name || '').trim();
  const wardRole = extractWardRoleLabel(rawName, u.hospital_name);
  if(wardRole){
    return `داشبورد ${wardRole}`.replace(/\s+/g, ' ').trim();
  }
  const personName = extractDistinctPersonName(rawName, roleName, u.hospital_name);
  let personLabel = personName;
  if(personLabel){
    const prefix = getUserTitlePrefix(u);
    if(prefix && !personLabel.startsWith(prefix)){
      personLabel = `${prefix} ${personLabel}`;
    }
  }
  let res = 'داشبورد';
  if(roleName) res += ` ${roleName}`;
  if(personLabel){
    res += roleName ? ` — ${personLabel}` : ` ${personLabel}`;
  }
  return res.replace(/\s+/g, ' ').trim();
}
