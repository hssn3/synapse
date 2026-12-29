# مستند فنی تایپ صوتی آفلاین فارسی (TinyASR WebAssembly) در سیناپس

این سند قرارداد رسمی، نگاشت فایل‌ها، اندازه‌ها و هش‌های مرجع موتور آفلاین تبدیل گفتار به متن فارسی (TinyASR) را در سامانه سیناپس ثبت می‌کند. تمام پردازش صدا ۱۰۰٪ روی دستگاه کاربر داخل WebAssembly انجام می‌شود و هیچ فایل یا جریان صوتی به سرور ارسال نمی‌شود.

---

## ۱. منبع رسمی و قرارداد اثبات‌شده از سورس

منبع رسمی: مخزن [`dkaraush/tinyasr`](https://github.com/dkaraush/tinyasr) (شاخه `main`، نسخه API شماره `10`).

### الف) بارگذاری WebAssembly و Importها
- **فایل مرجع:** `web/wasm/src/lib.rs` (خطوط ۲۳–۳۶) و `web/index.html` (خطوط ۱۰۵–۱۰۷).
- برای محیط‌های بدون `Cross-Origin-Embedder-Policy` (مانند سیناپس با `crossOriginEmbedderPolicy: false`) از باینری تک‌رشته‌ای `web/tinyasr.wasm` استفاده می‌شود.
- تنها import مورد نیاز ماژول، تابع `env.now` با خروجی `f64` (زمان یکنواخت بر حسب ثانیه: `performance.now() / 1000`) است.
- حافظه خطی از طریق export با نام `memory` در دسترس است و پس از هر رشد حافظه باید نمای `Uint8Array(memory.buffer)` مجدداً ساخته شود (`web/index.html` خط ۶۷).

### ب) Exportهای کلیدی WASM
- **تخصیص حافظه (`web/wasm/src/lib.rs` خطوط ۸–۲۱):**
  - `tinyasr_alloc(n: usize) -> *mut u8` (هم‌ترازی ۱۶ بایتی، مناسب برای `Float32Array`)
  - `tinyasr_dealloc(p: *mut u8, n: usize)`
- **بارگذاری و مدیریت مدل (`include/tinyasr.h` خطوط ۴۰–۵۸):**
  - `tinyasr_version() -> u32` (مقدار `10`)
  - `tinyasr_load(asr_ptr, asr_len, vad_ptr, vad_len, err_ptr, err_len) -> *tinyasr_models`
  - `tinyasr_lang_count(m) -> u32`, `tinyasr_lang(m, i) -> *const c_char`
  - `tinyasr_free(m)`
- **تبدیل فایل/بافر صوتی ضبط‌شده (`include/tinyasr.h` خطوط ۱۷۳–۱۹۰ و `web/index.html` خطوط ۱۶۱–۱۷۸):**
  - `tinyasr_file_new(m, lang_cstr, beam, err_ptr, err_len) -> *tinyasr_file` (کد زبان دقیقاً یک رشته مانند `"fa"`؛ `beam = 1` برای حالت سریع greedy یا `0` برای پیش‌فرض `4`)
  - `tinyasr_file_push(f, pcm_ptr, n_samples)` (در قطعه‌های `80000` نمونه معادل ۵ ثانیه در ۱۶ کیلوهرتز)
  - `tinyasr_file_next(f) -> *const c_char` (آرایه JSON با کدگذاری UTF-8 از اشیای `{ "text", "start", "end", "join"? }` یا `NULL`)
  - `tinyasr_file_finish(f)` و سپس تخلیه کامل `tinyasr_file_next(f)` تا رسیدن به `NULL`
  - `tinyasr_file_free(f)`

### پ) نحوه تحویل مدل `fa.tzf.gz` و `silero_vad.onnx.gz`
- **فایل مرجع:** `include/tinyasr.h` (خطوط ۴۰–۴۴) و `web/index.html` (خطوط ۱۹۹–۲۰۳، ۲۶۲–۲۶۵، ۳۴۳، ۳۶۳).
- تابع `tinyasr_load` بایت‌های **بازشده (uncompressed)** مدل `.tzf` و مدل تشخیص فعالیت گفتار `silero_vad.onnx` (نسخه v5 یا v6) را در حافظه می‌پذیرد.
- فایل‌های رسمی در مخزن به‌صورت gzip ذخیره شده‌اند (`fa.tzf.gz` و `silero_vad.onnx.gz`). در مرورگر، بایت‌های فشرده دانلود شده و با بررسی امضای gzip (`0x1f 0x8b`) از طریق `DecompressionStream("gzip")` باز می‌شوند؛ بنابراین **نگهداری `fa.tzf.gz` به‌صورت فشرده با نام `model.bin`** هم پهنای باند دانلود را کمینه نگه می‌دارد و هم تطابق بایت‌به‌بایت و هش با فایل رسمی را حفظ می‌کند.

### ت) فرمت ورودی صوتی
- **فایل مرجع:** `include/tinyasr.h` (خط ۱۳ و خط ۱۷۳) و `web/index.html` (خطوط ۴۷۴–۴۸۴).
- تک‌کاناله (Mono)، `Float32Array` در بازه `[-1, 1]`، با نرخ نمونه‌برداری دقیقاً **`16000 Hz`**.
- اگر مرورگر/دستگاه نرخ دیگری (مثلاً `48000` یا `44100 Hz`) تحویل دهد، آداپتور `tinyasr.js` پیش از ارسال به WASM نمونه‌ها را با پیش‌فیلتر ۳-نقطه‌ای (در نسبت ≥ ۲) و درون‌یابی خطی مطابق `web/index.html` به ۱۶ کیلوهرتز بازنمونه‌برداری می‌کند.

---

## ۲. نگاشت دارایی‌ها، اندازه‌ها و هش‌های مرجع

مسیر هم‌مبدأ روی سرور: `public/models/tinyasr-fa/` (قابل دسترس در `/synapse/models/tinyasr-fa/`).

| فایل در مخزن رسمی (`dkaraush/tinyasr`) | مسیر محلی در سیناپس | اندازه رسمی (بایت) | نوع هش ثبت‌شده | مقدار هش رسمی | وضعیت در Git |
| :--- | :--- | ---: | :--- | :--- | :--- |
| `web/tinyasr.wasm` | `public/models/tinyasr-fa/tinyasr.wasm` | `885,977` | Git blob SHA-1 | `6c9551ff018670cd817e98622a7c37583d1b3834` | در `.gitignore` |
| `models/silero_vad.onnx.gz` | `public/models/tinyasr-fa/silero_vad.onnx.gz` | `1,936,861` | Git blob SHA-1 | `a7c248644718ed29544de783889463a292995045` | در `.gitignore` |
| `models/fa.tzf.gz` | `public/models/tinyasr-fa/model.bin` | `35,815,700` | Git blob SHA-1 | `548616f1c77cf1bc24e23b851b1d4f83310f2871` | در `.gitignore` |
| *(آداپتور اختصاصی سیناپس)* | `public/models/tinyasr-fa/tinyasr.js` | — | — | — | **کامیت‌شده در Git** |

> **تأیید نوع هش:** هش `548616f1c77cf1bc24e23b851b1d4f83310f2871` دقیقاً **Git blob SHA-1** فایل `models/fa.tzf.gz` در GitHub API (`GET /repos/dkaraush/tinyasr/contents/models`، فیلد `sha`) است که با دستور `git hash-object public/models/tinyasr-fa/model.bin` (یا `sha1("blob <size>\0" + bytes)`) تأیید می‌شود.

---

## ۳. قرارداد آداپتور و لانچر

- لانچر `public/js/tinyasr-enhancer.js` هنگام بارگذاری صفحه هیچ درخواستی به `/synapse/models/tinyasr-fa/` نمی‌زند (بارگذاری کاملاً تنبل پس از کلیک کاربر روی دکمه «تایپ صوتی»).
- پس از کلیک، لانچر وجود `tinyasr.js` و `model.bin` را با درخواست `HEAD` بررسی کرده، سپس `tinyasr.js` را بارگذاری و `window.TinyASR.create({ modelUrl, assetBase, language: 'fa' })` (یا `window.createTinyASR`) را فراخوانی می‌کند.
- آداپتور `public/models/tinyasr-fa/tinyasr.js` اجرای WASM را داخل Blob Web Worker (مجاز در CSP با `worker-src 'self' blob:` و `script-src ... 'wasm-unsafe-eval'`) انجام می‌دهد تا رابط کاربری قفل نشود و در صورت عدم پشتیبانی از Worker به اجرای مستقیم fallback می‌کند.
- اگر `model.bin` هنوز روی هاست قرار نگرفته باشد، لانچر بدون خطای کنسول پیام فارسی راهنما نمایش می‌دهد و تایپ دستی کاربر دست‌نخورده باقی می‌ماند.

---

## ۴. نصب فایل مدل فارسی روی هاست (در صورت نبودن `model.bin`)

### روش توصیه‌شده (اسکریپت داخلی Node با تأیید خودکار اندازه و هش)

برای دانلود مستقیم `model.bin` (۳۵٬۸۱۵٬۷۰۰ بایت) روی هاست و تأیید خودکار اندازه و Git blob SHA-1 هر سه فایل (`model.bin`، `tinyasr.wasm` و `silero_vad.onnx.gz`):

```bash
npm run fetch:tinyasr-model
```

این اسکریپت (`scripts/fetch-tinyasr-model.js`) با ماژول داخلی `https` نود دانلود را انجام می‌دهد، فایل ناقص یا ناهمخوان را نگه نمی‌دارد و نتیجه اندازه و هش هر سه دارایی را چاپ می‌کند.

### روش جایگزین با `curl` (در محیط‌های دارای دسترسی پوسته)

به‌دلیل محدودیت حجم ۲۵ مگابایتی ابزار دانلود برخی کانکتورها، در صورت دسترسی مستقیم به شل:

```bash
curl -fsSL "https://raw.githubusercontent.com/dkaraush/tinyasr/main/models/fa.tzf.gz" \
  -o /home/hsssn/synapse/public/models/tinyasr-fa/model.bin
stat -c '%s' /home/hsssn/synapse/public/models/tinyasr-fa/model.bin
# خروجی مورد انتظار: 35815700
git hash-object /home/hsssn/synapse/public/models/tinyasr-fa/model.bin
# خروجی مورد انتظار: 548616f1c77cf1bc24e23b851b1d4f83310f2871
```
