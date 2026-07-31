// backend/router.js
const db = require('./db');

async function route(method, segments, body) {
    try {
        // AUTH
        if (method === 'POST' && segments[0] === 'login' && segments.length === 1) {
            const user = await db.login(body.username, body.password);
            if (user) {
                return { status: 200, body: { ok: true, user: { id: user.id, username: user.username } } };
            } else {
                return { status: 401, body: { error: 'اسم المستخدم أو كلمة السر غلط' } };
            }
        }

        // GET /api/state
        if (method === 'GET' && segments[0] === 'state' && segments.length === 1) {
            const state = await db.getFullState();
            return { status: 200, body: { data: state } };
        }

        // POST /api/reset
        if (method === 'POST' && segments[0] === 'reset' && segments.length === 1) {
            await db.resetAll();
            const state = await db.getFullState();
            return { status: 200, body: { data: state } };
        }

        // PRODUCTS
        if (segments[0] === 'products') {
            if (method === 'GET' && segments.length === 1) {
                const products = await db.listProducts();
                return { status: 200, body: { products } };
            }
            if (method === 'POST' && segments.length === 1) {
                const product = await db.createProduct(body || {});
                return { status: 200, body: { product } };
            }
            if (method === 'PUT' && segments.length === 2) {
                const product = await db.updateProduct(segments[1], body || {});
                return { status: 200, body: { product } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteProduct(segments[1]);
                return { status: 200, body: { ok: true } };
            }
            if (method === 'POST' && segments.length === 2 && segments[1] === 'reorder') {
                const products = await db.reorderProducts((body && body.ids) || []);
                return { status: 200, body: { products } };
            }
        }

        // INVENTORY
        if (segments[0] === 'inventory') {
            if (method === 'GET' && segments.length <= 2) {
                const date = segments[1]; // optional
                const items = await db.getInventory(date);
                return { status: 200, body: { items } };
            }
            if (method === 'PUT' && segments.length === 2) {
                const item = await db.updateInventory(segments[1], body || {});
                return { status: 200, body: { item } };
            }
        }

        // CLIENTS
        if (segments[0] === 'clients') {
            if (method === 'POST' && segments.length === 1) {
                const cclient = await db.createClient(body || {});
                return { status: 200, body: { client: cclient } };
            }
            if (method === 'PUT' && segments.length === 2) {
                const cclient = await db.updateClient(segments[1], body || {});
                return { status: 200, body: { client: cclient } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteClient(segments[1]);
                return { status: 200, body: { ok: true } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'invoices') {
                const invoice = await db.createInvoice(segments[1], body || {});
                return { status: 200, body: { invoice } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'payments') {
                const payment = await db.createPayment(segments[1], body || {});
                return { status: 200, body: { payment } };
            }
        }

        // INVOICES
        if (segments[0] === 'invoices' && method === 'DELETE' && segments.length === 2) {
            await db.deleteInvoice(segments[1]);
            return { status: 200, body: { ok: true } };
        }

        // PAYMENTS
        if (segments[0] === 'payments' && method === 'DELETE' && segments.length === 2) {
            await db.deletePayment(segments[1]);
            return { status: 200, body: { ok: true } };
        }

        // SUPPLIERS (الموردين)
        if (segments[0] === 'suppliers') {
            if (method === 'POST' && segments.length === 1) {
                const supplier = await db.createSupplier(body || {});
                return { status: 200, body: { supplier } };
            }
            if (method === 'PUT' && segments.length === 2) {
                const supplier = await db.updateSupplier(segments[1], body || {});
                return { status: 200, body: { supplier } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteSupplier(segments[1]);
                return { status: 200, body: { ok: true } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'invoices') {
                const invoice = await db.createSupplierInvoice(segments[1], body || {});
                return { status: 200, body: { invoice } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'payments') {
                const payment = await db.createSupplierPayment(segments[1], body || {});
                return { status: 200, body: { payment } };
            }
        }

        // SUPPLIER INVOICES
        if (segments[0] === 'supplier-invoices' && method === 'DELETE' && segments.length === 2) {
            await db.deleteSupplierInvoice(segments[1]);
            return { status: 200, body: { ok: true } };
        }

        // SUPPLIER PAYMENTS
        if (segments[0] === 'supplier-payments' && method === 'DELETE' && segments.length === 2) {
            await db.deleteSupplierPayment(segments[1]);
            return { status: 200, body: { ok: true } };
        }

        // PRODUCTION (التصنيع)
        if (segments[0] === 'production') {
            if (method === 'GET' && segments.length === 1) {
                const batches = await db.listProductionBatches();
                return { status: 200, body: { batches } };
            }
            if (method === 'POST' && segments.length === 1) {
                const batch = await db.createProductionBatch(body || {});
                return { status: 200, body: { batch } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteProductionBatch(segments[1]);
                return { status: 200, body: { ok: true } };
            }
        }

        // WORKERS (العمال)
        if (segments[0] === 'workers') {
            if (method === 'GET' && segments.length === 1) {
                const workers = await db.listWorkersFull();
                return { status: 200, body: { workers } };
            }
            if (method === 'POST' && segments.length === 1) {
                const worker = await db.createWorker(body || {});
                return { status: 200, body: { worker } };
            }
            if (method === 'PUT' && segments.length === 2) {
                const worker = await db.updateWorker(segments[1], body || {});
                return { status: 200, body: { worker } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteWorker(segments[1]);
                return { status: 200, body: { ok: true } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'attendance') {
                const attendance = await db.createAttendance(segments[1], body || {});
                return { status: 200, body: { attendance } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'payments') {
                const payment = await db.createWorkerPayment(segments[1], body || {});
                return { status: 200, body: { payment } };
            }
        }
        if (segments[0] === 'attendance' && method === 'DELETE' && segments.length === 2) {
            await db.deleteAttendance(segments[1]);
            return { status: 200, body: { ok: true } };
        }
        if (segments[0] === 'worker-payments' && method === 'DELETE' && segments.length === 2) {
            await db.deleteWorkerPayment(segments[1]);
            return { status: 200, body: { ok: true } };
        }

        // الخزنة (till)
        if (segments[0] === 'till') {
            if (method === 'GET' && segments.length === 1) {
                const transactions = await db.listTillTransactions();
                return { status: 200, body: { transactions } };
            }
            if (method === 'POST' && segments.length === 1) {
                const transaction = await db.createTillTransaction(body || {});
                return { status: 200, body: { transaction } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteTillTransaction(segments[1]);
                return { status: 200, body: { ok: true } };
            }
        }

        // صرف البضاعة (dispatch)
        if (segments[0] === 'dispatch') {
            if (method === 'POST' && segments.length === 1) {
                const record = await db.createDispatch(body || {});
                return { status: 200, body: { record } };
            }
            if (method === 'PUT' && segments.length === 2) {
                const record = await db.updateDispatchHeader(segments[1], body || {});
                return { status: 200, body: { record } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteDispatch(segments[1]);
                return { status: 200, body: { ok: true } };
            }
            if (method === 'POST' && segments.length === 3 && segments[2] === 'items') {
                const item = await db.addDispatchItem(segments[1], body || {});
                return { status: 200, body: { item } };
            }
        }
        if (segments[0] === 'dispatch-items') {
            if (method === 'PUT' && segments.length === 2) {
                const item = await db.updateDispatchItem(segments[1], body || {});
                return { status: 200, body: { item } };
            }
            if (method === 'DELETE' && segments.length === 2) {
                await db.deleteDispatchItem(segments[1]);
                return { status: 200, body: { ok: true } };
            }
        }

        return { status: 404, body: { error: 'not found' } };
    } catch (e) {
        return { status: 500, body: { error: 'server error', message: String(e.message || e) } };
    }
}

module.exports = { route };
