/**
 * Dashboard Live Analytics
 * Part of Modular Frontend Architecture (Zero-Monolith)
 */
async function loadAccDecisionEngine() {
  const box = $('accDecisionEngine');
  if (!box) return;

  // کرکره (خواست مالک ۱۴۰۵/۰۷/۲۴): پیش‌فرض جمع — فقط سرشاخه دیده می‌شود؛ انتخاب کاربر در طول همین نشستِ صفحه حفظ می‌شود
  const isOpen = !!window.__accDecisionOpen;
  box.classList.toggle('collapsed', !isOpen);

  try {
    const data = await API.smartDecisions();
    if (!data) { box.remove(); return; }

    // عدد بنر = تعداد سنجه‌های قابل ارزیابی مسیر همان سمت + نمایش صریح تعداد NA/غیرقابل ارزیابی
    let scopeCount = 0;
    let totalScope = 0;
    let naCount = 0;
    try {
      if (typeof myAxes === 'function') {
        const ms = [];
        myAxes().forEach((x) => ((x.ax && x.ax.measures) || []).forEach((m) => ms.push(m)));
        if (typeof calc === 'function') {
          const stM = calc(ms) || {};
          scopeCount = Number(stM.total || 0);
          naCount = Number(stM.na || 0);
          totalScope = Number(stM.all) || (scopeCount + naCount) || ms.length;
        } else {
          scopeCount = ms.length;
          totalScope = ms.length;
          naCount = 0;
        }
      }
    } catch (e) { scopeCount = 0; }
    if (data && Number(data.totalScopeCount) > 0) {
      const apiApp = Number(data.applicableScopeCount || 0);
      const apiTot = Number(data.totalScopeCount || 0);
      if (!scopeCount) {
        scopeCount = apiApp;
        totalScope = apiTot;
        naCount = Math.max(0, apiTot - apiApp);
      } else if (!naCount && apiTot > apiApp && apiApp === scopeCount) {
        totalScope = apiTot;
        naCount = apiTot - apiApp;
      } else if (!totalScope) {
        totalScope = scopeCount + naCount;
      }
    }
    if (!totalScope && (scopeCount || naCount)) {
      totalScope = scopeCount + naCount;
    }
    const hasCounts = totalScope > 0 || scopeCount > 0;
    const denomSummary = hasCounts
      ? `مجموع: ${fa(totalScope)} • غیرقابل‌اعمال (NA): ${fa(naCount)} • قابل ارزیابی: ${fa(scopeCount)}`
      : '';
    const badgeText = hasCounts
      ? `توصیه برخط سنجه‌ها — ${denomSummary}`
      : 'توصیه برخط بر اساس سنجه‌های قابل ارزیابی مسیر سمت شما';

    const top = data.topAction;
    const roadmap = data.roadmap || {};
    const measures = data.measuresAtRisk || [];

    box.innerHTML = `
      <div class="acc-decision-hd" role="button" tabindex="0" aria-expanded="${isOpen ? 'true' : 'false'}"
           title="باز و بستن بخش" onclick="toggleAccDecisionEngine()"
           onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleAccDecisionEngine();}">
        <div class="acc-decision-title">
          <span>🧠</span>
          <span>موتور تصمیم‌گیرنده هوشمند سنجه‌های اعتباربخشی</span>
        </div>
        <div class="acc-decision-badge" title="مبنای مخرج موتور تصمیم: مجموع سنجه‌های سمت منهای سنجه‌های غیرقابل‌اعمال (NA: کاربرد ندارد)">
          <span>✨</span>
          <span>${badgeText}</span>
        </div>
        <span class="acc-decision-chevron" aria-hidden="true">▾</span>
      </div>

      <div class="acc-decision-body">
      ${hasCounts ? `
        <div class="acc-decision-denom-meta" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:0.8rem;color:#e2e8f0;background:rgba(15,23,42,0.45);border:1px solid rgba(148,163,184,0.22);border-radius:10px;padding:7px 12px;margin-bottom:10px">
          <span style="color:#cbd5e1;font-weight:600">مبنای مخرج این سمت:</span>
          <span>مجموع: <b>${fa(totalScope)}</b> سنجه</span>
          <span style="opacity:0.55">•</span>
          <span>غیرقابل‌اعمال (<bdi dir="ltr">NA</bdi>): <b>${fa(naCount)}</b></span>
          <span style="opacity:0.55">•</span>
          <span style="color:#fde68a">قابل ارزیابی: <b>${fa(scopeCount)}</b></span>
        </div>
      ` : ''}
      ${top ? `
        <div class="acc-top-action-hero">
          <div class="acc-top-action-info">
            <span class="acc-top-action-tag">اقدام فوری امروز (توصیه هوشمند)</span>
            <div class="acc-top-action-t">${esc(top.title)}</div>
            <div class="acc-top-action-d">${esc(top.desc)}</div>
            <div style="font-size:0.82rem;color:#fef08a;margin-top:6px;display:flex;align-items:center;gap:6px">
              <span>💡</span>
              <span>${esc(top.aiRecommendation)}</span>
            </div>
          </div>
          <button type="button" class="acc-top-action-btn" onclick="go('${esc(top.page)}')" title="انجام فوری اقدام">
            برو و انجام بده ‹
          </button>
        </div>
      ` : ''}

      <div class="acc-decision-tabs">
        <button type="button" class="acc-decision-tab active" onclick="switchDecisionTab('daily', this)">
          ☀️ امروز و روزانه <span class="dt-count">${fa((roadmap.daily||[]).length)}</span>
        </button>
        <button type="button" class="acc-decision-tab" onclick="switchDecisionTab('weekly', this)">
          📅 این هفته <span class="dt-count">${fa((roadmap.weekly||[]).length)}</span>
        </button>
        <button type="button" class="acc-decision-tab" onclick="switchDecisionTab('monthly', this)">
          🗓️ این ماه <span class="dt-count">${fa((roadmap.monthly||[]).length)}</span>
        </button>
        <button type="button" class="acc-decision-tab" onclick="switchDecisionTab('risk', this)">
          ⚠️ سنجه‌های نیازمند اقدام <span class="dt-count">${fa(measures.length)}</span>
        </button>
      </div>

      <div id="accDecisionTabContent">
        <div class="acc-duty-list">
          ${(roadmap.daily || []).map(d => `
            <div class="acc-duty-item ${d.done ? 'done' : ''}" onclick="go('${esc(d.page)}')">
              <div style="display:flex;align-items:center;gap:10px">
                <span style="font-size:16px">${d.done ? '✅' : '⏳'}</span>
                <div>
                  <div style="font-size:0.92rem;font-weight:700;color:#fff">${esc(d.title)}</div>
                  <div style="font-size:0.78rem;color:#94a3b8">سنجه مرتبط: <bdi dir="ltr">${esc(d.measureCode)}</bdi> · ${esc(d.cadenceLabel)}</div>
                </div>
              </div>
              <span style="font-size:12px;color:var(--gd,#c9a84c)">انجام ‹</span>
            </div>
          `).join('')}
        </div>
      </div>
      </div>
    `;

    window.__accDecisionData = data;
  } catch (e) {
    if (box) box.remove();
  }
}

// کرکرهٔ موتور تصمیم‌گیرنده — کلیک/کیبورد روی سرشاخه، کل بدنه را جمع/باز می‌کند
window.toggleAccDecisionEngine = function () {
  const box = $('accDecisionEngine');
  if (!box) return;
  const nowCollapsed = box.classList.toggle('collapsed');
  window.__accDecisionOpen = !nowCollapsed;
  const hd = box.querySelector('.acc-decision-hd');
  if (hd) hd.setAttribute('aria-expanded', window.__accDecisionOpen ? 'true' : 'false');
};

window.switchDecisionTab = function(tabKey, btn) {
  document.querySelectorAll('.acc-decision-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const cont = $('accDecisionTabContent');
  if (!cont || !window.__accDecisionData) return;

  const data = window.__accDecisionData;
  const roadmap = data.roadmap || {};
  const measures = data.measuresAtRisk || [];

  if (tabKey === 'risk') {
    cont.innerHTML = `
      <div class="acc-duty-list">
        ${measures.map(m => `
          <div class="acc-duty-item" onclick="if(window.HassanHub&&HassanHub.openMeasureDetailPage) HassanHub.openMeasureDetailPage('${esc(m.code)}'); else go('measures');">
            <div>
              <div style="font-size:0.92rem;font-weight:700;color:#fca5a5"><bdi dir="ltr">${esc(m.code)}</bdi> — ${esc(m.riskLabel)}</div>
              <div style="font-size:0.8rem;color:#cbd5e1;margin-top:2px">${esc(m.title)}</div>
            </div>
            <span style="font-size:12px;color:var(--gd,#c9a84c);white-space:nowrap">مشاهده سنجه ‹</span>
          </div>
        `).join('')}
      </div>
    `;
    return;
  }

  const list = roadmap[tabKey] || [];
  cont.innerHTML = `
    <div class="acc-duty-list">
      ${list.map(d => `
        <div class="acc-duty-item ${d.done ? 'done' : ''}" onclick="go('${esc(d.page)}')">
          <div style="display:flex;align-items:center;gap:10px">
            <span style="font-size:16px">${d.done ? '✅' : '⏳'}</span>
            <div>
              <div style="font-size:0.92rem;font-weight:700;color:#fff">${esc(d.title)}</div>
              <div style="font-size:0.78rem;color:#94a3b8">سنجه مرتبط: <bdi dir="ltr">${esc(d.measureCode)}</bdi> · ${esc(d.cadenceLabel)}</div>
            </div>
          </div>
          <span style="font-size:12px;color:var(--gd,#c9a84c)">انجام ‹</span>
        </div>
      `).join('')}
    </div>
  `;
};

function renderAccHub(){
  GAnim.killAllIn($('content'));
  $('ptitle').textContent='اعتباربخشی';

  // هر سه بخش اصلی اعتباربخشی (الف، ب، ج) در همه سمت‌ها نمایش داده می‌شوند — حتی اگر در دامنه سمت ۰ باشد
  const SEC_ICON={'الف':ic('badge'),'ب':ic('stethoscope'),'ج':ic('heart')};
  const CANONICAL_SECS = [
    { code: 'الف', title: 'رهبری و مدیریت' },
    { code: 'ب', title: 'مراقبت و درمان' },
    { code: 'ج', title: 'حمایت از گیرنده خدمت' },
  ];
  const fmtW = (v) => (typeof fmtWeightedPct === 'function')
    ? fmtWeightedPct(v)
    : fa((Math.round((Number(v) || 0) * 10) / 10).toFixed(1)).replace('.', '٫');
  const accIsFullScope = (typeof roleScope === 'function') && roleScope() === '*';
  const secTitleMap = {};
  (S.sections || []).forEach(s => { secTitleMap[s.code] = s.title; });
  const allScopeMeasures = [];
  (S.sections || []).forEach(s => (s.axes || []).forEach(ax => (ax.measures || []).forEach(m => allScopeMeasures.push(m))));
  const overallCalc = (typeof calc === 'function') ? calc(allScopeMeasures) : { f: 0, total: 0, pct: 0, wpct: 0 };
  const secs = CANONICAL_SECS.map(csec => {
    const p = secProgress(csec.code);
    const title = secTitleMap[csec.code] || csec.title;
    const isOut = p.total === 0;
    const partTxt = p.partial > 0 ? ` · نسبی: ${fa(p.partial)}` : '';
    const scopeHint = accIsFullScope ? '' : ' (دامنه سمت شما)';
    const detailHtml = isOut
      ? `<span class="secard-n">۰ از ۰ سنجه · <b>خارج از دامنه مستقیم این سمت</b></span>`
      : `<span class="secard-n">انطباق کامل: ${fa(p.done)} از ${fa(p.total)}${partTxt} · ساده: <bdi dir="ltr">${fa(p.pct)}٪</bdi> · <b title="درصد امتیاز وزنی همین بخش${scopeHint} با احتساب ضریب سنجه (۱/۱.۵/۲) و ۰.۵ برای نسبی">وزنی بخش${scopeHint}: <bdi dir="ltr">${fmtW(p.wpct)}٪</bdi></b></span>`;
    return `<button type="button" class="secard${(!isOut && p.wpct < 100) ? ' needs-fill' : ''}${isOut ? ' secard-empty' : ''}" ${isOut ? 'onclick="toast(\'این بخش در دامنه مستقیم سمت شما سنجه‌ای ندارد\')"' : `onclick="openSection('${esc(csec.code)}')"`}>
      ${(!isOut && p.wpct < 100) ? '<span class="fillring" aria-hidden="true"></span>' : ''}
      <span class="secard-top">
        <span class="secard-ic">${SEC_ICON[csec.code] || ic('clipboard')}</span>
        <span class="secard-code">${esc(csec.code)}</span>
      </span>
      <span class="secard-t">${esc(title)}</span>
      <span class="secard-bar"><span data-pct="${isOut ? 0 : p.wpct}" style="width:${isOut ? 0 : p.wpct}%"></span></span>
      ${detailHtml}
    </button>`;
  }).join('');
  const cachedGen6 = (window.__gen6ReadinessCache && window.__gen6ReadinessCache.mode === 'self'
    && String(window.__gen6ReadinessCache.year || '') === String(S.year || '1405')
    && (!window.__gen6ReadinessCache.hospital_id || !S.user || !S.user.hospital_id || window.__gen6ReadinessCache.hospital_id === S.user.hospital_id)
    && window.__gen6ReadinessCache.data && window.__gen6ReadinessCache.data.scoring)
    ? window.__gen6ReadinessCache.data.scoring : null;
  const hasCanonicalOverall = !!(cachedGen6 && cachedGen6.weighted_pct != null);
  const overallPct = hasCanonicalOverall
    ? Number(cachedGen6.weighted_pct)
    : (overallCalc.total ? overallCalc.wpct : 0);
  const overallRingLabel = (hasCanonicalOverall || accIsFullScope)
    ? 'امتیاز وزنی کل (نسل ۶)'
    : 'امتیاز وزنی (دامنه سمت شما)';
  const CIRC = 2 * Math.PI * 45;
  const ringOffset = CIRC * (1 - Math.min(100, Math.max(0, overallPct)) / 100);
  const ring = `<div class="hub-ring-wrap">
      <svg class="hub-ring" viewBox="0 0 100 100">
        <circle class="hub-ring-track" cx="50" cy="50" r="45"></circle>
        <circle class="hub-ring-val" id="accHubOverallRingVal" cx="50" cy="50" r="45" data-pct="${overallPct}"
          stroke-dasharray="${CIRC}" stroke-dashoffset="${ringOffset}"></circle>
      </svg>
      <div class="hub-ring-mid">
        <b class="hub-ring-pctnum" id="accHubOverallPct" data-pct="${overallPct}"><bdi dir="ltr">${fmtW(overallPct)}٪</bdi></b>
        <span id="accHubOverallLabel">${overallRingLabel}</span>
      </div>
    </div>`;

  // کارت‌های میانبر اصلی مطابق تصویر مرجع ۲
  const shortcutCards = [
    { title: 'آموزش سنجه‌های نسل ششم', sub: 'مسیر یادگیری نقش‌محور، مرحله‌به‌مرحله', icon: '📚', action: "openLearning()" },
    { title: 'دستور کارها', sub: 'پیگیری وظایف و اقدامات', icon: '🗂️', action: "go('duties')" },
    { title: 'صورت جلسات کمیته‌ها', sub: 'ثبت و پیگیری مصوبات', icon: '👥', action: "go('committees')" },
    { title: 'شاخص‌ها', sub: 'پایش سنجه‌ها و KPI (شاخص کلیدی عملکرد)', icon: '📈', action: "go('indicator_slides')" },
    { title: 'چک لیست‌های ارزیابی', sub: 'ممیزی و ارزیابی بخش‌ها', icon: '📋', action: "go('checklists')" },

    { title: 'ماژول آموزش', sub: 'آموزش و توانمندسازی کارکنان', icon: '🎓', action: "go('training')" },
    { title: 'برنامه‌ها', sub: 'برنامه‌های بهبود کیفیت', icon: '📝', action: "go('programs')" },
    { title: 'فلوچارت فرآیندها', sub: 'نمودار گردش کارهای بالینی', icon: '🔄', action: "go('processes')" },
    { title: 'پیام‌ها', sub: 'کارتابل ارتباطی و اعلانات', icon: '✉️', action: "go('inbox')" },

    { title: 'روش‌های اجرایی', sub: 'روش‌های اجرایی مدون (SOP)', icon: '⚙️', action: "if(window.HassanHub&&HassanHub.openDocumentHubModal) HassanHub.openDocumentHubModal('procedure', '', 'روش‌های اجرایی'); else go('documents');" },
    { title: 'دستورالعمل‌ها', sub: 'دستورالعمل‌های ابلاغی وزارت', icon: '📖', action: "if(window.HassanHub&&HassanHub.openDocumentHubModal) HassanHub.openDocumentHubModal('instruction', '', 'دستورالعمل‌ها'); else go('documents');" },
    { title: 'خط مشی‌ها', sub: 'خط‌مشی‌های مصوب مرکز', icon: '🎖️', action: "if(window.HassanHub&&HassanHub.openDocumentHubModal) HassanHub.openDocumentHubModal('policy', '', 'خط‌مشی‌ها'); else go('documents');" },
    { title: 'کتابخانه دیجیتال', sub: 'مخزن مستندات و منابع', icon: '📁', action: "go('knowledge')" },

    { title: 'بازدید میدانی ایمنی بیمار', sub: 'واک‌اراند و ممیزی میدانی', icon: '🛡️', action: "go('walkarounds')" },
    { title: 'انتقادات و پیشنهادات', sub: 'رسیدگی به شکایات و CRM (مدیریت ارتباط با مراجعین)', icon: '⭐', action: "go('satisfaction')" }
  ];

  const shortcutsHtml = shortcutCards.map(c => `
    <div class="acc-mcard" onclick="${c.action}" role="button" tabindex="0">
      <div class="acc-mcard-info">
        <span class="acc-mcard-t">${esc(c.title)}</span>
        <span class="acc-mcard-sub">${esc(c.sub)}</span>
      </div>
      <div class="acc-mcard-icon">${c.icon}</div>
    </div>
  `).join('');

  // کارت‌های محورهای قابل‌دسترس زیر «سه بخش اصلی» (برای ورود مستقیم به هر محور)
  const myAxisList = (typeof myAxes === 'function') ? myAxes() : [];
  const hubAxesHtml = myAxisList.length ? `
    <div class="hub-axes-wrap" id="accHubAxesWrap">
      <div class="hub-axes-hd">
        <span class="hub-axes-t">محورهای اعتباربخشی مسیر سمت شما (${fa(myAxisList.length)} محور)</span>
        <span class="hub-axes-sub">کلیک روی هر محور برای ورود مستقیم به استانداردها و سنجه‌ها</span>
      </div>
      <div class="hub-axes-grid" id="accHubAxesGrid">
        ${myAxisList.map(({ ax }) => {
          const stAx = (typeof calc === 'function') ? calc(ax.measures || []) : { total: (ax.measures || []).length, f: 0, pct: 0, wpct: 0 };
          const stdCount = (ax.standards || []).length;
          return `<button type="button" class="hub-axcard" onclick="selAxis('${esc(ax.code)}')" title="ورود به محور ${esc(ax.title)}">
            <span class="hub-axcard-top">
              <span class="hub-axcard-code">${esc(ax.code)}</span>
              <span class="hub-axcard-pct" title="درصد امتیاز وزنی همین محور (کامل=۱، نسبی=۰٫۵ × ضریب سنجه)"><small class="gen6-pct-lbl">وزنی محور </small><bdi dir="ltr">${fmtW(stAx.wpct)}٪</bdi></span>
            </span>
            <span class="hub-axcard-t">${esc(ax.title)}</span>
            <span class="hub-axcard-meta">${fa(stdCount)} استاندارد · کامل: ${fa(stAx.f)} از ${fa(stAx.total)}${stAx.p > 0 ? ` · نسبی: ${fa(stAx.p)}` : ''}${stAx.na > 0 ? ` · ${fa(stAx.na)} NA (کاربرد ندارد)` : ''}</span>
            <span class="hub-axcard-bar"><i style="width:${Math.min(100, Math.max(0, stAx.wpct))}%"></i></span>
          </button>`;
        }).join('')}
      </div>
    </div>` : '';

  $('content').innerHTML = `
    <div class="acc-hub-container">
      <!-- نوار خوش‌آمدگویی بالا (کوتاه و بدون تکرار نام سمت؛ نام سمت در کارت پروفایل سایدبار نمایش داده می‌شود) -->
      <div class="acc-welcome-bar">
        <div class="acc-welcome-bar-right">
          <span style="color:#f7d070">✦</span>
          <span>به سیناپس خوش آمدید</span>
        </div>
        <div class="acc-welcome-bar-left">
          <span>سال ارزشیابی: <b>${fa(S.year||'1405')}</b></span>
        </div>
      </div>

      <!-- کارت شروع سریع برای تازه‌کارها (فاز ۱۰ — قابل بستن) -->
      <div id="beginnerStartCard"></div>

      <!-- کارنامه اجرایی اعتباربخشی نسل ششم (فاز ۳ تا ۹) -->
      <div id="gen6ExecPanel"></div>

      <!-- موتور هوشمند تصمیم‌گیرنده اعتباربخشی -->
      <div id="accDecisionEngine" class="acc-decision-box">
        <div style="color:#94a3b8;font-size:0.9rem;text-align:center;padding:12px">در حال تحلیل سنجه‌ها و تولید برنامه هوشمند…</div>
      </div>

      <!-- سه بخش اصلی اعتباربخشی (الف، ب، ج) و کارت‌های محور -->
      ${secs ? `
        <div class="hub-sec">
          <h3 class="hub-h">سه بخش اصلی اعتباربخشی بیمارستان</h3>
          ${ring}
          <div class="secard-row">${secs}</div>
          ${hubAxesHtml}
        </div>
      ` : ''}

      <!-- ساختار دو ستونه مطابق اسکرین‌شات مرجع ۲ -->
      <div class="acc-main-layout">
        <!-- ستون راست: کارت‌های هشدار و اقدام سریع -->
        <div class="acc-side-alerts">
          <div class="acc-alert-card" onclick="go('errors')" role="button" tabindex="0" title="مشاهده خطاهای ثبت‌شده">
            <div class="acc-alert-icon-box acc-alert-icon-red">⚠️</div>
            <div class="acc-alert-title">خطاهای گزارش شده</div>
            <div class="acc-alert-badge" id="accErrorBadgeCount">در حال بارگذاری آمار خطا…</div>
          </div>

          <div class="acc-alert-card" onclick="go('errors')" role="button" tabindex="0" title="ثبت فوری خطای بالینی یا واقعه ناخواسته">
            <div class="acc-alert-icon-box acc-alert-icon-yellow">⚙️</div>
            <div class="acc-alert-title">گزارش خطاها و وقایع بخش</div>
            <div class="acc-alert-badge">ثبت سریع واقعه</div>
          </div>

          <div class="acc-alert-card" onclick="go('walkarounds')" role="button" tabindex="0" title="گزارش بازدیدهای مدیریتی و ایمنی بیمار">
            <div class="acc-alert-icon-box acc-alert-icon-blue">👥</div>
            <div class="acc-alert-title">گزارش واک‌تراندهای مدیریتی</div>
            <div class="acc-alert-badge">ایمنی و بازدید میدانی</div>
          </div>
        </div>

        <!-- ستون چپ: کارت بزرگ کمیته‌ها و شبکه کلیدهای ماستر -->
        <div class="acc-content-col">
          <!-- کارت بزرگ و شاخص کمیته‌ها (خواست قطعی کاربر: کارت کمیته‌ها هم بزرگ باشه) -->
          <div class="acc-committee-hero-card" onclick="go('committees')" role="button" tabindex="0" title="مشاهده کمیته‌ها و جلسات">
            <div class="acc-committee-hero-right">
              <div class="acc-committee-hero-icon">🏛️</div>
              <div>
                <div class="acc-committee-hero-t">کمیته‌های تخصصی و راهبردی بیمارستان</div>
                <div class="acc-committee-hero-d" id="accCommitteeHeroCount">
                  کمیته‌های مصوب · جلسات ماهانه و فصلی، دستور جلسات و مصوبات در حال اجرا
                </div>
              </div>
            </div>
            <div class="acc-committee-hero-btn">
              ورود به کمیته‌ها ‹
            </div>
          </div>

          <!-- شبکه کلیدهای میانبر اصلی -->
          <div class="acc-shortcuts-container">
            <div class="acc-shortcuts-hd">
              <div class="acc-shortcuts-title">
                <span>🗂️</span>
                <span>کلیدهای میانبر و فرآیندهای اصلی</span>
              </div>
              <span style="font-size:0.8rem;color:#94a3b8">دسترسی سریع به ماژول‌های پرکاربرد</span>
            </div>
            <div class="acc-master-grid">
              ${shortcutsHtml}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  // بارگذاری کارت شروع سریع، کارنامه اجرایی و موتور تصمیم‌گیرنده
  if (window.SynapseAcademy && typeof SynapseAcademy.mountBeginnerStartCard === 'function') {
    SynapseAcademy.mountBeginnerStartCard();
  }
  if (typeof loadGen6ExecutivePanel === 'function') loadGen6ExecutivePanel();
  loadAccDecisionEngine();

  // شمارش یکپارچه گزارش‌های خطا برای همه سمت‌ها (بدون افشای متن محرمانه)
  if (typeof API !== 'undefined' && typeof API.medicalErrorsSummary === 'function') {
    API.medicalErrorsSummary().then(res => {
      const b = $('accErrorBadgeCount');
      if (!b || !res) return;
      const yr = fa(res.year || S.year || '1405');
      const cntY = Number(res.total_year || 0);
      const totAll = Number(res.total_all || 0);
      const hasPendingY = typeof res.pending_review_year === 'number';
      const pendingY = hasPendingY ? Number(res.pending_review_year) : null;
      const pendingTxt = hasPendingY ? ` · در انتظار بررسی (${yr}): ${fa(pendingY)}` : '';
      if (totAll > 0 && totAll !== cntY) {
        b.textContent = `گزارش خطای ${yr}: ${fa(cntY)} مورد${pendingTxt} · کل تاریخچه: ${fa(totAll)}`;
      } else {
        b.textContent = `گزارش خطای ${yr}: ${fa(cntY)} مورد${pendingTxt}`;
      }
    }).catch(() => {
      const b = $('accErrorBadgeCount');
      if (b) b.textContent = 'مشاهده گزارش‌های خطا';
    });
  }

  // شمار واقعی کمیته‌ها از همان منبع صفحه کمیته‌ها (عدد ثابت قبلی با صفحه ناسازگار بود)
  if (typeof API !== 'undefined' && API.committees) {
    API.committees().then(res => {
      const list = (res && res.committees) || [];
      const el = $('accCommitteeHeroCount');
      if (el && list.length) el.textContent = `${fa(list.length)} کمیته مصوب · جلسات ماهانه و فصلی، دستور جلسات و مصوبات در حال اجرا`;
    }).catch(() => {});
  }

  // انیمیشن‌های ورود ملایم (بدون شمارش از ۰ تا عدد واقعی تا رقم گذرای غلط دیده نشود)
  const root=$('content');
  GAnim.staggerIn('.hub-h', root);
  GAnim.staggerIn('.secard', root);
  GAnim.staggerIn('.acc-alert-card', root);
  GAnim.staggerIn('.acc-mcard', root);
  GAnim.pulseNeedsFill('.secard.needs-fill .fillring', root);
}

// از کارت بخش، مستقیم به سنجه‌های همان بخش.
// اولین محورِ *در دسترسِ خودِ کاربر* انتخاب می‌شود، نه صرفاً اولین محورِ بخش؛ وگرنه
// برای نقشی که محور اولِ بخش را ندارد، renderMeasures به محورِ mine[0] برمی‌گشت که
// ممکن بود اصلاً در بخشِ کلیک‌شده نباشد — یعنی کاربر روی «ب» می‌زد و در «الف» می‌افتاد.
function openSection(code){
  S.openSec=code;
  S.accDepth=1;
  const mine=myAxes();
  const firstAx=(mine.find(x=>x.sec.code===code)||{}).ax;
  if(firstAx) S.axis=firstAx.code;
  saveMeasuresSubState();
  if (typeof HassanState !== 'undefined') {
    HassanState.currentSubView = 'grid';
    HassanState.selectedAxisCode = null;
    HassanState.selectedAxisTitle = '';
    HassanState.selectedStandardCode = null;
    HassanState.selectedStandardTitle = '';
  }
  if (code === 'ب') {
    if (typeof HassanState !== 'undefined') HassanState.currentSection = 'care';
    if (window.history && history.pushState) history.pushState(null, '', '#acc/care');
    else location.hash = '#acc/care';
  } else if (code === 'الف') {
    if (typeof HassanState !== 'undefined') HassanState.currentSection = 'management';
    if (window.history && history.pushState) history.pushState(null, '', '#acc/management');
    else location.hash = '#acc/management';
  } else if (code === 'ج') {
    if (typeof HassanState !== 'undefined') HassanState.currentSection = 'support';
    if (window.history && history.pushState) history.pushState(null, '', '#acc/support');
    else location.hash = '#acc/support';
  }
  go('measures', { skipHashUpdate: true });
}

function renderDutiesHub(){
  GAnim.killAllIn($('content'));
  $('ptitle').textContent='کارتابل و مسئولیت‌ها';
  const roleFa=(typeof getActiveRoleLabel==='function')?getActiveRoleLabel(S.user,''):(ROLE_FA[S.user.role_code]||S.user.role_title||'');
  const mine=[{k:'inbox',t:'کارتابل من',i:ic('inbox')},{k:'messages',t:'پیام‌های داخلی',i:ic('message')},
    {k:'activities',t:'ثبت فعالیت‌ها',i:ic('pulse')},{k:'calendar',t:'تقویم',i:ic('calendar')},
    {k:'dash',t:'داشبورد من',i:ic('dashboard')},{k:'guide',t:'راهنمای نقش من',i:ic('help')}]
    .filter(c=>c.k!=='activities'||canSeeActivities());
  // چیدمانِ تازه، طبق بازخورد «رابط خیلی شلوغ است» و «هر کاربر باید بداند روزانه
  // چه کار کند»: اولین چیزی که دیده می‌شود «کار من» است — امروز، این هفته، این
  // ماه. بقیه (پیشرفت، شرح وظایف قانونی، کاتالوگ وظایف، میان‌برها) به بخش‌های
  // جمع‌شونده‌ی بسته منتقل شدند. هیچ‌چیز حذف نشده؛ فقط چیزی که هر روز لازم است
  // بالا آمده و چیزی که ماهی یک‌بار لازم است، یک کلیک پایین‌تر رفته.
  $('content').innerHTML=`
    <div class="hub">
      <div class="hub-role g">
        <div class="hub-role-t">${esc(roleFa)}</div>
        <div class="hub-role-s">${esc(S.user.full_name||'')} · ${esc(S.user.hospital_name||'')}</div>
        <button class="btn btn-o btn-sm noprint" onclick="printDutiesHub()" style="align-self:flex-start">${ic('print')} چاپ کارهای من</button>
      </div>
      <div id="myWork" class="mywork"><div class="dempty">در حال بارگذاری کارهای شما…</div></div>
      <details class="hub-fold">
        <summary class="hub-fold-h">پیشرفت کارها به تفکیک دوره</summary>
        <div id="periodProg" class="pprog"><div class="dempty">در حال بارگذاری…</div></div>
      </details>
      <details class="hub-fold">
        <summary class="hub-fold-h">کارهای دوره‌ای من در سامانه</summary>
        <div id="dutyList"><div class="dempty">در حال بارگذاری…</div></div>
      </details>
      <details class="hub-fold" open>
        <summary class="hub-fold-h">شرح وظایف قانونی این سمت</summary>
        <div id="legalList"><div class="dempty">در حال بارگذاری…</div></div>
      </details>
      <details class="hub-fold">
        <summary class="hub-fold-h">میان‌برها</summary>
        <div class="hcard-grid">${mine.map(c=>hubCardHtml(c.k,c.t,c.i)).join('')}</div>
      </details>
    </div>`;  const root=$('content');
  GAnim.staggerIn('.hub-role', root);
  loadMyWork();
  loadDuties();
  loadLegalDuties();
  loadPeriodProgress();
}

// چاپ «مسئولیت من» — کارهای بازِ امروز/این هفته/این ماه برای یک کاربر.
// منبع همان داده‌ی صفحه است (MYWORK) تا پرینت با آنچه کاربر می‌بیند یکی باشد.
function printDutiesHub(){
  const secs=(typeof MYWORK_SECS!=='undefined'?MYWORK_SECS:[]).map(s=>({k:s.k,t:s.t}));
  if(!secs.length){ toast('کاری برای چاپ نیست',true); return; }
  const rows=secs.map(s=>{
    const box=document.getElementById('my-'+s.k)||document.getElementById(s.k);
    const items=box?[...box.querySelectorAll('.tk,.tktitle,.tkt,.mywork-item,.titem')].map(e=>(e.innerText||'').trim()).filter(Boolean):[];
    return [s.t, items.length?items.length+' کار':(box?'خالی':'—')];
  });
  printListSheet({
    page:'duties', title:'مسئولیت من — کارهای باز', code:'RPT-DUT',
    intro:'کارهای بازِ این سمت به تفکیک بازه‌ی زمانی.',
    meta:[['سمت', (typeof getActiveRoleLabel==='function')?getActiveRoleLabel(S.user,'—'):(ROLE_FA[S.user.role_code]||S.user.role_title||'—')],
          ['کاربر', S.user.full_name||'—']],
    headers:['بازه','وضعیت'],
    rows,
    foot:'مسئولیت من',
  });
}

// «کار من» — امروز / این هفته / این ماه.
//
// سه ستون نیست، سه بخشِ پشتِ‌هم است: روی موبایل ستون‌ها آن‌قدر باریک می‌شدند که
// عنوانِ هر کار دو خط می‌شکست، و اولین چیزی که کاربر می‌بیند نباید شکسته باشد.
// «امروز» همیشه باز است؛ دو تای دیگر فقط وقتی خالی نیستند.
const MYWORK_SECS=[
  {k:'today', t:'امروز', hint:'کارهایی که سررسیدشان گذشته یا همین حالا باز است'},
  {k:'week',  t:'این هفته', hint:'تا هفت روز آینده سررسید می‌شوند'},
  {k:'month', t:'این ماه', hint:'کارِ دوره‌ای این ماه'},
];
function summarizeMyWorkSection(items, serverSummary){
  const list=Array.isArray(items)?items:[];
  const groupCount=(serverSummary&&typeof serverSummary.group_count==='number'&&Number.isFinite(serverSummary.group_count))
    ? serverSummary.group_count
    : list.length;
  const itemCount=(serverSummary&&typeof serverSummary.item_count==='number'&&Number.isFinite(serverSummary.item_count))
    ? serverSummary.item_count
    : list.reduce((sum,it)=>{
        if(it&&typeof it.pending_count==='number'&&Number.isFinite(it.pending_count)&&it.pending_count>=0){
          return sum+it.pending_count;
        }
        if(it&&typeof it.count==='number'&&Number.isFinite(it.count)&&it.count>0){
          return sum+it.count;
        }
        return sum+1;
      },0);
  return { groupCount, itemCount };
}
function renderMyWorkSectionHtml(sec, items, serverSummary){
  if(!items||!items.length) return '';
  const { groupCount, itemCount }=summarizeMyWorkSection(items, serverSummary);
  const badgeText=`${fa(itemCount)} مورد`;
  const groupText=`${fa(groupCount)} گروه کاری`;
  const badgeTitle=`${fa(itemCount)} مورد در انتظار ${sec.t} در ${fa(groupCount)} گروه کاری`;
  return `<div class="mw-sec mw-${sec.k}">
        <div class="mw-h"><b>${esc(sec.t)}</b><span class="mw-n" title="${esc(badgeTitle)}" aria-label="${esc(badgeTitle)}">${badgeText}</span><span class="mw-g" title="${esc(badgeTitle)}">${groupText}</span>
          <i>${esc(sec.hint)}</i></div>
        <div class="mw-list">${items.map(it=>`
          <button type="button" class="mw-item" onclick="go('${esc(it.page)}')">
            <span class="mw-t">${esc(String(it.title).replace('{n}', fa(it.count==null?'':it.count)))}</span>
            <span class="mw-w">${esc(it.why||'')}</span>
            ${it.cadence?`<span class="mw-cad">${esc(it.cadence)}</span>`:''}
            <span class="mw-go">برو ◂</span>
          </button>`).join('')}</div>
      </div>`;
}
async function loadMyWork(){
  const box=$('myWork'); if(!box) return;
  try{
    const r=await API.myWork();
    if(!r.total){
      // صفحه‌ی خالی به کسی نمی‌گوید مسئولیتش چیست. وقتی کاری باقی نمانده،
      // همان کارهای انجام‌شده‌ی این دوره فهرست می‌شوند — هم تأیید است، هم
      // یادآوریِ اینکه شغلِ این سمت در سامانه چیست.
      const dn=r.done||[];
      const dnTitle=`${fa(dn.length)} مورد انجام‌شده در این دوره`;
      box.innerHTML=`<div class="mw-clear g">
        <div class="mw-clear-i">✓</div>
        <div><b>کارِ سررسیدشده‌ای ندارید</b>
        <span>هر کاری که سررسید شود یا اتفاقی در ماژول‌های شما بیفتد، همین‌جا می‌آید.</span></div>
      </div>`+(dn.length?`<div class="mw-sec mw-done">
        <div class="mw-h"><b>انجام‌شده‌های این دوره</b><span class="mw-n" title="${esc(dnTitle)}" aria-label="${esc(dnTitle)}">${fa(dn.length)} مورد</span>
          <i>مسئولیت‌های شما که در دوره‌ی جاری ثبت شده‌اند</i></div>
        <div class="mw-list">${dn.map(it=>`
          <button type="button" class="mw-item" onclick="go('${esc(it.page)}')">
            <span class="mw-t">✓ ${esc(it.title)}</span>
            ${it.cadence?`<span class="mw-cad">${esc(it.cadence)}</span>`:''}
            <span class="mw-go">برو ◂</span>
          </button>`).join('')}</div>
      </div>`:'');
      return;
    }
    const sm=(r&&r.summary)||{};
    box.innerHTML=MYWORK_SECS.map(sec=>renderMyWorkSectionHtml(sec, r[sec.k]||[], sm[sec.k])).join('');
    GAnim.staggerIn('.mw-item', box);
  }catch(e){
    box.innerHTML=`<div class="dempty">${esc(e.message||'خطا در بارگذاری کارها')}</div>`;
  }
}
