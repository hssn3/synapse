'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('تست رگرسیون: عدم هم‌پوشانی دکمه شناور تنظیمات سریع (#adminGearBtn) با سایدبار در دسکتاپ', () => {
  it('تست ۱: در نمای دسکتاپ (>=1025px) دکمه و پنل تنظیمات سریع بیرون محدوده سایدبار راست و بدون تداخل با داک چپ قرار می‌گیرند', () => {
    const css = read('public/css/clinical-light.css');
    const layoutCss = read('public/css/layout-modern.css');

    const sideWMatch = layoutCss.match(/#side\s*\{[^}]*width:\s*(\d+)px/s);
    assert.ok(sideWMatch, 'عرض سایدبار #side باید در layout-modern.css مشخص باشد');
    const sideWidth = Number(sideWMatch[1]); // 260px

    const desktopIdx = css.lastIndexOf('@media (min-width: 1025px)');
    assert.ok(desktopIdx !== -1, 'بلوک @media (min-width: 1025px) برای .admin-gear باید در clinical-light.css وجود داشته باشد');
    const desktopBlock = css.slice(desktopIdx);

    const gearMatch = desktopBlock.match(/#adminGearBtn\s*\{([^}]*)\}/s);
    assert.ok(gearMatch, 'قواعد دسکتاپ #adminGearBtn باید تعریف شده باشند');
    const gearRules = gearMatch[1];

    const rightMatch = gearRules.match(/right:\s*calc\(var\(--side-w,\s*(\d+)px\)\s*\+\s*(\d+)px\)\s*!important;/);
    assert.ok(rightMatch, 'دکمه #adminGearBtn در دسکتاپ باید بر اساس --side-w + فاصله امن از لبه سایدبار چیده شود');
    const fallbackSideW = Number(rightMatch[1]);
    const gapFromSide = Number(rightMatch[2]);
    assert.ok(fallbackSideW >= sideWidth, 'مقدار پیش‌فرض --side-w نباید کمتر از عرض واقعی سایدبار باشد');
    assert.ok(gapFromSide >= 12, 'فاصله افقی دکمه از لبه چپ سایدبار باید حداقل ۱۲px باشد');

    // محاسبه عدم هم‌پوشانی در عرض‌های 1920px، 1440px و 1025px:
    // در RTL، سایدبار از x = W - sideWidth تا W است.
    // دکمه با عرض 44px از x = W - (sideWidth + gap + 44) تا W - (sideWidth + gap) قرار می‌گیرد.
    for (const vw of [1025, 1440, 1920]) {
      const sideLeftEdge = vw - sideWidth;
      const gearRightEdge = vw - (sideWidth + gapFromSide);
      const gearLeftEdge = gearRightEdge - 44;
      assert.ok(gearRightEdge <= sideLeftEdge - 12, `در عرض ${vw}px دکمه نباید روی سایدبار بیفتد`);
      assert.ok(gearLeftEdge > 300, `در عرض ${vw}px دکمه نباید با داک شناور و دکمه تم در پایین-چپ تداخل کند`);
    }

    assert.match(gearRules, /left:\s*auto\s*!important;/);
    assert.match(gearRules, /bottom:\s*calc\(18px\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\)\s*!important;/);

    // پنل تنظیمات سریع هم بیرون از سایدبار و بالای دکمه باز شود
    const panelMatch = desktopBlock.match(/#adminGearPanel\s*\{([^}]*)\}/s);
    assert.ok(panelMatch, 'قواعد دسکتاپ #adminGearPanel باید تعریف شده باشند');
    assert.match(panelMatch[1], /right:\s*calc\(var\(--side-w,\s*260px\)\s*\+\s*18px\)\s*!important;/);
    assert.match(panelMatch[1], /bottom:\s*calc\(70px\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\)\s*!important;/);

    // حالت جمع‌شده سایدبار (#side.collapsed با عرض ۷۶px)
    assert.match(
      desktopBlock,
      /#app:has\(#side\.collapsed\)\s*~\s*#adminGearBtn\s*\{[^}]*right:\s*calc\(76px\s*\+\s*18px\)\s*!important;/s
    );
  });

  it('تست ۲: قوانین موبایل ۳۹۰px و همگام‌سازی --side-w هنگام جمع/باز کردن سایدبار سالم هستند', () => {
    const css = read('public/css/clinical-light.css');
    const mobBlockIdx = css.indexOf('@media (max-width: 767.98px)');
    assert.ok(mobBlockIdx !== -1);
    const mobSection = css.slice(mobBlockIdx, css.indexOf('/* کنتراست استاندارد WCAG AA', mobBlockIdx));

    assert.match(
      mobSection,
      /body\.app-shell\s+\.admin-gear,\s*body\.app-shell\s+#adminGearBtn\s*\{[^}]*right:\s*12px\s*!important;[^}]*bottom:\s*calc\(74px\s*\+\s*env\(safe-area-inset-bottom,\s*0px\)\)\s*!important;/s,
      'موقعیت موبایل ۳۹۰ برای .admin-gear نباید تغییر کرده باشد'
    );

    const routerSrc = read('public/js/core/08-router-routes.js');
    assert.match(routerSrc, /document\.documentElement\.style\.setProperty\('--side-w',\s*isCollapsed\s*\?\s*'76px'\s*:\s*'260px'\)/);
    assert.match(routerSrc, /canonicalRoleCode\(S\.user\.role_code\)==='admin'/);
  });

  it('تست ۳: باندل تولیدی CSS شامل اصلاح دسکتاپ #adminGearBtn است', () => {
    const bundleCssPath = path.join(ROOT, 'public/dist/app.bundle.css');
    assert.ok(fs.existsSync(bundleCssPath), 'فایل public/dist/app.bundle.css باید موجود باشد');
    const bundleCss = fs.readFileSync(bundleCssPath, 'utf8');
    assert.match(
      bundleCss,
      /@media\s*\(min-width:\s*1025px\)\s*\{[^}]*#adminGearBtn\s*\{[^}]*right:\s*calc\(var\(--side-w,\s*260px\)\s*\+\s*18px\)\s*!important;/s,
      'باندل CSS باید شامل قاعده دسکتاپ #adminGearBtn بیرون از سایدبار باشد'
    );
  });
});
