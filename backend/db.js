// backend/db.js
const { randomUUID } = require('crypto');

let pool;

function getPool() {
    if (!pool) {
        if (!process.env.DATABASE_URL) {
            throw new Error('DATABASE_URL مش موجود. راجع ملف .env محلياً أو إعدادات Vercel.');
        }

        if (process.env.VERCEL) {
            const { Pool } = require('@neondatabase/serverless');
            pool = new Pool({
                connectionString: process.env.DATABASE_URL,
            });
        } else {
            const { Pool } = require('pg');
            pool = new Pool({
                connectionString: process.env.DATABASE_URL,
                ssl: process.env.DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
            });
        }
    }
    return pool;
}

let _schemaEnsured = false;
async function ensureSchema() {
    // مكانتش محتاجة تتنفذ في كل ريكوست؛ الجدول بيتعمل مرة واحدة بس لكل نسخة سيرفر شغالة (cold start)،
    // وده كان بيسبب بطء ملحوظ خصوصًا في غرفة التبريد ومخزن الخامات لأن كل طلب كان بينفذ كل جمل
    // CREATE TABLE / ALTER TABLE دي قبل ما يجيب أي بيانات.
    if (_schemaEnsured) return;
    const p = getPool();
    await p.query(`
    CREATE TABLE IF NOT EXISTS products (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      category    TEXT,
      unit        TEXT,
      status      TEXT DEFAULT 'Active',
      warehouse   TEXT NOT NULL DEFAULT 'cold',
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    );
    ALTER TABLE products ADD COLUMN IF NOT EXISTS warehouse TEXT NOT NULL DEFAULT 'cold';
    ALTER TABLE products ADD COLUMN IF NOT EXISTS sort_order INTEGER;
    CREATE TABLE IF NOT EXISTS inventory_daily (
      id             TEXT PRIMARY KEY,
      product_id     TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      inventory_date DATE NOT NULL,
      opening_qty    NUMERIC(12,2) NOT NULL DEFAULT 0,
      received_qty   NUMERIC(12,2) NOT NULL DEFAULT 0,
      issued_qty     NUMERIC(12,2) NOT NULL DEFAULT 0,
      total_qty      NUMERIC(12,2) NOT NULL DEFAULT 0,
      remaining_qty  NUMERIC(12,2) NOT NULL DEFAULT 0,
      actual_qty     NUMERIC(12,2),
      created_at     TIMESTAMP NOT NULL DEFAULT NOW(),
      UNIQUE(product_id, inventory_date)
    );
    ALTER TABLE inventory_daily ADD COLUMN IF NOT EXISTS actual_qty NUMERIC(12,2);
    CREATE TABLE IF NOT EXISTS users (
      id          TEXT PRIMARY KEY,
      username    TEXT UNIQUE NOT NULL,
      password    TEXT NOT NULL,
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS clients (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      phone       TEXT,
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id          TEXT PRIMARY KEY,
      client_id   TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      date        TIMESTAMP NOT NULL DEFAULT NOW(),
      total       NUMERIC(12,2) NOT NULL DEFAULT 0,
      raw_text    TEXT,
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS invoice_items (
      id            TEXT PRIMARY KEY,
      invoice_id    TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
      product_id    TEXT REFERENCES products(id) ON DELETE SET NULL,
      product_name  TEXT NOT NULL,
      quantity      NUMERIC(12,2) NOT NULL DEFAULT 1,
      unit_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
      subtotal      NUMERIC(12,2) NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS payments (
      id          TEXT PRIMARY KEY,
      client_id   TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      date        TIMESTAMP NOT NULL DEFAULT NOW(),
      amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
      note        TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_invoices_client_id      ON invoices(client_id);
    CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_invoice_items_product_id ON invoice_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_payments_client_id       ON payments(client_id);
    CREATE TABLE IF NOT EXISTS suppliers (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      phone       TEXT,
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS supplier_invoices (
      id           TEXT PRIMARY KEY,
      supplier_id  TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      date         TIMESTAMP NOT NULL DEFAULT NOW(),
      total        NUMERIC(12,2) NOT NULL DEFAULT 0,
      notes        TEXT,
      created_at   TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS supplier_invoice_items (
      id            TEXT PRIMARY KEY,
      invoice_id    TEXT NOT NULL REFERENCES supplier_invoices(id) ON DELETE CASCADE,
      product_id    TEXT REFERENCES products(id) ON DELETE SET NULL,
      product_name  TEXT NOT NULL,
      quantity      NUMERIC(12,2) NOT NULL DEFAULT 1,
      unit_price    NUMERIC(12,2) NOT NULL DEFAULT 0,
      subtotal      NUMERIC(12,2) NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS supplier_payments (
      id           TEXT PRIMARY KEY,
      supplier_id  TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE,
      date         TIMESTAMP NOT NULL DEFAULT NOW(),
      amount       NUMERIC(12,2) NOT NULL DEFAULT 0,
      note         TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_supplier_invoices_supplier_id ON supplier_invoices(supplier_id);
    CREATE INDEX IF NOT EXISTS idx_supplier_invoice_items_invoice_id ON supplier_invoice_items(invoice_id);
    CREATE INDEX IF NOT EXISTS idx_supplier_invoice_items_product_id ON supplier_invoice_items(product_id);
    CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier_id ON supplier_payments(supplier_id);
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
    CREATE TABLE IF NOT EXISTS production_batch_items (
      id            TEXT PRIMARY KEY,
      batch_id      TEXT NOT NULL REFERENCES production_batches(id) ON DELETE CASCADE,
      product_id    TEXT REFERENCES products(id) ON DELETE SET NULL,
      product_name  TEXT NOT NULL,
      quantity      NUMERIC(12,2) NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_production_batch_items_batch_id ON production_batch_items(batch_id);
    CREATE TABLE IF NOT EXISTS workers (
      id          TEXT PRIMARY KEY,
      name        TEXT NOT NULL,
      daily_wage  NUMERIC(12,2) NOT NULL DEFAULT 0,
      created_at  TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS worker_attendance (
      id           TEXT PRIMARY KEY,
      worker_id    TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      date         TIMESTAMP NOT NULL DEFAULT NOW(),
      wage_amount  NUMERIC(12,2) NOT NULL DEFAULT 0,
      note         TEXT,
      created_at   TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS worker_payments (
      id          TEXT PRIMARY KEY,
      worker_id   TEXT NOT NULL REFERENCES workers(id) ON DELETE CASCADE,
      date        TIMESTAMP NOT NULL DEFAULT NOW(),
      amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
      note        TEXT
    );
    CREATE TABLE IF NOT EXISTS till_transactions (
      id          TEXT PRIMARY KEY,
      date        TIMESTAMP NOT NULL DEFAULT NOW(),
      type        TEXT NOT NULL,
      source      TEXT NOT NULL DEFAULT 'cash',
      amount      NUMERIC(12,2) NOT NULL DEFAULT 0,
      note        TEXT,
      ref_type    TEXT,
      ref_id      TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_worker_attendance_worker_id ON worker_attendance(worker_id);
    CREATE INDEX IF NOT EXISTS idx_worker_payments_worker_id   ON worker_payments(worker_id);
    CREATE INDEX IF NOT EXISTS idx_till_transactions_date      ON till_transactions(date);
    CREATE TABLE IF NOT EXISTS dispatch_records (
      id             TEXT PRIMARY KEY,
      person_name    TEXT NOT NULL,
      dispatch_date  DATE NOT NULL,
      notes          TEXT,
      created_at     TIMESTAMP NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS dispatch_items (
      id             TEXT PRIMARY KEY,
      dispatch_id    TEXT NOT NULL REFERENCES dispatch_records(id) ON DELETE CASCADE,
      product_id     TEXT REFERENCES products(id) ON DELETE SET NULL,
      product_name   TEXT NOT NULL,
      dispatched_qty NUMERIC(12,2) NOT NULL DEFAULT 0,
      returned_qty   NUMERIC(12,2) NOT NULL DEFAULT 0,
      sold_qty       NUMERIC(12,2) NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_dispatch_records_date      ON dispatch_records(dispatch_date);
    CREATE INDEX IF NOT EXISTS idx_dispatch_items_dispatch_id ON dispatch_items(dispatch_id);
  `);
    // لأي صنف قديم لسه من غير ترتيب مخصص، اديله ترتيب افتراضي حسب تاريخ الإضافة (مرة واحدة بس)
    await p.query(`
    WITH ranked AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY warehouse ORDER BY created_at ASC) AS rn
      FROM products WHERE sort_order IS NULL
    )
    UPDATE products SET sort_order = ranked.rn * 10
    FROM ranked WHERE products.id = ranked.id;
  `);
    _schemaEnsured = true;
}

const numOr0 = (v) => (v === null || v === undefined || v === '' || isNaN(parseFloat(v)) ? 0 : parseFloat(v));
const mapProduct = (r) => ({ id: r.id, name: r.name, category: r.category || '', unit: r.unit || '', status: r.status || 'Active', warehouse: r.warehouse || 'cold' });
const mapClientBase = (r) => ({ id: r.id, name: r.name, phone: r.phone || '' });

/* ---------------- auth ---------------- */
async function login(username, password) {
    await ensureSchema();
    const r = await getPool().query('SELECT * FROM users WHERE username=$1 AND password=$2', [username, password]);
    return r.rows[0] || null;
}

/* ---------------- products ---------------- */
async function listProducts() {
    await ensureSchema();
    const r = await getPool().query('SELECT * FROM products ORDER BY sort_order ASC NULLS LAST, created_at ASC');
    return r.rows.map(mapProduct);
}
async function createProduct({ name, category, unit, status, warehouse }) {
    await ensureSchema();
    const id = randomUUID();
    const n = (name !== undefined && name !== null) ? name.trim() : 'صنف جديد';
    const wh = warehouse === 'raw' ? 'raw' : 'cold';
    const maxR = await getPool().query('SELECT COALESCE(MAX(sort_order),0) AS m FROM products WHERE warehouse=$1', [wh]);
    const nextOrder = numOr0(maxR.rows[0].m) + 10;
    const r = await getPool().query(
        'INSERT INTO products (id, name, category, unit, status, warehouse, sort_order) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [id, n, category || '', unit || '', status || 'Active', wh, nextOrder]
    );
    return mapProduct(r.rows[0]);
}
// إعادة ترتيب الأصناف: بياخد مصفوفة IDs بالترتيب الجديد المطلوب وبيسجله في العمود sort_order
async function reorderProducts(orderedIds) {
    await ensureSchema();
    if (!Array.isArray(orderedIds) || !orderedIds.length) return [];
    const p = getPool();
    const client = await p.connect();
    try {
        await client.query('BEGIN');
        for (let idx = 0; idx < orderedIds.length; idx++) {
            await client.query('UPDATE products SET sort_order=$1 WHERE id=$2', [(idx + 1) * 10, orderedIds[idx]]);
        }
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
    return listProducts();
}
async function updateProduct(id, fields) {
    await ensureSchema();
    const sets = [];
    const vals = [];
    let i = 1;
    if (fields.name !== undefined) {
        sets.push(`name=$${i++}`);
        vals.push(fields.name);
    }
    if (fields.category !== undefined) {
        sets.push(`category=$${i++}`);
        vals.push(fields.category);
    }
    if (fields.unit !== undefined) {
        sets.push(`unit=$${i++}`);
        vals.push(fields.unit);
    }
    if (fields.status !== undefined) {
        sets.push(`status=$${i++}`);
        vals.push(fields.status);
    }
    if (fields.warehouse !== undefined) {
        sets.push(`warehouse=$${i++}`);
        vals.push(fields.warehouse === 'raw' ? 'raw' : 'cold');
    }

    if (!sets.length) {
        const r = await getPool().query('SELECT * FROM products WHERE id=$1', [id]);
        return r.rows[0] ? mapProduct(r.rows[0]) : null;
    }
    vals.push(id);
    const r = await getPool().query(`UPDATE products SET ${sets.join(',')} WHERE id=$${i} RETURNING *`, vals);
    return r.rows[0] ? mapProduct(r.rows[0]) : null;
}
async function deleteProduct(id) {
    await ensureSchema();
    await getPool().query('DELETE FROM products WHERE id=$1', [id]);
}

/* ---------------- inventory ---------------- */
function getPreviousDayOpeningQty(previousRow) {
    if (!previousRow) return 0;
    return (previousRow.actual_qty !== null && previousRow.actual_qty !== undefined) ? numOr0(previousRow.actual_qty) : numOr0(previousRow.remaining_qty);
}

async function getInventory(date) {
    await ensureSchema();
    const p = getPool();
    const targetDate = date || new Date().toISOString().split('T')[0];
    const yesterday = new Date(targetDate);
    yesterday.setDate(yesterday.getDate() - 1);
    const yDate = yesterday.toISOString().split('T')[0];

    // بدل ما كنا بنعمل لكل صنف 2-3 استعلامات لوحده بالتتابع (بطء شديد لما عدد الأصناف يكبر)،
    // بنجيب كل حاجة محتاجينها بـ 3 استعلامات إجمالاً بس، وبعدين نحسب في الميموري.
    const [products, todayRowsR, yRowsR] = await Promise.all([
        listProducts(),
        p.query('SELECT * FROM inventory_daily WHERE inventory_date=$1', [targetDate]),
        p.query('SELECT product_id, remaining_qty, actual_qty FROM inventory_daily WHERE inventory_date=$1', [yDate]),
    ]);

    const todayByProduct = {};
    for (const row of todayRowsR.rows) todayByProduct[row.product_id] = row;
    const yByProduct = {};
    for (const row of yRowsR.rows) yByProduct[row.product_id] = row;

    const toInsert = [];
    const toUpdate = [];
    for (const prod of products) {
        const openingQty = getPreviousDayOpeningQty(yByProduct[prod.id]);
        const row = todayByProduct[prod.id];
        if (!row) {
            toInsert.push({ id: randomUUID(), productId: prod.id, openingQty });
        } else {
            const received = numOr0(row.received_qty);
            const issued = numOr0(row.issued_qty);
            const total = openingQty + received;
            const remaining = total - issued;
            const currentOpening = numOr0(row.opening_qty);
            if (currentOpening !== openingQty || numOr0(row.total_qty) !== total || numOr0(row.remaining_qty) !== remaining) {
                toUpdate.push({ id: row.id, openingQty, total, remaining });
            }
        }
    }

    if (toInsert.length) {
        const values = [];
        const params = [];
        toInsert.forEach((r, idx) => {
            const base = idx * 4;
            values.push(`($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 4},$${base + 4})`);
            params.push(r.id, r.productId, targetDate, r.openingQty);
        });
        await p.query(
            `INSERT INTO inventory_daily (id, product_id, inventory_date, opening_qty, total_qty, remaining_qty) VALUES ${values.join(',')}`,
            params
        );
    }
    if (toUpdate.length) {
        await Promise.all(toUpdate.map((r) =>
            p.query('UPDATE inventory_daily SET opening_qty=$1, total_qty=$2, remaining_qty=$3 WHERE id=$4', [r.openingQty, r.total, r.remaining, r.id])
        ));
    }

    const res = await p.query(`
        SELECT i.*, p.name as product_name 
        FROM inventory_daily i 
        JOIN products p ON i.product_id = p.id 
        WHERE i.inventory_date = $1
        ORDER BY p.sort_order ASC NULLS LAST, p.created_at ASC
    `, [targetDate]);
    return res.rows.map((row) => ({
        ...row,
        deficit: (row.actual_qty !== null && row.actual_qty !== undefined) ? numOr0(row.remaining_qty) - numOr0(row.actual_qty) : null,
    }));
}

async function updateInventory(id, fields) {
    await ensureSchema();
    const r = await getPool().query('SELECT * FROM inventory_daily WHERE id=$1', [id]);
    if (r.rows.length === 0) return null;
    const item = r.rows[0];

    const opening = numOr0(item.opening_qty);
    const received = fields.received_qty !== undefined ? numOr0(fields.received_qty) : numOr0(item.received_qty);
    const issued = fields.issued_qty !== undefined ? numOr0(fields.issued_qty) : numOr0(item.issued_qty);
    let actual = item.actual_qty !== null && item.actual_qty !== undefined ? numOr0(item.actual_qty) : null;
    if (fields.actual_qty !== undefined) {
        actual = (fields.actual_qty === '' || fields.actual_qty === null) ? null : numOr0(fields.actual_qty);
    }

    const total = opening + received;
    const remaining = total - issued;

    const res = await getPool().query(
        'UPDATE inventory_daily SET opening_qty=$1, received_qty=$2, issued_qty=$3, total_qty=$4, remaining_qty=$5, actual_qty=$6 WHERE id=$7 RETURNING *', [opening, received, issued, total, remaining, actual, id]
    );
    const row = res.rows[0];
    return {...row, deficit: actual !== null ? remaining - actual : null };
}

/* ---------------- clients ---------------- */
async function createClient({ name, phone }) {
    await ensureSchema();
    const id = randomUUID();
    const n = (name || '').trim();
    const r = await getPool().query(
        'INSERT INTO clients (id, name, phone) VALUES ($1,$2,$3) RETURNING *', [id, n, phone || '']
    );
    return {...mapClientBase(r.rows[0]), invoices: [], payments: [] };
}
async function updateClient(id, fields) {
    await ensureSchema();
    const sets = [];
    const vals = [];
    let i = 1;
    if (fields.name !== undefined) {
        sets.push(`name=$${i++}`);
        vals.push(fields.name);
    }
    if (fields.phone !== undefined) {
        sets.push(`phone=$${i++}`);
        vals.push(fields.phone);
    }
    if (!sets.length) {
        const r = await getPool().query('SELECT * FROM clients WHERE id=$1', [id]);
        return r.rows[0] ? mapClientBase(r.rows[0]) : null;
    }
    vals.push(id);
    const r = await getPool().query(`UPDATE clients SET ${sets.join(',')} WHERE id=$${i} RETURNING *`, vals);
    return r.rows[0] ? mapClientBase(r.rows[0]) : null;
}
async function deleteClient(id) {
    await ensureSchema();
    await getPool().query('DELETE FROM clients WHERE id=$1', [id]);
}

/* ---------------- inventory helpers (transactional) ---------------- */
// Ensures an inventory_daily row exists for (productId, dateStr) inside an open transaction/client,
// creating it (carrying over yesterday's actual_qty if entered, else calculated remaining_qty) if missing.
async function ensureInventoryRowTx(client, productId, dateStr) {
    const r = await client.query('SELECT * FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [productId, dateStr]);
    if (r.rows.length) return r.rows[0];

    const yesterday = new Date(dateStr);
    yesterday.setDate(yesterday.getDate() - 1);
    const yDate = yesterday.toISOString().split('T')[0];
    const yRes = await client.query('SELECT remaining_qty, actual_qty FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [productId, yDate]);
    let openingQty = 0;
    if (yRes.rows[0]) {
        const y = yRes.rows[0];
        openingQty = (y.actual_qty !== null && y.actual_qty !== undefined) ? numOr0(y.actual_qty) : numOr0(y.remaining_qty);
    }

    const ins = await client.query(
        'INSERT INTO inventory_daily (id, product_id, inventory_date, opening_qty, total_qty, remaining_qty) VALUES ($1,$2,$3,$4,$4,$4) RETURNING *', [randomUUID(), productId, dateStr, openingQty]
    );
    return ins.rows[0];
}
// Adds (or subtracts, if qty is negative) `qty` to issued_qty for (productId, dateStr) and recomputes remaining_qty.
async function adjustIssuedQtyTx(client, productId, dateStr, qty) {
    if (!productId || !qty) return;
    await ensureInventoryRowTx(client, productId, dateStr);
    await client.query(`
        UPDATE inventory_daily
        SET issued_qty = GREATEST(issued_qty + $1, 0),
            remaining_qty = (opening_qty + received_qty) - GREATEST(issued_qty + $1, 0)
        WHERE product_id=$2 AND inventory_date=$3
    `, [qty, productId, dateStr]);
}
// Adds (or subtracts, if qty is negative) `qty` to received_qty for (productId, dateStr) and recomputes total/remaining.
// Used when a manufacturing batch produces finished stock into غرفة التبريد.
async function adjustReceivedQtyTx(client, productId, dateStr, qty) {
    if (!productId || !qty) return;
    await ensureInventoryRowTx(client, productId, dateStr);
    await client.query(`
        UPDATE inventory_daily
        SET received_qty = GREATEST(received_qty + $1, 0),
            total_qty = opening_qty + GREATEST(received_qty + $1, 0),
            remaining_qty = (opening_qty + GREATEST(received_qty + $1, 0)) - issued_qty
        WHERE product_id=$2 AND inventory_date=$3
    `, [qty, productId, dateStr]);
}

/* ---------------- invoices ---------------- */
async function createInvoice(clientId, { items, rawText }) {
    await ensureSchema();
    const list = Array.isArray(items) ? items : [];
    if (!list.length) throw new Error('لا يوجد أصناف للفاتورة');
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const invoiceId = randomUUID();
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];
        let total = 0;
        const itemRows = [];
        for (const it of list) {
            let product = null;
            if (it.productId) {
                const pr = await client.query('SELECT * FROM products WHERE id=$1', [it.productId]);
                product = pr.rows[0];
            }
            const quantity = numOr0(it.quantity) || 1;
            const unitPrice = numOr0(it.unitPrice);
            const subtotal = Math.round(quantity * unitPrice * 100) / 100;
            total += subtotal;
            itemRows.push({
                id: randomUUID(),
                productId: product ? product.id : null,
                productName: product ? product.name : (it.productName || 'صنف غير معروف'),
                quantity,
                unitPrice,
                subtotal,
            });
        }
        total = Math.round(total * 100) / 100;
        await client.query(
            'INSERT INTO invoices (id, client_id, date, total, raw_text) VALUES ($1,$2,$3,$4,$5)', [invoiceId, clientId, now, total, rawText || null]
        );
        for (const it of itemRows) {
            await client.query(
                'INSERT INTO invoice_items (id, invoice_id, product_id, product_name, quantity, unit_price, subtotal) VALUES ($1,$2,$3,$4,$5,$6,$7)', [it.id, invoiceId, it.productId, it.productName, it.quantity, it.unitPrice, it.subtotal]
            );
            // خصم الكمية المباعة تلقائيًا من مخزون اليوم
            if (it.productId) {
                await adjustIssuedQtyTx(client, it.productId, todayStr, it.quantity);
            }
        }
        await client.query('COMMIT');
        return {
            id: invoiceId,
            date: now.toISOString(),
            total,
            rawText: rawText || '',
            items: itemRows.map((it) => ({
                productId: it.productId,
                productName: it.productName,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                subtotal: it.subtotal,
            })),
        };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}
async function deleteInvoice(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const invR = await client.query('SELECT * FROM invoices WHERE id=$1', [id]);
        if (invR.rows.length) {
            const invoice = invR.rows[0];
            const dateStr = new Date(invoice.date).toISOString().split('T')[0];
            const itemsR = await client.query('SELECT * FROM invoice_items WHERE invoice_id=$1', [id]);
            for (const it of itemsR.rows) {
                if (!it.product_id) continue;
                // رجّع الكمية للمخزون (فقط لو في سجل مخزون لنفس يوم الفاتورة)
                const invR2 = await client.query('SELECT 1 FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [it.product_id, dateStr]);
                if (invR2.rows.length) {
                    await adjustIssuedQtyTx(client, it.product_id, dateStr, -numOr0(it.quantity));
                }
            }
        }
        await client.query('DELETE FROM invoices WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

/* ---------------- payments ---------------- */
async function createPayment(clientId, { amount, note, source }) {
    await ensureSchema();
    const id = randomUUID();
    const amt = numOr0(amount);
    const now = new Date();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        await client.query(
            'INSERT INTO payments (id, client_id, date, amount, note) VALUES ($1,$2,$3,$4,$5)', [id, clientId, now, amt, note || '']
        );
        const cr = await client.query('SELECT name FROM clients WHERE id=$1', [clientId]);
        const clientName = cr.rows[0] ? cr.rows[0].name : '';
        const tillTx = await insertTillTransactionTx(client, {
            type: 'income',
            source,
            amount: amt,
            date: now,
            note: `دفعة من العميل: ${clientName}${note ? ' - ' + note : ''}`,
            refType: 'client_payment',
            refId: id,
        });
        await client.query('COMMIT');
        return { id, date: now.toISOString(), amount: amt, note: note || '', till: tillTx };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}
async function deletePayment(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        await deleteTillTransactionByRefTx(client, 'client_payment', id);
        await client.query('DELETE FROM payments WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

/* ---------------- الموردين (suppliers) ---------------- */
// حساب مستقل لكل مورد: فواتير توريد (بتزوّد الوارد في مخزن الخامات تلقائيًا) + دفعات (بنسددها له)
async function createSupplier({ name, phone }) {
    await ensureSchema();
    const id = randomUUID();
    const n = (name || '').trim();
    const r = await getPool().query(
        'INSERT INTO suppliers (id, name, phone) VALUES ($1,$2,$3) RETURNING *', [id, n, phone || '']
    );
    return { id: r.rows[0].id, name: r.rows[0].name, phone: r.rows[0].phone || '', invoices: [], payments: [] };
}
async function updateSupplier(id, fields) {
    await ensureSchema();
    const sets = [];
    const vals = [];
    let i = 1;
    if (fields.name !== undefined) { sets.push(`name=$${i++}`); vals.push(fields.name); }
    if (fields.phone !== undefined) { sets.push(`phone=$${i++}`); vals.push(fields.phone); }
    if (!sets.length) {
        const r = await getPool().query('SELECT * FROM suppliers WHERE id=$1', [id]);
        return r.rows[0] ? { id: r.rows[0].id, name: r.rows[0].name, phone: r.rows[0].phone || '' } : null;
    }
    vals.push(id);
    const r = await getPool().query(`UPDATE suppliers SET ${sets.join(',')} WHERE id=$${i} RETURNING *`, vals);
    return r.rows[0] ? { id: r.rows[0].id, name: r.rows[0].name, phone: r.rows[0].phone || '' } : null;
}
async function deleteSupplier(id) {
    await ensureSchema();
    await getPool().query('DELETE FROM suppliers WHERE id=$1', [id]);
}

// فاتورة توريد: بتضيف الكميات تلقائيًا لـ"الوارد" في مخزن الخامات في تاريخ الفاتورة
async function createSupplierInvoice(supplierId, { items, date, notes }) {
    await ensureSchema();
    const list = Array.isArray(items) ? items : [];
    if (!list.length) throw new Error('لا يوجد أصناف للفاتورة');
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const invoiceId = randomUUID();
        const now = date ? new Date(date) : new Date();
        const dateStr = now.toISOString().split('T')[0];
        let total = 0;
        const itemRows = [];
        for (const it of list) {
            let product = null;
            if (it.productId) {
                const pr = await client.query('SELECT * FROM products WHERE id=$1', [it.productId]);
                product = pr.rows[0];
            }
            const quantity = numOr0(it.quantity) || 1;
            const unitPrice = numOr0(it.unitPrice);
            const subtotal = Math.round(quantity * unitPrice * 100) / 100;
            total += subtotal;
            itemRows.push({
                id: randomUUID(),
                productId: product ? product.id : null,
                productName: product ? product.name : (it.productName || 'خامة غير معروفة'),
                quantity,
                unitPrice,
                subtotal,
            });
        }
        total = Math.round(total * 100) / 100;
        await client.query(
            'INSERT INTO supplier_invoices (id, supplier_id, date, total, notes) VALUES ($1,$2,$3,$4,$5)', [invoiceId, supplierId, now, total, notes || null]
        );
        for (const it of itemRows) {
            await client.query(
                'INSERT INTO supplier_invoice_items (id, invoice_id, product_id, product_name, quantity, unit_price, subtotal) VALUES ($1,$2,$3,$4,$5,$6,$7)', [it.id, invoiceId, it.productId, it.productName, it.quantity, it.unitPrice, it.subtotal]
            );
            // إضافة الكمية تلقائيًا للوارد في مخزن الخامات في يوم الفاتورة
            if (it.productId) {
                await adjustReceivedQtyTx(client, it.productId, dateStr, it.quantity);
            }
        }
        await client.query('COMMIT');
        return {
            id: invoiceId,
            date: now.toISOString(),
            total,
            notes: notes || '',
            items: itemRows.map((it) => ({
                productId: it.productId,
                productName: it.productName,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                subtotal: it.subtotal,
            })),
        };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}
async function deleteSupplierInvoice(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const invR = await client.query('SELECT * FROM supplier_invoices WHERE id=$1', [id]);
        if (invR.rows.length) {
            const invoice = invR.rows[0];
            const dateStr = new Date(invoice.date).toISOString().split('T')[0];
            const itemsR = await client.query('SELECT * FROM supplier_invoice_items WHERE invoice_id=$1', [id]);
            for (const it of itemsR.rows) {
                if (!it.product_id) continue;
                // اسحب الكمية اللي اتضافت للوارد وقت إنشاء الفاتورة (لو لسه في سجل مخزون لنفس اليوم)
                const invR2 = await client.query('SELECT 1 FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [it.product_id, dateStr]);
                if (invR2.rows.length) {
                    await adjustReceivedQtyTx(client, it.product_id, dateStr, -numOr0(it.quantity));
                }
            }
        }
        await client.query('DELETE FROM supplier_invoices WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

async function createSupplierPayment(supplierId, { amount, note, source }) {
    await ensureSchema();
    const id = randomUUID();
    const amt = numOr0(amount);
    const now = new Date();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        await client.query(
            'INSERT INTO supplier_payments (id, supplier_id, date, amount, note) VALUES ($1,$2,$3,$4,$5)', [id, supplierId, now, amt, note || '']
        );
        const sr = await client.query('SELECT name FROM suppliers WHERE id=$1', [supplierId]);
        const supplierName = sr.rows[0] ? sr.rows[0].name : '';
        // دفعة لمورد = مصروف من الخزنة
        const tillTx = await insertTillTransactionTx(client, {
            type: 'expense',
            source,
            amount: amt,
            date: now,
            note: `دفعة لمورد: ${supplierName}${note ? ' - ' + note : ''}`,
            refType: 'supplier_payment',
            refId: id,
        });
        await client.query('COMMIT');
        return { id, date: now.toISOString(), amount: amt, note: note || '', till: tillTx };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}
async function deleteSupplierPayment(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        await deleteTillTransactionByRefTx(client, 'supplier_payment', id);
        await client.query('DELETE FROM supplier_payments WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

/* ---------------- التصنيع (production batches) ---------------- */
// وجبة تصنيع: بتسحب كميات من "مخزن الخامات" وبتضيف الناتج (صنف نهائي + كمية) في "غرفة التبريد"
async function createProductionBatch({ name, rawItems, outputProductId, outputQuantity, notes }) {
    await ensureSchema();
    const list = Array.isArray(rawItems) ? rawItems : [];
    if (!list.length) throw new Error('لازم تختار خامة واحدة على الأقل');
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const batchId = randomUUID();
        const now = new Date();
        const todayStr = now.toISOString().split('T')[0];
        const batchName = (name && name.trim()) ? name.trim() : ('وجبة ' + now.toLocaleDateString('ar-EG'));

        const itemRows = [];
        for (const it of list) {
            let product = null;
            if (it.productId) {
                const pr = await client.query('SELECT * FROM products WHERE id=$1', [it.productId]);
                product = pr.rows[0];
            }
            const quantity = numOr0(it.quantity);
            itemRows.push({
                id: randomUUID(),
                productId: product ? product.id : null,
                productName: product ? product.name : (it.productName || 'خامة غير معروفة'),
                quantity,
            });
        }

        let outputProduct = null;
        if (outputProductId) {
            const pr = await client.query('SELECT * FROM products WHERE id=$1', [outputProductId]);
            outputProduct = pr.rows[0];
        }
        const outQty = numOr0(outputQuantity);

        await client.query(
            'INSERT INTO production_batches (id, name, date, output_product_id, output_product_name, output_quantity, notes) VALUES ($1,$2,$3,$4,$5,$6,$7)', [batchId, batchName, now, outputProduct ? outputProduct.id : null, outputProduct ? outputProduct.name : null, outQty, notes || null]
        );

        for (const it of itemRows) {
            await client.query(
                'INSERT INTO production_batch_items (id, batch_id, product_id, product_name, quantity) VALUES ($1,$2,$3,$4,$5)', [it.id, batchId, it.productId, it.productName, it.quantity]
            );
            // اخصم الخامة المستخدمة من مخزون اليوم (مخزن الخامات)
            if (it.productId) {
                await adjustIssuedQtyTx(client, it.productId, todayStr, it.quantity);
            }
        }
        // ضيف الناتج كوارد في مخزون اليوم (غرفة التبريد)
        if (outputProduct && outQty > 0) {
            await adjustReceivedQtyTx(client, outputProduct.id, todayStr, outQty);
        }

        await client.query('COMMIT');
        return {
            id: batchId,
            name: batchName,
            date: now.toISOString(),
            outputProductId: outputProduct ? outputProduct.id : null,
            outputProductName: outputProduct ? outputProduct.name : null,
            outputQuantity: outQty,
            notes: notes || '',
            items: itemRows.map((it) => ({ productId: it.productId, productName: it.productName, quantity: it.quantity })),
        };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

async function listProductionBatches() {
    await ensureSchema();
    const p = getPool();
    const [batchesR, itemsR] = await Promise.all([
        p.query('SELECT * FROM production_batches ORDER BY date ASC'),
        p.query('SELECT * FROM production_batch_items'),
    ]);
    const itemsByBatch = {};
    for (const row of itemsR.rows) {
        if (!itemsByBatch[row.batch_id]) itemsByBatch[row.batch_id] = [];
        itemsByBatch[row.batch_id].push({
            productId: row.product_id,
            productName: row.product_name,
            quantity: numOr0(row.quantity),
        });
    }
    return batchesR.rows.map((b) => ({
        id: b.id,
        name: b.name,
        date: b.date.toISOString(),
        outputProductId: b.output_product_id,
        outputProductName: b.output_product_name,
        outputQuantity: numOr0(b.output_quantity),
        notes: b.notes || '',
        items: itemsByBatch[b.id] || [],
    }));
}

async function deleteProductionBatch(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const bR = await client.query('SELECT * FROM production_batches WHERE id=$1', [id]);
        if (bR.rows.length) {
            const batch = bR.rows[0];
            const dateStr = new Date(batch.date).toISOString().split('T')[0];
            const itemsR = await client.query('SELECT * FROM production_batch_items WHERE batch_id=$1', [id]);
            for (const it of itemsR.rows) {
                if (!it.product_id) continue;
                const chk = await client.query('SELECT 1 FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [it.product_id, dateStr]);
                if (chk.rows.length) await adjustIssuedQtyTx(client, it.product_id, dateStr, -numOr0(it.quantity));
            }
            if (batch.output_product_id) {
                const chk2 = await client.query('SELECT 1 FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [batch.output_product_id, dateStr]);
                if (chk2.rows.length) await adjustReceivedQtyTx(client, batch.output_product_id, dateStr, -numOr0(batch.output_quantity));
            }
        }
        await client.query('DELETE FROM production_batches WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

/* ---------------- الخزنة (till) ---------------- */
async function insertTillTransactionTx(client, { type, source, amount, note, refType, refId, date }) {
    const amt = numOr0(amount);
    if (amt <= 0) return null;
    const id = randomUUID();
    const src = source === 'wallet' ? 'wallet' : 'cash';
    const ty = type === 'income' ? 'income' : 'expense';
    const d = date || new Date();
    await client.query(
        'INSERT INTO till_transactions (id, date, type, source, amount, note, ref_type, ref_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [id, d, ty, src, amt, note || null, refType || null, refId || null]
    );
    return { id, date: d.toISOString(), type: ty, source: src, amount: amt, note: note || '', refType: refType || null, refId: refId || null };
}
async function deleteTillTransactionByRefTx(client, refType, refId) {
    await client.query('DELETE FROM till_transactions WHERE ref_type=$1 AND ref_id=$2', [refType, refId]);
}
async function createTillTransaction({ type, source, amount, note }) {
    await ensureSchema();
    const p = getPool();
    const row = await insertTillTransactionTx(p, { type, source, amount, note });
    if (!row) throw new Error('اكتب مبلغ صحيح');
    return row;
}
async function deleteTillTransaction(id) {
    await ensureSchema();
    const p = getPool();
    const r = await p.query('SELECT * FROM till_transactions WHERE id=$1', [id]);
    if (r.rows.length && r.rows[0].ref_type) {
        throw new Error('الحركة دي متسجلة تلقائيًا، احذفها من مصدرها (الفاتورة/الدفعة الأصلية)');
    }
    await p.query('DELETE FROM till_transactions WHERE id=$1', [id]);
}
async function listTillTransactions() {
    await ensureSchema();
    const r = await getPool().query('SELECT * FROM till_transactions ORDER BY date ASC');
    return r.rows.map((row) => ({
        id: row.id,
        date: row.date.toISOString(),
        type: row.type,
        source: row.source,
        amount: numOr0(row.amount),
        note: row.note || '',
        refType: row.ref_type,
        refId: row.ref_id,
    }));
}
/* ---------------- صرف البضاعة (dispatch) ---------------- */
// كل سجل صرف = شخص واحد حمّل بضاعة من غرفة التبريد في يوم معيّن.
// اللي بيتخصم فعليًا من مخزون اليوم (issued_qty) هو "المباع" (sold_qty) بس،
// أما "المردود" فبيرجع فعليًا للعربية/المحل ومش بيتحسب مخزون منصرف، و"العجز" بيتحسب
// كفرق (المحمّل - المردود - المباع) للعرض بس من غير خصم إضافي من المخزون.
function toDateOnlyStr(v) {
    if (!v) return null;
    if (v instanceof Date) {
        // نستخدم مكوّنات التاريخ المحلية (مش toISOString اللي بتحوّل لـ UTC)
        // عشان ما ينزلقش التاريخ يوم لورا حسب المنطقة الزمنية للسيرفر
        const y = v.getFullYear();
        const m = String(v.getMonth() + 1).padStart(2, '0');
        const d = String(v.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }
    return String(v).split('T')[0];
}

async function createDispatch({ personName, date, items, notes }) {
    await ensureSchema();
    const list = Array.isArray(items) ? items : [];
    const name = (personName || '').trim();
    if (!name) throw new Error('اكتب اسم الشخص اللي حمل البضاعة');
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const id = randomUUID();
        const now = new Date();
        const dateStr = date || now.toISOString().split('T')[0];
        await client.query(
            'INSERT INTO dispatch_records (id, person_name, dispatch_date, notes) VALUES ($1,$2,$3,$4)', [id, name, dateStr, notes || null]
        );
        const itemRows = [];
        for (const it of list) {
            let product = null;
            if (it.productId) {
                const pr = await client.query('SELECT * FROM products WHERE id=$1', [it.productId]);
                product = pr.rows[0];
            }
            const dispatched = numOr0(it.dispatchedQty);
            const returned = numOr0(it.returnedQty);
            const sold = numOr0(it.soldQty);
            const itemId = randomUUID();
            const productName = product ? product.name : (it.productName || 'صنف غير معروف');
            await client.query(
                'INSERT INTO dispatch_items (id, dispatch_id, product_id, product_name, dispatched_qty, returned_qty, sold_qty) VALUES ($1,$2,$3,$4,$5,$6,$7)', [itemId, id, product ? product.id : null, productName, dispatched, returned, sold]
            );
            itemRows.push({ id: itemId, productId: product ? product.id : null, productName, dispatched, returned, sold });
            // اخصم "المباع" بس من مخزون اليوم (غرفة التبريد)
            if (product && sold > 0) {
                await adjustIssuedQtyTx(client, product.id, dateStr, sold);
            }
        }
        await client.query('COMMIT');
        return {
            id,
            personName: name,
            date: dateStr,
            notes: notes || '',
            createdAt: now.toISOString(),
            items: itemRows.map((it) => ({
                productId: it.productId,
                productName: it.productName,
                dispatchedQty: it.dispatched,
                returnedQty: it.returned,
                soldQty: it.sold,
                deficitQty: Math.round((it.dispatched - it.returned - it.sold) * 100) / 100,
            })),
        };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

async function updateDispatchHeader(id, fields) {
    await ensureSchema();
    const sets = [];
    const vals = [];
    let i = 1;
    if (fields.personName !== undefined) {
        sets.push(`person_name=$${i++}`);
        vals.push((fields.personName || '').trim());
    }
    if (fields.notes !== undefined) {
        sets.push(`notes=$${i++}`);
        vals.push(fields.notes || null);
    }
    if (!sets.length) {
        const r = await getPool().query('SELECT * FROM dispatch_records WHERE id=$1', [id]);
        if (!r.rows.length) return null;
        return { id: r.rows[0].id, personName: r.rows[0].person_name, date: toDateOnlyStr(r.rows[0].dispatch_date), notes: r.rows[0].notes || '' };
    }
    vals.push(id);
    const r = await getPool().query(`UPDATE dispatch_records SET ${sets.join(',')} WHERE id=$${i} RETURNING *`, vals);
    if (!r.rows.length) return null;
    return { id: r.rows[0].id, personName: r.rows[0].person_name, date: toDateOnlyStr(r.rows[0].dispatch_date), notes: r.rows[0].notes || '' };
}

// يضيف صنف جديد (سطر) لتحميلة موجودة بالفعل، وبيخصم "المباع" لو موجود من مخزون اليوم
async function addDispatchItem(dispatchId, { productId, dispatchedQty, returnedQty, soldQty, productName }) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const dR = await client.query('SELECT * FROM dispatch_records WHERE id=$1', [dispatchId]);
        if (!dR.rows.length) throw new Error('سجل الصرف غير موجود');
        const dateStr = toDateOnlyStr(dR.rows[0].dispatch_date);
        let product = null;
        if (productId) {
            const pr = await client.query('SELECT * FROM products WHERE id=$1', [productId]);
            product = pr.rows[0];
        }
        const dispatched = numOr0(dispatchedQty);
        const returned = numOr0(returnedQty);
        const sold = numOr0(soldQty);
        const itemId = randomUUID();
        const pName = product ? product.name : (productName || 'صنف غير معروف');
        await client.query(
            'INSERT INTO dispatch_items (id, dispatch_id, product_id, product_name, dispatched_qty, returned_qty, sold_qty) VALUES ($1,$2,$3,$4,$5,$6,$7)', [itemId, dispatchId, product ? product.id : null, pName, dispatched, returned, sold]
        );
        if (product && sold > 0) {
            await adjustIssuedQtyTx(client, product.id, dateStr, sold);
        }
        await client.query('COMMIT');
        return {
            id: itemId,
            productId: product ? product.id : null,
            productName: pName,
            dispatchedQty: dispatched,
            returnedQty: returned,
            soldQty: sold,
            deficitQty: Math.round((dispatched - returned - sold) * 100) / 100,
        };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

// بتعدّل كمية (المحمّل/المردود/المباع) لصنف موجود في تحميلة، وبتظبط الفرق في مخزون اليوم أوتوماتيك
async function updateDispatchItem(itemId, fields) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const iR = await client.query('SELECT * FROM dispatch_items WHERE id=$1', [itemId]);
        if (!iR.rows.length) {
            await client.query('ROLLBACK');
            return null;
        }
        const item = iR.rows[0];
        const dR = await client.query('SELECT * FROM dispatch_records WHERE id=$1', [item.dispatch_id]);
        const dateStr = dR.rows.length ? toDateOnlyStr(dR.rows[0].dispatch_date) : null;

        const dispatched = fields.dispatchedQty !== undefined ? numOr0(fields.dispatchedQty) : numOr0(item.dispatched_qty);
        const returned = fields.returnedQty !== undefined ? numOr0(fields.returnedQty) : numOr0(item.returned_qty);
        const sold = fields.soldQty !== undefined ? numOr0(fields.soldQty) : numOr0(item.sold_qty);

        const oldSold = numOr0(item.sold_qty);
        const delta = Math.round((sold - oldSold) * 100) / 100;
        if (item.product_id && delta !== 0 && dateStr) {
            await adjustIssuedQtyTx(client, item.product_id, dateStr, delta);
        }

        const res = await client.query(
            'UPDATE dispatch_items SET dispatched_qty=$1, returned_qty=$2, sold_qty=$3 WHERE id=$4 RETURNING *', [dispatched, returned, sold, itemId]
        );
        await client.query('COMMIT');
        const row = res.rows[0];
        const d = numOr0(row.dispatched_qty),
            r = numOr0(row.returned_qty),
            s = numOr0(row.sold_qty);
        return {
            id: row.id,
            productId: row.product_id,
            productName: row.product_name,
            dispatchedQty: d,
            returnedQty: r,
            soldQty: s,
            deficitQty: Math.round((d - r - s) * 100) / 100,
        };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

// بتحذف صنف من تحميلة، وبترجّع الكمية "المباعة" بتاعته لمخزون اليوم لو كانت اتخصمت
async function deleteDispatchItem(itemId) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const iR = await client.query('SELECT * FROM dispatch_items WHERE id=$1', [itemId]);
        if (iR.rows.length) {
            const item = iR.rows[0];
            const dR = await client.query('SELECT * FROM dispatch_records WHERE id=$1', [item.dispatch_id]);
            const dateStr = dR.rows.length ? toDateOnlyStr(dR.rows[0].dispatch_date) : null;
            const sold = numOr0(item.sold_qty);
            if (item.product_id && sold > 0 && dateStr) {
                const chk = await client.query('SELECT 1 FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [item.product_id, dateStr]);
                if (chk.rows.length) await adjustIssuedQtyTx(client, item.product_id, dateStr, -sold);
            }
        }
        await client.query('DELETE FROM dispatch_items WHERE id=$1', [itemId]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

async function deleteDispatch(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const rR = await client.query('SELECT * FROM dispatch_records WHERE id=$1', [id]);
        if (rR.rows.length) {
            const rec = rR.rows[0];
            const dateStr = toDateOnlyStr(rec.dispatch_date);
            const itemsR = await client.query('SELECT * FROM dispatch_items WHERE dispatch_id=$1', [id]);
            for (const it of itemsR.rows) {
                if (!it.product_id) continue;
                const sold = numOr0(it.sold_qty);
                if (sold <= 0) continue;
                const chk = await client.query('SELECT 1 FROM inventory_daily WHERE product_id=$1 AND inventory_date=$2', [it.product_id, dateStr]);
                if (chk.rows.length) await adjustIssuedQtyTx(client, it.product_id, dateStr, -sold);
            }
        }
        await client.query('DELETE FROM dispatch_records WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

async function listDispatchRecords() {
    await ensureSchema();
    const p = getPool();
    const [recR, itemsR] = await Promise.all([
        p.query('SELECT * FROM dispatch_records ORDER BY dispatch_date ASC, created_at ASC'),
        p.query('SELECT * FROM dispatch_items'),
    ]);
    const itemsByRecord = {};
    for (const row of itemsR.rows) {
        if (!itemsByRecord[row.dispatch_id]) itemsByRecord[row.dispatch_id] = [];
        const dispatched = numOr0(row.dispatched_qty);
        const returned = numOr0(row.returned_qty);
        const sold = numOr0(row.sold_qty);
        itemsByRecord[row.dispatch_id].push({
            productId: row.product_id,
            productName: row.product_name,
            dispatchedQty: dispatched,
            returnedQty: returned,
            soldQty: sold,
            deficitQty: Math.round((dispatched - returned - sold) * 100) / 100,
        });
    }
    return recR.rows.map((r) => ({
        id: r.id,
        personName: r.person_name,
        date: toDateOnlyStr(r.dispatch_date),
        notes: r.notes || '',
        createdAt: r.created_at.toISOString(),
        items: itemsByRecord[r.id] || [],
    }));
}

/* ---------------- العمال (workers & attendance) ---------------- */
const mapWorker = (r) => ({ id: r.id, name: r.name, dailyWage: numOr0(r.daily_wage) });

async function createWorker({ name, dailyWage }) {
    await ensureSchema();
    const id = randomUUID();
    const n = (name || '').trim() || 'عامل جديد';
    const r = await getPool().query(
        'INSERT INTO workers (id, name, daily_wage) VALUES ($1,$2,$3) RETURNING *', [id, n, numOr0(dailyWage)]
    );
    return {...mapWorker(r.rows[0]), attendance: [], payments: [] };
}
async function updateWorker(id, fields) {
    await ensureSchema();
    const sets = [];
    const vals = [];
    let i = 1;
    if (fields.name !== undefined) {
        sets.push(`name=$${i++}`);
        vals.push(fields.name);
    }
    if (fields.dailyWage !== undefined) {
        sets.push(`daily_wage=$${i++}`);
        vals.push(numOr0(fields.dailyWage));
    }
    if (!sets.length) {
        const r = await getPool().query('SELECT * FROM workers WHERE id=$1', [id]);
        return r.rows[0] ? mapWorker(r.rows[0]) : null;
    }
    vals.push(id);
    const r = await getPool().query(`UPDATE workers SET ${sets.join(',')} WHERE id=$${i} RETURNING *`, vals);
    return r.rows[0] ? mapWorker(r.rows[0]) : null;
}
async function deleteWorker(id) {
    await ensureSchema();
    await getPool().query('DELETE FROM workers WHERE id=$1', [id]);
}

async function createAttendance(workerId, { note, date }) {
    await ensureSchema();
    const p = getPool();
    const wr = await p.query('SELECT * FROM workers WHERE id=$1', [workerId]);
    if (!wr.rows.length) throw new Error('العامل غير موجود');
    const worker = wr.rows[0];
    const id = randomUUID();
    const d = date ? new Date(date) : new Date();
    const wage = numOr0(worker.daily_wage);
    await p.query(
        'INSERT INTO worker_attendance (id, worker_id, date, wage_amount, note) VALUES ($1,$2,$3,$4,$5)', [id, workerId, d, wage, note || '']
    );
    return { id, date: d.toISOString(), wageAmount: wage, note: note || '' };
}
async function deleteAttendance(id) {
    await ensureSchema();
    await getPool().query('DELETE FROM worker_attendance WHERE id=$1', [id]);
}

async function createWorkerPayment(workerId, { amount, note, source }) {
    await ensureSchema();
    const id = randomUUID();
    const amt = numOr0(amount);
    const now = new Date();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        const wr = await client.query('SELECT name FROM workers WHERE id=$1', [workerId]);
        if (!wr.rows.length) throw new Error('العامل غير موجود');
        const workerName = wr.rows[0].name;
        await client.query(
            'INSERT INTO worker_payments (id, worker_id, date, amount, note) VALUES ($1,$2,$3,$4,$5)', [id, workerId, now, amt, note || '']
        );
        const tillTx = await insertTillTransactionTx(client, {
            type: 'expense',
            source,
            amount: amt,
            date: now,
            note: `دفعة عامل: ${workerName}${note ? ' - ' + note : ''}`,
            refType: 'worker_payment',
            refId: id,
        });
        await client.query('COMMIT');
        return { id, date: now.toISOString(), amount: amt, note: note || '', till: tillTx };
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}
async function deleteWorkerPayment(id) {
    await ensureSchema();
    const client = await getPool().connect();
    try {
        await client.query('BEGIN');
        await deleteTillTransactionByRefTx(client, 'worker_payment', id);
        await client.query('DELETE FROM worker_payments WHERE id=$1', [id]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK');
        throw e;
    } finally {
        client.release();
    }
}

async function listWorkersFull() {
    await ensureSchema();
    const p = getPool();
    const [workersR, attR, payR] = await Promise.all([
        p.query('SELECT * FROM workers ORDER BY created_at ASC'),
        p.query('SELECT * FROM worker_attendance ORDER BY date ASC'),
        p.query('SELECT * FROM worker_payments ORDER BY date ASC'),
    ]);
    const attByWorker = {};
    for (const row of attR.rows) {
        if (!attByWorker[row.worker_id]) attByWorker[row.worker_id] = [];
        attByWorker[row.worker_id].push({
            id: row.id,
            date: row.date.toISOString(),
            wageAmount: numOr0(row.wage_amount),
            note: row.note || '',
        });
    }
    const payByWorker = {};
    for (const row of payR.rows) {
        if (!payByWorker[row.worker_id]) payByWorker[row.worker_id] = [];
        payByWorker[row.worker_id].push({
            id: row.id,
            date: row.date.toISOString(),
            amount: numOr0(row.amount),
            note: row.note || '',
        });
    }
    return workersR.rows.map((w) => ({
        ...mapWorker(w),
        attendance: attByWorker[w.id] || [],
        payments: payByWorker[w.id] || [],
    }));
}

async function getFullState() {
    await ensureSchema();
    const p = getPool();
    const [productsR, clientsR, invoicesR, itemsR, paymentsR, batches, workers, till, dispatchRecords,
        suppliersR, supplierInvoicesR, supplierItemsR, supplierPaymentsR] = await Promise.all([
        p.query('SELECT * FROM products ORDER BY sort_order ASC NULLS LAST, created_at ASC'),
        p.query('SELECT * FROM clients ORDER BY created_at ASC'),
        p.query('SELECT * FROM invoices ORDER BY date ASC'),
        p.query('SELECT * FROM invoice_items'),
        p.query('SELECT * FROM payments ORDER BY date ASC'),
        listProductionBatches(),
        listWorkersFull(),
        listTillTransactions(),
        listDispatchRecords(),
        p.query('SELECT * FROM suppliers ORDER BY created_at ASC'),
        p.query('SELECT * FROM supplier_invoices ORDER BY date ASC'),
        p.query('SELECT * FROM supplier_invoice_items'),
        p.query('SELECT * FROM supplier_payments ORDER BY date ASC'),
    ]);
    const itemsByInvoice = {};
    for (const row of itemsR.rows) {
        if (!itemsByInvoice[row.invoice_id]) itemsByInvoice[row.invoice_id] = [];
        itemsByInvoice[row.invoice_id].push({
            productId: row.product_id,
            productName: row.product_name,
            quantity: numOr0(row.quantity),
            unitPrice: numOr0(row.unit_price),
            subtotal: numOr0(row.subtotal),
        });
    }
    const invoicesByClient = {};
    for (const row of invoicesR.rows) {
        if (!invoicesByClient[row.client_id]) invoicesByClient[row.client_id] = [];
        invoicesByClient[row.client_id].push({
            id: row.id,
            date: row.date.toISOString(),
            total: numOr0(row.total),
            rawText: row.raw_text || '',
            items: itemsByInvoice[row.id] || [],
        });
    }
    const paymentsByClient = {};
    for (const row of paymentsR.rows) {
        if (!paymentsByClient[row.client_id]) paymentsByClient[row.client_id] = [];
        paymentsByClient[row.client_id].push({
            id: row.id,
            date: row.date.toISOString(),
            amount: numOr0(row.amount),
            note: row.note || '',
        });
    }
    const clients = clientsR.rows.map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone || '',
        invoices: invoicesByClient[c.id] || [],
        payments: paymentsByClient[c.id] || [],
    }));
    const products = productsR.rows.map(mapProduct);

    const supplierItemsByInvoice = {};
    for (const row of supplierItemsR.rows) {
        if (!supplierItemsByInvoice[row.invoice_id]) supplierItemsByInvoice[row.invoice_id] = [];
        supplierItemsByInvoice[row.invoice_id].push({
            productId: row.product_id,
            productName: row.product_name,
            quantity: numOr0(row.quantity),
            unitPrice: numOr0(row.unit_price),
            subtotal: numOr0(row.subtotal),
        });
    }
    const invoicesBySupplier = {};
    for (const row of supplierInvoicesR.rows) {
        if (!invoicesBySupplier[row.supplier_id]) invoicesBySupplier[row.supplier_id] = [];
        invoicesBySupplier[row.supplier_id].push({
            id: row.id,
            date: row.date.toISOString(),
            total: numOr0(row.total),
            notes: row.notes || '',
            items: supplierItemsByInvoice[row.id] || [],
        });
    }
    const paymentsBySupplier = {};
    for (const row of supplierPaymentsR.rows) {
        if (!paymentsBySupplier[row.supplier_id]) paymentsBySupplier[row.supplier_id] = [];
        paymentsBySupplier[row.supplier_id].push({
            id: row.id,
            date: row.date.toISOString(),
            amount: numOr0(row.amount),
            note: row.note || '',
        });
    }
    const suppliers = suppliersR.rows.map((s) => ({
        id: s.id,
        name: s.name,
        phone: s.phone || '',
        invoices: invoicesBySupplier[s.id] || [],
        payments: paymentsBySupplier[s.id] || [],
    }));

    return { products, clients, suppliers, productionBatches: batches, workers, till, dispatchRecords };
}

/* ---------------- reset ---------------- */
async function resetAll() {
    await ensureSchema();
    const p = getPool();
    await p.query('TRUNCATE invoice_items, invoices, payments, clients, products, users, inventory_daily, dispatch_items, dispatch_records CASCADE');
    const defaults = [
        { name: 'جبنة ثلاجة 8ك' },
        { name: 'جبنة كيري 1ك' },
        { name: 'قشطة 1ك' },
    ];
    for (const d of defaults) await createProduct(d);
    await p.query('INSERT INTO users (id, username, password) VALUES ($1, $2, $3)', [randomUUID(), 'admin', 'admin123']);
}

module.exports = {
    login,
    listProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    reorderProducts,
    getInventory,
    updateInventory,
    createClient,
    updateClient,
    deleteClient,
    createInvoice,
    deleteInvoice,
    createPayment,
    deletePayment,
    createSupplier,
    updateSupplier,
    deleteSupplier,
    createSupplierInvoice,
    deleteSupplierInvoice,
    createSupplierPayment,
    deleteSupplierPayment,
    getFullState,
    resetAll,
    createProductionBatch,
    listProductionBatches,
    deleteProductionBatch,
    createWorker,
    updateWorker,
    deleteWorker,
    createAttendance,
    deleteAttendance,
    createWorkerPayment,
    deleteWorkerPayment,
    listWorkersFull,
    createTillTransaction,
    deleteTillTransaction,
    listTillTransactions,
    createDispatch,
    deleteDispatch,
    listDispatchRecords,
    updateDispatchHeader,
    addDispatchItem,
    updateDispatchItem,
    deleteDispatchItem,
};