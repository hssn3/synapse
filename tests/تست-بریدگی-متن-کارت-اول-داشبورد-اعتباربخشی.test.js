'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('تست رگرسیون: جلوگیری از بریدگی متن توضیحی کارت اول داشبورد اعتباربخشی (#acc) در دسکتاپ ۱۹۲۰×۹۵۹ و موبایل ۳۹۰', () => {
  it('تست ۱: قواعد CSS در clinical-light.css ارتفاع خودکار و overflow:visible بدون line-clamp را برای #beginnerStartCard / .acd-start-card و کارت‌های واقعی #acc تضمین می‌کنند', () => {
    const css = read('public/css/clinical-light.css');
    const marker = '#beginnerStartCard .acd-start-card';
    const idx = css.indexOf(marker);
    assert.ok(idx !== -1, 'بلوک اختصاصی #beginnerStartCard .acd-start-card باید در clinical-light.css وجود داشته باشد');
    const block = css.slice(idx);

    assert.match(block, /#beginnerStartCard\s+\.acd-start-card,\s*\.acd-start-card\s*\{[^}]*height:\s*auto;[^}]*max-height:\s*none;[^}]*overflow:\s*visible;/s);
    assert.match(block, /\.acd-start-card\s+\.acd-start-steps\s*\{[^}]*grid-auto-rows:\s*auto;/s);
    assert.match(block, /\.acd-start-card\s+\.acd-start-step\s*\{[^}]*height:\s*auto;[^}]*max-height:\s*none;[^}]*overflow:\s*visible;/s);
    assert.match(block, /\.acd-start-card\s+\.acd-start-step\s+span[^\{]*\{[^}]*height:\s*auto;[^}]*max-height:\s*none;[^}]*overflow:\s*visible;[^}]*-webkit-line-clamp:\s*unset;[^}]*line-clamp:\s*unset;[^}]*white-space:\s*normal;[^}]*overflow-wrap:\s*break-word;/s);
    assert.match(block, /\.acc-hub-container\s+\.gen6-kpi[^\{]*\.acc-hub-container\s+\.secard[^\{]*\.acc-hub-container\s+\.hub-axes-wrap[^\{]*\{[^}]*height:\s*auto;[^}]*max-height:\s*none;[^}]*overflow:\s*visible;[^}]*-webkit-line-clamp:\s*unset;[^}]*line-clamp:\s*unset;/s);
    assert.match(block, /@media\s*\(max-width:\s*640px\)\s*\{[^}]*#beginnerStartCard\s+\.acd-start-card[^}]*overflow:\s*visible\s*!important;/s);
  });

  it('تست ۲: رندر mountBeginnerStartCard متن کامل هر سه گام کارت اول #acc را بدون بریدگی یا inline overflow:hidden تولید می‌کند', async () => {
    const js = read('public/js/views/accreditation/academy-guide.js');
    const box = { id: 'beginnerStartCard', innerHTML: '', style: {} };
    const ctx = vm.createContext({
      console,
      window: {},
      document: {
        getElementById: (id) => (id === 'beginnerStartCard' ? box : null),
        createElement: () => ({ id: '', className: '', innerHTML: '', addEventListener() {} }),
        body: { appendChild() {} },
      },
      S: { user: { id: 'u-test', role_code: 'quality_manager' } },
      API: {
        academyProgress: async () => ({
          progress: { basics_completed: [], quiz_best_score: 0, quick_start_dismissed: false },
        }),
      },
      fa: (n) => String(n),
      esc: (s) => String(s == null ? '' : s),
      toast: () => {},
    });
    ctx.window = ctx;

    vm.runInContext(js, ctx);
    assert.ok(ctx.SynapseAcademy && typeof ctx.SynapseAcademy.mountBeginnerStartCard === 'function');
    await ctx.SynapseAcademy.mountBeginnerStartCard();

    assert.match(box.innerHTML, /class="acd-start-card"/);
    assert.match(box.innerHTML, /بفهمید محور، سنجه، نمره‌دهی نسل ۶ و کار ارزیاب چیست — به زبان ساده/);
    assert.match(box.innerHTML, /دقیقاً چه کارهایی بر عهده شماست، چه مدارکی لازم است و از کجا شروع کنید/);
    assert.match(box.innerHTML, /معنی CAPA، SOP، NA، FMEA \(تحلیل حالات خرابی و اثرات آن\) و تمرین ۱۰ سوال پرتکرار روز ممیزی/);
    assert.doesNotMatch(box.innerHTML, /overflow\s*:\s*hidden|line-clamp|max-height/i);
  });

  it('تست ۳: باندل نهایی public/dist/app.bundle.css شامل اصلاح عدم بریدگی کارت اول #acc و کارت‌های واقعی داشبورد است', () => {
    const bundlePath = path.join(ROOT, 'public/dist/app.bundle.css');
    assert.ok(fs.existsSync(bundlePath), 'فایل public/dist/app.bundle.css باید موجود باشد');
    const bundle = fs.readFileSync(bundlePath, 'utf8');
    assert.match(bundle, /#beginnerStartCard\s+\.acd-start-card/);
    assert.match(bundle, /\.acd-start-card\s+\.acd-start-step\s+span/);
    assert.match(bundle, /\.acc-hub-container\s+\.gen6-kpi/);
    assert.match(bundle, /\.acc-hub-container\s+\.secard/);
    assert.match(bundle, /\.acc-hub-container\s+\.hub-axes-wrap/);
  });
});
