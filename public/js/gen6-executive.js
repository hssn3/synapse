(function () {
  'use strict';

  function faNum(n) {
    if (typeof fa === 'function') return fa(n);
    return String(n == null ? '' : n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function escHtml(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function getCurTheme() {
    return document.documentElement.getAttribute('data-theme') || 'light';
  }

  function updateThemeFab() {
    var btn = document.getElementById('synThemeFab');
    if (!btn) return;
    var isLight = getCurTheme() === 'light';
    btn.innerHTML = isLight ? '🌙 حالت تیره' : '☀️ تم روشن کلینیکی';
    btn.title = isLight ? 'تغییر به نمای تیره' : 'تغییر به نمای روشن کلینیکی (مناسب پرژکتور و کار روزمره)';
  }

  window.toggleSynapseTheme = function () {
    var next = getCurTheme() === 'light' ? 'dark' : 'light';
    if (typeof applyTheme === 'function') applyTheme(next, true);
    else {
      document.documentElement.setAttribute('data-theme', next);
      try {
        var s = JSON.parse(localStorage.getItem('p_visual_prefs') || '{}');
        s.theme = next;
        localStorage.setItem('p_visual_prefs', JSON.stringify(s));
      } catch (e) {}
    }
    updateThemeFab();
  };

  function ensureThemeFab() {
    if (document.getElementById('synThemeFab')) { updateThemeFab(); return; }
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'synThemeFab';
    b.className = 'syn-theme-fab';
    b.addEventListener('click', window.toggleSynapseTheme);
    document.body.appendChild(b);
    updateThemeFab();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureThemeFab);
  else ensureThemeFab();

  window.quickDemoEnter = async function (roleCode, btnEl) {
    var origHtml = btnEl ? btnEl.innerHTML : '';
    if (btnEl) { btnEl.disabled = true; btnEl.style.opacity = '0.7'; btnEl.innerHTML = '<b>در حال ورود سریع…</b><span>لطفاً صبر کنید</span>'; }
    try {
      var hRes = await API.publicHospitals();
      var hosps = (hRes && hRes.hospitals) || [];
      if (!hosps.length) throw new Error('مرکز درمانی فعالی یافت نشد');
      var hid = hosps[0].id;
      try { localStorage.setItem('p_last_hospital', hid); } catch (e) {}

      var rRes = await API.hospitalRoles(hid);
      var roles = (rRes && rRes.roles) || [];
      var target = roles.find(function (r) { return r.role_code === roleCode && r.users && r.users.length; })
                || roles.find(function (r) { return r.role_code === 'admin' && r.users && r.users.length; })
                || roles.find(function (r) { return r.users && r.users.length; });
      if (!target) throw new Error('کاربر نمونه برای این سمت یافت نشد');

      var userId = target.users[0].id;
      var loginRes = await API.roleLogin(userId);
      S.user = loginRes.user;
      await enterApp();
      if (window.RbacGuard) RbacGuard.sync();
    } catch (err) {
      if (typeof toast === 'function') toast(err.message || 'خطا در ورود سریع', true);
      else alert(err.message || 'خطا در ورود سریع');
      if (btnEl) { btnEl.disabled = false; btnEl.style.opacity = ''; btnEl.innerHTML = origHtml; }
    }
  };

  var _lastReport = null;

  window.loadGen6ExecutivePanel = async function () {
    var box = document.getElementById('gen6ExecPanel');
    if (!box) return;
    try {
      var data = await API.readinessReport();
      if (!data || !data.scoring) { box.style.display = 'none'; return; }
      _lastReport = data;
      renderGen6Panel(box, data);
    } catch (e) { box.style.display = 'none'; }
  };

  function barClass(pct) { return pct >= 80 ? '' : (pct >= 70 ? 'warn' : 'crit'); }

  function renderGen6Panel(box, d) {
    var sc = d.scoring || {};
    var ov = d.overall || {};
    var ps = d.patient_safety || {};
    var pr = d.predicted_rank || { title_fa: 'در حال بررسی' };
    var nr = d.next_rank || null;
    var scope = d.hospital_scope || 'general';
    var blocking = d.blocking_axes || [];
    var critAxes = (blocking.length ? blocking : (d.critical_axes || []).slice(0, 4));
    var levels = d.levels || [];
    var sumC = d.summary_counts || {};

    var nextHint = nr
      ? ('فاصله تا درجه «' + nr.title_fa + '»: ' + faNum(d.score_gap_to_next) + '٪ کل' + (blocking.length ? (' · ' + faNum(blocking.length) + ' محور زیر کف ' + faNum(nr.min_axis_percent) + '٪') : ''))
      : 'بالاترین درجه رسمی اعتباربخشی نسل ششم کسب شده است';

    var axesHtml = critAxes.map(function (ax) {
      var pct = ax.weighted_pct != null ? ax.weighted_pct : 0;
      var secCode = String(ax.code || '').split('-')[0];
      return '<div class="gen6-axis-row" onclick="openSection(\'' + escHtml(secCode) + '\')" title="مشاهده سنجه‌های این محور">' +
        '<span class="gen6-axis-code">' + escHtml(ax.code) + '</span>' +
        '<span class="gen6-axis-name">' + escHtml(ax.title) + '</span>' +
        '<span class="gen6-bar-track"><span class="gen6-bar-fill ' + barClass(pct) + '" style="width:' + Math.min(100, Math.max(0, pct)) + '%"></span></span>' +
        '<span class="gen6-axis-pct">' + faNum(pct) + '٪</span>' +
      '</div>';
    }).join('');

    var levelsHtml = levels.map(function (lv) {
      return '<div class="gen6-axis-row" style="cursor:default">' +
        '<span class="gen6-axis-name" style="font-weight:700">' + escHtml(lv.label) + ' <small style="color:var(--td);font-weight:500">(' + faNum(lv.full_compliant) + ' از ' + faNum(lv.total) + ')</small></span>' +
        '<span class="gen6-bar-track"><span class="gen6-bar-fill ' + barClass(lv.weighted_pct) + '" style="width:' + Math.min(100, Math.max(0, lv.weighted_pct)) + '%"></span></span>' +
        '<span class="gen6-axis-pct">' + faNum(lv.weighted_pct) + '٪</span>' +
      '</div>';
    }).join('');

    box.innerHTML =
      '<div class="gen6-exec-wrap">' +
        '<div class="gen6-exec-top">' +
          '<div>' +
            '<div class="gen6-exec-title">🏆 کارنامه اجرایی آمادگی اعتباربخشی — ویرایش ششم (' + faNum(d.year || 1405) + ')</div>' +
            '<div class="gen6-exec-sub">محاسبه دقیق وزنی بر اساس ضرایب رسمی کتاب (۱ / ۱.۵ / ۲) و شرط کف ۱۸ محور · ' + faNum(ov.total || 378) + ' سنجه قابل ارزیابی</div>' +
          '</div>' +
          '<div class="gen6-exec-actions">' +
            '<div class="gen6-scope-pill" role="group" aria-label="نوع بیمارستان">' +
              '<button type="button" class="gen6-scope-btn' + (scope === 'general' ? ' active' : '') + '" onclick="switchGen6HospitalScope(\'general\')">بیمارستان عمومی (' + faNum(378) + ')</button>' +
              '<button type="button" class="gen6-scope-btn' + (scope === 'psychiatric' ? ' active' : '') + '" onclick="switchGen6HospitalScope(\'psychiatric\')">روان‌پزشکی (' + faNum(395) + ')</button>' +
            '</div>' +
            '<button type="button" class="gen6-print-btn" onclick="printGen6BoardReport()">🖨️ گزارش هیئت‌مدیره</button>' +
          '</div>' +
        '</div>' +
        '<div class="gen6-kpi-grid">' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">درجه پیش‌بینی‌شده فعلی</span><span class="gen6-rank-badge">🏅 ' + escHtml(pr.title_fa) + '</span><span class="gen6-kpi-hint">' + escHtml(nextHint) + '</span></div>' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">امتیاز وزنی کل (نسل ۶)</span><span class="gen6-kpi-val" style="color:#0f3b66">' + faNum(sc.weighted_pct) + '٪</span><span class="gen6-kpi-hint">' + faNum(sc.earned_weight) + ' از ' + faNum(sc.total_weight) + ' امتیاز وزنی · کف محور: ' + faNum(sc.min_axis_pct) + '٪</span></div>' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">انطباق ایمنی بیمار (' + faNum(ps.total || 0) + ' سنجه)</span><span class="gen6-kpi-val" style="color:' + (ps.weighted_pct >= 80 ? '#059669' : '#d97706') + '">' + faNum(ps.weighted_pct) + '٪</span><span class="gen6-kpi-hint">' + faNum(ps.critical_count || 0) + ' سنجه ایمنی در وضعیت عدم‌انطباق</span></div>' +
          '<div class="gen6-kpi"><span class="gen6-kpi-lbl">پرونده شواهد و اقدامات اصلاحی</span><span class="gen6-kpi-val" style="color:#0d9488">' + faNum(sumC.evidence_files || 0) + ' <small style="font-size:13px;font-weight:700">شاهد</small></span><span class="gen6-kpi-hint">' + faNum(sumC.open_corrective_actions || 0) + ' اقدام اصلاحی فعال در حال پیگیری</span></div>' +
        '</div>' +
        '<div class="gen6-exec-body">' +
          '<div class="gen6-panel"><h4 class="gen6-panel-h"><span>🎯 ' + (blocking.length ? ('محورهای مانع ارتقاء به درجه «' + escHtml(nr.title_fa) + '»') : 'محورهای با اولویت بهبود') + '</span><small style="color:var(--td);font-weight:600">کلیک برای باز کردن محور</small></h4>' + axesHtml + '</div>' +
          '<div class="gen6-panel"><h4 class="gen6-panel-h"><span>📊 عملکرد به تفکیک سطوح سه‌گانه نسل ششم</span></h4>' + levelsHtml + '</div>' +
        '</div>' +
      '</div>';
  }

  window.switchGen6HospitalScope = async function (scope) {
    try {
      var res = await API.setHospitalScope(scope);
      if (res && res.report) {
        _lastReport = Object.assign({}, _lastReport || {}, res.report);
        var box = document.getElementById('gen6ExecPanel');
        if (box) renderGen6Panel(box, _lastReport);
        if (typeof loadStatuses === 'function') { try { await loadStatuses(); } catch (e) {} }
        if (typeof toast === 'function') toast(scope === 'general' ? 'بیمارستان عمومی فعال شد (۱۷ سنجه روان‌پزشکی غیرقابل ارزیابی)' : 'بیمارستان روان‌پزشکی فعال شد (هر ۳۹۵ سنجه فعال)');
      }
    } catch (e) { if (typeof toast === 'function') toast(e.message || 'تغییر نوع بیمارستان نیاز به مجوز مدیریت دارد', true); }
  };

  window.printGen6BoardReport = function () {
    var d = _lastReport;
    if (!d) return;
    var w = window.open('', '_blank');
    if (!w) { if (typeof toast === 'function') toast('لطفاً اجازه باز شدن پنجره چاپ را بدهید', true); return; }
    var hName = (d.hospital && d.hospital.name) || (S.user && S.user.hospital_name) || 'بیمارستان نمونه';
    var axesRows = (d.axes || []).map(function (a) {
      return '<tr><td>' + escHtml(a.code) + '</td><td>' + escHtml(a.title) + '</td><td>' + faNum(a.full_compliant) + ' / ' + faNum(a.total) + '</td><td>' + faNum(a.safety_gaps) + '</td><td><b>' + faNum(a.weighted_pct) + '٪</b></td></tr>';
    }).join('');
    var critRows = ((d.patient_safety && d.patient_safety.critical_list) || []).slice(0, 10).map(function (c) {
      return '<tr><td>' + escHtml(c.code) + '</td><td>' + escHtml(c.axis_title) + '</td><td>' + escHtml(c.statement) + '</td><td>وزن ' + faNum(c.weight) + '</td></tr>';
    }).join('');

    w.document.write('<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="UTF-8"><title>گزارش آمادگی اعتباربخشی نسل ششم — ' + escHtml(hName) + '</title>' +
      '<style>body{font-family:Vazirmatn,Tahoma,sans-serif;color:#0f172a;padding:24px;line-height:1.7;background:#fff}h1{font-size:19px;margin:0 0 6px;color:#0f3b66}.sub{color:#475569;font-size:12.5px;margin-bottom:18px;border-bottom:2px solid #0f3b66;padding-bottom:10px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}.box{border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;background:#f8fafc}.box small{display:block;color:#64748b;font-size:11px}.box b{font-size:18px;color:#0f3b66}h2{font-size:14.5px;color:#0f3b66;margin:18px 0 8px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:right}th{background:#f1f5f9}.signs{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:34px;text-align:center;font-size:12.5px}.signs div{border-top:1px solid #94a3b8;padding-top:8px}</style></head><body>' +
      '<h1>گزارش اجرایی آمادگی ممیزی اعتباربخشی ملی — ویرایش ششم</h1>' +
      '<div class="sub">مرکز درمانی: <b>' + escHtml(hName) + '</b> · سال ارزشیابی: <b>' + faNum(d.year || 1405) + '</b> · نوع مرکز: <b>' + (d.hospital_scope === 'psychiatric' ? 'روان‌پزشکی (۳۹۵ سنجه)' : 'عمومی (۳۷۸ سنجه)') + '</b></div>' +
      '<div class="grid"><div class="box"><small>درجه پیش‌بینی‌شده</small><b>' + escHtml((d.predicted_rank && d.predicted_rank.title_fa) || '—') + '</b></div><div class="box"><small>امتیاز وزنی کل</small><b>' + faNum(d.scoring.weighted_pct) + '٪</b></div><div class="box"><small>ایمنی بیمار</small><b>' + faNum(d.patient_safety.weighted_pct) + '٪</b></div><div class="box"><small>کمترین نمره محور</small><b>' + faNum(d.scoring.min_axis_pct) + '٪</b></div></div>' +
      '<h2>وضعیت ۱۸ محور اعتباربخشی نسل ششم (نمره وزنی)</h2><table><thead><tr><th>کد</th><th>عنوان محور</th><th>انطباق کامل / کل</th><th>شکاف ایمنی</th><th>نمره وزنی</th></tr></thead><tbody>' + axesRows + '</tbody></table>' +
      (critRows ? '<h2>سنجه‌های بحرانی ایمنی بیمار (اولویت اقدام فوری)</h2><table><thead><tr><th>کد</th><th>محور</th><th>شرح سنجه</th><th>ضریب</th></tr></thead><tbody>' + critRows + '</tbody></table>' : '') +
      '<div class="signs"><div>مهر و امضای مدیر بهبود کیفیت و اعتباربخشی</div><div>مهر و امضای ریاست محترم بیمارستان</div></div>' +
      '<script>window.onload=function(){window.print();};<\/script></body></html>');
    w.document.close();
  };
})();