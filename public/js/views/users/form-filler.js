/**
 * Generic Form Filler UI using EnterpriseFormEngine
 */

/**
 * کاتالوگ «فرم‌های من»: وقتی شناسه فرم در آدرس نیست، به‌جای پیام خطا فهرست فرم‌های مجاز همین سمت نشان داده می‌شود.
 * سرور فهرست را بر اساس دسترسی همین کاربر فیلتر می‌کند؛ جست‌وجو فقط
 * روی همان فهرست مجاز و سمت کاربر است.
 */
async function renderFormCatalog() {
  $('content').innerHTML = '<div class="panel g"><div class="empty">در حال بارگذاری فهرست فرم‌ها...</div></div>';
  try {
    const forms = await API.get('/forms');
    const list = Array.isArray(forms) ? forms : [];
    const card = (f) => `
      <div class="panel g" data-form-card="${esc(f.slug)}" style="margin:0">
        <div class="pbody">
          <h4 style="margin:0 0 6px">${esc(f.title || f.slug)}</h4>
          <div class="sub">${esc(f.description || '')}</div>
          <div class="sub" style="margin-top:6px">نسخه ${fa(f.current_version || f.version_no || 1)}${f.can_fill ? ' · قابل پرکردن' : ' · فقط مشاهده'}${f.can_approve ? ' · تأییدکننده' : ''}</div>
          <button class="btn btn-g btn-sm" data-open-form="${esc(f.slug)}" style="margin-top:10px">${f.can_fill ? 'پرکردن فرم' : 'مشاهده فرم'}</button>
        </div>
      </div>`;
    $('content').innerHTML = `
      <div class="panel g">
        <div class="phd"><div style="flex:1"><h3>فرم‌های من</h3>
        <div class="sub">فقط فرم‌هایی که سمت شما اجازه دیدن یا پرکردنشان را دارد.</div></div></div>
        <div class="pbody">
          <input id="formCatalogSearch" type="search" placeholder="جست‌وجو در عنوان یا توضیح فرم..." aria-label="جست‌وجو در فرم‌ها" style="width:100%;box-sizing:border-box;margin-bottom:12px">
          <div id="formCatalogGrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(280px,100%),1fr));gap:12px">
            ${list.length ? list.map(card).join('') : '<div class="empty">برای سمت شما فرمی تعریف نشده است.</div>'}
          </div>
          <div id="formCatalogEmpty" class="empty" style="display:none">فرمی با این جست‌وجو پیدا نشد.</div>
        </div>
      </div>`;
    const grid = document.getElementById('formCatalogGrid');
    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-form]');
      if (btn) renderFormFiller(btn.getAttribute('data-open-form'));
    });
    const search = document.getElementById('formCatalogSearch');
    search.addEventListener('input', () => {
      const q = search.value.trim();
      let visible = 0;
      list.forEach((f) => {
        const el = grid.querySelector(`[data-form-card="${CSS.escape(f.slug)}"]`);
        if (!el) return;
        const hit = !q || `${f.title || ''} ${f.description || ''} ${f.category || ''}`.includes(q);
        el.style.display = hit ? '' : 'none';
        if (hit) visible++;
      });
      document.getElementById('formCatalogEmpty').style.display = (list.length && !visible) ? '' : 'none';
    });
  } catch (err) {
    $('content').innerHTML = '<div class="panel g"><div class="empty">خطا در بارگذاری فهرست فرم‌ها: ' + esc(err.message) + '</div></div>';
  }
}

async function renderFormFiller(paramSlug) {
  $('content').innerHTML = '<div class="panel g"><div class="empty">در حال بارگذاری فرم...</div></div>';
  
  // Extract slug from argument, router params, subpath, or hash
  const r = typeof parseHashRoute === 'function' ? parseHashRoute() : null;
  const hash = window.location.hash || '';
  const match = hash.match(/slug=([^&]+)/);
  const slug = paramSlug || (r && r.params && r.params.slug) || (r && r.subPath) || (match ? match[1] : null) || window.currentFormSlug;

  if (!slug) {
    return renderFormCatalog();
  }

  try {
    const formDef = await API.get(`/forms/${slug}`);
    
    $('content').innerHTML = `
      <div class="panel g">
        <div class="phd noprint">
          <div style="flex:1">
            <h3>${esc(formDef.title)}</h3>
            <div class="sub">${esc(formDef.description || '')} · نسخه ${fa(formDef.version_no || 1)} · ${typeof revisionBadge === 'function' ? revisionBadge(formDef.revision_no || 0) : 'نسخه اولیه'}</div>
          </div>
          <button class="btn btn-o btn-sm" onclick="renderFormCatalog()">فهرست فرم‌ها</button>
          <button class="btn btn-o btn-sm" onclick="window.print()">${ic('print')} چاپ فرم</button>
        </div>
        <div class="pbody">
          <div class="print-only-letterhead" style="display:none;margin-bottom:14px">
            ${typeof docLetterhead === 'function' ? docLetterhead(`${esc(formDef.title)} — نسخه ${fa(formDef.version_no || 1)}`) : ''}
          </div>
          <div id="formEngineContainer">
            <!-- Form Engine Will Mount Here -->
          </div>
        </div>
        <div class="pbody noprint">
          <button id="formEngineSubmit" class="btn btn-g">ذخیره و ثبت</button>
        </div>
      </div>
    `;

    // گارد ارسال تکراری: توکن یکتای کلاینت برای هر بار پرکردن فرم ساخته می‌شود،
    // در تلاش دوباره (مثلاً بعد از قطع شبکه) همان توکن می‌ماند تا سرور رکورد تکراری
    // نسازد، و فقط بعد از ذخیره موفق توکن تازه ساخته می‌شود.
    const newClientToken = () => (window.crypto && typeof crypto.randomUUID === 'function')
      ? crypto.randomUUID()
      : 'ct-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 14);
    let clientToken = newClientToken();
    let submitting = false;

    // Instance engine
    window.currentFormEngine = new EnterpriseFormEngine({
      container: 'formEngineContainer',
      schema: (formDef.version && formDef.version.schema) || formDef.current_schema || formDef.schema,
      uiSchema: (formDef.version && formDef.version.ui_schema) || formDef.current_ui_schema || {},
      showActions: false,
      onSubmit: async (data) => {
        if (submitting) return;
        submitting = true;
        const btn = document.getElementById('formEngineSubmit');
        if (btn) btn.disabled = true;
        try {
          // قرارداد بدنه: اسکیما روی خودِ داده اعتبارسنجی می‌شود (نه روی {data:{...}}).
          // client_token بخشی از لفاف درخواست است و سرور آن را پیش از اعتبارسنجی جدا می‌کند.
          const res = await API.post(`/forms/${formDef.id}/submit`, { ...data, client_token: clientToken });
          toast(res && res.duplicate ? 'این فرم قبلاً ثبت شده بود؛ رکورد تکراری ساخته نشد.' : 'اطلاعات با موفقیت ذخیره شد.');
          clientToken = newClientToken();
        } catch (e) {
          // توکن عمداً عوض نمی‌شود تا تلاش دوباره همان ثبت قبلی شناخته شود.
          toast('خطا در ذخیره اطلاعات: ' + e.message, true);
        } finally {
          submitting = false;
          if (btn) btn.disabled = false;
        }
      }
    });

    window.currentFormEngine.render();

    // Wire up save button
    document.getElementById('formEngineSubmit').onclick = () => {
      window.currentFormEngine.handleSubmit();
    };

  } catch (err) {
    $('content').innerHTML = '<div class="panel g"><div class="empty">خطا در بارگذاری فرم: ' + esc(err.message) + '</div></div>';
  }
}
