/**
 * آکادمی مبتدی تا روز ممیزی — فاز ۱۰ (ویرایش ششم)
 * ---------------------------------------------------------------------------
 * شامل ۴ ابزار یکپارچه برای کاربرانی که هیچ آشنایی قبلی با اعتباربخشی ندارند:
 *   ۱) الفبای اعتباربخشی نسل ششم در ۵ دقیقه (۶ درس کوتاه با ذخیره پیشرفت در سرور)
 *   ۲) واژه‌نامه تعاملی قابل جستجو (۳۶ اصطلاح و مخفف کلیدی با مثال واقعی)
 *   ۳) شبیه‌ساز مصاحبه با ارزیاب وزارت بهداشت (۱۰ سناریوی واقعی با بازخورد فوری)
 *   ۴) کارت «از اینجا شروع کن» روی میزکار و هاب اعتباربخشی (قابل بستن و همگام با سرور)
 */
(function (global) {
  'use strict';

  function faNum(n) {
    if (typeof fa === 'function') return fa(n);
    return String(n == null ? '' : n).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);
  }
  function escH(s) {
    if (typeof esc === 'function') return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function notify(msg, isErr) {
    if (typeof toast === 'function') toast(msg, !!isErr);
  }

  /* ==================== ۱. محتوای دوره ۵ دقیقه‌ای الفبای اعتباربخشی ==================== */
  const ACADEMY_BASICS = [
    {
      id: 'b1_what',
      num: 1,
      mins: '۱ دقیقه',
      icon: '🏥',
      title: 'اعتباربخشی چیست و چرا به نفع ماست؟',
      summary: 'به زبان خیلی ساده: اعتباربخشی یعنی «کار درست را همیشه یک‌جور، ایمن و مستند انجام دهیم» تا هم بیمار آسیب نبیند و هم پرسنل در برابر خطا و شکایت محافظت شوند.',
      bullets: [
        'وزارت بهداشت هر دوره با یک کتاب رسمی می‌آید و می‌بیند آیا بیمارستان واقعاً کارهای ایمنی و درمانی را طبق استاندارد انجام می‌دهد یا نه.',
        'نتیجه این ارزیابی، «درجه بیمارستان» (عالی، برتر، سطح ۱ تا ۴) است که مستقیماً روی اعتبار مرکز، تعرفه خدمات و رضایت بیماران اثر می‌گذارد.',
        'سامانه سیناپس همان کتاب کاغذی نیست؛ دستیار کار روزانه است تا بفهمید دقیقاً چه کاری، چه مدرکی و در چه زمانی از سمت شما انتظار می‌رود.',
      ],
      tip: 'اگر هیچ‌چیز از اعتباربخشی نمی‌دانید نگران نباشید: کافی است فقط سنجه‌های مربوط به سمت خودتان را بخوانید — نه کل کتاب را!',
      action: { label: 'خواندن راهنمای اختصاصی سمت من', fn: "go('guide')" },
    },
    {
      id: 'b2_structure',
      num: 2,
      mins: '۱ دقیقه',
      icon: '🗺️',
      title: 'نقشه کتاب نسل ششم (۳ فصل · ۱۸ محور · ۳۹۵ سنجه)',
      summary: 'کدهایی مثل «ب-۱-۱-۱» ترسناک نیستند! هر کد فقط آدرس دقیق یک تکلیف در کتاب است:',
      bullets: [
        'فصل کلان (حرف اول): «الف» = رهبری و مدیریت (۷ محور) · «ب» = مراقبت و درمان (۹ محور) · «ج» = حمایت از گیرنده خدمت (۲ محور).',
        'محور (عدد اول، مثل ب-۱): موضوع بزرگ کاری، مثلاً «مراقبت‌های عمومی بالینی» یا «پیشگیری و کنترل عفونت (ب-۵)».',
        'استاندارد (عدد دوم، مثل ب-۱-۱): انتظار اصلی آن حوزه · سنجه (عدد سوم، مثل ب-۱-۱-۱): تکلیف دقیق و قابل‌اندازه‌گیری که ارزیاب می‌پرسد.',
        'کل کتاب نسل ششم ۳۹۵ سنجه (۳۷۸ سنجه عمومی + ۱۷ سنجه بسته اختصاصی روان‌پزشکی) و ۱٬۷۴۰ گام اجرایی دارد. شما فقط محورهای سمت خودتان را می‌بینید.',
      ],
      tip: 'مثال واقعی: کد «ب-۵-۴-۲» یعنی فصل مراقبت (ب) ← محور کنترل عفونت (۵) ← استاندارد بهداشت دست (۴) ← سنجه دوم.',
      action: { label: 'مشاهده سنجه‌های سمت من', fn: "go('measures')" },
    },
    {
      id: 'b3_auditor',
      num: 3,
      mins: '۱ دقیقه',
      icon: '🔎',
      title: 'ارزیاب در روز ممیزی دقیقاً چه ۳ کاری می‌کند؟',
      summary: 'ارزیاب فقط کاغذبازی نگاه نمی‌کند! برای هر سنجه ممکن است یکی یا هر سه روش زیر را بررسی کند:',
      bullets: [
        '۱) بررسی مستندات: خط‌مشی یا روش اجرایی (SOP) امضاشده و به‌روز، صورت‌جلسه کمیته، چک‌لیست تکمیل‌شده و فایل مدرک بارگذاری‌شده در سامانه.',
        '۲) مشاهده میدانی در بخش: سر می‌زند به بخش تا در عمل ببیند — مثلاً ترالی احیا پلمب و چک شده؟ داروهای مشابه (LASA) برچسب دارند؟ محلول بهداشت دست کنار تخت هست؟',
        '۳) مصاحبه با پرسنل و بیمار: از پرستار، پزشک، خدمه یا بیمار سؤال کوتاه می‌پرسد تا مطمئن شود دستورالعمل فقط در پوشه نمانده و همه آن را بلدند.',
      ],
      tip: 'در سیناپس زیر هر سنجه مشخص شده ارزیاب با کدام روش‌ها (مستندات / مشاهده / مصاحبه) آن را می‌سنجد.',
      action: { label: 'تمرین در شبیه‌ساز مصاحبه ارزیاب', fn: "acdSwitchTab('quiz')" },
    },
    {
      id: 'b4_scoring',
      num: 4,
      mins: '۱ دقیقه',
      icon: '🏆',
      title: 'نمره و درجه نسل ششم چطور محاسبه می‌شود؟',
      summary: 'در ویرایش ششم، همه سنجه‌ها هم‌ارزش نیستند و فقط «میانگین کل» کافی نیست. ۵ شرط رسمی وجود دارد:',
      bullets: [
        'ضریب وزنی سنجه: هر سنجه وزن ۱، ۱.۵ یا ۲ دارد. ۱۲۱ سنجه «ایمنی بیمار (★)» وزن بالاتر و حدنصاب جداگانه دارند (ضعف در ایمنی با بقیه محورها جبران نمی‌شود).',
        'کف ۱۸ محور: برای درجه «عالی» کل امتیاز باید ۸۵٪+، ایمنی ۸۰٪+ و هیچ محوری زیر ۸۰٪ نباشد (برای «برتر»: کل ۷۵٪+، ایمنی و کف محورها ۷۰٪+).',
        'شرط ۵ مزیت منحصر‌به‌فرد: برای کسب درجات «عالی» و «برتر»، بیمارستان باید ۵ مزیت متمایز و مستند تأییدشده داشته باشد.',
        'سوابق نظارتی مؤثر: وجود اخطار یا سابقه نظارتی مؤثر فعال باعث تنزل درجه می‌شود و مانع کسب عالی/برتر است.',
      ],
      tip: 'با «شبیه‌ساز رتبه» در بالای میزکار می‌توانید ببینید اصلاح کدام سنجه‌ها سریع‌ترین اثر را روی ارتقای درجه بیمارستان دارد.',
      action: { label: 'باز کردن کارنامه اجرایی', fn: "go('dash')" },
    },
    {
      id: 'b5_workflow',
      num: 5,
      mins: '۱ دقیقه',
      icon: '⚙️',
      title: 'چرخه طلایی کار در سیناپس (در ۵ گام ساده)',
      summary: 'اگر مسئول یک سنجه هستید، هر بار دقیقاً همین ۵ گام را به ترتیب انجام دهید:',
      bullets: [
        'گام ۱ — خواندن به زبان ساده: اگر متن کتاب رسمی و سخت بود، اول در «آموزش سنجه‌ها» توضیح ساده و مثال بخش را بخوانید.',
        'گام ۲ — تیک‌زدن چک‌لیست گام‌ها: روی کارت سنجه، بخش «راهنمای اقدامات الزامی» را باز کنید و هر گامی را که انجام داده‌اید تیک بزنید.',
        'گام ۳ — آپلود فایل واقعی مدرک شاهد: روی «ثبت مدارک و شواهد» بزنید و عکس/PDF مدرک امضاشده را آپلود کنید (نوشتن آدرس زونکن کافی نیست!).',
        'گام ۴ — انتخاب وضعیت صادقانه: از بین ۵ وضعیت (بررسی‌نشده، عدم انطباق، انطباق نسبی، انطباق کامل، غیرقابل ارزیابی) وضعیت واقعی را ثبت کنید.',
        'گام ۵ — ثبت اقدام اصلاحی (CAPA): اگر سنجه ناقص یا غیرمنطبق بود، اقدام اصلاحی با مسئول و مهلت ثبت کنید تا تا روز ممیزی برطرف شود.',
      ],
      tip: 'سنجه‌ای که «انطباق کامل» خورده اما فایل شاهد ندارد، علامت هشدار «⚠ بدون شاهد» می‌گیرد.',
      action: { label: 'رفتن به سنجه‌ها و چک‌لیست گام‌ها', fn: "go('measures')" },
    },
    {
      id: 'b6_honesty',
      num: 6,
      mins: '۳۰ ثانیه',
      icon: '🛡️',
      title: 'قانون طلایی روز ممیزی: صداقت + غیرقابل اعمال (NA) درست',
      summary: 'دو اشتباه رایج تازه‌کارها را هرگز مرتکب نشوید:',
      bullets: [
        'اشتباه ۱ — زدن «انطباق کامل» بدون مدرک: اگر خودارزیابی را خوش‌بینانه «کامل» بزنید ولی در ممیزی داخلی یا بیرونی مدرکی نباشد، هم اعتبار بیمارستان آسیب می‌بیند و هم فرصت اصلاح قبل از ارزیابی را از دست می‌دهید.',
        'اشتباه ۲ — خالی گذاشتن خدماتی که بیمارستان اصلاً ندارد: اگر مرکز شما مثلاً روان‌پزشکی، دیالیز یا رادیوتراپی ندارد، نباید روی آن عدم‌انطباق بخورید! با ثبت «غیرقابل ارزیابی (NA)» و دلیل شفاف، از مخرج کسر حذف می‌شود.',
        'یادتان باشد: گزارش خطا (حتی بدون نام) در اعتباربخشی «امتیاز مثبت» است نه مچ‌گیری؛ نبودن گزارش خطا یعنی سیستم ایمنی خاموش است.',
      ],
      tip: 'مدیران می‌توانند از دکمه «🏥 پروفایل خدمات (NA)» در کارنامه داشبورد، ۱۴ خدمت غیرموجود مرکز را یک‌جا تنظیم کنند.',
      action: { label: 'مرور واژه‌نامه اصطلاحات (۳۶ واژه)', fn: "acdSwitchTab('glossary')" },
    },
  ];

  /* ==================== ۲. واژه‌نامه کامل اصطلاحات و مخفف‌ها (۳۶ واژه) ==================== */
  const ACADEMY_GLOSSARY = [
    { term: 'سنجه', abbr: 'Measure', cat: 'accreditation', simple: 'دقیق‌ترین تکلیف در کتاب اعتباربخشی که ارزیاب دقیقاً روی همان نمره می‌دهد (مثل شناسایی بیمار با دو شناسه).', example: 'کد ب-۱-۱-۱ یک سنجه است که در کتاب ۳۹۵ عدد از آن داریم.', page: 'measures' },
    { term: 'محور و استاندارد', abbr: 'Axis / Standard', cat: 'accreditation', simple: 'محور یعنی یک حوزه بزرگ کاری (۱۸ محور در کل بیمارستان) و استاندارد یعنی گروهی از سنجه‌های هم‌موضوع درون همان محور.', example: 'محور «ب-۵ کنترل عفونت» شامل استانداردهایی مثل بهداشت دست و استریلیزاسیون است.', page: 'measures' },
    { term: 'سنجه ایمنی بیمار (★)', abbr: 'Patient Safety', cat: 'safety', simple: '۱۲۱ سنجه حیاتی با نشان ستاره که مستقیم با جان بیمار در ارتباط‌اند، ضریب وزنی بالاتر و حدنصاب جداگانه دارند.', example: 'چک‌لیست جراحی ایمن، شناسایی دوگانه بیمار و کنترل داروهای پرخطر.', page: 'measures' },
    { term: 'غیرقابل ارزیابی', abbr: 'NA (Not Applicable)', cat: 'accreditation', simple: 'وضعیتی برای سنجه‌هایی که خدمت مربوط به آن‌ها اصلاً در بیمارستان شما وجود ندارد؛ با ثبت دلیل رسمی از مخرج امتیاز حذف می‌شود.', example: 'بیمارستان عمومی که بخش روان‌پزشکی یا رادیوتراپی ندارد، سنجه‌های آن‌ها را NA می‌زند.', page: 'dash' },
    { term: 'خوداظهاری / خودارزیابی', abbr: 'Self-Assessment', cat: 'accreditation', simple: 'نمره‌ای که خود واحدهای بیمارستان قبل از آمدن ارزیاب درباره وضعیت سنجه‌ها در سامانه ثبت می‌کنند.', example: 'مسئول کنترل عفونت هر ماه وضعیت ۲۶ سنجه ب-۵ را به‌روزرسانی می‌کند.', page: 'measures' },
    { term: 'ارزیابی سه‌لایه', abbr: 'Self / Internal / External', cat: 'accreditation', simple: 'مقایسه هم‌زمان نمره خودارزیابی بخش، ممیزی داخلی دانشگاه/بیمارستان و ارزیابی بیرونی وزارت برای کشف خوش‌بینی قبل از روز ممیزی.', example: 'در کارنامه داشبورد می‌توانید بین این ۳ لایه جابه‌جا شوید و اختلاف‌ها را ببینید.', page: 'dash' },
    { term: '۵ مزیت منحصر‌به‌فرد', abbr: '5 Unique Advantages', cat: 'accreditation', simple: 'پنج ابتکار یا دستاورد متمایز و مستند بیمارستان که در نسل ششم شرط الزامی کسب درجه «عالی» و «برتر» است.', example: 'استقرار سامانه هشدار زودهنگام بالینی (EWS) یا کلینیک پیگیری پس از ترخیص.', page: 'dash' },
    { term: 'سابقه نظارتی مؤثر', abbr: 'Regulatory Record', cat: 'accreditation', simple: 'اخطار یا تخلف رسمی ثبت‌شده توسط معاونت درمان/وزارت بهداشت که اگر رفع نشود باعث تنزل درجه اعتباربخشی می‌شود.', example: 'اخطار کتبی نقص تجهیزات حیاتی که تا زمان رفع رسمی مانع کسب درجه عالی است.', page: 'dash' },
    { term: 'اقدام اصلاحی و پیشگیرانه', abbr: 'CAPA', cat: 'quality', simple: 'برنامه عملی مکتوب برای رفع ریشه‌ای یک عدم‌انطباق تا دوباره تکرار نشود؛ باید علت، اقدام، مسئول، مهلت و راستی‌آزمایی داشته باشد.', example: 'پس از تکرار خطای دارویی، نصب برچسب رنگی روی داروهای مشابه با مسئول داروخانه و مهلت ۱۴ روزه.', page: 'measures' },
    { term: 'خط‌مشی', abbr: 'Policy', cat: 'quality', simple: 'تصمیم و جهت‌گیری کلان و رسمی مدیریت بیمارستان درباره یک موضوع (می‌گوید «چه می‌خواهیم و چرا»).', example: 'خط‌مشی گزارش‌دهی بدون سرزنش خطاهای پزشکی با امضای ریاست بیمارستان.', page: 'documents' },
    { term: 'روش اجرایی', abbr: 'SOP (Procedure)', cat: 'quality', simple: 'راهنمای گام‌به‌گام یک کار که بین چند واحد انجام می‌شود و دقیقاً می‌گوید «چه کسی، چه زمانی، چه کاری بکند».', example: 'روش اجرایی انتقال ایمن بیمار از اورژانس به ICU.', page: 'documents' },
    { term: 'دستورالعمل اجرایی', abbr: 'Instruction / WI', cat: 'quality', simple: 'توضیح فنی و دقیق انجام یک فعالیت مشخص در داخل یک واحد (جزئی‌تر از SOP).', example: 'دستورالعمل شستشوی ۵ مرحله‌ای دست یا کار با دستگاه الکتروشوک.', page: 'documents' },
    { term: 'سند مادر', abbr: 'Parent Document', cat: 'quality', simple: 'خط‌مشی یا روش اجرایی بالادستی که هر چک‌لیست یا فرم باید زیرمجموعه آن باشد؛ چک‌لیست بدون سند مادر در ممیزی معتبر نیست.', example: 'چک‌لیست کنترل ترالی احیا باید متصل به روش اجرایی مدیریت ترالی احیا باشد.', page: 'checklists' },
    { term: 'مدرک شاهد', abbr: 'Evidence', cat: 'accreditation', simple: 'فایل واقعی (عکس، PDF امضاشده، چک‌لیست پرشده، صورت‌جلسه) که اثبات می‌کند کار واقعاً انجام شده است — نه صرفاً ادعای شفاهی.', example: 'اسکن صورت‌جلسه امضاشده کمیته کنترل عفونت که زیر سنجه ب-۵ بارگذاری شده است.', page: 'measures' },
    { term: 'تحلیل ریشه‌ای', abbr: 'RCA', cat: 'safety', simple: 'بررسی دقیق «چرا این حادثه رخ داد؟» پس از وقوع یک خطا با هدف کشف نقص سیستم (نه سرزنش فرد).', example: 'بعد از سقوط بیمار در شب، بررسی نسبت پرستار به تخت، نور راهرو و ارزیابی Morse.', page: 'errors' },
    { term: 'تحلیل پیشگیرانه خطر', abbr: 'FMEA', cat: 'safety', simple: 'پیدا کردن نقاط آسیب‌پذیر یک فرآیند «قبل از اینکه حادثه‌ای رخ دهد» و بستن راه‌های بروز خطا.', example: 'تحلیل مراحل تحویل خون از بانک خون تا بالین پیش از بروز خطای تزریق.', page: 'fmea' },
    { term: 'امتیاز اولویت ریسک', abbr: 'RPN', cat: 'safety', simple: 'عددی در FMEA از حاصل‌ضرب شدت خطر × احتمال وقوع × دشواری کشف؛ هرچه RPN بزرگ‌تر باشد، اقدام پیشگیرانه فوری‌تر است.', example: 'ریسک جابه‌جایی داروی پرخطر با RPN بالای ۲۰۰ در اولویت اول اصلاح است.', page: 'fmea' },
    { term: 'وقایع ۲۸گانه هرگز', abbr: 'Never Events', cat: 'safety', simple: '۲۸ حادثه بسیار جدی و قابل‌پیشگیری در بیمارستان که هرگز نباید اتفاق بیفتند و در صورت وقوع نیاز به گزارش فوری و RCA دارند.', example: 'جراحی در موضع اشتباه، جا ماندن گاز/ابزار در بدن بیمار یا تحویل نوزاد به خانواده اشتباه.', page: 'errors' },
    { term: 'فرهنگ بدون سرزنش', abbr: 'No-Blame Culture', cat: 'safety', simple: 'محیط امنی که کارکنان بدون ترس از تنبیه، خطاها و موارد نزدیک‌به‌خطا را گزارش می‌دهند تا سیستم اصلاح شود.', example: 'پرستاری که پیش از تزریق متوجه تشابه نام دارو شده، مورد را ثبت می‌کند تا قفسه دارو اصلاح شود.', page: 'errors' },
    { term: 'بازدید مدیریتی ایمنی', abbr: 'Walkaround (واکراند)', cat: 'safety', simple: 'بازدید منظم رئیس و مدیران از بخش‌ها برای شنیدن دغدغه‌های ایمنی پرسنل، ثبت مصوبه و پیگیری رفع خطر.', example: 'بازدید هفتگی ریاست از اورژانس و ثبت مصوبه تعمیر قفل برانکاردها با مهلت یک‌هفته.', page: 'walkarounds' },
    { term: 'شاخص کلیدی عملکرد', abbr: 'KPI', cat: 'quality', simple: 'عددی که ماهانه یا فصلی اندازه‌گیری می‌شود و نشان می‌دهد کیفیت یک خدمت نسبت به «حد هدف (Target)» چقدر خوب است.', example: 'درصد انطباق بهداشت دست (هدف ۹۰٪) یا میانگین زمان تعیین تکلیف در اورژانس.', page: 'indicators' },
    { term: 'کارت امتیازی متوازن', abbr: 'BSC', cat: 'quality', simple: 'تابلوی خلاصه مدیریتی که شاخص‌های مهم بیمارستان را در ۴ منظر (بیمار/مشتری، فرآیند داخلی، مالی و رشد کارکنان) نمایش می‌دهد.', example: 'مشاهده وضعیت سبز/زرد/قرمز شاخص‌های کلان ماهانه در یک نگاه.', page: 'bsc' },
    { term: 'ممیزی داخلی', abbr: 'Internal Audit', cat: 'quality', simple: 'ارزیابی آزمایشی توسط تیم مستقل داخلی بیمارستان پیش از آمدن ارزیاب وزارت تا نواقص زودتر کشف و برطرف شوند.', example: 'بازرسی داخلی پرونده‌های بخش جراحی توسط کارشناس بهبود کیفیت.', page: 'audits' },
    { term: 'تحویل ایمن بیمار', abbr: 'SBAR', cat: 'clinical', simple: 'الگوی ۴ بخشی استاندارد هنگام تحویل شیفت یا تماس با پزشک: وضعیت (S)، پیشینه (B)، ارزیابی (A) و پیشنهاد (R).', example: 'ارائه گزارش دقیق بیمار بدحال در تغییر شیفت بدون جا افتادن علائم حیاتی یا داروهای حیاتی.', page: 'nsupervision' },
    { term: 'داروهای با نام/ظاهر مشابه', abbr: 'LASA', cat: 'safety', simple: 'داروهایی که اسم یا شیشه‌شان شبیه هم است و احتمال اشتباه دارند؛ باید جدا چیده شوند و برچسب هشدار داشته باشند.', example: 'جداسازی آمپول‌های کلرید پتاسیم و آب مقطر با برچسب قرمز هشدار بالا.', page: 'pharmacy' },
    { term: 'عوارض ناخواسته دارویی', abbr: 'ADR', cat: 'safety', simple: 'هر واکنش مضر و غیرمنتظره بیمار به دارو که باید در «فرم زرد» ثبت و به مسئول فنی داروخانه گزارش شود.', example: 'ثبت حساسیت شدید پوستی به آنتی‌بیوتیک در سامانه و پرونده بیمار.', page: 'pharmacy' },
    { term: 'تلفیق دارویی', abbr: 'Med Reconciliation', cat: 'clinical', simple: 'تطبیق فهرست داروهای قبلی بیمار در خانه با داروهای تجویزشده هنگام بستری، انتقال بخش و ترخیص برای جلوگیری از تداخل یا حذف دارو.', example: 'بررسی داروهای فشار خون و رقیق‌کننده خون بیمار در بدو بستری در بخش داخلی.', page: 'medrecon' },
    { term: 'چک‌لیست جراحی ایمن', abbr: 'WHO Safe Surgery', cat: 'clinical', simple: 'چک‌لیست ۳ مرحله‌ای اتاق عمل (قبل از بیهوشی، قبل از برش پوست و قبل از خروج بیمار) برای جلوگیری از خطای موضع یا شمارش گاز.', example: 'تأیید شفاهی نام بیمار، موضع علامت‌گذاری‌شده و شمارش کامل گاز و ابزار قبل از بستن زخم.', page: 'safesurgery' },
    { term: 'عفونت بیمارستانی', abbr: 'HAI', cat: 'clinical', simple: 'عفونتی که بیمار در زمان پذیرش نداشته و ۴۸ ساعت پس از بستری در بیمارستان به آن دچار می‌شود.', example: 'عفونت محل جراحی یا عفونت ادراری مرتبط با سوند که توسط کنترل عفونت ترصد می‌شود.', page: 'infection' },
    { term: 'واحد استریلیزاسیون مرکزی', abbr: 'CSSD', cat: 'clinical', simple: 'واحد شستشو، بسته‌بندی و استریل ست‌های جراحی و ابزارها که باید تست‌های مکانیکی، شیمیایی و بیولوژیک (اسپور) اتوکلاو را ثبت کند.', example: 'بررسی تغییر رنگ نشانگر شیمیایی روی پک جراحی پیش از باز کردن در اتاق عمل.', page: 'infection' },
    { term: 'مقیاس مورس و برادن', abbr: 'Morse / Braden', cat: 'clinical', simple: 'دو ابزار امتیازدهی پرستاری در بدو بستری: «مورس» برای سنجش خطر سقوط بیمار و «برادن» برای سنجش خطر زخم فشاری (زخم بستر).', example: 'بیمار سالمند با امتیاز مورس بالا باید دستبند زرد، نرده تخت بالا و پایش منظم داشته باشد.', page: 'clinical' },
    { term: 'هموویژیلانس', abbr: 'Hemovigilance', cat: 'clinical', simple: 'نظام مراقبت کامل از خون و فرآورده‌های خونی از لحظه تحویل تا تزریق و پیگیری عوارض، شامل کنترل زنجیره سرد و شناسایی دوگانه کنار بالین.', example: 'چک هم‌زمان کیسه خون و برگه کراس‌مچ توسط دو پرستار پیش از شروع تزریق.', page: 'blood' },
    { term: 'برنامه واکنش در بلایا و مخاطرات', abbr: 'EOP / HVA', cat: 'safety', simple: 'HVA فهرست خطرات محتمل بیمارستان (زلزله، حریق، قطعی برق) و EOP نقشه دقیق تقسیم وظایف و مانورهای آمادگی در بحران است.', example: 'برگزاری مانور کد حریق و تست روشن شدن خودکار ژنراتور اضطراری.', page: 'disaster' },
    { term: 'نگهداشت پیشگیرانه و کالیبراسیون', abbr: 'PM / Calibration', cat: 'quality', simple: 'سرویس دوره‌ای تجهیزات قبل از خرابی (PM) و تنظیم دقت اندازه‌گیری دستگاه‌های پزشکی (کالیبراسیون) با برچسب تاریخ اعتبار.', example: 'کالیبراسیون سالانه مانیتور علائم حیاتی، پمپ سرنگ و دستگاه الکتروشوک.', page: 'assets' },
    { term: 'شناسایی دوگانه فعال', abbr: 'Two-Identifier Check', cat: 'safety', simple: 'پرسیدن حداقل ۲ مشخصه از خود بیمار (مثلاً نام کامل + کد ملی یا تاریخ تولد) و تطبیق با دستبند شناسایی — نه شماره تخت!', example: 'قبل از نمونه‌گیری آزمایش یا تزریق دارو، از بیمار می‌پرسیم: «نام کامل و سال تولدتان را می‌فرمایید؟»', page: 'measures' },
    { term: 'مقادیر بحرانی', abbr: 'Critical Values', cat: 'clinical', simple: 'نتیجه آزمایش یا تصویربرداری تهدیدکننده حیات که باید فوری به بخش/پزشک تلفن شود و شنونده آن را بازخوانی (Read-back) و ثبت کند.', example: 'پتاسیم بالای ۶.۵ یا خونریزی مغزی در سی‌تی که ظرف کمتر از ۱۵ دقیقه اطلاع‌رسانی و ثبت می‌شود.', page: 'lab' },
  ];

  /* ==================== ۳. شبیه‌ساز مصاحبه با ارزیاب (۱۰ سناریوی واقعی) ==================== */
  const AUDITOR_QUIZ = [
    {
      q: 'ارزیاب از شما می‌پرسد: «چطور قبل از تزریق دارو یا نمونه‌گیری، بیمار را شناسایی می‌کنید؟» بهترین پاسخ چیست؟',
      opts: [
        'از روی شماره تخت و تابلوی بالای سر بیمار مطمئن می‌شوم.',
        'به‌صورت فعال از خود بیمار/همراه حداقل دو شناسه (مثل نام کامل و کد ملی/تاریخ تولد) می‌پرسم و با دستبند و پرونده تطبیق می‌دهم.',
        'از همکار شیفت قبلی می‌پرسم بیمار همان است یا نه.',
      ],
      correct: 1,
      explain: 'شماره تخت هرگز شناسه معتبر نیست! طبق سنجه ایمنی ب-۱-۱-۱ باید شناسایی فعال با حداقل دو شناسه انجام شود.',
    },
    {
      q: 'شما در بخش متوجه می‌شوید دو آمپول با ظاهر مشابه کنار هم چیده شده و نزدیک بوده اشتباه تزریق شود، اما به‌موقع متوجه شدید و آسیبی به بیمار نرسید. چه باید کرد؟',
      opts: [
        'چون آسیبی به بیمار نرسیده، نیازی به گزارش نیست و فقط خودمان حواسمان را جمع می‌کنیم.',
        'در سامانه به‌عنوان «مورد نزدیک‌به‌خطا (Near-Miss)» ثبت می‌کنیم تا داروخانه چیدمان و برچسب LASA را اصلاح کند.',
        'موضوع را پنهان می‌کنیم تا نمره بخش در اعتباربخشی کم نشود.',
      ],
      correct: 1,
      explain: 'گزارش موارد نزدیک‌به‌خطا قلب فرهنگ ایمنی بدون سرزنش است و جلوی حادثه بعدی را می‌گیرد. نبود گزارش خطا از نظر ارزیاب امتیاز منفی دارد.',
    },
    {
      q: 'روی یک سنجه می‌خواهید وضعیت «انطباق کامل» ثبت کنید. ارزیاب در روز ممیزی چه چیزی را از شما قبول می‌کند؟',
      opts: [
        'نوشتن جمله «مستندات در زونکن دفتر بخش موجود است» در کادر توضیح.',
        'تکمیل گام‌های اجرایی سنجه + بارگذاری فایل واقعی مدرک امضاشده/تکمیل‌شده در سامانه + توضیح شماره و تاریخ سند.',
        'فقط انتخاب گزینه انطباق کامل بدون توضیح و فایل.',
      ],
      correct: 1,
      explain: 'در ممیزی رسمی، ادعای «انطباق کامل» بدون فایل شاهد مستند (به‌ویژه روی ۱۲۱ سنجه ایمنی بیمار) رد می‌شود.',
    },
    {
      q: 'بیمارستان شما یک بیمارستان عمومی است و اصلاً بخش بستری روان‌پزشکی یا دستگاه رادیوتراپی ندارد. وضعیت این سنجه‌ها در سامانه چه باید باشد؟',
      opts: [
        'عدم انطباق (چون آن بخش را نداریم).',
        'بررسی‌نشده رها می‌کنیم.',
        '«غیرقابل ارزیابی (NA)» با ثبت دلیل رسمی و شفاف (تا از مخرج امتیاز حذف شود).',
      ],
      correct: 2,
      explain: 'سنجه‌های مربوط به خدماتی که بیمارستان اصلاً ارائه نمی‌دهد با وضعیت NA و ذکر دلیل مستند از مخرج امتیاز خارج می‌شوند تا مرکز جریمه نشود.',
    },
    {
      q: 'ارزیاب از شما می‌پرسد: «اگر امتیاز وزنی کل بیمارستان ۸۷٪ و ایمنی بیمار ۸۴٪ باشد، اما یک محور ۷۲٪ باشد یا فقط ۳ مزیت تأییدشده داشته باشید، آیا درجه «عالی» می‌گیرید؟»',
      opts: [
        'بله، چون معدل کل بالای ۸۵٪ است.',
        'خیر؛ برای درجه «عالی» نسل ششم علاوه بر ۸۵٪ کل و ۸۰٪ ایمنی، کف همه ۱۸ محور باید ۸۰٪+ باشد، ۵ مزیت منحصر‌به‌فرد تأیید شده باشد و سابقه نظارتی مؤثر فعال نباشد.',
        'فقط ۵ مزیت مهم است و کف محورها تاثیری ندارد.',
      ],
      correct: 1,
      explain: 'موتور امتیازدهی رسمی نسل ششم هر ۵ شرط (کل، ایمنی، کف محور، ۵ مزیت و نداشتن سابقه نظارتی مؤثر) را هم‌زمان می‌سنجد.',
    },
    {
      q: 'یک چک‌لیست جدید برای پایش روزانه یخچال بخش طراحی کرده‌اید و هر روز پر می‌شود، اما متصل به هیچ روش اجرایی یا دستورالعمل مصوبی نیست. نظر ارزیاب چیست؟',
      opts: [
        'کاملاً کافی است چون چک‌لیست هر روز پر شده.',
        'ناقص است؛ طبق هرم مستندات، هر چک‌لیست باید زیرمجموعه یک «سند مادر» (روش اجرایی/دستورالعمل مصوب و دارای تاریخ بازنگری معتبر) باشد.',
        'فقط امضای سرپرستار روی چک‌لیست کافی است.',
      ],
      correct: 1,
      explain: 'در نظام مدیریت اسناد اعتباربخشی، فرم‌ها و چک‌لیست‌ها بدون سند مادر مصوب و به‌روز، شاهد کامل محسوب نمی‌شوند.',
    },
    {
      q: 'تفاوت اصلی FMEA و RCA که ارزیابان خیلی می‌پرسند چیست؟',
      opts: [
        'هر دو یک کار را انجام می‌دهند و فقط نامشان فرق دارد.',
        'FMEA پیشگیرانه است (قبل از وقوع حادثه نقاط خطر فرآیند را پیدا و اصلاح می‌کند)، اما RCA پس از وقوع خطا علل ریشه‌ای آن را بررسی می‌کند.',
        'FMEA مخصوص داروخانه است و RCA مخصوص اتاق عمل.',
      ],
      correct: 1,
      explain: 'FMEA نگاه به آینده (پیشگیری از خطر با امتیاز RPN) و RCA نگاه به علت‌های سیستمی یک حادثه رخ‌داده است.',
    },
    {
      q: 'در یک کمیته بیمارستانی جلسه برگزار شده و فقط نوشته شده «درباره کنترل عفونت صحبت شد». چرا این صورت‌جلسه در ممیزی نمره نمی‌گیرد؟',
      opts: [
        'چون باید با خودکار آبی نوشته شود.',
        'چون مصوبه مؤثر باید روشن بگوید: «چه کاری، توسط چه کسی، تا چه مهلتی» انجام شود و در جلسه بعدی اجرای آن پیگیری شده باشد.',
        'چون تعداد صفحاتش کم است.',
      ],
      correct: 1,
      explain: 'ارزیاب در محور الف-۱-۴ به دنبال «تصمیم‌سازی شفاف، مسئول، مهلت و سنجش اثربخشی مصوبات» در صورت‌جلسات است.',
    },
    {
      q: 'هنگام تماس آزمایشگاه برای اعلام یک «نتیجه بحرانی» (مثل پتاسیم ۶.۸)، اقدام استاندارد چیست؟',
      opts: [
        'مقدار را گوش می‌دهیم و بعداً وقتی وقت کردیم به پزشک می‌گوییم.',
        'مقدار را یادداشت و برای آزمایشگاه بازخوانی (Read-back) می‌کنیم، فوری به پزشک معالج اطلاع می‌دهیم و ساعت تماس و اقدام انجام‌شده را ثبت می‌کنیم.',
        'منتظر می‌مانیم جواب چاپی در سامانه HIS بیاید.',
      ],
      correct: 1,
      explain: 'بازخوانی (Read-back)، اطلاع‌رسانی در زمان استاندارد و ثبت ساعت و اقدام پزشک الزام سنجه ایمنی ب-۱-۳-۱ و ب-۸-۳-۱ است.',
    },
    {
      q: 'اگر در ممیزی داخلی متوجه عدم‌انطباق در یک سنجه شدید، چه چیزی چرخه «اقدام اصلاحی (CAPA)» را واقعاً می‌بندد؟',
      opts: [
        'فقط نوشتن یک نامه تذکر به پرسنل.',
        'شناسایی علت ریشه‌ای، اجرای اقدام اصلاحی توسط مسئول در مهلت مقرر، بارگذاری مدرک و «راستی‌آزمایی اثربخشی» پس از اجرا.',
        'تغییر دستی وضعیت سنجه به انطباق کامل.',
      ],
      correct: 1,
      explain: 'بستن CAPA بدون مرحله آخر یعنی «راستی‌آزمایی و اثبات اثر واقعی اصلاح» از پرتکرارترین نقاط ضعف در روز ممیزی است.',
    },
  ];

  /* ==================== ۴. وضعیت و همگام‌سازی با دیتابیس ==================== */
  const ACD = {
    tab: 'basics', // basics | glossary | measures | quiz
    glossaryQ: '',
    glossaryCat: 'all',
    quizIdx: 0,
    quizAnswers: {},
    quizFinished: false,
    stateLoadedFor: '',
    state: {
      basics_completed: [],
      quiz_best_score: 0,
      quiz_attempts: 0,
      quick_start_dismissed: false,
    },
  };

  function localAcademyKey() {
    const uid = (typeof S !== 'undefined' && S.user && S.user.id) || 'anon';
    return 'syn_academy_v10_' + uid;
  }

  function readLocalAcademy() {
    try {
      const raw = localStorage.getItem(localAcademyKey());
      const d = raw ? JSON.parse(raw) : null;
      if (d && typeof d === 'object') {
        return {
          basics_completed: Array.isArray(d.basics_completed) ? d.basics_completed : [],
          quiz_best_score: Number(d.quiz_best_score) || 0,
          quiz_attempts: Number(d.quiz_attempts) || 0,
          quick_start_dismissed: !!d.quick_start_dismissed,
        };
      }
    } catch (e) {}
    return { basics_completed: [], quiz_best_score: 0, quiz_attempts: 0, quick_start_dismissed: false };
  }

  function writeLocalAcademy(st) {
    try { localStorage.setItem(localAcademyKey(), JSON.stringify(st)); } catch (e) {}
  }

  async function ensureAcademyLoaded() {
    const uid = (typeof S !== 'undefined' && S.user && S.user.id) || '';
    if (!uid) return ACD.state;
    if (ACD.stateLoadedFor === uid) return ACD.state;
    ACD.state = readLocalAcademy();
    ACD.stateLoadedFor = uid;
    try {
      if (typeof API !== 'undefined' && typeof API.learningProgress === 'function') {
        const res = await API.learningProgress();
        if (res && res.academy) {
          const srv = res.academy;
          ACD.state = {
            basics_completed: Array.from(new Set([...(ACD.state.basics_completed || []), ...(srv.basics_completed || [])])),
            quiz_best_score: Math.max(ACD.state.quiz_best_score || 0, Number(srv.quiz_best_score) || 0),
            quiz_attempts: Math.max(ACD.state.quiz_attempts || 0, Number(srv.quiz_attempts) || 0),
            quick_start_dismissed: !!(ACD.state.quick_start_dismissed || srv.quick_start_dismissed),
          };
          writeLocalAcademy(ACD.state);
        }
      }
    } catch (e) { /* در صورت آفلاین بودن با localStorage ادامه می‌دهد */ }
    return ACD.state;
  }

  async function persistAcademyPatch(patch) {
    ACD.state = Object.assign({}, ACD.state, patch);
    writeLocalAcademy(ACD.state);
    try {
      if (typeof API !== 'undefined' && typeof API.saveAcademyState === 'function') {
        const res = await API.saveAcademyState(patch);
        if (res && res.academy) {
          ACD.state = res.academy;
          writeLocalAcademy(ACD.state);
        }
      }
    } catch (e) {}
  }

  /* ==================== ۵. نوار تب‌های یکپارچه صفحه «آموزش سنجه‌ها» ==================== */
  function academyTabsBarHtml(activeTab) {
    const bDone = (ACD.state.basics_completed || []).length;
    const bestQ = ACD.state.quiz_best_score || 0;
    const tabs = [
      { k: 'basics', lbl: `📘 الفبای ۵ دقیقه‌ای (${faNum(bDone)}/${faNum(ACADEMY_BASICS.length)})` },
      { k: 'glossary', lbl: `📖 واژه‌نامه (${faNum(ACADEMY_GLOSSARY.length)} اصطلاح)` },
      { k: 'measures', lbl: '🎯 آموزش سنجه‌های سمت من' },
      { k: 'quiz', lbl: `🎤 شبیه‌ساز مصاحبه ارزیاب${bestQ ? ` (${faNum(bestQ)}٪)` : ''}` },
    ];
    return `<div class="acd-tabs-bar" role="tablist" aria-label="بخش‌های آموزش اعتباربخشی">
      ${tabs.map(t => `<button type="button" class="acd-tab-btn${activeTab === t.k ? ' active' : ''}" role="tab" aria-selected="${activeTab === t.k ? 'true' : 'false'}" onclick="acdSwitchTab('${t.k}')">${t.lbl}</button>`).join('')}
    </div>`;
  }

  function renderBasicsHtml() {
    const doneSet = new Set(ACD.state.basics_completed || []);
    const doneCnt = ACADEMY_BASICS.filter(x => doneSet.has(x.id)).length;
    const pct = Math.round((doneCnt / ACADEMY_BASICS.length) * 100);

    const cards = ACADEMY_BASICS.map(item => {
      const isDone = doneSet.has(item.id);
      return `<article class="acd-lesson-card${isDone ? ' done' : ''}">
        <div class="acd-lesson-hd">
          <div class="acd-lesson-num">${item.icon} درس ${faNum(item.num)} · ${escH(item.mins)}</div>
          <button type="button" class="acd-check-btn${isDone ? ' done' : ''}" onclick="acdToggleBasic('${item.id}')">
            ${isDone ? '✓ یاد گرفتم' : '○ علامت‌زدن به‌عنوان خوانده‌شده'}
          </button>
        </div>
        <h4>${escH(item.title)}</h4>
        <p class="acd-lesson-sum">${escH(item.summary)}</p>
        <ul class="acd-lesson-list">${item.bullets.map(b => `<li>${escH(b)}</li>`).join('')}</ul>
        <div class="acd-lesson-tip">💡 <b>نکته کاربردی:</b> ${escH(item.tip)}</div>
        ${item.action ? `<div class="acd-lesson-foot"><button type="button" class="gen6-mini-btn" onclick="${item.action.fn}">${escH(item.action.label)} ◀</button></div>` : ''}
      </article>`;
    }).join('');

    return `<div class="acd-wrap">
      <div class="acd-hero">
        <div>
          <div class="acd-eyebrow">🎓 آکادمی شروع سریع سیناپس · بدون نیاز به پیش‌زمینه</div>
          <h3>الفبای اعتباربخشی نسل ششم در ۵ دقیقه</h3>
          <p>اگر تا امروز هیچ تجربه‌ای از اعتباربخشی بیمارستان نداشته‌اید، این ۶ درس کوتاه همه چیزهایی که برای کار بدون استرس و پاسخ‌گویی به ارزیاب لازم دارید را به زبان ساده یادتان می‌دهد.</p>
        </div>
        <div class="acd-hero-prog">
          <b>${faNum(pct)}٪</b>
          <span>${faNum(doneCnt)} از ${faNum(ACADEMY_BASICS.length)} درس</span>
          <div class="acd-bar"><i style="width:${pct}%"></i></div>
        </div>
      </div>
      <div class="acd-lessons-grid">${cards}</div>
    </div>`;
  }

  function renderGlossaryHtml() {
    const q = String(ACD.glossaryQ || '').trim().toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
    const cat = ACD.glossaryCat || 'all';
    const cats = [
      { k: 'all', l: 'همه اصطلاحات' },
      { k: 'accreditation', l: 'اعتباربخشی و نمره‌دهی' },
      { k: 'safety', l: 'ایمنی بیمار و خطا' },
      { k: 'quality', l: 'مدیریت کیفیت و اسناد' },
      { k: 'clinical', l: 'بالینی و بخش‌ها' },
    ];
    const items = ACADEMY_GLOSSARY.filter(g => {
      if (cat !== 'all' && g.cat !== cat) return false;
      if (!q) return true;
      const hay = `${g.term} ${g.abbr} ${g.simple} ${g.example}`.toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');
      return hay.includes(q);
    });

    const cards = items.length ? items.map(g => `
      <div class="acd-gloss-card">
        <div class="acd-gloss-top">
          <b>${escH(g.term)}</b>
          <span class="acd-gloss-abbr" dir="ltr">${escH(g.abbr)}</span>
        </div>
        <p class="acd-gloss-simple">${escH(g.simple)}</p>
        <div class="acd-gloss-ex"><span>مثال واقعی:</span> ${escH(g.example)}</div>
        ${g.page ? `<div class="acd-gloss-foot"><button type="button" class="gen6-mini-btn" onclick="go('${escH(g.page)}')">مشاهده در سامانه ◀</button></div>` : ''}
      </div>
    `).join('') : '<div class="gen6-empty">اصطلاحی با این عبارت پیدا نشد — عبارت کوتاه‌تری (مثل CAPA، SOP، NA یا سقوط) بنویسید.</div>';

    return `<div class="acd-wrap">
      <div class="acd-hero compact">
        <div>
          <h3>📖 واژه‌نامه ساده اصطلاحات و مخفف‌های اعتباربخشی</h3>
          <p>هر مخفف انگلیسی یا اصطلاح تخصصی که در سامانه دیدید (مثل CAPA (اقدام اصلاحی و پیشگیرانه)، SOP (روش اجرایی استاندارد)، NA (کاربرد ندارد)، FMEA (تحلیل حالات خرابی و اثرات آن)، LASA، SBAR یا واکراند) اینجا به زبان روزمره با مثال واقعی توضیح داده شده است.</p>
        </div>
      </div>
      <div class="acd-gloss-toolbar">
        <input type="search" id="acdGlossSearch" class="acd-search-inp" value="${escH(ACD.glossaryQ)}" placeholder="جستجوی سریع واژه یا مخفف (مثلاً: CAPA، SOP، ایمنی، سقوط، NA)…" oninput="acdGlossarySearch(this.value)" />
        <div class="acd-cat-chips">
          ${cats.map(c => `<button type="button" class="acd-cat-chip${cat === c.k ? ' active' : ''}" onclick="acdGlossaryCat('${c.k}')">${c.l}</button>`).join('')}
        </div>
      </div>
      <div class="acd-gloss-count">نمایش ${faNum(items.length)} از ${faNum(ACADEMY_GLOSSARY.length)} اصطلاح</div>
      <div class="acd-gloss-grid">${cards}</div>
    </div>`;
  }

  function renderQuizHtml() {
    const total = AUDITOR_QUIZ.length;
    const best = ACD.state.quiz_best_score || 0;
    const attempts = ACD.state.quiz_attempts || 0;

    if (ACD.quizFinished) {
      let correctCnt = 0;
      AUDITOR_QUIZ.forEach((item, idx) => {
        if (ACD.quizAnswers[idx] === item.correct) correctCnt++;
      });
      const pct = Math.round((correctCnt / total) * 100);
      const verdict = pct >= 80
        ? 'عالی! شما کاملاً آماده پاسخ‌گویی با اعتمادبه‌نفس در مصاحبه روز ممیزی هستید.'
        : (pct >= 60
          ? 'خوب است! یک بار نکات پاسخ‌های اشتباه زیر را مرور کنید تا به تسلط کامل برسید.'
          : 'شروع خوبی بود! پیشنهاد می‌کنیم ۵ دقیقه «الفبای اعتباربخشی» را بخوانید و دوباره امتحان کنید.');

      const reviewRows = AUDITOR_QUIZ.map((item, idx) => {
        const picked = ACD.quizAnswers[idx];
        const ok = picked === item.correct;
        return `<div class="acd-quiz-rev ${ok ? 'ok' : 'bad'}">
          <b>${ok ? '✅' : '❌'} سوال ${faNum(idx + 1)}: ${escH(item.q)}</b>
          <div>پاسخ درست: <b>${escH(item.opts[item.correct])}</b></div>
          <div class="acd-quiz-exp">💡 ${escH(item.explain)}</div>
        </div>`;
      }).join('');

      return `<div class="acd-wrap">
        <div class="acd-hero">
          <div>
            <h3>🎤 نتیجه شبیه‌ساز مصاحبه با ارزیاب</h3>
            <p>${escH(verdict)}</p>
          </div>
          <div class="acd-hero-prog">
            <b>${faNum(pct)}٪</b>
            <span>${faNum(correctCnt)} از ${faNum(total)} پاسخ صحیح</span>
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
          <button type="button" class="gen6-primary-btn" onclick="acdRestartQuiz()">🔄 تکرار تمرین برای رکورد بهتر</button>
          <button type="button" class="gen6-mini-btn" onclick="acdSwitchTab('basics')">📘 مرور الفبای ۵ دقیقه‌ای</button>
          <button type="button" class="gen6-mini-btn" onclick="acdSwitchTab('measures')">🎯 ادامه آموزش سنجه‌های سمت من</button>
        </div>
        <div class="acd-quiz-rev-list">${reviewRows}</div>
      </div>`;
    }

    const idx = Math.max(0, Math.min(total - 1, ACD.quizIdx));
    const cur = AUDITOR_QUIZ[idx];
    const picked = ACD.quizAnswers[idx];
    const answered = picked !== undefined;

    const optsHtml = cur.opts.map((opt, oi) => {
      let cls = 'acd-quiz-opt';
      if (answered) {
        if (oi === cur.correct) cls += ' correct';
        else if (oi === picked) cls += ' wrong';
      }
      return `<button type="button" class="${cls}" ${answered ? 'disabled' : ''} onclick="acdPickQuiz(${idx}, ${oi})">
        <span class="acd-opt-idx">${faNum(oi + 1)}</span>
        <span>${escH(opt)}</span>
      </button>`;
    }).join('');

    return `<div class="acd-wrap">
      <div class="acd-hero compact">
        <div>
          <h3>🎤 شبیه‌ساز کوتاه مصاحبه با ارزیاب وزارت بهداشت</h3>
          <p>۱۰ سوال پرتکرار روز ممیزی را بدون استرس تمرین کنید. بلافاصله بعد از هر انتخاب، دلیل پاسخ صحیح به زبان ساده نمایش داده می‌شود.</p>
        </div>
        <div class="acd-hero-prog">
          <b>${best ? (faNum(best) + '٪') : '—'}</b>
          <span>بهترین امتیاز (${faNum(attempts)} تمرین)</span>
        </div>
      </div>
      <div class="acd-quiz-card">
        <div class="acd-quiz-meta">
          <span>سوال ${faNum(idx + 1)} از ${faNum(total)}</span>
          <div class="acd-bar" style="max-width:220px"><i style="width:${Math.round(((idx + 1) / total) * 100)}%"></i></div>
        </div>
        <h4 class="acd-quiz-q">${escH(cur.q)}</h4>
        <div class="acd-quiz-opts">${optsHtml}</div>
        ${answered ? `<div class="acd-quiz-fb ${picked === cur.correct ? 'ok' : 'bad'}">
          <b>${picked === cur.correct ? '✅ پاسخ کاملاً درست است!' : '💡 پاسخ دقیق‌تر مشخص شد:'}</b>
          <p>${escH(cur.explain)}</p>
        </div>` : ''}
        <div class="acd-quiz-nav">
          <button type="button" class="gen6-mini-btn" ${idx === 0 ? 'disabled' : ''} onclick="acdQuizStep(-1)">◂ سوال قبل</button>
          ${idx === total - 1
            ? `<button type="button" class="gen6-primary-btn" ${!answered ? 'disabled' : ''} onclick="acdFinishQuiz()">مشاهده کارنامه نهایی ✓</button>`
            : `<button type="button" class="gen6-primary-btn" ${!answered ? 'disabled' : ''} onclick="acdQuizStep(1)">سوال بعدی ◀</button>`}
        </div>
      </div>
    </div>`;
  }

  /* ==================== ۶. کارت «از اینجا شروع کن» برای تازه‌کارها ==================== */
  async function mountBeginnerStartCard() {
    const box = document.getElementById('beginnerStartCard');
    if (!box) return;
    await ensureAcademyLoaded();
    if (ACD.state.quick_start_dismissed) {
      box.innerHTML = '';
      box.style.display = 'none';
      return;
    }
    const roleTitle = (typeof getActiveRoleLabel === 'function' && typeof S !== 'undefined' && S && S.user)
      ? getActiveRoleLabel(S.user, 'همکار گرامی')
      : ((typeof ROLE_FA === 'object' && S && S.user && ROLE_FA[S.user.role_code]) || (S && S.user && S.user.role_title) || 'همکار گرامی');
    const bDone = (ACD.state.basics_completed || []).length;
    const qBest = ACD.state.quiz_best_score || 0;

    box.style.display = '';
    box.innerHTML = `
      <div class="acd-start-card">
        <div class="acd-start-top">
          <div>
            <div class="acd-eyebrow">✨ تازه‌وارد هستید یا اولین بار است با اعتباربخشی کار می‌کنید؟</div>
            <h4>از اینجا شروع کنید — ۳ گام ساده برای «${escH(roleTitle)}»</h4>
          </div>
          <button type="button" class="acd-dismiss-btn" onclick="dismissBeginnerStartCard()" title="فعلاً این کارت را پنهان کن (همیشه از منوی آموزش سنجه‌ها در دسترس است)">بلدم، پنهان کن ✕</button>
        </div>
        <div class="acd-start-steps">
          <div class="acd-start-step" onclick="openAcademyTab('basics')" role="button" tabindex="0">
            <span class="acd-st-num">۱</span>
            <div>
              <b>الفبای اعتباربخشی در ۵ دقیقه (${faNum(bDone)}/${faNum(ACADEMY_BASICS.length)})</b>
              <span>بفهمید محور، سنجه، نمره‌دهی نسل ۶ و کار ارزیاب چیست — به زبان ساده</span>
            </div>
            <span class="acd-st-go">شروع ◀</span>
          </div>
          <div class="acd-start-step" onclick="go('guide')" role="button" tabindex="0">
            <span class="acd-st-num">۲</span>
            <div>
              <b>راهنمای اختصاصی سمت شما</b>
              <span>دقیقاً چه کارهایی بر عهده شماست، چه مدارکی لازم است و از کجا شروع کنید</span>
            </div>
            <span class="acd-st-go">مشاهده ◀</span>
          </div>
          <div class="acd-start-step" onclick="openAcademyTab('glossary')" role="button" tabindex="0">
            <span class="acd-st-num">۳</span>
            <div>
              <b>واژه‌نامه (۳۶ مخفف) و شبیه‌ساز مصاحبه${qBest ? ` (${faNum(qBest)}٪)` : ''}</b>
              <span>معنی CAPA، SOP، NA، FMEA (تحلیل حالات خرابی و اثرات آن) و تمرین ۱۰ سوال پرتکرار روز ممیزی</span>
            </div>
            <span class="acd-st-go">باز کردن ◀</span>
          </div>
        </div>
      </div>`;
  }

  window.dismissBeginnerStartCard = async function () {
    const box = document.getElementById('beginnerStartCard');
    if (box) { box.innerHTML = ''; box.style.display = 'none'; }
    await persistAcademyPatch({ quick_start_dismissed: true });
    notify('کارت شروع سریع پنهان شد؛ هر وقت خواستید از بخش «آموزش سنجه‌ها» یا دکمه راهنما در دسترس است');
  };

  /* ==================== ۷. مودال سریع واژه‌نامه و راهنما از هر جای سامانه ==================== */
  window.openQuickGlossaryModal = function (tab) {
    let modal = document.getElementById('gen6AcademyQuickModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'gen6AcademyQuickModal';
      modal.className = 'gen6-modal-backdrop';
      modal.addEventListener('click', ev => { if (ev.target === modal) modal.remove(); });
      document.body.appendChild(modal);
    }
    const mode = tab || 'glossary';
    modal.innerHTML = `
      <div class="gen6-modal gen6-modal-lg">
        <div class="gen6-modal-h">
          <b>🎓 راهنمای سریع اعتباربخشی نسل ششم و واژه‌نامه</b>
          <button class="gen6-modal-x" onclick="this.closest('.gen6-modal-backdrop').remove()">✕</button>
        </div>
        <div class="gen6-modal-b">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:6px">
            <button type="button" class="gen6-primary-btn" onclick="document.getElementById('gen6AcademyQuickModal').remove(); openAcademyTab('basics')">📘 دوره ۵ دقیقه‌ای الفبای اعتباربخشی</button>
            <button type="button" class="gen6-mini-btn" onclick="document.getElementById('gen6AcademyQuickModal').remove(); go('guide')">🧭 راهنمای اختصاصی سمت من</button>
            <button type="button" class="gen6-mini-btn" onclick="document.getElementById('gen6AcademyQuickModal').remove(); openAcademyTab('quiz')">🎤 شبیه‌ساز مصاحبه ارزیاب</button>
            <button type="button" class="gen6-mini-btn" onclick="document.getElementById('gen6AcademyQuickModal').remove(); if(typeof openTour==='function') openTour()">✨ تور گام‌به‌گام سامانه</button>
          </div>
          <div id="acdQuickModalBody">${mode === 'basics' ? renderBasicsHtml() : renderGlossaryHtml()}</div>
        </div>
      </div>`;
  };

  /* ==================== ۸. کنترلرهای عمومی ==================== */
  window.acdSwitchTab = function (tab) {
    ACD.tab = tab || 'basics';
    if (typeof LRN !== 'undefined') {
      LRN.view = 'catalog';
      LRN.measureId = null;
    }
    if (typeof renderMeasureLearning === 'function') renderMeasureLearning();
  };

  window.openAcademyTab = function (tab) {
    ACD.tab = tab || 'basics';
    if (typeof LRN !== 'undefined') {
      LRN.view = 'catalog';
      LRN.measureId = null;
    }
    if (typeof go === 'function') go('learn');
    else if (typeof renderMeasureLearning === 'function') renderMeasureLearning();
  };

  window.acdToggleBasic = async function (id) {
    const set = new Set(ACD.state.basics_completed || []);
    if (set.has(id)) set.delete(id);
    else set.add(id);
    await persistAcademyPatch({ basics_completed: Array.from(set) });
    const modalBody = document.getElementById('acdQuickModalBody');
    if (modalBody) modalBody.innerHTML = renderBasicsHtml();
    else if (typeof renderMeasureLearning === 'function' && S && S.page === 'learn') renderMeasureLearning();
  };

  window.acdGlossarySearch = function (val) {
    ACD.glossaryQ = val || '';
    const modalBody = document.getElementById('acdQuickModalBody');
    if (modalBody) {
      modalBody.innerHTML = renderGlossaryHtml();
      const inp = document.getElementById('acdGlossSearch');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      return;
    }
    const slot = document.getElementById('acdTabContent');
    if (slot) {
      slot.innerHTML = renderGlossaryHtml();
      const inp = document.getElementById('acdGlossSearch');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
  };

  window.acdGlossaryCat = function (cat) {
    ACD.glossaryCat = cat || 'all';
    const modalBody = document.getElementById('acdQuickModalBody');
    if (modalBody) { modalBody.innerHTML = renderGlossaryHtml(); return; }
    const slot = document.getElementById('acdTabContent');
    if (slot) slot.innerHTML = renderGlossaryHtml();
  };

  window.acdPickQuiz = function (idx, optIdx) {
    ACD.quizAnswers[idx] = optIdx;
    const slot = document.getElementById('acdTabContent');
    if (slot) slot.innerHTML = renderQuizHtml();
  };

  window.acdQuizStep = function (delta) {
    ACD.quizIdx = Math.max(0, Math.min(AUDITOR_QUIZ.length - 1, ACD.quizIdx + delta));
    const slot = document.getElementById('acdTabContent');
    if (slot) slot.innerHTML = renderQuizHtml();
  };

  window.acdFinishQuiz = async function () {
    let ok = 0;
    AUDITOR_QUIZ.forEach((q, i) => { if (ACD.quizAnswers[i] === q.correct) ok++; });
    const pct = Math.round((ok / AUDITOR_QUIZ.length) * 100);
    ACD.quizFinished = true;
    await persistAcademyPatch({ quiz_score: pct });
    if (typeof renderMeasureLearning === 'function') renderMeasureLearning();
  };

  window.acdRestartQuiz = function () {
    ACD.quizIdx = 0;
    ACD.quizAnswers = {};
    ACD.quizFinished = false;
    const slot = document.getElementById('acdTabContent');
    if (slot) slot.innerHTML = renderQuizHtml();
  };

  global.SynapseAcademy = {
    ACD,
    ACADEMY_BASICS,
    ACADEMY_GLOSSARY,
    AUDITOR_QUIZ,
    ensureAcademyLoaded,
    academyTabsBarHtml,
    renderBasicsHtml,
    renderGlossaryHtml,
    renderQuizHtml,
    mountBeginnerStartCard,
  };
})(window);
