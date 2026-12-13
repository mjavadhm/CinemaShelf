# تحویل تست زندهٔ فاز ۷ CinemaShelf

این فایل را به ایجنت دارای دسترسی به ترمینال محلی، مرورگر و شبکه بدهید. مأموریت، اجرای تست و گزارش خطا با شواهد است. کد، تنظیمات اصلی کاربر، سرویس‌های فعال، آرشیو و صف اصلی را تغییر ندهید. تست واقعی Zarfilm و مدل را از انتقال کنترل‌شدهٔ HTTP جدا گزارش کنید.

## ۱. مطمئن شوید کد درست را می‌بینید

روی همان پوشهٔ کاری اجرا کنید. تغییرات در زمان تحویل هنوز کامیت نشده‌اند. کلون تازهٔ main ممکن است این قابلیت‌ها را نداشته باشد.

```bash
cd /home/javad/Projects/CinemaShelf
git status --short --branch
test -f app/modules/downloads/queue.py
test -f migrations/versions/71a0b7c301ad_download_queue.py
test -f ops/smoke_downloads.py
.venv/bin/python -V
command -v aria2c && aria2c --version | head -1
command -v google-chrome
.venv/bin/python -c 'from DrissionPage import ChromiumPage'
node --version
```

- [ ] اگر فایل‌ها نیستند، مسیر یا نسخه را اصلاح کنید. از reset، clean، stash، تغییر شاخه یا جایگزینی فایل‌های محلی خودداری کنید.
- [ ] اگر aria2c نصب نیست، تست‌های مستقل را ادامه دهید و نیاز به بستهٔ Ubuntu با نام aria2 را گزارش کنید. نصب سیستمی را با مجوز مالک دستگاه انجام دهید.
- [ ] هیچ کلید، محتوای فایل محیطی، URL امضاشده، پروفایل، کوکی یا فایل نشست را در گزارش نگذارید.

## ۲. تست خودکار و انتقال واقعی بدون اینترنت عمومی

از ریشهٔ پروژه در یک شل اختصاصی اجرا کنید. اگر محدودیت سوکت ندارید، هیچ اصلاحی روی حلقهٔ رویداد لازم نیست.

```bash
set -e
umask 077
export CS7="$(mktemp -d)"
export DATABASE_URL="sqlite:///$CS7/qa.db" DATA_DIR="$CS7"
export DOWNLOAD_DIR="$CS7/downloads" LOG_DIR="$CS7/logs"
export POSTER_CACHE_DIR="$CS7/posters"
export LETTERBOXD_PROFILE_DIR="$CS7/letterboxd" ZARFILM_PROFILE_DIR="$CS7/zarfilm"
export RUNNER_ENABLED=false SCHEDULER_ENABLED=false SCHEDULER_FORCE_RUN=false
export ARIA2_RPC_URL=http://127.0.0.1:16871/jsonrpc
export ARIA2_RPC_SECRET="$(.venv/bin/python -c 'import secrets; print(secrets.token_hex(24))')"
export ZARFILM_DEBUG_PORT=19333
mkdir -p "$DOWNLOAD_DIR"
.venv/bin/python -m alembic upgrade head
.venv/bin/python -m alembic current
.venv/bin/python -m pytest -q -rs
(cd frontend && node --test tests/*.test.mjs && npm run build)
.venv/bin/python -m ops.smoke_downloads
.venv/bin/python -m ops.smoke_downloads --live
```

- [ ] revision برابر 71a0b7c301ad است. مسیر دیتابیس باید داخل CS7 باشد. هیچ migration یا downgrade روی دیتابیس شخصی اجرا نکنید.
- [ ] تست اول باید عبارت simulated RPC و تست دوم باید عبارت live aria2c را همراه PASS چاپ کند. تست دوم یک موتور خصوصی، سرور HTTP محلی و فایل تصادفی ۴ MiB دارد. به پروایدر یا رسانهٔ واقعی وابسته نیست.
- [ ] شروع فوری و لغو، بازگشت آیتم به WANTED، شروع صف، Pause و Resume، اندازه و SHA-256، دقیقاً یک MediaFile، حفظ وضعیت پس از دو چرخهٔ برنامه و توقف پردازهٔ خصوصی را تأیید کنید. این تست به‌تنهایی ری‌استارت وسط انتقال را اثبات نمی‌کند.

## ۳. محیط مرورگر و API جداگانه

دستورهای بعدی را در **همان شل مرحلهٔ ۲** اجرا کنید. ابتدا با ss آزاد بودن پورت‌های 16871، 19333، 18087، 5173 و 18787 را بررسی کنید. اگر 5173 متعلق به سرویس کاربر است، آن را متوقف نکنید. برای UI از یک پورت آزاد Vite و پروکسی پیش‌فرض به 8000 روی localhost استفاده کنید، به شرط آزاد بودن 8000. در این حالت پورت بک‌اند و API را به 8000 و VITE_API_BASE_URL را به /api تغییر دهید.

```bash
: "${CS7:?Run section 2 first}"
ss -ltn | grep -E ':(16871|19333|18087|5173|18787) ' || true
export API=http://127.0.0.1:18087/api
export RUNNER_ENABLED=true SCHEDULER_ENABLED=true
export SCHEDULER_POLL_INTERVAL_SECONDS=2
.venv/bin/python - <<'PY'
from app.bootstrap import load_all_models
from app.core.database import SessionLocal
from app.modules.library.models import LibraryItem
from app.modules.metadata.models import MediaWork, WorkType
from app.core.config import get_settings
from pathlib import Path
import os
assert get_settings().database_url == "sqlite:///" + str(Path(os.environ["CS7"])/"qa.db")
load_all_models()
with SessionLocal() as db:
    for n in range(1, 7):
        work = MediaWork(title=f"QA {n}", tmdb_id=900000+n, work_type=WorkType.MOVIE)
        row = LibraryItem(work=work)
        db.add(row)
        db.flush()
        print(work.title, "work_id", work.id, "library_item_id", row.id)
    db.commit()
PY
.venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 18087 --no-access-log >"$CS7/api.log" 2>&1 &
API_PID=$!
(cd frontend && VITE_API_BASE_URL="$API" exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort) >"$CS7/ui.log" 2>&1 &
UI_PID=$!
```

- [ ] صبر کنید تا GET /health و GET /api/downloads/settings موفق شوند. در DevTools بررسی کنید فرانت واقعاً با API تست حرف می‌زند. TestClient و app اصلی دو محیط متفاوت‌اند.
- [ ] در Download settings پوشهٔ CS7/downloads، ظرفیت ۱، سرعت ۵۱۲ KB/s، پرامپت فارسی، رزولوشن، کدک و حداقل و حداکثر حجم را ذخیره کنید. تنظیمات را بعد از reload و بعد از restart کنترل کنید. برای حداقل بزرگ‌تر از حداکثر پاسخ ۴۲۲ و برای مقصد ناموجود خطا انتظار می‌رود.
- [ ] برای محیط آزمایشی به‌جای فیلم‌های QA، یک فیلم با عنوان و سال دقیق از طریق UI یا POST /api/library/items با tmdb_id و work_type=MOVIE اضافه کنید. اگر TMDB در دسترس نبود، در همان دیتابیس موقت یک اثر شناخته‌شده مطابق نمونهٔ بالا بسازید. برای اسکرپ و درخواست مدل فقط از دادهٔ مجاز استفاده کنید.
- [ ] در محیط موقت از پروایدر آزمایشی مجاز استفاده کنید. برای استفاده از تنظیمات واقعی کاربر بدون کپی کلید، فقط تست خواندنی انتخاب کیفیت با مدل را از طریق برنامهٔ اصلی در صورت مجاز بودن مصرف اعتبار انجام دهید. هیچ دانلود یا تغییر پروایدر در محیط اصلی انجام نشود. در نبود مجوز یا اعتبار، آن مورد را BLOCKED گزارش کنید.

## ۴. ماتریس پذیرش زنده

برای تست‌های انتقال از نمونهٔ کوچک مجاز و مقصد موقت استفاده کنید. برای تست‌های خرابی روی HTTP یک سرور خصوصی با پشتیبانی Range و محدودیت سرعت بسازید. می‌توانید از الگوی live_transfer در ops/smoke_downloads.py استفاده کنید. فقط فایل تولیدشده را سرو کنید و هیچ‌گاه خود پوشهٔ پروژه یا پوشهٔ CS7 را به اشتراک نگذارید.

| شناسه | اقدام | انتظار |
|---|---|---|
| A01 | Find releases on Zarfilm برای عنوان و سال معلوم | تطبیق صحیح، تعداد نسخه، کیفیت و حجم. تفاوت DOM، نیاز به ورود و خطای شبکه را جدا ثبت کنید. |
| A02 | Smart با یک ترجیح قابل تشخیص و مدل فعال، Preview selection | method=smart، دلیل و شناسهٔ معتبر. تغییر تعداد وظایف صفر باشد. برگشت به Auto موفقیت مدل واقعی محسوب نمی‌شود. |
| A03 | در پروفایل تست مدل اول نامعتبر، مدل دوم سالم و سپس همه قطع | ابتدا مدل دوم، سپس method=auto و fallback=true. با Auto مستقیم نتیجه را مقایسه کنید. |
| A04 | ممنوعیت دوبله، الزام زیرنویس و سقف بسیار کوچک | در نبود گزینه، پیش‌نمایش ۴۰۹ و صف NEEDS_ACTION بدون addUri. حجم نامعلوم با حد حجم پذیرفته نشود. |
| A05 | دانلود مجاز دستی فوری و سپس لغو آخرین کار فعال | ACTIVE، سپس REMOVED. آیتم قبلاً WANTED یا ARCHIVED به وضعیت قبلی برگردد. فایل فیزیکی حذف نشود. |
| A06 | یک شبانه خارج از بازه، دو فوری با ظرفیت ۱ | شبانه بدون اسکرپ منتظر بماند. یک فوری فعال شود. فوری بعدی قبل از شبانهٔ منتظر اجرا شود. |
| A07 | شبانهٔ Smart با پروایدر قطع، تغییر تنظیمات پیش‌فرض و سپس باز کردن بازه | تنظیمات زمان ثبت برای کیفیت حفظ شود. لینک تازه هنگام آزاد شدن ظرفیت دریافت شود. در حالت مجاز فقط یک GID ساخته شود. |
| A08 | بازهٔ ۲۲ تا ۶، غیرفعال‌کردن شبانه و پایان بازه | آغاز در شب و توقف آغاز جدید در ساعت پایان. دانلود فعال و پایش آن ادامه یابد. ساعت سیستم را تغییر ندهید. برای بازکردن فوری بازه ساعت آغاز و پایان برابر باشد. |
| A09 | تکرار همان request_id و سپس درخواست مستقل همان آیتم | شناسهٔ یکسان برای تکرار، ۴۰۹ برای تعارض. وجود نسخهٔ قبلی نیاز به انتخاب صریح نسخهٔ اضافه دارد. |
| A10 | توقف کار قبل از آغاز، ادامه، توقف انتقال فعال، ادامه و لغو | کار متوقف‌شده ناخواسته آغاز نشود. Resume شبانه وابسته به ساعت و ظرفیت است. |
| A11 | انقضای لینک پیش از انتقال با صفر بایت و سپس ناپدیدشدن نسخهٔ دستی | در منبع قابل تازه‌سازی فقط همان نسخه دوباره پیدا شود. نسخهٔ مبهم یا متفاوت نیازمند اقدام کاربر است. برای URL مستقیم لینک حدس زده نشود. |
| A12 | قطع موقت سرویس، خطای پایدار و لغو حین backoff | زمان تلاش‌های بعدی ۳۰، ۱۲۰ و ۶۰۰ ثانیه. بعد از سقف یا لغو، ارسال مجدد خودکار وجود نداشته باشد. |
| A13 | قطع پاسخ addUri یا ری‌استارت بک‌اند حین انتقال | تطبیق با همان GID، بدون دانلود دوم. در ابهام NEEDS_ACTION، بدون ارسال کور. |
| A14 | ری‌استارت فقط موتور آزمایشی پس از ذخیرهٔ نشست، سپس هم‌زمان با API | ادامه از همان نشست و فایل کنترل. کار PAUSED خودکار ادامه پیدا نکند. نبود شواهد قطعی باید به بررسی دستی منجر شود. |
| A15 | مقصد آزمایشی ناپدیدشده یا غیرقابل نوشتن، حجم آزاد کم | عدم شروع یا توقف امن و خطای قابل فهم. از هارد شخصی استفاده نکنید و دیسک را پر نکنید. فقط محیط موقت با quota یا شبیه‌سازی. |
| A16 | تکمیل فایل و اختلال عمدی در ورود، سپس رفع خطا و Retry import | COMPLETED همراه FAILED، سپس IMPORTED و یک MediaFile روی همان آیتم. هیچ addUri جدیدی صادر نشود. |
| A17 | عنوان مبهم، سال نادرست، دو نسخهٔ دستی غیرقابل تشخیص | هیچ انتقال خودکار برای اثر یا نسخهٔ مشکوک شروع نشود. |
| A18 | بررسی UI، سلامت و محرمانگی | سرعت، زمان، روش انتخاب، خطا و وضعیت ورود درست نمایش داده شوند. سوابق تماشا ثابت و لاگ‌ها و پاسخ صف فاقد کلید، URL امضاشده و پرامپت خصوصی باشند. |

نمونهٔ ثبت شبانهٔ Auto از طریق API، فقط در دیتابیس تست و با شناسهٔ اثر مجاز. این نمونه در صورت باز بودن بازه ممکن است واقعاً دانلود کند.

```json
{
  "library_item_id": 7,
  "schedule": "night",
  "selection_mode": "auto",
  "request_id": "qa-07-first",
  "constraints": {
    "allow_dubbed": false,
    "require_persian_sub": true,
    "max_size_bytes": 1073741824
  }
}
```

مسیرها نسبت به API هستند. از POST /downloads و GET /downloads/{id}، سپس POST روی pause، resume، retry یا retry-import در ادامهٔ همان مسیر استفاده کنید. لغو با DELETE /downloads/{id} است. برای تست خارج از بازه، ابتدا GET /downloads/settings و سپس PUT کل تنظیمات با night_enabled=false انجام دهید. برای تست انتخاب مستقل از صف، POST /downloads/select-release فیلدهای work_id، mode و محدودیت‌های سطح اول را می‌گیرد.

## ۵. گزارش و خاتمه

- [ ] فقط پردازه‌های ساخته‌شده در این آزمایش را با PID خودشان متوقف کنید. برای موتور موقت اگر برنامه آن را ساخته، فقط RPC خصوصی روی پورت 16871 با رمز همان شل را برای shutdown به کار ببرید. هیچ سرویس عمومی را متوقف نکنید. پوشهٔ تست را تا تأیید کاربر نگه دارید.
- [ ] نتیجهٔ هر ردیف را PASS، FAIL یا BLOCKED بنویسید. موارد اجرا نشده را موفق علامت نزنید. برای شکست، قدم بازتولید، انتظار، نتیجهٔ واقعی، شناسهٔ تست، وضعیت DB و خطای پاک‌سازی‌شده را ثبت کنید.
- [ ] گزارش نهایی را در docs/progress/phase-7-live-results.md ذخیره کنید. میزان مصرف شبکه، تعداد فراخوانی واقعی مدل و مسیر محیط تست را بنویسید. نقصی که باعث اثر اشتباه، دانلود تکراری، از دست رفتن فایل یا افشای کلید می‌شود مانع تأیید فاز است.

## بازآزمایی A18 بعد از اصلاح

[گزارش اجرای اول](phase-7-live-results.md) را حفظ کنید. برای بازآزمایی فقط A18 روی همان نسخهٔ کاری، با دسترسی loopback و aria2c در PATH دستور زیر را اجرا کنید. اگر از بستهٔ موقت اجرای قبل استفاده می‌کنید، این دستورها از ریشهٔ مخزن آماده‌اند.

```bash
(
  set -e
  base=/tmp/cinemashelf-phase7.xMrGVkvy/aria/usr
  if ! command -v aria2c >/dev/null && test -x "$base/bin/aria2c"; then
    export PATH="$base/bin:$PATH"
    export LD_LIBRARY_PATH="$base/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
  fi
  .venv/bin/python -m ops.smoke_downloads --live
)
```

انتظار هر دو پیام `PASS: A18 controlled HTTP 403, engine output and queue` و `PASS: live aria2c` است. این آزمون پردازهٔ جدید با گزینه‌های مشترک برنامه راه می‌اندازد و هر دو جریان خروجی را برای نشانگر ساختگی بررسی می‌کند. پاسخ ۴۰۳ باید به NEEDS_ACTION و link_expired برسد. نتیجه را با تاریخ در انتهای گزارش مستقل اضافه کنید. اگر موتور دیگری خارج از CinemaShelf اجرا می‌شود، تنظیم کنسول و مقصدهای لاگ آن را جداگانه تأیید کنید. اجرای مجدد اسکریپت قدیمی با گزینه‌های پیش‌فرض موتور، اصلاح داخل این مخزن را تست نمی‌کند.
