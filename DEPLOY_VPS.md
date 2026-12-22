# نشر سهرة على VPS (Ubuntu 24.04)

هذه الخطوات تنشر **واجهة API فقط**. لا تعتبر التطبيق مكتملاً بعد؛ واجهة React ما زالت تحتاج استبدال طبقة البيانات المحلية قبل توجيه المستخدمين إلى هذا السيرفر.

## 1) المتطلبات قبل التشغيل

- Docker Engine و Docker Compose plugin.
- MongoDB بعنوان اتصال يدعم Replica Set أو MongoDB Atlas؛ معاملات المحفظة تحتاج ذلك.
- اسم نطاق يشير إلى عنوان الـ VPS لاستخدام HTTPS.
- لا تضع أي كلمة مرور أو مفتاح سري داخل GitHub أو ملفات الواجهة.

## 2) إعداد متغيرات السيرفر

من داخل مجلد المشروع على الـ VPS:

```bash
cp backend/.env.example backend/.env
nano backend/.env
```

املأ القيم التالية على السيرفر فقط:

- `MONGODB_URI`: رابط قاعدة بيانات MongoDB مع بيانات الاتصال.
- `JWT_SECRET`: قيمة عشوائية طويلة لا تقل عن 32 حرفًا.
- `CORS_ORIGINS`: أصل الواجهة بالضبط، مثل `https://app.example.com`، بدون شرطة مائلة في النهاية.
- `OWNER_BOOTSTRAP_SECRET`: قيمة عشوائية مؤقتة طويلة لإنشاء حساب المالك مرة واحدة.

أنشئ القيم العشوائية على السيرفر باستخدام:

```bash
openssl rand -hex 48
```

استخدم ناتجًا منفصلًا لكل من `JWT_SECRET` و `OWNER_BOOTSTRAP_SECRET`. لا ترسل القيم في المحادثات ولا تحفظها في المستودع.

ثم احمِ الملف:

```bash
chmod 600 backend/.env
```

## 3) تشغيل API

```bash
docker compose build --no-cache
docker compose up -d
docker compose ps
docker compose logs -f sahra-api
```

اختبر الصحة من داخل الـ VPS:

```bash
curl -fsS http://127.0.0.1:3000/api/health
```

النتيجة المتوقعة:

```json
{"ok":true,"service":"sahra-api"}
```

المنفذ مربوط على localhost فقط عمدًا. لا تفتحه للعامة قبل وضع Reverse Proxy مع HTTPS.

## 4) إنشاء حساب المالك

بعد التأكد من إعداد MongoDB وCORS، نفّذ طلب `POST /api/auth/bootstrap-owner` من جلسة آمنة على السيرفر مع:
- ترويسة `x-owner-bootstrap-secret` التي تطابق القيمة المؤقتة في البيئة.
- `email` و `displayName` و `password` في JSON.

بعد نجاح إنشاء المالك، احذف `OWNER_BOOTSTRAP_SECRET` من `backend/.env` ثم أعد تشغيل الحاوية:

```bash
docker compose up -d --force-recreate
```

لا تنفّذ طلب إنشاء المالك من متصفح عام ولا تشارك كلمة المرور أو السر.

## 5) ما الذي لا يزال يمنع إطلاق التطبيق؟

- `frontend/src/lib/db.js` ما زال يستدعي التخزين المحلي صراحةً؛ لا تغيّر `VITE_API_BASE` في الإنتاج قبل بناء طبقة التوافق.
- واجهة CRUD الحالية لا تغطي كل عمليات التطبيق ولا المشاركة العامة/المشتركة ولا كل صلاحيات الغرف.
- ربط LiveKit في الواجهة، المراسلة الفورية، تخزين الصور، والشحن والسحب ما زالت تحتاج تكاملًا واختبارات.
- لا توجد حتى الآن عملية ترحيل موثوقة لحسابات المستخدمين وأرصدتهم القديمة. لا يتم تحويل سجلات الرصيد القديمة تلقائيًا إلى أرصدة قابلة للصرف.

## 6) أوامر إدارة الخدمة

```bash
docker compose logs --tail=200 sahra-api
docker compose restart sahra-api
docker compose down
```

لا تستخدم `docker compose down -v`؛ قد يحذف وحدات تخزين إذا أضيفت لاحقًا.
