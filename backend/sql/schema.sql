-- ============================================================
-- دفتر حساب الجبنة — الجداول الكاملة والعلاقات بينها
-- نفّذ الملف ده كامل في: Neon → مشروعك → SQL Editor → Run
-- ============================================================

-- جدول الأصناف (المنتجات)
CREATE TABLE IF NOT EXISTS products (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  category    TEXT,
  unit        TEXT,
  status      TEXT DEFAULT 'Active',
  warehouse   TEXT NOT NULL DEFAULT 'cold', -- 'cold' = غرفة التبريد (بيظهر في الفواتير) | 'raw' = مخزن الخامات (بيتسحب منه في التصنيع)
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول المخزون اليومي
CREATE TABLE IF NOT EXISTS inventory_daily (
  id             TEXT PRIMARY KEY,
  product_id     TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  inventory_date DATE NOT NULL,
  opening_qty    NUMERIC(12,2) NOT NULL DEFAULT 0,
  received_qty   NUMERIC(12,2) NOT NULL DEFAULT 0,
  issued_qty     NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_qty      NUMERIC(12,2) NOT NULL DEFAULT 0,
  remaining_qty  NUMERIC(12,2) NOT NULL DEFAULT 0,
  actual_qty     NUMERIC(12,2), -- الجرد الفعلي اليدوي؛ لو موجود هو اللي بيترحل كرصيد أول لليوم التالي
  created_at     TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE(product_id, inventory_date)
);

-- جدول المستخدمين
CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  username    TEXT UNIQUE NOT NULL,
  password    TEXT NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول العملاء
CREATE TABLE IF NOT EXISTS clients (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT,
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول الفواتير (كل فاتورة تخص عميل واحد)
CREATE TABLE IF NOT EXISTS invoices (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  date        TIMESTAMP NOT NULL DEFAULT NOW(),
  total       NUMERIC(12,2) NOT NULL DEFAULT 0,
  raw_text    TEXT,                      -- النص الأصلي لو جاية من واتساب
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول أصناف كل فاتورة (سطر لكل صنف داخل الفاتورة)
CREATE TABLE IF NOT EXISTS invoice_items (
  id            TEXT PRIMARY KEY,
  invoice_id    TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id    TEXT REFERENCES products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,   -- اسم الصنف وقت البيع (يفضل ثابت حتى لو الصنف اتغيّر اسمه بعدين)
  quantity      NUMERIC(12,2) NOT NULL DEFAULT 1,
  unit_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
  subtotal      NUMERIC(12,2) NOT NULL DEFAULT 0
);

-- جدول الدفعات (كل دفعة تخص عميل واحد)
CREATE TABLE IF NOT EXISTS payments (
  id          TEXT PRIMARY KEY,
  client_id   TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  date        TIMESTAMP NOT NULL DEFAULT NOW(),
  amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  note        TEXT
);

-- فهارس لتسريع البحث بالعميل / بالفاتورة
CREATE INDEX IF NOT EXISTS idx_invoices_client_id      ON invoices(client_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_product_id ON invoice_items(product_id);
CREATE INDEX IF NOT EXISTS idx_payments_client_id       ON payments(client_id);

-- جدول وجبات التصنيع (كل وجبة بتسحب خامات من "مخزن الخامات" وبتنتج صنف في "غرفة التبريد")
CREATE TABLE IF NOT EXISTS production_batches (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  date                  TIMESTAMP NOT NULL DEFAULT NOW(),
  output_product_id     TEXT REFERENCES products(id) ON DELETE SET NULL,
  output_product_name   TEXT,
  output_quantity       NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes                 TEXT,
  created_at            TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول الخامات المستخدمة في كل وجبة تصنيع
CREATE TABLE IF NOT EXISTS production_batch_items (
  id            TEXT PRIMARY KEY,
  batch_id      TEXT NOT NULL REFERENCES production_batches(id) ON DELETE CASCADE,
  product_id    TEXT REFERENCES products(id) ON DELETE SET NULL,
  product_name  TEXT NOT NULL,
  quantity      NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_production_batch_items_batch_id ON production_batch_items(batch_id);

-- جدول العمال
CREATE TABLE IF NOT EXISTS workers (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  daily_wage  NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول تسجيل حضور العمال (كل يوم حضور بيسجل رصيد له بقيمة أجره اليومي وقتها)
CREATE TABLE IF NOT EXISTS worker_attendance (
  id           TEXT PRIMARY KEY,
  worker_id    TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  date         TIMESTAMP NOT NULL DEFAULT NOW(),
  wage_amount  NUMERIC(12,2) NOT NULL DEFAULT 0,
  note         TEXT,
  created_at   TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول دفعات العمال (بتتخصم من رصيد العامل، وبتتسجل تلقائي كمصروف في الخزنة)
CREATE TABLE IF NOT EXISTS worker_payments (
  id          TEXT PRIMARY KEY,
  worker_id   TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
  date        TIMESTAMP NOT NULL DEFAULT NOW(),
  amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  note        TEXT
);

-- جدول حركة الخزنة اليومية (مصروفات ووارد؛ الوارد له صورتين: نقدي أو محفظة)
CREATE TABLE IF NOT EXISTS till_transactions (
  id          TEXT PRIMARY KEY,
  date        TIMESTAMP NOT NULL DEFAULT NOW(),
  type        TEXT NOT NULL,              -- 'income' | 'expense'
  source      TEXT NOT NULL DEFAULT 'cash', -- 'cash' (نقدي) | 'wallet' (محفظة)
  amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
  note        TEXT,
  ref_type    TEXT,                       -- 'client_payment' | 'worker_payment' | NULL (يدوي)
  ref_id      TEXT
);

CREATE INDEX IF NOT EXISTS idx_worker_attendance_worker_id ON worker_attendance(worker_id);
CREATE INDEX IF NOT EXISTS idx_worker_payments_worker_id   ON worker_payments(worker_id);
CREATE INDEX IF NOT EXISTS idx_till_transactions_date      ON till_transactions(date);

-- جدول صرف البضاعة (كل سجل = شخص واحد حمّل بضاعة في يوم معيّن)
CREATE TABLE IF NOT EXISTS dispatch_records (
  id             TEXT PRIMARY KEY,
  person_name    TEXT NOT NULL,
  dispatch_date  DATE NOT NULL,
  notes          TEXT,
  created_at     TIMESTAMP NOT NULL DEFAULT NOW()
);

-- جدول أصناف كل سجل صرف (سطر لكل صنف: المحمّل / المردود / المباع)
CREATE TABLE IF NOT EXISTS dispatch_items (
  id             TEXT PRIMARY KEY,
  dispatch_id    TEXT NOT NULL REFERENCES dispatch_records(id) ON DELETE CASCADE,
  product_id     TEXT REFERENCES products(id) ON DELETE SET NULL,
  product_name   TEXT NOT NULL,
  dispatched_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
  returned_qty   NUMERIC(12,2) NOT NULL DEFAULT 0,
  sold_qty       NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_dispatch_records_date     ON dispatch_records(dispatch_date);
CREATE INDEX IF NOT EXISTS idx_dispatch_items_dispatch_id ON dispatch_items(dispatch_id);
-- ملحوظة: اللي بيتخصم فعليًا من مخزون غرفة التبريد (inventory_daily.issued_qty) هو عمود sold_qty (المباع) بس.
-- الفرق (المحمّل - المردود - المباع) بيتحسب كـ"عجز" في الواجهة ومش بيتخصم تاني من المخزون لوحده.

-- ============================================================
-- شرح العلاقات (Relationships)
-- ============================================================
-- clients (1) ---< invoices (كثير)        عميل واحد له فواتير كتير
-- invoices (1) ---< invoice_items (كثير)  فاتورة واحدة فيها أصناف كتير
-- products (1) ---< invoice_items (كثير)  الصنف الواحد ممكن يتباع في فواتير كتير
-- clients (1) ---< payments (كثير)        عميل واحد له دفعات كتير
--
-- ON DELETE CASCADE: لو مسحت عميل، هتتمسح فواتيره ودفعاته أوتوماتيك.
-- ON DELETE SET NULL: لو مسحت صنف، الفواتير القديمة اللي بيعته فيها تفضل زي
-- ما هي (لأن اسم وسعر الصنف وقت البيع محفوظين في invoice_items بالفعل).
-- ============================================================
