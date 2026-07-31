const STORAGE_KEY = 'shop-data-v2';
let state = { products: [], clients: [], suppliers: [] };
let inventory = [];
let productionBatches = [];
let workers = [];
let till = [];
let dispatchRecords = [];
let view = 'login';
let currentClientId = null;
let currentSupplierId = null;
let currentWorkerId = null;
let staged = [];
let draftItems = [];
let supplierDraftItems = [];
let productionDraftItems = [];
let currentDispatchRecordId = null;
let productsManagerWarehouse = 'cold';
let counter = 1;
let currentUser = JSON.parse(localStorage.getItem('user')) || null;
let currentInventoryDate = new Date().toISOString().split('T')[0];
let currentTillDate = null; // يتظبط لاحقًا على تاريخ النهاردة (محلي)
let currentProductionDate = null;
let currentDispatchDate = null;
let inventoryLoading = false;
let clientHistoryAnchor = null; // بداية نافذة 4 أيام في صفحة العميل
let supplierHistoryAnchor = null; // بداية نافذة 4 أيام في صفحة المورد
let workerHistoryAnchor = null; // بداية نافذة 7 أيام في صفحة العامل

if (currentUser) {
    view = 'home';
}

function newId() { return 'id' + Date.now() + '_' + (counter++); }

function normalizeAr(s) { return (s || '').replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim(); }

/* ---------- تواريخ محلية (عشان توقيت مصر مايتلخبطش مع UTC) ---------- */
function localDateStr(d) {
    const dt = d instanceof Date ? d : new Date(d);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function addDaysStr(dateStr, days) {
    const dt = new Date(dateStr + 'T00:00:00');
    dt.setDate(dt.getDate() + days);
    return localDateStr(dt);
}

function todayStr() { return localDateStr(new Date()); }

function windowDates(anchorDateStr, days) {
    const out = [];
    for (let i = 0; i < days; i++) out.push(addDaysStr(anchorDateStr, i));
    return out;
}
currentTillDate = todayStr();
currentProductionDate = todayStr();
currentDispatchDate = todayStr();

/* ---------- أرقام عربية (٠١٢٣٤٥٦٧٨٩) ---------- */
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
// يحول أي أرقام إنجليزية جوه نص لأرقام عربية-هندية (للعرض فقط)
function toArabicDigits(input) {
    if (input === null || input === undefined) return '';
    return String(input).replace(/[0-9]/g, d => AR_DIGITS[+d]);
}
// يحول أي أرقام عربية-هندية أو فارسية جوه نص لأرقام إنجليزية (عشان الحسابات وparseFloat)
function toEnglishDigits(input) {
    if (input === null || input === undefined) return '';
    return String(input)
        .replace(/[٠-٩]/g, d => String(AR_DIGITS.indexOf(d)))
        .replace(/[۰-۹]/g, d => String(FA_DIGITS.indexOf(d)));
}
// parseFloat بيفهم أرقام عربي أو إنجليزي مكتوبة في أي حقل، وبيفهم الفاصلة العشرية
// سواء كانت نقطة (.) أو فاصلة (,) أو الفاصلة العشرية العربية (٫) — لأن كيبورد الموبايل
// أحيانًا بيكتب فاصلة بدل النقطة لما تدوس على زرار الأرقام العشرية، فكانت الكمية بتترحّل لعدد صحيح غلط.
function parseArNum(v) {
    if (v === null || v === undefined || v === '') return NaN;
    let s = toEnglishDigits(v).trim();
    s = s.replace(/[،٫]/g, '.').replace(/,/g, '.');
    const parts = s.split('.');
    if (parts.length > 2) {
        s = parts.slice(0, -1).join('') + '.' + parts[parts.length - 1];
    }
    return parseFloat(s);
}
// تنسيق رقم للعرض: فواصل آلاف + خانتين عشريتين لو موجودة + أرقام عربية
function fmt(n) {
    const num = Math.round((parseFloat(n) || 0) * 100) / 100;
    const neg = num < 0;
    const abs = Math.abs(num);
    const parts = abs.toFixed(2).split('.');
    let intPart = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    let decPart = parts[1] === '00' ? '' : ('.' + parts[1]);
    return (neg ? '-' : '') + toArabicDigits(intPart + decPart);
}

function esc(s) { return (s ? s : '').toString().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }

function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- يخلي أي حقل رقمي (class="num-input") يقبل كتابة أرقام عربي أو إنجليزي ---------- */
document.addEventListener('input', function(e) {
    const el = e.target;
    if (!el.classList || !el.classList.contains('num-input')) return;
    const start = el.selectionStart,
        end = el.selectionEnd;
    const before = el.value;
    // اسمح بس بالأرقام (عربي/إنجليزي) ونقطة عشرية واحدة
    let cleaned = before.replace(/[^0-9٠-٩.]/g, '');
    const firstDot = cleaned.indexOf('.');
    if (firstDot !== -1) {
        cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
    }
    const arabicVal = toArabicDigits(toEnglishDigits(cleaned));
    if (arabicVal !== before) {
        el.value = arabicVal;
        const diff = arabicVal.length - before.length;
        const pos = Math.max(0, (start || 0) + diff);
        try { el.setSelectionRange(pos, pos); } catch (_e) {}
    }
});

/* ---------- لما تدوس على أي حقل نصي فيه قيمة جاهزة، يتحدد كله عشان تكتب على طول من غير ما تمسحه إنت ---------- */
document.addEventListener('focus', function(e) {
    const el = e.target;
    if (el.tagName !== 'INPUT') return;
    const t = (el.type || 'text').toLowerCase();
    if (t === 'text' || t === 'search' || t === 'tel' || t === 'email') {
        el.select();
    }
}, true);

async function apiFetch(path, method, body) {
    const headers = method && method !== 'GET' ? { 'Content-Type': 'application/json' } : {};
    const res = await fetch('/api/' + path, {
        method: method || 'GET',
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) {
        showToast(json.error || 'غير مصرح');
        logout();
        throw new Error('unauthorized');
    }
    if (!res.ok) {
        showToast('خطأ: ' + (json.message || json.error || 'خطأ غير معروف'));
        throw new Error(json.error || 'server error');
    }
    return json;
}

async function login() {
    const userEl = document.getElementById('username');
    const passEl = document.getElementById('password');
    if (!userEl || !passEl) return;
    const username = userEl.value.trim();
    const password = passEl.value.trim();
    if (!username || !password) { showToast('اكتب اليوزر والباسورد'); return; }
    try {
        const json = await apiFetch('login', 'POST', { username, password });
        if (json.ok) {
            currentUser = json.user;
            localStorage.setItem('user', JSON.stringify(currentUser));
            view = 'home';
            loadState();
        }
    } catch (e) {}
}

function logout() {
    currentUser = null;
    localStorage.removeItem('user');
    view = 'login';
    render();
}

async function loadState() {
    if (!currentUser) {
        render();
        return;
    }
    try {
        const json = await apiFetch('state', 'GET');
        state = json.data && json.data.products ? json.data : { products: [], clients: [], suppliers: [] };
        if (!state.suppliers) state.suppliers = [];
        productionBatches = (json.data && json.data.productionBatches) || [];
        workers = (json.data && json.data.workers) || [];
        till = (json.data && json.data.till) || [];
        dispatchRecords = (json.data && json.data.dispatchRecords) || [];
        if (view === 'inventory' || view === 'raw') await loadInventory();
    } catch (e) {
        state = { products: [], clients: [], suppliers: [] };
    }
    render();
}

async function loadInventory(date) {
    if (date) currentInventoryDate = date;
    inventoryLoading = true;
    try {
        const json = await apiFetch('inventory/' + currentInventoryDate, 'GET');
        inventory = json.items || [];
    } catch (e) {
        inventory = [];
    } finally {
        inventoryLoading = false;
    }
}

function getClient(id) { return state.clients.find(c => c.id === id); }

function productById(id) { return state.products.find(p => p.id === id); }

function getWorker(id) { return workers.find(w => w.id === id); }

function workerBalance(worker) {
    const att = (worker.attendance || []).reduce((s, a) => s + a.wageAmount, 0);
    const pay = (worker.payments || []).reduce((s, p) => s + p.amount, 0);
    return Math.round((att - pay) * 100) / 100;
}
// غرفة التبريد = الأصناف اللي بتظهر في الفواتير | مخزن الخامات = بتتسحب منه في التصنيع
function coldProducts() { return state.products.filter(p => (p.warehouse || 'cold') !== 'raw'); }

function rawProducts() { return state.products.filter(p => p.warehouse === 'raw'); }

function clientBalance(client) {
    const inv = client.invoices.reduce((s, i) => s + i.total, 0);
    const pay = client.payments.reduce((s, p) => s + p.amount, 0);
    return Math.round((inv - pay) * 100) / 100;
}

// المستحق للمورد = إجمالي فواتير التوريد - إجمالي اللي اتسدد له
function supplierBalance(supplier) {
    const inv = (supplier.invoices || []).reduce((s, i) => s + i.total, 0);
    const pay = (supplier.payments || []).reduce((s, p) => s + p.amount, 0);
    return Math.round((inv - pay) * 100) / 100;
}
function getSupplier(id) { return state.suppliers.find(s => s.id === id); }

/* ---------- parsing ---------- */
function stripWhatsappPrefix(line) {
    const re = /^\[?\d{1,2}\/\d{1,2}\/\d{2,4},?\s*\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp]\.?[Mm]\.?)?\]?\s*-?\s*[^:]{1,40}:\s*/;
    const m = line.match(re);
    return m ? line.slice(m[0].length) : line;
}

function matchProductInContent(content) {
    const norm = normalizeAr(toEnglishDigits(content));
    if (!norm) return null;
    let best = null,
        bestLen = 0;
    for (const p of coldProducts()) {
        const pn = normalizeAr(toEnglishDigits(p.name));
        if (pn && norm.includes(pn) && pn.length > bestLen) {
            best = p;
            bestLen = pn.length;
        }
    }
    return best;
}

function extractQuantityForProduct(content, product) {
    const numbers = content.match(/\d+(?:[.,٫]\d+)?/g) || [];
    const productNumbers = (toEnglishDigits(product.name).match(/\d+(?:[.,٫]\d+)?/g) || []).slice();
    for (const n of numbers) {
        const idx = productNumbers.indexOf(n);
        if (idx !== -1) { productNumbers.splice(idx, 1); continue; }
        return parseArNum(n);
    }
    return 1;
}

function extractQuantityFallback(content) {
    const re = /\d+(?:[.,٫]\d+)?/g;
    let m;
    while ((m = re.exec(content))) {
        const end = m.index + m[0].length;
        const nextChar = content[end] || '';
        if (/[كجغ]/.test(nextChar)) continue;
        return parseArNum(m[0]);
    }
    return 1;
}

function parseMessages(text) {
    text = toEnglishDigits(text);
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const paymentKeywords = /(بعت|حولت|دفعت|ارسلت|أرسلت|استلمت)/;
    const out = [];
    for (let raw of lines) {
        let content = stripWhatsappPrefix(raw).trim();
        if (!content || /<Media omitted>|omitted/i.test(content)) continue;
        if (paymentKeywords.test(content) && /\d/.test(content)) {
            const numMatch = content.match(/(\d+(?:[.,٫]\d+)?)/);
            const amount = numMatch ? parseArNum(numMatch[1]) : 0;
            out.push({ id: newId(), type: 'payment', amount, note: content, productId: null, quantity: null, unitPrice: 0 });
            continue;
        }
        const product = matchProductInContent(content);
        if (product) {
            const quantity = extractQuantityForProduct(content, product);
            out.push({ id: newId(), type: 'item', productId: product.id, quantity, unitPrice: 0, amount: 0, note: content });
        } else {
            const quantity = extractQuantityFallback(content);
            out.push({ id: newId(), type: 'unclear', amount: 0, note: content, productId: null, quantity, unitPrice: 0 });
        }
    }
    return out;
}

/* ---------- products ---------- */
async function addProduct(warehouse) {
    const wh = warehouse === 'raw' ? 'raw' : 'cold';
    const tempId = 'temp_' + Date.now();
    const tempProduct = { id: tempId, name: '', category: '', unit: '', status: 'Active', warehouse: wh };

    state.products.push(tempProduct);
    view = 'products';
    productsManagerWarehouse = wh;
    render();

    requestAnimationFrame(() => {
        const el = document.getElementById(`product-name-${tempId}`);
        if (el) {
            el.focus();
            try { el.select(); } catch (_) {}
        }
    });

    try {
        const json = await apiFetch('products', 'POST', { name: '', category: '', unit: '', status: 'Active', warehouse: wh });
        state.products = state.products.map(p => p.id === tempId ? json.product : p);
        render();
    } catch (e) {
        state.products = state.products.filter(p => p.id !== tempId);
        render();
        showToast('تعذر إضافة الصنف');
    }
}
async function updateProduct(id, field, value) {
    const p = state.products.find(p => p.id === id);
    if (!p) return;
    p[field] = value;
    try {
        await apiFetch('products/' + id, 'PUT', {
            [field]: value
        });
    } catch (e) {}
}
async function deleteProduct(id) {
    if (!confirm('حذف الصنف؟')) return;
    try {
        await apiFetch('products/' + id, 'DELETE');
        state.products = state.products.filter(p => p.id !== id);
        render();
    } catch (e) {}
}

/* ---------- ترتيب الأصناف (سحب وإفلات + أسهم لأعلى/أسفل) ---------- */
let _dragProductId = null;

function _productListIdsForWarehouse(wh) {
    return state.products.filter(p => (p.warehouse || 'cold') === wh).map(p => p.id);
}

async function saveProductOrder(wh) {
    const ids = _productListIdsForWarehouse(wh);
    // رتّب المصفوفة الكاملة محليًا فورًا (استجابة لحظية) قبل ما نرسلها للسيرفر
    const order = {};
    ids.forEach((id, i) => { order[id] = i; });
    state.products.sort((a, b) => {
        const wa = (a.warehouse || 'cold'), wb = (b.warehouse || 'cold');
        if (wa === wh && wb === wh) return order[a.id] - order[b.id];
        return 0;
    });
    render();
    try {
        await apiFetch('products/reorder', 'POST', { ids });
    } catch (e) {
        showToast('تعذر حفظ الترتيب، حاول تاني');
    }
}

function moveProduct(id, direction) {
    const wh = productsManagerWarehouse;
    const ids = _productListIdsForWarehouse(wh);
    const idx = ids.indexOf(id);
    const newIdx = idx + direction;
    if (idx === -1 || newIdx < 0 || newIdx >= ids.length) return;
    [ids[idx], ids[newIdx]] = [ids[newIdx], ids[idx]];
    _applyProductOrderIds(wh, ids);
    saveProductOrder(wh);
}

function _applyProductOrderIds(wh, orderedIds) {
    const orderIndex = {};
    orderedIds.forEach((id, i) => { orderIndex[id] = i; });
    const others = state.products.filter(p => (p.warehouse || 'cold') !== wh);
    const whProducts = state.products.filter(p => (p.warehouse || 'cold') === wh);
    whProducts.sort((a, b) => orderIndex[a.id] - orderIndex[b.id]);
    // رجّع نفس ترتيب الظهور الأصلي: أصناف المخزن ده بترتيبها الجديد بمكان أول صنف كان فيه
    const merged = [];
    let whPtr = 0;
    let inserted = false;
    for (const p of state.products) {
        if ((p.warehouse || 'cold') === wh) {
            if (!inserted) {
                merged.push(...whProducts);
                inserted = true;
            }
        } else {
            merged.push(p);
        }
    }
    if (!inserted) merged.push(...whProducts);
    state.products = merged;
}

function productDragStart(ev) {
    const tr = ev.currentTarget;
    _dragProductId = tr.getAttribute('data-product-id');
    ev.dataTransfer.effectAllowed = 'move';
    try { ev.dataTransfer.setData('text/plain', _dragProductId); } catch (_) {}
    tr.classList.add('dragging');
}

function productDragOver(ev) {
    ev.preventDefault();
    const tbody = document.getElementById('productsSortableBody');
    if (!tbody) return;
    const tr = ev.currentTarget;
    const rect = tr.getBoundingClientRect();
    const after = (ev.clientY - rect.top) > (rect.height / 2);
    const draggingEl = tbody.querySelector('.dragging');
    if (!draggingEl || draggingEl === tr) return;
    if (after) tr.after(draggingEl);
    else tr.before(draggingEl);
}

function productDrop(ev) {
    ev.preventDefault();
}

function productDragEnd() {
    const tbody = document.getElementById('productsSortableBody');
    if (!tbody) { _dragProductId = null; return; }
    const newIds = Array.from(tbody.querySelectorAll('tr[data-product-id]')).map(tr => tr.getAttribute('data-product-id'));
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
    _dragProductId = null;
    if (!newIds.length) return;
    _applyProductOrderIds(productsManagerWarehouse, newIds);
    saveProductOrder(productsManagerWarehouse);
}

/* ---------- inventory ---------- */
async function updateInventoryItem(id, field, value) {
    const item = inventory.find(i => i.id === id);
    if (!item) return;
    if (field === 'opening_qty') return;
    let payload;
    if (field === 'actual_qty') {
        const raw = (value || '').toString().trim();
        item.actual_qty = raw === '' ? null : (parseArNum(raw) || 0);
        payload = { actual_qty: item.actual_qty };
    } else {
        const numVal = parseArNum(value) || 0;
        item[field] = numVal;
        item.total_qty = parseArNum(item.opening_qty) + parseArNum(item.received_qty);
        item.remaining_qty = item.total_qty - parseArNum(item.issued_qty);
        payload = {
            [field]: numVal
        };
    }
    item.deficit = (item.actual_qty !== null && item.actual_qty !== undefined) ? (parseArNum(item.remaining_qty) - parseArNum(item.actual_qty)) : null;

    try {
        await apiFetch('inventory/' + id, 'PUT', payload);
        if (view === 'raw') renderRawStore();
        else renderInventory();
    } catch (e) {}
}

/* ---------- clients ---------- */
async function addClient() {
    const input = document.getElementById('newClientName');
    const phoneInput = document.getElementById('newClientPhone');
    const name = input.value.trim();
    const phone = phoneInput ? phoneInput.value.trim() : '';
    if (!name) { showToast('اكتب اسم العميل الأول'); return; }
    try {
        const json = await apiFetch('clients', 'POST', { name, phone });
        state.clients.push(json.client);
        input.value = '';
        if (phoneInput) phoneInput.value = '';
        render();
    } catch (e) {}
}
async function updateClientPhone(id, value) {
    const c = getClient(id);
    if (!c) return;
    c.phone = value;
    try {
        await apiFetch('clients/' + id, 'PUT', { phone: value });
    } catch (e) {}
}
async function deleteClient(id) {
    if (!confirm('هل تريد حذف هذا العميل وكل سجله؟ لا يمكن التراجع.')) return;
    try {
        await apiFetch('clients/' + id, 'DELETE');
        state.clients = state.clients.filter(c => c.id !== id);
        render();
    } catch (e) {}
}

function openClient(id) {
    currentClientId = id;
    view = 'client';
    staged = [];
    draftItems = [];
    clientHistoryAnchor = addDaysStr(todayStr(), -3);
    render();
}

function goHome() {
    view = 'home';
    currentClientId = null;
    render();
}
async function openInventory() {
    view = 'inventory';
    inventoryLoading = true;
    render(); // ادخل على طول زي باقي الأقسام
    await loadInventory();
    render(); // حدّث بالبيانات الفعلية أول ما توصل
}
async function openRawStore() {
    view = 'raw';
    inventoryLoading = true;
    render();
    await loadInventory();
    render();
}

function openProductsManager(warehouse) {
    view = 'products';
    productsManagerWarehouse = warehouse === 'raw' ? 'raw' : 'cold';
    render();
}

function backFromProductsManager() {
    if (productsManagerWarehouse === 'raw') openRawStore();
    else openInventory();
}
async function openProduction() {
    view = 'production';
    productionDraftItems = [];
    currentProductionDate = todayStr();
    render();
}

function openDispatch() {
    view = 'dispatch';
    currentDispatchRecordId = null;
    currentDispatchDate = todayStr();
    render();
}

function changeDispatchDate(v) {
    currentDispatchDate = v;
    renderDispatchHistory();
}

function openWorkers() {
    view = 'workers';
    currentWorkerId = null;
    render();
}

function openWorker(id) {
    currentWorkerId = id;
    view = 'worker';
    workerHistoryAnchor = addDaysStr(todayStr(), -6);
    render();
}

function openTill() {
    view = 'till';
    currentTillDate = todayStr();
    render();
}

async function renameClient(id, value) {
    const c = getClient(id);
    if (!c) return;
    const name = value.trim() || c.name;
    c.name = name;
    try {
        await apiFetch('clients/' + id, 'PUT', { name });
    } catch (e) {}
    renderClientView();
}

/* ---------- invoice creation ---------- */
function doParse() {
    const text = document.getElementById('pasteArea').value;
    if (!text.trim()) { showToast('الصق الرسايل الأول'); return; }
    staged = parseMessages(text);
    renderStaged();
}

function updateStagedField(id, field, value) {
    const item = staged.find(s => s.id === id);
    if (!item) return;
    if (field === 'type') item.type = value;
    if (field === 'productId') item.productId = value || null;
    if (field === 'quantity') item.quantity = value === '' ? 1 : parseArNum(value);
    if (field === 'unitPrice') item.unitPrice = value === '' ? 0 : parseArNum(value);
    if (field === 'amount') item.amount = parseArNum(value) || 0;

    if (item.type === 'item') {
        item.amount = Math.round((item.quantity || 0) * (item.unitPrice || 0) * 100) / 100;
    }
}
async function confirmStaged() {
    const client = getClient(currentClientId);
    if (!client) return;
    const items = staged.filter(s => s.type === 'item' && s.productId);
    const payments = staged.filter(s => s.type === 'payment');
    if (!items.length && !payments.length) { showToast('مفيش عناصر جاهزة للإضافة'); return; }
    try {
        if (items.length) {
            const invItems = items.map(s => ({ productId: s.productId, quantity: s.quantity, unitPrice: s.unitPrice }));
            const rawText = items.map(s => s.note).join('\n');
            const json = await apiFetch('clients/' + client.id + '/invoices', 'POST', { items: invItems, rawText });
            client.invoices.push(json.invoice);
        }
        for (const p of payments) {
            const json = await apiFetch('clients/' + client.id + '/payments', 'POST', { amount: p.amount, note: p.note });
            client.payments.push(json.payment);
        }
        staged = [];
        document.getElementById('pasteArea').value = '';
        clientHistoryAnchor = addDaysStr(todayStr(), -3);
        renderClientView();
        showToast('تم تسجيل العملية');
    } catch (e) {}
}

function discardStaged() {
    staged = [];
    renderStaged();
}

/* ---------- manual draft invoice ---------- */
function lastPriceForProduct(productId) {
    let latest = null;
    for (const c of state.clients) {
        for (const inv of c.invoices) {
            for (const it of(inv.items || [])) {
                if (it.productId === productId) {
                    if (!latest || new Date(inv.date) > new Date(latest.date)) latest = { date: inv.date, price: it.unitPrice };
                }
            }
        }
    }
    return latest ? latest.price : null;
}

function onDraftProductChange() {
    const productId = document.getElementById('draftProduct').value;
    const priceEl = document.getElementById('draftPrice');
    if (!productId || !priceEl) return;
    const last = lastPriceForProduct(productId);
    priceEl.value = last ? toArabicDigits(last) : '';
}

function addDraftItem() {
    const productId = document.getElementById('draftProduct').value;
    const qty = parseArNum(document.getElementById('draftQty').value) || 1;
    const priceRaw = document.getElementById('draftPrice').value;
    const price = parseArNum(priceRaw) || 0;
    if (!productId) { showToast('اختار صنف'); return; }
    if (!priceRaw || price <= 0) { showToast('اكتب سعر الصنف (السعر بيتغير كل مرة)'); return; }
    draftItems.push({ id: newId(), productId, quantity: qty, unitPrice: price });
    document.getElementById('draftQty').value = '';
    document.getElementById('draftPrice').value = '';
    renderDraft();
}

function removeDraftItem(id) {
    draftItems = draftItems.filter(d => d.id !== id);
    renderDraft();
}
async function saveDraftInvoice() {
    if (!draftItems.length) { showToast('ضيف صنف الأول'); return; }
    const client = getClient(currentClientId);
    if (!client) return;
    try {
        const invItems = draftItems.map(d => ({ productId: d.productId, quantity: d.quantity, unitPrice: d.unitPrice }));
        const json = await apiFetch('clients/' + client.id + '/invoices', 'POST', { items: invItems, rawText: 'إضافة يدوية' });
        client.invoices.push(json.invoice);
        draftItems = [];
        clientHistoryAnchor = addDaysStr(todayStr(), -3);
        renderClientView();
        showToast('اتحفظت الفاتورة');
    } catch (e) {}
}

/* ---------- payments ---------- */
async function addPayment() {
    const amount = parseArNum(document.getElementById('payAmount').value) || 0;
    const note = document.getElementById('payNote').value;
    const source = document.getElementById('paySource').value;
    if (amount <= 0) { showToast('اكتب مبلغ صحيح'); return; }
    const client = getClient(currentClientId);
    if (!client) return;
    try {
        const json = await apiFetch('clients/' + client.id + '/payments', 'POST', { amount, note, source });
        const payment = json.payment;
        if (payment.till) till.push(payment.till);
        delete payment.till;
        client.payments.push(payment);
        document.getElementById('payAmount').value = '';
        document.getElementById('payNote').value = '';
        clientHistoryAnchor = addDaysStr(todayStr(), -3);
        renderClientView();
        showToast('اتسجلت الدفعة وسُجلت وارد في الخزنة');
    } catch (e) {}
}
async function deleteInvoice(id) {
    const client = getClient(currentClientId);
    if (!client) return;
    try {
        await apiFetch('invoices/' + id, 'DELETE');
        client.invoices = client.invoices.filter(i => i.id !== id);
        renderClientView();
    } catch (e) {}
}
async function deletePayment(id) {
    const client = getClient(currentClientId);
    if (!client) return;
    try {
        await apiFetch('payments/' + id, 'DELETE');
        client.payments = client.payments.filter(p => p.id !== id);
        till = till.filter(t => !(t.refType === 'client_payment' && t.refId === id));
        renderClientView();
    } catch (e) {}
}

/* ================= الموردين (suppliers) ================= */
function openSuppliers() {
    view = 'suppliers';
    currentSupplierId = null;
    render();
}
function openSupplier(id) {
    currentSupplierId = id;
    view = 'supplier';
    supplierDraftItems = [];
    supplierHistoryAnchor = addDaysStr(todayStr(), -3);
    render();
}
async function addSupplier() {
    const input = document.getElementById('newSupplierName');
    const phoneInput = document.getElementById('newSupplierPhone');
    const name = input.value.trim();
    const phone = phoneInput ? phoneInput.value.trim() : '';
    if (!name) { showToast('اكتب اسم المورد الأول'); return; }
    try {
        const json = await apiFetch('suppliers', 'POST', { name, phone });
        state.suppliers.push(json.supplier);
        input.value = '';
        if (phoneInput) phoneInput.value = '';
        render();
    } catch (e) {}
}
async function renameSupplier(id, value) {
    const s = getSupplier(id);
    if (!s) return;
    const name = value.trim() || s.name;
    s.name = name;
    try {
        await apiFetch('suppliers/' + id, 'PUT', { name });
    } catch (e) {}
    renderSupplierView();
}
async function updateSupplierPhone(id, value) {
    const s = getSupplier(id);
    if (!s) return;
    s.phone = value;
    try {
        await apiFetch('suppliers/' + id, 'PUT', { phone: value });
    } catch (e) {}
}
async function deleteSupplier(id) {
    if (!confirm('هل تريد حذف هذا المورد وكل سجله؟ لا يمكن التراجع.')) return;
    try {
        await apiFetch('suppliers/' + id, 'DELETE');
        state.suppliers = state.suppliers.filter(s => s.id !== id);
        render();
    } catch (e) {}
}

function lastSupplierPriceForProduct(productId) {
    let latest = null;
    for (const s of state.suppliers) {
        for (const inv of s.invoices) {
            for (const it of(inv.items || [])) {
                if (it.productId === productId) {
                    if (!latest || new Date(inv.date) > new Date(latest.date)) latest = { date: inv.date, price: it.unitPrice };
                }
            }
        }
    }
    return latest ? latest.price : null;
}
function onSupplierDraftProductChange() {
    const productId = document.getElementById('supplierDraftProduct').value;
    const priceEl = document.getElementById('supplierDraftPrice');
    if (!productId || !priceEl) return;
    const last = lastSupplierPriceForProduct(productId);
    priceEl.value = last ? toArabicDigits(last) : '';
}
function addSupplierDraftItem() {
    const productId = document.getElementById('supplierDraftProduct').value;
    const qty = parseArNum(document.getElementById('supplierDraftQty').value) || 1;
    const priceRaw = document.getElementById('supplierDraftPrice').value;
    const price = parseArNum(priceRaw) || 0;
    if (!productId) { showToast('اختار خامة'); return; }
    if (!priceRaw || price <= 0) { showToast('اكتب سعر الخامة (السعر بيتغير كل مرة)'); return; }
    supplierDraftItems.push({ id: newId(), productId, quantity: qty, unitPrice: price });
    document.getElementById('supplierDraftQty').value = '';
    document.getElementById('supplierDraftPrice').value = '';
    renderSupplierDraft();
}
function removeSupplierDraftItem(id) {
    supplierDraftItems = supplierDraftItems.filter(d => d.id !== id);
    renderSupplierDraft();
}
async function saveSupplierDraftInvoice() {
    if (!supplierDraftItems.length) { showToast('ضيف خامة الأول'); return; }
    const supplier = getSupplier(currentSupplierId);
    if (!supplier) return;
    const dateEl = document.getElementById('supplierInvoiceDate');
    const date = dateEl ? dateEl.value : todayStr();
    try {
        const invItems = supplierDraftItems.map(d => ({ productId: d.productId, quantity: d.quantity, unitPrice: d.unitPrice }));
        const json = await apiFetch('suppliers/' + supplier.id + '/invoices', 'POST', { items: invItems, date });
        supplier.invoices.push(json.invoice);
        supplierDraftItems = [];
        // فاتورة التوريد بتزوّد الوارد في مخزن الخامات؛ لو الشاشة ده مفتوحة حاليًا حدّثها
        if (view === 'raw') await loadInventory();
        supplierHistoryAnchor = addDaysStr(todayStr(), -3);
        renderSupplierView();
        showToast('اتحفظت فاتورة التوريد وزادت الوارد في مخزن الخامات');
    } catch (e) {}
}
async function addSupplierPayment() {
    const amount = parseArNum(document.getElementById('supplierPayAmount').value) || 0;
    const note = document.getElementById('supplierPayNote').value;
    const source = document.getElementById('supplierPaySource').value;
    if (amount <= 0) { showToast('اكتب مبلغ صحيح'); return; }
    const supplier = getSupplier(currentSupplierId);
    if (!supplier) return;
    try {
        const json = await apiFetch('suppliers/' + supplier.id + '/payments', 'POST', { amount, note, source });
        const payment = json.payment;
        if (payment.till) till.push(payment.till);
        delete payment.till;
        supplier.payments.push(payment);
        document.getElementById('supplierPayAmount').value = '';
        document.getElementById('supplierPayNote').value = '';
        supplierHistoryAnchor = addDaysStr(todayStr(), -3);
        renderSupplierView();
        showToast('اتسجلت الدفعة وسُجلت مصروف في الخزنة');
    } catch (e) {}
}
async function deleteSupplierInvoice(id) {
    const supplier = getSupplier(currentSupplierId);
    if (!supplier) return;
    try {
        await apiFetch('supplier-invoices/' + id, 'DELETE');
        supplier.invoices = supplier.invoices.filter(i => i.id !== id);
        if (view === 'raw') await loadInventory();
        renderSupplierView();
    } catch (e) {}
}
async function deleteSupplierPayment(id) {
    const supplier = getSupplier(currentSupplierId);
    if (!supplier) return;
    try {
        await apiFetch('supplier-payments/' + id, 'DELETE');
        supplier.payments = supplier.payments.filter(p => p.id !== id);
        till = till.filter(t => !(t.refType === 'supplier_payment' && t.refId === id));
        renderSupplierView();
    } catch (e) {}
}

function renderSuppliersHome() {
    const area = document.getElementById('mainArea');
    const totalOwed = state.suppliers.reduce((s, sp) => s + supplierBalance(sp), 0);
    area.innerHTML = `
    <div class="header">
      <div>
        <h1>الموردين</h1>
        <div class="subtitle">حساب كل مورد لوحده، مع سجل كامل لكل فاتورة توريد بتزوّد مخزن الخامات تلقائيًا</div>
      </div>
    </div>
    <div class="card total-card">
      <div class="label">إجمالي المستحق لكل الموردين</div>
      <div class="val ${totalOwed>0?'neg':'pos'}">${fmt(totalOwed)} ج</div>
      <div class="sub">${toArabicDigits(state.suppliers.length)} عدد الموردين</div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>الموردين</h3>
        <div class="form-group">
          <input type="text" id="newSupplierName" placeholder="اسم المورد الجديد..." class="tbl-input">
          <input type="text" id="newSupplierPhone" placeholder="رقم الهاتف (اختياري)" class="tbl-input" style="margin-top:8px;">
          <button class="btn btn-cheese btn-sm" style="margin-top:8px;" onclick="addSupplier()">+ إضافة مورد</button>
        </div>
        <div id="suppliersList">
          ${!state.suppliers.length ? `<div class="empty">لسه مفيش موردين. ضيف مورد جديد.</div>` : state.suppliers.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(s=>{
            const bal = supplierBalance(s);
            return `
              <div class="client-card" onclick="openSupplier('${s.id}')">
                <div class="client-info"><div class="client-name">${esc(s.name)}</div>${s.phone?`<div style="font-size:12px;color:var(--ink-soft);">📞 ${esc(s.phone)}</div>`:''}</div>
                <div class="client-balance ${bal>0?'neg':'pos'}">${fmt(bal)} ج مستحق</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderSupplierView() {
    const supplier = getSupplier(currentSupplierId);
    if (!supplier) return openSuppliers();
    const area = document.getElementById('mainArea');
    const bal = supplierBalance(supplier);
    const invTotal = supplier.invoices.reduce((s,i)=>s+i.total,0);
    const payTotal = supplier.payments.reduce((s,p)=>s+p.amount,0);
    area.innerHTML = `
    <div class="header">
      <div style="display:flex;align-items:center;gap:15px;">
        <button class="btn btn-ghost btn-sm" onclick="openSuppliers()">→ كل الموردين</button>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:15px;margin-bottom:8px;">
      <input type="text" class="h1-input" value="${esc(supplier.name)}" onchange="renameSupplier('${supplier.id}',this.value)">
      <button class="btn btn-ghost btn-sm" style="color:#e53e3e;" onclick="deleteSupplier('${supplier.id}')">حذف المورد</button>
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:15px;">
      <span class="mini-label" style="margin:0;">📞</span>
      <input type="text" class="tbl-input" style="max-width:220px;" placeholder="رقم الهاتف" value="${esc(supplier.phone||'')}" onchange="updateSupplierPhone('${supplier.id}',this.value)">
    </div>
    <div class="card balance-card">
      <div class="label">مستحق للمورد</div>
      <div class="val ${bal>0?'neg':'pos'}">${fmt(bal)} ج</div>
      <div class="balance-stats">
        <div class="stat-mini"><span class="stat-val">${fmt(invTotal)}</span><span class="stat-label">إجمالي فواتير التوريد</span></div>
        <div class="stat-mini"><span class="stat-val">${fmt(payTotal)}</span><span class="stat-label">إجمالي المسدد</span></div>
      </div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>فاتورة توريد جديدة</h3>
        <div class="form-group">
          <label class="mini-label">تاريخ التوريد</label>
          <input type="date" id="supplierInvoiceDate" class="tbl-input" value="${todayStr()}">
          <label class="mini-label">الخامة</label>
          <select id="supplierDraftProduct" class="tbl-input" onchange="onSupplierDraftProductChange()">
            <option value="">اختر خامة</option>
            ${rawProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}
          </select>
          <div style="display:flex; gap:8px; margin-top:8px;">
            <div style="flex:1;">
              <label class="mini-label">الكمية</label>
              <input type="text" inputmode="decimal" dir="ltr" id="supplierDraftQty" placeholder="الكمية" class="tbl-input num-input">
            </div>
            <div style="flex:1;">
              <label class="mini-label">السعر</label>
              <input type="text" inputmode="decimal" dir="ltr" id="supplierDraftPrice" placeholder="السعر" class="tbl-input num-input">
            </div>
          </div>
          <button class="btn btn-cheese btn-sm" style="margin-top:8px;width:100%;" onclick="addSupplierDraftItem()">+ إضافة لفاتورة التوريد</button>
        </div>
        <div id="supplierDraftList"></div>
      </div>
      <div class="card">
        <h3>تسجيل دفعة للمورد (خصم من المستحق)</h3>
        <div class="form-group">
          <label class="mini-label">المبلغ</label>
          <input type="text" inputmode="decimal" dir="ltr" id="supplierPayAmount" placeholder="المبلغ" class="tbl-input num-input">
          <label class="mini-label">طريقة الدفع</label>
          <select id="supplierPaySource" class="tbl-input">
            <option value="cash">نقدي</option>
            <option value="wallet">محفظة</option>
          </select>
          <label class="mini-label">ملاحظة</label>
          <input type="text" id="supplierPayNote" placeholder="اختياري" class="tbl-input">
          <button class="btn btn-cheese" style="margin-top:8px;width:100%;" onclick="addSupplierPayment()">تسجيل الدفعة</button>
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
        <h3 style="margin:0;">سجل المورد</h3>
        <div style="display:flex; gap:8px; align-items:center;">
          <input type="date" class="tbl-input" style="width:auto;" value="${supplierHistoryAnchor}" onchange="changeSupplierHistoryAnchor(this.value)">
          <button class="btn btn-ghost btn-sm" onclick="printSupplierSummary()">🖨️ طباعة الملخص</button>
        </div>
      </div>
      <div id="supplierHistoryArea"></div>
    </div>
  `;
    renderSupplierDraft();
    renderSupplierHistory();
}

function renderSupplierDraft() {
    const area = document.getElementById('supplierDraftList'); if (!area) return;
    if (!supplierDraftItems.length) { area.innerHTML = ''; return; }
    let total = 0;
    const rows = supplierDraftItems.map(d => {
        const p = productById(d.productId);
        const sub = (d.unitPrice||0) * d.quantity; total += sub;
        return `<tr><td>${p?esc(p.name):'—'}</td><td>${toArabicDigits(d.quantity)}</td><td>${fmt(d.unitPrice)} ج</td><td>${fmt(sub)} ج</td>
      <td><button class="del-btn" onclick="removeSupplierDraftItem('${d.id}')">✕</button></td></tr>`;
    }).join('');
    area.innerHTML = `
    <table><thead><tr><th>الخامة</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row-actions">
      <div style="font-weight:700;">الإجمالي: ${fmt(total)} ج</div>
      <button class="btn btn-cheese btn-sm" onclick="saveSupplierDraftInvoice()">حفظ فاتورة التوريد</button>
    </div>`;
}

function changeSupplierHistoryAnchor(v) { supplierHistoryAnchor = v; renderSupplierHistory(); }

function renderSupplierHistory() {
    const area = document.getElementById('supplierHistoryArea'); if (!area) return;
    const supplier = getSupplier(currentSupplierId); if (!supplier) return;
    const days = windowDates(supplierHistoryAnchor, 4);
    const events = [
        ...supplier.invoices.map(i=>({date:i.date, kind:'invoice', ref:i})),
        ...supplier.payments.map(p=>({date:p.date, kind:'payment', ref:p})),
    ].filter(e=> days.includes(localDateStr(new Date(e.date))))
     .sort((a,b)=> new Date(b.date)-new Date(a.date));
    if (!events.length) { area.innerHTML = `<div class="empty">مفيش فواتير توريد أو دفعات من ${toArabicDigits(days[0])} لحد ${toArabicDigits(days[days.length-1])}</div>`; return; }
    area.innerHTML = events.map(e=>{
        const dt = new Date(e.date);
        const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
        if (e.kind === 'invoice') {
            return `<div class="invoice-card">
        <div class="invoice-head"><span class="tag item">فاتورة توريد</span><span class="dt">${dateStr}</span></div>
        <table>${e.ref.items.map(it=>`<tr><td>${esc(it.productName)}</td><td>×${toArabicDigits(it.quantity)}</td><td>${fmt(it.unitPrice)} ج</td><td>${fmt(it.subtotal)} ج</td></tr>`).join('')}</table>
        <div class="invoice-head" style="margin-top:6px;margin-bottom:0;">
          <span class="invoice-total">الإجمالي: ${fmt(e.ref.total)} ج</span>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-ghost btn-sm" style="padding:4px 10px;" onclick="printSupplierInvoice('${e.ref.id}')">🖨️ طباعة</button>
            <button class="del-btn" onclick="deleteSupplierInvoice('${e.ref.id}')">حذف ✕</button>
          </div>
        </div>
      </div>`;
        } else {
            return `<div class="payment-line">
        <div><span class="tag payment">دفعة</span> <span style="margin-right:8px;color:var(--ink-soft);font-size:12px;">${dateStr}</span>
          ${e.ref.note?`<div style="font-size:12.5px;color:var(--ink-soft);margin-top:4px;">${esc(e.ref.note)}</div>`:''}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="amt-minus">- ${fmt(e.ref.amount)} ج</span>
          <button class="del-btn" onclick="deleteSupplierPayment('${e.ref.id}')">✕</button>
        </div>
      </div>`;
        }
    }).join('');
}

function printSupplierInvoice(invoiceId) {
    const supplier = getSupplier(currentSupplierId); if (!supplier) return;
    const inv = supplier.invoices.find(i=>i.id===invoiceId); if (!inv) { showToast('الفاتورة مش موجودة'); return; }
    const dt = new Date(inv.date);
    const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
    const bal = supplierBalance(supplier);
    const rows = (inv.items||[]).map(it=>`
    <tr>
      <td>${esc(it.productName)}<br><span style="color:#444;">×${toArabicDigits(it.quantity)} @ ${fmt(it.unitPrice)}</span></td>
      <td>${fmt(it.subtotal)}</td>
    </tr>
  `).join('');
    document.getElementById('printArea').innerHTML = `
    <div class="receipt">
      <h2>دفتر حساب الجبنة</h2>
      <div class="r-sub">فاتورة توريد من: ${esc(supplier.name)}${supplier.phone?(' — '+esc(supplier.phone)):''}</div>
      <div class="r-sub">${dateStr}</div>
      <hr>
      <table>
        <thead><tr><th>الخامة</th><th>الإجمالي</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <hr>
      <div class="r-total"><span>إجمالي الفاتورة</span><span>${fmt(inv.total)} ج</span></div>
      <div class="r-total"><span>المستحق للمورد حاليًا</span><span>${fmt(bal)} ج</span></div>
      <div class="r-foot">دفتر حساب الجبنة 🧀</div>
    </div>
  `;
    setTimeout(()=> window.print(), 50);
}

function printSupplierSummary() {
    const supplier = getSupplier(currentSupplierId); if (!supplier) return;
    const days = windowDates(supplierHistoryAnchor, 4);
    const events = [
        ...supplier.invoices.map(i=>({date:i.date, kind:'invoice', ref:i})),
        ...supplier.payments.map(p=>({date:p.date, kind:'payment', ref:p})),
    ].filter(e=> days.includes(localDateStr(new Date(e.date))))
     .sort((a,b)=> new Date(a.date)-new Date(b.date));
    if (!events.length) { showToast('مفيش عمليات في الفترة دي عشان تتطبع'); return; }

    const bal = supplierBalance(supplier);
    const rangeStr = days.length>1 ? `${toArabicDigits(days[0])} → ${toArabicDigits(days[days.length-1])}` : toArabicDigits(days[0]);

    const rowsHtml = events.map(e=>{
        const dt = new Date(e.date);
        const timeStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
        if (e.kind === 'invoice') {
            const itemsLine = (e.ref.items||[]).map(it=>`${esc(it.productName)} ×${toArabicDigits(it.quantity)}`).join('، ');
            return `<tr>
        <td>فاتورة توريد — ${timeStr}<br><span style="color:#444;">${itemsLine}</span></td>
        <td>${fmt(e.ref.total)}</td>
      </tr>`;
        } else {
            return `<tr>
        <td>دفعة — ${timeStr}${e.ref.note?('<br><span style="color:#444;">'+esc(e.ref.note)+'</span>'):''}</td>
        <td>-${fmt(e.ref.amount)}</td>
      </tr>`;
        }
    }).join('');

    document.getElementById('printArea').innerHTML = `
    <div class="receipt">
      <h2>دفتر حساب الجبنة</h2>
      <div class="r-sub">ملخص حساب مورد: ${esc(supplier.name)}${supplier.phone?(' — '+esc(supplier.phone)):''}</div>
      <div class="r-sub">الفترة: ${rangeStr}</div>
      <hr>
      <table>
        <thead><tr><th>العملية</th><th>القيمة</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <hr>
      <div class="r-total"><span>المستحق للمورد حاليًا</span><span>${fmt(bal)} ج</span></div>
      <div class="r-foot">دفتر حساب الجبنة 🧀</div>
    </div>
  `;
    setTimeout(()=> window.print(), 50);
}

/* ---------- التصنيع (production batches) ---------- */
function addProductionDraftItem() {
    const productId = document.getElementById('prodRawProduct').value;
    const qty = parseArNum(document.getElementById('prodRawQty').value) || 0;
    if (!productId) { showToast('اختار خامة'); return; }
    if (qty <= 0) { showToast('اكتب كمية الخامة'); return; }
    productionDraftItems.push({ id: newId(), productId, quantity: qty });
    document.getElementById('prodRawQty').value = '';
    renderProductionDraft();
}

function removeProductionDraftItem(id) {
    productionDraftItems = productionDraftItems.filter(d => d.id !== id);
    renderProductionDraft();
}
async function saveProductionBatch() {
    if (!productionDraftItems.length) { showToast('ضيف خامة واحدة على الأقل'); return; }
    const nameEl = document.getElementById('prodBatchName');
    const outputProductId = document.getElementById('prodOutputProduct').value;
    const outputQty = parseArNum(document.getElementById('prodOutputQty').value) || 0;
    if (!outputProductId) { showToast('اختار المنتج الناتج (هيتضاف لغرفة التبريد)'); return; }
    if (outputQty <= 0) { showToast('اكتب الكمية الناتجة'); return; }
    try {
        const json = await apiFetch('production', 'POST', {
            name: nameEl.value.trim(),
            rawItems: productionDraftItems.map(d => ({ productId: d.productId, quantity: d.quantity })),
            outputProductId,
            outputQuantity: outputQty,
        });
        productionBatches.push(json.batch);
        productionDraftItems = [];
        nameEl.value = '';
        document.getElementById('prodOutputQty').value = '';
        currentProductionDate = todayStr();
        // حدّث المخزون المحمّل محليًا عشان لو رجعت لغرفة التبريد/مخزن الخامات يبقى محدث فورًا
        await loadInventory();
        renderProduction();
        showToast(`تم حفظ الوجبة ✓ الناتج: ${fmt(json.batch.outputQuantity)} ${json.batch.outputProductName}`);
    } catch (e) {}
}
async function deleteProductionBatch(id) {
    if (!confirm('حذف الوجبة؟ هيترجع الخامات ويتخصم الناتج من غرفة التبريد.')) return;
    try {
        await apiFetch('production/' + id, 'DELETE');
        productionBatches = productionBatches.filter(b => b.id !== id);
        await loadInventory();
        renderProduction();
    } catch (e) {}
}

/* ---------- صرف البضاعة (dispatch) ---------- */
// بيدوّر على تحميلة موجودة بنفس الاسم والتاريخ، أو ينشئ تحميلة جديدة (فاضية) لو مش موجودة
async function openOrCreateDispatchRecord() {
    const dateEl = document.getElementById('dispDate');
    const nameEl = document.getElementById('dispPersonName');
    const date = dateEl ? dateEl.value : currentDispatchDate;
    const name = nameEl ? nameEl.value.trim() : '';
    if (!name) { showToast('اكتب اسم الشخص اللي حمل'); return; }
    currentDispatchDate = date;
    const existing = dispatchRecords.find(r => r.date === date && normalizeAr(r.personName) === normalizeAr(name));
    if (existing) {
        currentDispatchRecordId = existing.id;
        renderDispatch();
        return;
    }
    try {
        const json = await apiFetch('dispatch', 'POST', { personName: name, date, items: [] });
        dispatchRecords.push(json.record);
        currentDispatchRecordId = json.record.id;
        renderDispatch();
        showToast('اتفتحت التحميلة، دلوقتي ضيف الأصناف واكتب في الجدول');
    } catch (e) {}
}

function editDispatchRecord(id) {
    const rec = dispatchRecords.find(r => r.id === id); if (!rec) return;
    currentDispatchRecordId = id;
    currentDispatchDate = rec.date;
    renderDispatch();
}

function closeDispatchEditor() {
    currentDispatchRecordId = null;
    renderDispatch();
}

async function addDispatchItemAction() {
    if (!currentDispatchRecordId) { showToast('افتح/ابدأ تحميلة الأول'); return; }
    const sel = document.getElementById('dispProductSelect');
    const productId = sel ? sel.value : '';
    if (!productId) { showToast('اختار صنف'); return; }
    const rec = dispatchRecords.find(r => r.id === currentDispatchRecordId); if (!rec) return;
    if ((rec.items || []).some(it => it.productId === productId)) { showToast('الصنف ده مضاف بالفعل في التحميلة دي'); sel.value = ''; return; }
    try {
        const json = await apiFetch('dispatch/' + currentDispatchRecordId + '/items', 'POST', { productId, dispatchedQty: 0, returnedQty: 0, soldQty: 0 });
        if (!rec.items) rec.items = [];
        rec.items.push(json.item);
        sel.value = '';
        renderDispatchEditorTable();
        showToast('اتضاف الصنف، اكتب الكمية في الجدول ✏️');
    } catch (e) {}
}

async function updateDispatchItemField(itemId, field, value) {
    const rec = dispatchRecords.find(r => r.id === currentDispatchRecordId); if (!rec) return;
    const item = (rec.items || []).find(it => it.id === itemId); if (!item) return;
    const num = parseArNum(value) || 0;
    item[field] = num;
    item.deficitQty = Math.round((item.dispatchedQty - item.returnedQty - item.soldQty) * 100) / 100;
    renderDispatchEditorTable();
    try {
        const json = await apiFetch('dispatch-items/' + itemId, 'PUT', { [field]: num });
        Object.assign(item, json.item);
        renderDispatchEditorTable();
        renderDispatchHistory();
        await loadInventory();
    } catch (e) {}
}

async function removeDispatchItemAction(itemId) {
    if (!confirm('حذف الصنف من التحميلة؟')) return;
    const rec = dispatchRecords.find(r => r.id === currentDispatchRecordId); if (!rec) return;
    try {
        await apiFetch('dispatch-items/' + itemId, 'DELETE');
        rec.items = (rec.items || []).filter(it => it.id !== itemId);
        renderDispatchEditorTable();
        renderDispatchHistory();
        await loadInventory();
    } catch (e) {}
}

async function updateDispatchNotes(value) {
    if (!currentDispatchRecordId) return;
    const rec = dispatchRecords.find(r => r.id === currentDispatchRecordId); if (!rec) return;
    rec.notes = value;
    try { await apiFetch('dispatch/' + currentDispatchRecordId, 'PUT', { notes: value }); } catch (e) {}
}

async function deleteDispatchAction(id) {
    if (!confirm('حذف سجل الصرف كله؟ كل الكميات "المباعة" فيه هترجع تاني لغرفة التبريد.')) return;
    try {
        await apiFetch('dispatch/' + id, 'DELETE');
        dispatchRecords = dispatchRecords.filter(r => r.id !== id);
        if (currentDispatchRecordId === id) currentDispatchRecordId = null;
        await loadInventory();
        renderDispatch();
    } catch (e) {}
}

/* ---------- العمال (workers & attendance) ---------- */
async function addWorker() {
    const nameEl = document.getElementById('newWorkerName');
    const wageEl = document.getElementById('newWorkerWage');
    const name = nameEl.value.trim();
    const dailyWage = parseArNum(wageEl.value) || 0;
    if (!name) { showToast('اكتب اسم العامل'); return; }
    try {
        const json = await apiFetch('workers', 'POST', { name, dailyWage });
        workers.push(json.worker);
        nameEl.value = '';
        wageEl.value = '';
        render();
    } catch (e) {}
}
async function updateWorkerField(id, field, value) {
    const w = getWorker(id);
    if (!w) return;
    if (field === 'dailyWage') w.dailyWage = parseArNum(value) || 0;
    else w[field] = value;
    try {
        await apiFetch('workers/' + id, 'PUT', {
            [field]: field === 'dailyWage' ? w.dailyWage : value
        });
    } catch (e) {}
}
async function deleteWorkerAction(id) {
    if (!confirm('حذف العامل وكل سجله؟ لا يمكن التراجع.')) return;
    try {
        await apiFetch('workers/' + id, 'DELETE');
        workers = workers.filter(w => w.id !== id);
        goWorkersHome();
    } catch (e) {}
}

function goWorkersHome() {
    view = 'workers';
    currentWorkerId = null;
    render();
}
async function markAttendance() {
    const worker = getWorker(currentWorkerId);
    if (!worker) return;
    const noteEl = document.getElementById('attNote');
    const note = noteEl ? noteEl.value : '';
    try {
        const json = await apiFetch('workers/' + worker.id + '/attendance', 'POST', { note });
        worker.attendance.push(json.attendance);
        if (noteEl) noteEl.value = '';
        workerHistoryAnchor = addDaysStr(todayStr(), -6);
        renderWorkerView();
        showToast('اتسجل الحضور ✓');
    } catch (e) {}
}
async function addWorkerPaymentAction() {
    const worker = getWorker(currentWorkerId);
    if (!worker) return;
    const amount = parseArNum(document.getElementById('workerPayAmount').value) || 0;
    const note = document.getElementById('workerPayNote').value;
    const source = document.getElementById('workerPaySource').value;
    if (amount <= 0) { showToast('اكتب مبلغ صحيح'); return; }
    try {
        const json = await apiFetch('workers/' + worker.id + '/payments', 'POST', { amount, note, source });
        const payment = json.payment;
        if (payment.till) till.push(payment.till);
        delete payment.till;
        worker.payments.push(payment);
        document.getElementById('workerPayAmount').value = '';
        document.getElementById('workerPayNote').value = '';
        workerHistoryAnchor = addDaysStr(todayStr(), -6);
        renderWorkerView();
        showToast('اتسجلت الدفعة وخُصمت من الخزنة');
    } catch (e) {}
}
async function deleteAttendanceEntry(id) {
    const worker = getWorker(currentWorkerId);
    if (!worker) return;
    try {
        await apiFetch('attendance/' + id, 'DELETE');
        worker.attendance = worker.attendance.filter(a => a.id !== id);
        renderWorkerView();
    } catch (e) {}
}
async function deleteWorkerPaymentEntry(id) {
    const worker = getWorker(currentWorkerId);
    if (!worker) return;
    try {
        await apiFetch('worker-payments/' + id, 'DELETE');
        worker.payments = worker.payments.filter(p => p.id !== id);
        till = till.filter(t => !(t.refType === 'worker_payment' && t.refId === id));
        renderWorkerView();
    } catch (e) {}
}

/* ---------- الخزنة (till) ---------- */
function tillBalances(uptoDateStr) {
    let cash = 0,
        wallet = 0;
    for (const t of till) {
        if (uptoDateStr && localDateStr(new Date(t.date)) > uptoDateStr) continue;
        const sign = t.type === 'income' ? 1 : -1;
        if (t.source === 'wallet') wallet += sign * t.amount;
        else cash += sign * t.amount;
    }
    cash = Math.round(cash * 100) / 100;
    wallet = Math.round(wallet * 100) / 100;
    return { cash, wallet, total: Math.round((cash + wallet) * 100) / 100 };
}

function expensesForDate(dateStr) {
    return till.filter(t => t.type === 'expense' && localDateStr(new Date(t.date)) === dateStr).reduce((s, t) => s + t.amount, 0);
}

function changeTillDate(v) {
    currentTillDate = v;
    renderTill();
}
async function addTillTransaction() {
    const type = document.getElementById('tillType').value;
    const source = document.getElementById('tillSource').value;
    const amount = parseArNum(document.getElementById('tillAmount').value) || 0;
    const note = document.getElementById('tillNote').value;
    if (amount <= 0) { showToast('اكتب مبلغ صحيح'); return; }
    try {
        const json = await apiFetch('till', 'POST', { type, source, amount, note });
        till.push(json.transaction);
        document.getElementById('tillAmount').value = '';
        document.getElementById('tillNote').value = '';
        currentTillDate = todayStr(); // عشان الحركة الجديدة تظهر فورًا حتى لو كنت شايف تاريخ تاني
        renderTill();
        showToast('اتسجلت الحركة');
    } catch (e) {}
}
async function deleteTillTransactionEntry(id) {
    try {
        await apiFetch('till/' + id, 'DELETE');
        till = till.filter(t => t.id !== id);
        renderTill();
    } catch (e) {}
}

/* ---------- excel export (SheetJS) ---------- */
function exportWarehouse(warehouse) {
    const isRaw = warehouse === 'raw';
    const title = isRaw ? 'مخزن الخامات' : 'غرفة التبريد';
    const items = inventory.filter(i => (productById(i.product_id)?.warehouse || 'cold') === warehouse);
    if (!items.length) { showToast(`لا يوجد بيانات في ${title} لتصديرها`); return; }
    const rows = items.map(i => ({
        'الصنف': i.product_name,
        'رصيد أول': parseFloat(i.opening_qty) || 0,
        'الوارد': parseFloat(i.received_qty) || 0,
        'الإجمالي': parseFloat(i.total_qty) || 0,
        'المنصرف': parseFloat(i.issued_qty) || 0,
        'رصيد آخر': parseFloat(i.remaining_qty) || 0,
        'الجرد الفعلي': (i.actual_qty !== null && i.actual_qty !== undefined) ? parseFloat(i.actual_qty) : '',
        'العجز': (i.deficit !== null && i.deficit !== undefined) ? parseFloat(i.deficit) : '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, title);
    XLSX.writeFile(wb, `${title}_${currentInventoryDate}.xlsx`);
}
// اسم قديم كان مستخدم في الزرار، سايبينه شغال لو فيه أي مكان بيناديه
function exportInventory() { exportWarehouse('cold'); }

function clientSummaryRow(c) {
    const invTotal = c.invoices.reduce((s, i) => s + i.total, 0);
    const payTotal = c.payments.reduce((s, p) => s + p.amount, 0);
    return {
        'اسم العميل': c.name,
        'رقم الهاتف': c.phone || '',
        'إجمالي الفواتير': invTotal,
        'إجمالي المدفوع': payTotal,
        'المطلوب حاليًا': clientBalance(c),
    };
}

function clientInvoiceRows(client) {
    const rows = [];
    client.invoices.forEach(inv => {
        const dt = new Date(inv.date);
        const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }));
        (inv.items || []).forEach(it => {
            rows.push({
                'التاريخ': dateStr,
                'الصنف': it.productName,
                'الكمية': it.quantity,
                'السعر': it.unitPrice,
                'الإجمالي': it.subtotal,
            });
        });
    });
    return rows;
}

function clientPaymentRows(client) {
    return client.payments.map(p => {
        const dt = new Date(p.date);
        return {
            'التاريخ': toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })),
            'المبلغ': p.amount,
            'ملاحظة': p.note || '',
        };
    });
}

function buildClientLedger(client) {
    const events = [
        ...client.invoices.map(i => ({ date: i.date, kind: 'invoice', ref: i })),
        ...client.payments.map(p => ({ date: p.date, kind: 'payment', ref: p })),
    ].sort((a, b) => new Date(a.date) - new Date(b.date));
    let balance = 0;
    return events.map((e, idx) => {
        const dt = new Date(e.date);
        const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + '، ' + toArabicDigits(dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        let bayan, value;
        if (e.kind === 'invoice') {
            bayan = (e.ref.items || []).map(it => `${it.productName} x${it.quantity}`).join('، ');
            value = e.ref.total;
        } else {
            bayan = e.ref.note || '';
            value = -e.ref.amount;
        }
        balance = Math.round((balance + value) * 100) / 100;
        return {
            '#': idx + 1,
            'التاريخ': dateStr,
            'النوع': e.kind === 'invoice' ? 'فاتورة' : 'دفعة',
            'البيان': bayan,
            'القيمة': value,
            'الرصيد بعد العملية': balance,
        };
    });
}

function exportClient(clientId) {
    const client = getClient(clientId);
    if (!client) { showToast('العميل غير موجود'); return; }
    const wb = XLSX.utils.book_new();
    const ledgerRows = buildClientLedger(client);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ledgerRows.length ? ledgerRows : [{ 'البيان': 'لا يوجد عمليات' }]), 'كشف الحساب');
    const invRows = clientInvoiceRows(client);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(invRows.length ? invRows : [{ 'الصنف': 'لا يوجد فواتير' }]), 'تفاصيل الفواتير');
    XLSX.writeFile(wb, `حساب_${client.name}.xlsx`);
}

function exportAllClients() {
    if (!state.clients.length) { showToast('لا يوجد عملاء لتصديرهم'); return; }
    const wb = XLSX.utils.book_new();
    const summaryRows = state.clients.map(clientSummaryRow);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'كل العملاء');
    const detailRows = [];
    state.clients.forEach(c => {
        clientInvoiceRows(c).forEach(r => detailRows.push({ 'اسم العميل': c.name, ...r }));
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows.length ? detailRows : [{ 'الصنف': 'لا يوجد' }]), 'تفاصيل الفواتير');
    const paymentDetailRows = [];
    state.clients.forEach(c => {
        clientPaymentRows(c).forEach(r => paymentDetailRows.push({ 'اسم العميل': c.name, ...r }));
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(paymentDetailRows.length ? paymentDetailRows : [{ 'المبلغ': 'لا يوجد' }]), 'تفاصيل الدفعات');
    XLSX.writeFile(wb, 'كل_العملاء.xlsx');
}
// اسم قديم كان مستخدم في الزرار، سايبينه شغال لو فيه أي مكان بيناديه
function exportAll() { exportAllClients(); }

/* ---------- تصدير العمال ---------- */
function buildWorkerLedger(worker) {
    const events = [
        ...(worker.attendance || []).map(a => ({ date: a.date, kind: 'attendance', ref: a })),
        ...(worker.payments || []).map(p => ({ date: p.date, kind: 'payment', ref: p })),
    ].sort((a, b) => new Date(a.date) - new Date(b.date));
    let balance = 0;
    return events.map((e, idx) => {
        const dt = new Date(e.date);
        const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + '، ' + toArabicDigits(dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        let bayan, value;
        if (e.kind === 'attendance') {
            bayan = e.ref.note || 'حضور يوم عمل';
            value = e.ref.wageAmount;
        } else {
            bayan = e.ref.note || '';
            value = -e.ref.amount;
        }
        balance = Math.round((balance + value) * 100) / 100;
        return {
            '#': idx + 1,
            'التاريخ': dateStr,
            'النوع': e.kind === 'attendance' ? 'حضور' : 'دفعة',
            'البيان': bayan,
            'القيمة': value,
            'الرصيد بعد العملية': balance,
        };
    });
}

function workerSummaryRow(w) {
    const attTotal = (w.attendance || []).reduce((s, a) => s + a.wageAmount, 0);
    const payTotal = (w.payments || []).reduce((s, p) => s + p.amount, 0);
    return {
        'اسم العامل': w.name,
        'الأجر اليومي': w.dailyWage,
        'إجمالي الحضور (المستحق)': attTotal,
        'إجمالي المدفوع': payTotal,
        'الرصيد المستحق حاليًا': workerBalance(w),
    };
}

function exportWorker(workerId) {
    const worker = getWorker(workerId);
    if (!worker) { showToast('العامل غير موجود'); return; }
    const wb = XLSX.utils.book_new();
    const ledgerRows = buildWorkerLedger(worker);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ledgerRows.length ? ledgerRows : [{ 'البيان': 'لا يوجد عمليات' }]), 'كشف الحساب');
    XLSX.writeFile(wb, `عامل_${worker.name}.xlsx`);
}

function exportAllWorkers() {
    if (!workers.length) { showToast('لا يوجد عمال لتصديرهم'); return; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(workers.map(workerSummaryRow)), 'كل العمال');
    const detailRows = [];
    workers.forEach(w => {
        buildWorkerLedger(w).forEach(r => detailRows.push({ 'اسم العامل': w.name, ...r }));
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows.length ? detailRows : [{ 'البيان': 'لا يوجد' }]), 'تفاصيل الحضور والدفعات');
    XLSX.writeFile(wb, 'كل_العمال.xlsx');
}

/* ---------- تصدير الخزنة ---------- */
function exportTill() {
    if (!till.length) { showToast('لا يوجد حركات في الخزنة لتصديرها'); return; }
    const sorted = [...till].sort((a, b) => new Date(a.date) - new Date(b.date));
    let cashBal = 0,
        walletBal = 0;
    const rows = sorted.map((t, idx) => {
        const dt = new Date(t.date);
        const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + '، ' + toArabicDigits(dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
        const signed = t.type === 'income' ? t.amount : -t.amount;
        if (t.source === 'wallet') walletBal = Math.round((walletBal + signed) * 100) / 100;
        else cashBal = Math.round((cashBal + signed) * 100) / 100;
        return {
            '#': idx + 1,
            'التاريخ': dateStr,
            'النوع': t.type === 'income' ? 'وارد' : 'مصروف',
            'المصدر': t.source === 'wallet' ? 'محفظة' : 'نقدي',
            'البيان': t.note || '',
            'القيمة': signed,
            'رصيد نقدي بعدها': cashBal,
            'رصيد محفظة بعدها': walletBal,
        };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'حركة الخزنة');
    XLSX.writeFile(wb, `الخزنة_${new Date().toISOString().split('T')[0]}.xlsx`);
}

/* ---------- رفع ملف تصدير شات واتساب (.txt) ---------- */
function handleChatFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
        const area = document.getElementById('pasteArea');
        if (area) area.value = e.target.result;
        showToast('تم رفع الملف، دوس "تحليل الرسايل"');
    };
    reader.onerror = () => showToast('تعذر قراءة الملف');
    reader.readAsText(file, 'UTF-8');
}

/* ---------- rendering ---------- */
function render() {
    const app = document.getElementById('app');
    if (view === 'login') {
        app.innerHTML = `
        <div class="card" style="max-width:400px;margin:100px auto;">
            <h2 style="text-align:center;">تسجيل الدخول</h2>
            <div class="form-group">
                <label>اسم المستخدم</label>
                <input type="text" id="username" class="tbl-input" placeholder="admin">
            </div>
            <div class="form-group">
                <label>كلمة السر</label>
                <input type="password" id="password" class="tbl-input" placeholder="admin123">
            </div>
            <button class="btn btn-cheese" style="width:100%;margin-top:20px;" onclick="login()">دخول</button>
        </div>
      `;
        return;
    }

    app.innerHTML = `
    <div class="sidebar">
        <div class="nav-item ${view==='home'?'active':''}" onclick="goHome()">🏠 الحسابات</div>
        <div class="nav-item ${view==='suppliers'||view==='supplier'?'active':''}" onclick="openSuppliers()">📦 الموردين</div>
        <div class="nav-item ${view==='inventory'?'active':''}" onclick="openInventory()">🧊 غرفة التبريد</div>
        <div class="nav-item ${view==='raw'?'active':''}" onclick="openRawStore()">🧂 مخزن الخامات</div>
        <div class="nav-item ${view==='production'?'active':''}" onclick="openProduction()">🏭 التصنيع</div>
        <div class="nav-item ${view==='dispatch'?'active':''}" onclick="openDispatch()">🚚 صرف بضاعة</div>
        <div class="nav-item ${view==='workers'||view==='worker'?'active':''}" onclick="openWorkers()">👷 العمال</div>
        <div class="nav-item ${view==='till'?'active':''}" onclick="openTill()">🏦 الخزنة</div>
        <div class="nav-item" onclick="logout()" style="margin-top:auto;color:var(--debit);">🚪 خروج</div>
    </div>
    <div class="main-content" id="mainArea"></div>
  `;

    if (view === 'home') renderHome();
    else if (view === 'client') renderClientView();
    else if (view === 'suppliers') renderSuppliersHome();
    else if (view === 'supplier') renderSupplierView();
    else if (view === 'inventory') renderInventory();
    else if (view === 'raw') renderRawStore();
    else if (view === 'products') renderProductsManager(productsManagerWarehouse);
    else if (view === 'production') renderProduction();
    else if (view === 'dispatch') renderDispatch();
    else if (view === 'workers') renderWorkers();
    else if (view === 'worker') renderWorkerView();
    else if (view === 'till') renderTill();
}

function renderHome() {
    const area = document.getElementById('mainArea');
    const totalOwed = state.clients.reduce((s, c) => s + clientBalance(c), 0);
    area.innerHTML = `
    <div class="header">
      <div>
        <h1>دفتر حسابات المصنع  </h1>
        <div class="subtitle">حساب كل عميل لوحده، مع سجل كامل لكل فاتورة</div>
      </div>
      <button class="btn btn-cheese btn-sm" onclick="exportAllClients()">⭳ تصدير إكسيل لكل العملاء</button>
    </div>
    <div class="card total-card">
      <div class="label">إجمالي المطلوب من كل العملاء</div>
      <div class="val ${totalOwed>0?'neg':'pos'}">${fmt(totalOwed)} ج</div>
      <div class="sub">${toArabicDigits(state.clients.length)} عدد العملاء</div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>العملاء</h3>
        <div class="form-group">
          <input type="text" id="newClientName" placeholder="اسم العميل الجديد..." class="tbl-input">
          <input type="text" id="newClientPhone" placeholder="رقم الهاتف (اختياري)" class="tbl-input" style="margin-top:8px;">
          <button class="btn btn-cheese btn-sm" style="margin-top:8px;" onclick="addClient()">+ إضافة عميل</button>
        </div>
        <div id="clientsList">
          ${state.clients.sort((a,b)=>a.name.localeCompare(b.name)).map(c=>{
            const bal = clientBalance(c);
            return `
              <div class="client-card" onclick="openClient('${c.id}')">
                <div class="client-info"><div class="client-name">${esc(c.name)}</div>${c.phone?`<div style="font-size:12px;color:var(--ink-soft);">📞 ${esc(c.phone)}</div>`:''}</div>
                <div class="client-balance ${bal>0?'neg':'pos'}">${fmt(bal)} ج مطلوب</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderWarehousePage(warehouse){
  const area = document.getElementById('mainArea');
  const isRaw = warehouse === 'raw';
  const title = isRaw ? 'مخزن الخامات' : 'غرفة التبريد';
  const products = isRaw ? rawProducts() : coldProducts();
  const productOrderIndex = {};
  products.forEach((p, i) => { productOrderIndex[p.id] = i; });
  const items = inventory
    .filter(i => (productById(i.product_id)?.warehouse||'cold') === warehouse)
    .sort((a, b) => (productOrderIndex[a.product_id] ?? 999999) - (productOrderIndex[b.product_id] ?? 999999));
  const totalStock = items.reduce((s,i)=>s+parseFloat(i.remaining_qty), 0);
  const totalReceived = items.reduce((s,i)=>s+parseFloat(i.received_qty), 0);
  const totalIssued = items.reduce((s,i)=>s+parseFloat(i.issued_qty), 0);

  area.innerHTML = `
    <div class="header">
      <h1>${title}</h1>
      <div style="display:flex; gap:10px; align-items:center;">
        <input type="date" class="tbl-input" value="${currentInventoryDate}" onchange="loadInventory(this.value).then(()=>{${isRaw?'renderRawStore':'renderInventory'}()})">
        <button class="btn btn-cheese btn-sm" onclick="exportWarehouse('${warehouse}')">⭳ تصدير إكسيل</button>
      </div>
    </div>
    
    <div class="grid stats-grid">
        <div class="card stats-card">
            <div class="label">إجمالي الأصناف</div>
            <div class="val">${toArabicDigits(products.length)}</div>
        </div>
        <div class="card stats-card">
            <div class="label">إجمالي المخزون</div>
            <div class="val">${fmt(totalStock)}</div>
        </div>
        <div class="card stats-card">
            <div class="label">وارد اليوم</div>
            <div class="val" style="color:var(--credit)">+${fmt(totalReceived)}</div>
        </div>
        <div class="card stats-card">
            <div class="label">منصرف اليوم</div>
            <div class="val" style="color:var(--debit)">-${fmt(totalIssued)}</div>
        </div>
    </div>

    <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
            <h3>حركة ${title} اليومية</h3>
            <button class="btn btn-ghost btn-sm" onclick="openProductsManager('${warehouse}')">⚙️ إدارة ${isRaw?'الخامات':'الأصناف'}</button>
        </div>
        ${inventoryLoading ? `<div class="empty">⏳ جاري تحميل البيانات...</div>` : !items.length ? `<div class="empty">لسه مفيش أصناف في ${title}. دوس "إدارة ${isRaw?'الخامات':'الأصناف'}" وضيف صنف.</div>` : `
        <div class="table-scroll">
            <table class="inventory-table">
                <thead>
                    <tr>
                        <th>الصنف</th>
                        <th>رصيد أول</th>
                        <th>الوارد (+)</th>
                        <th>الإجمالي</th>
                        <th>المنصرف (-)</th>
                        <th>رصيد آخر</th>
                        <th>الجرد الفعلي</th>
                        <th>العجز</th>
                    </tr>
                </thead>
                <tbody>
                    ${items.map(item => {
                      const hasActual = item.actual_qty !== null && item.actual_qty !== undefined;
                      const deficit = item.deficit;
                      const deficitColor = !hasActual ? 'var(--ink-soft)' : (deficit > 0 ? 'var(--debit)' : (deficit < 0 ? 'var(--credit)' : 'var(--ink-soft)'));
                      return `
                        <tr>
                            <td style="font-weight:700;">${esc(item.product_name)}</td>
                            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" placeholder="٠" value="${toArabicDigits(item.opening_qty)}" readonly title="الرصيد الأول يجي من اليوم السابق تلقائيًا"></td>
                            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" placeholder="٠" value="${toArabicDigits(item.received_qty)}" onchange="updateInventoryItem('${item.id}','received_qty',this.value)"></td>
                            <td style="background:#f9f9f9;">${fmt(item.total_qty)}</td>
                            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" placeholder="٠" value="${toArabicDigits(item.issued_qty)}" onchange="updateInventoryItem('${item.id}','issued_qty',this.value)"></td>
                            <td style="font-weight:700; color:var(--cheese-deep); background:#fff9e6;">${fmt(item.remaining_qty)}</td>
                            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" placeholder="الجرد الفعلي" value="${hasActual?toArabicDigits(item.actual_qty):''}" onchange="updateInventoryItem('${item.id}','actual_qty',this.value)"></td>
                            <td style="font-weight:700; color:${deficitColor};">${hasActual ? fmt(deficit) : '—'}</td>
                        </tr>
                    `;}).join('')}
                </tbody>
            </table>
        </div>
        `}
    </div>
  `;
}
function renderInventory(){ renderWarehousePage('cold'); }
function renderRawStore(){ renderWarehousePage('raw'); }

function renderProductsManager(warehouse){
    const wh = warehouse === 'raw' ? 'raw' : 'cold';
    productsManagerWarehouse = wh;
    const isRaw = wh === 'raw';
    const area = document.getElementById('mainArea');
    const list = state.products.filter(p => (p.warehouse||'cold') === wh);
    area.innerHTML = `
        <div class="header">
            <div style="display:flex;align-items:center;gap:15px;">
                <button class="btn btn-ghost" onclick="backFromProductsManager()">←</button>
                <h1>إدارة ${isRaw?'الخامات (مخزن الخامات)':'الأصناف (غرفة التبريد)'}</h1>
            </div>
            <button class="btn btn-cheese btn-sm" onclick="addProduct('${wh}')">+ ${isRaw?'خامة جديدة':'صنف جديد'}</button>
        </div>
        <div class="card">
            ${!list.length ? `<div class="empty">لسه مفيش ${isRaw?'خامات':'أصناف'}. دوس "+ ${isRaw?'خامة جديدة':'صنف جديد'}".</div>` : `
            <div class="table-scroll">
                <table class="inventory-table">
                    <thead>
                        <tr>
                            <th style="width:70px;">الترتيب</th>
                            <th>${isRaw?'اسم الخامة':'اسم الصنف'}</th>
                            <th>التصنيف</th>
                            <th>الوحدة</th>
                            <th>الحالة</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody id="productsSortableBody">
                        ${list.map((p, idx) => `
                            <tr draggable="true" data-product-id="${p.id}"
                                ondragstart="productDragStart(event)"
                                ondragover="productDragOver(event)"
                                ondrop="productDrop(event)"
                                ondragend="productDragEnd(event)">
                                <td class="drag-cell">
                                    <span class="drag-handle" title="اسحب لتغيير الترتيب">⠿</span>
                                    <button class="btn btn-ghost btn-sm" onclick="moveProduct('${p.id}',-1)" ${idx===0?'disabled':''} title="حرك لأعلى">▲</button>
                                    <button class="btn btn-ghost btn-sm" onclick="moveProduct('${p.id}',1)" ${idx===list.length-1?'disabled':''} title="حرك لأسفل">▼</button>
                                </td>
                                <td><input id="product-name-${p.id}" type="text" class="tbl-input" placeholder="${isRaw?'اسم الخامة الجديدة...':'اسم الصنف الجديد...'}" value="${esc(p.name)}" onchange="updateProduct('${p.id}','name',this.value)"></td>
                                <td><input type="text" class="tbl-input" placeholder="مثال: جبن" value="${esc(p.category)}" onchange="updateProduct('${p.id}','category',this.value)"></td>
                                <td><input type="text" class="tbl-input" placeholder="مثال: كيلو" value="${esc(p.unit)}" onchange="updateProduct('${p.id}','unit',this.value)"></td>
                                <td>
                                    <select class="tbl-input" onchange="updateProduct('${p.id}','status',this.value)">
                                        <option value="Active" ${p.status==='Active'?'selected':''}>نشط</option>
                                        <option value="Inactive" ${p.status==='Inactive'?'selected':''}>غير نشط</option>
                                    </select>
                                </td>
                                <td><button class="del-btn" onclick="deleteProduct('${p.id}')">✕</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            `}
        </div>
    `;
}

function renderProduction(){
  const area = document.getElementById('mainArea');
  area.innerHTML = `
    <div class="header">
      <div>
        <h1>التصنيع</h1>
        <div class="subtitle">اسحب خامات من مخزن الخامات وسجّل وجبة تصنيع؛ الناتج بيتضاف تلقائيًا لغرفة التبريد</div>
      </div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>وجبة تصنيع جديدة</h3>
        <div class="form-group">
          <label class="mini-label">اسم الوجبة</label>
          <input type="text" id="prodBatchName" placeholder="مثال: وجبة الصبح" class="tbl-input">
        </div>
        <div class="form-group">
          <label class="mini-label">الخامات المستخدمة</label>
          <select id="prodRawProduct" class="tbl-input">
            <option value="">اختر خامة</option>
            ${rawProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}
          </select>
          <div style="display:flex; gap:8px; margin-top:8px;">
            <input type="text" inputmode="decimal" dir="ltr" id="prodRawQty" placeholder="الكمية المسحوبة" class="tbl-input num-input">
            <button class="btn btn-cheese btn-sm" onclick="addProductionDraftItem()">+ إضافة</button>
          </div>
        </div>
        <div id="prodDraftList"></div>
        <div class="form-group" style="margin-top:15px; border-top:1px solid var(--line); padding-top:15px;">
          <label class="mini-label">الناتج (المنتج النهائي اللي هيتضاف لغرفة التبريد)</label>
          <select id="prodOutputProduct" class="tbl-input">
            <option value="">اختر المنتج الناتج</option>
            ${coldProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}
          </select>
          <div style="margin-top:8px;">
            <input type="text" inputmode="decimal" dir="ltr" id="prodOutputQty" placeholder="الكمية الناتجة" class="tbl-input num-input">
          </div>
          <button class="btn btn-cheese" style="margin-top:10px;width:100%;" onclick="saveProductionBatch()">💾 حفظ الوجبة</button>
        </div>
      </div>
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
          <h3 style="margin:0;">سجل التصنيع</h3>
          <input type="date" class="tbl-input" style="width:auto;" value="${currentProductionDate}" onchange="changeProductionDate(this.value)">
        </div>
        <div id="prodHistoryArea"></div>
      </div>
    </div>
  `;
  renderProductionDraft();
  renderProductionHistory();
}

function changeProductionDate(v){ currentProductionDate = v; renderProductionHistory(); }

function renderProductionDraft(){
  const area = document.getElementById('prodDraftList'); if(!area) return;
  if(!productionDraftItems.length){ area.innerHTML=''; return; }
  const rows = productionDraftItems.map(d=>{
    const p = productById(d.productId);
    return `<tr><td>${p?esc(p.name):'—'}</td><td>${toArabicDigits(d.quantity)} ${p?esc(p.unit||''):''}</td>
      <td><button class="del-btn" onclick="removeProductionDraftItem('${d.id}')">✕</button></td></tr>`;
  }).join('');
  area.innerHTML = `<table><thead><tr><th>الخامة</th><th>الكمية</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

function renderProductionHistory(){
  const area = document.getElementById('prodHistoryArea'); if(!area) return;
  const dayBatches = productionBatches.filter(b=> localDateStr(new Date(b.date)) === currentProductionDate);
  if(!dayBatches.length){ area.innerHTML = `<div class="empty">مفيش وجبات تصنيع في يوم ${toArabicDigits(currentProductionDate)}</div>`; return; }
  const sorted = [...dayBatches].sort((a,b)=> new Date(b.date)-new Date(a.date));
  area.innerHTML = sorted.map(b=>{
    const dt = new Date(b.date);
    const dateStr = toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
    return `<div class="invoice-card">
      <div class="invoice-head"><span class="tag item">${esc(b.name)}</span><span class="dt">${dateStr}</span></div>
      <table>${(b.items||[]).map(it=>`<tr><td>${esc(it.productName)}</td><td>−${toArabicDigits(it.quantity)}</td></tr>`).join('')}</table>
      <div class="invoice-head" style="margin-top:6px;margin-bottom:0;">
        <span class="invoice-total">الناتج: ${esc(b.outputProductName||'—')} × ${toArabicDigits(b.outputQuantity)}</span>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-ghost btn-sm" style="padding:4px 10px;" onclick="printProductionBatch('${b.id}')">🖨️ طباعة</button>
          <button class="del-btn" onclick="deleteProductionBatch('${b.id}')">حذف ✕</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderDispatch(){
  const area = document.getElementById('mainArea');
  const activeRec = currentDispatchRecordId ? dispatchRecords.find(r=>r.id===currentDispatchRecordId) : null;
  area.innerHTML = `
    <div class="header">
      <div>
        <h1>صرف بضاعة</h1>
        <div class="subtitle">افتح تحميلة باسم الشخص والتاريخ واكتب الكميات في الجدول على طول؛ صباحًا "المحمّل"، ولما العربية ترجع اكتب "المردود" و"المباع" في نفس التحميلة. اللي بيتخصم من المخزون هو "المباع" بس</div>
      </div>
    </div>
    <div class="grid-stacked">
      <div class="card">
        <h3>${activeRec? 'تحميلة: '+esc(activeRec.personName) : 'فتح / ابدأ تحميلة'}</h3>
        <div class="form-group">
          <label class="mini-label">التاريخ</label>
          <input type="date" id="dispDate" class="tbl-input" value="${currentDispatchDate}" ${activeRec?'disabled':''}>
        </div>
        <div class="form-group">
          <label class="mini-label">اسم الشخص اللي حمل</label>
          <input type="text" id="dispPersonName" placeholder="مثال: محمد (عربية ١)" class="tbl-input" value="${activeRec?esc(activeRec.personName):''}" ${activeRec?'disabled':''}>
          ${activeRec ? `<button class="btn btn-ghost btn-sm" style="margin-top:8px;" onclick="closeDispatchEditor()">✕ إغلاق واختيار تحميلة تانية</button>`
                      : `<button class="btn btn-cheese btn-sm" style="margin-top:8px;" onclick="openOrCreateDispatchRecord()">📂 فتح / ابدأ تحميلة</button>`}
        </div>
        ${activeRec ? `
        <div class="form-group" style="border-top:1px solid var(--line); padding-top:12px;">
          <label class="mini-label">إضافة صنف للتحميلة</label>
          <div style="display:flex; gap:8px;">
            <select id="dispProductSelect" class="tbl-input" style="flex:1;">
              <option value="">اختر صنف</option>
              ${coldProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}
            </select>
            <button class="btn btn-cheese btn-sm" onclick="addDispatchItemAction()">+ إضافة</button>
          </div>
        </div>
        <div id="dispEditorTable"></div>
        <div class="form-group" style="margin-top:15px;">
          <label class="mini-label">ملاحظات (اختياري)</label>
          <input type="text" id="dispNotes" placeholder="أي ملاحظة على التحميلة" class="tbl-input" value="${esc(activeRec.notes||'')}" onchange="updateDispatchNotes(this.value)">
        </div>
        ` : `<div class="empty" style="margin-top:10px;">اكتب اسم الشخص ودوس "فتح / ابدأ تحميلة"، ولو التحميلة دي كانت اتفتحت قبل كده بنفس الاسم والتاريخ هيرجّعلك نفس السجل عشان تكمل عليه</div>`}
      </div>
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
          <h3 style="margin:0;">سجل الصرف اليومي</h3>
          <input type="date" class="tbl-input" style="width:auto;" value="${currentDispatchDate}" onchange="changeDispatchDate(this.value)">
        </div>
        <div id="dispHistoryArea"></div>
      </div>
    </div>
  `;
  if (activeRec) renderDispatchEditorTable();
  renderDispatchHistory();
}

function renderDispatchEditorTable(){
  const area = document.getElementById('dispEditorTable'); if(!area) return;
  const rec = dispatchRecords.find(r=>r.id===currentDispatchRecordId);
  if(!rec){ area.innerHTML=''; return; }
  const items = rec.items || [];
  if(!items.length){ area.innerHTML = `<div class="empty">لسه مفيش أصناف، اختار صنف من فوق وضيفه هنا</div>`; return; }
  const totalDispatched = items.reduce((s,it)=>s+it.dispatchedQty,0);
  const totalReturned = items.reduce((s,it)=>s+it.returnedQty,0);
  const totalSold = items.reduce((s,it)=>s+it.soldQty,0);
  const totalDeficit = Math.round((totalDispatched-totalReturned-totalSold)*100)/100;
  area.innerHTML = `
    <div class="table-scroll">
    <table class="inventory-table">
      <thead><tr><th>الصنف</th><th>المحمّل</th><th>المردود</th><th>المباع</th><th>العجز</th><th></th></tr></thead>
      <tbody>
        ${items.map(it=>{
          const deficitColor = it.deficitQty>0?'var(--debit)':(it.deficitQty<0?'var(--credit)':'inherit');
          return `<tr>
            <td style="font-weight:700;">${esc(it.productName)}</td>
            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" value="${toArabicDigits(it.dispatchedQty)}" onchange="updateDispatchItemField('${it.id}','dispatchedQty',this.value)"></td>
            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" value="${toArabicDigits(it.returnedQty)}" onchange="updateDispatchItemField('${it.id}','returnedQty',this.value)"></td>
            <td><input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" value="${toArabicDigits(it.soldQty)}" onchange="updateDispatchItemField('${it.id}','soldQty',this.value)"></td>
            <td style="font-weight:700;color:${deficitColor};">${it.deficitQty?fmt(it.deficitQty):'—'}</td>
            <td><button class="del-btn" onclick="removeDispatchItemAction('${it.id}')">✕</button></td>
          </tr>`;
        }).join('')}
      </tbody>
      <tfoot>
        <tr style="font-weight:700;background:#f9f9f9;">
          <td>الإجمالي</td>
          <td>${fmt(totalDispatched)}</td>
          <td>${fmt(totalReturned)}</td>
          <td>${fmt(totalSold)}</td>
          <td style="color:${totalDeficit>0?'var(--debit)':(totalDeficit<0?'var(--credit)':'inherit')};">${totalDeficit?fmt(totalDeficit):'—'}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
    </div>
  `;
}

function renderDispatchHistory(){
  const area = document.getElementById('dispHistoryArea'); if(!area) return;
  const dayRecords = dispatchRecords.filter(r => r.date === currentDispatchDate);
  if(!dayRecords.length){ area.innerHTML = `<div class="empty">مفيش تحميلات مسجلة في يوم ${toArabicDigits(currentDispatchDate)}</div>`; return; }
  const sorted = [...dayRecords].sort((a,b)=> new Date(b.createdAt)-new Date(a.createdAt));
  area.innerHTML = sorted.map(r=>{
    const items = r.items || [];
    const totalDispatched = items.reduce((s,it)=>s+it.dispatchedQty,0);
    const totalReturned = items.reduce((s,it)=>s+it.returnedQty,0);
    const totalSold = items.reduce((s,it)=>s+it.soldQty,0);
    const totalDeficit = Math.round((totalDispatched-totalReturned-totalSold)*100)/100;
    const isOpen = r.id === currentDispatchRecordId;
    return `<div class="invoice-card" style="${isOpen?'border-color:var(--cheese);':''}">
      <div class="invoice-head"><span class="tag item">${esc(r.personName)}</span><span class="dt">${toArabicDigits(r.date)}</span></div>
      ${!items.length ? `<div class="empty" style="padding:8px 0;">لسه مفيش أصناف متسجلة</div>` : `
      <div class="table-scroll">
      <table>
        <thead><tr><th>الصنف</th><th>المحمّل</th><th>المردود</th><th>المباع</th><th>العجز</th></tr></thead>
        <tbody>
          ${items.map(it=>`<tr>
            <td>${esc(it.productName)}</td>
            <td>${toArabicDigits(it.dispatchedQty)}</td>
            <td>${toArabicDigits(it.returnedQty)}</td>
            <td>${toArabicDigits(it.soldQty)}</td>
            <td style="color:${it.deficitQty>0?'var(--debit)':(it.deficitQty<0?'var(--credit)':'inherit')};">${it.deficitQty?fmt(it.deficitQty):'—'}</td>
          </tr>`).join('')}
        </tbody>
      </table>
      </div>`}
      ${r.notes ? `<div style="font-size:12.5px;color:var(--ink-soft);margin-top:6px;">📝 ${esc(r.notes)}</div>` : ''}
      <div class="invoice-head" style="margin-top:6px;margin-bottom:0;">
        <span class="invoice-total">مباع: ${fmt(totalSold)}${totalDeficit ? ' — عجز: ' + fmt(totalDeficit) : ''}</span>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-ghost btn-sm" style="padding:4px 10px;" onclick="editDispatchRecord('${r.id}')">✏️ ${isOpen?'مفتوحة الآن':'تعديل'}</button>
          <button class="btn btn-ghost btn-sm" style="padding:4px 10px;" onclick="printDispatch('${r.id}')">🖨️ طباعة</button>
          <button class="del-btn" onclick="deleteDispatchAction('${r.id}')">حذف ✕</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function renderWorkers(){
  const area = document.getElementById('mainArea');
  const totalOwed = workers.reduce((s,w)=>s+workerBalance(w),0);
  area.innerHTML = `
    <div class="header">
      <div>
        <h1>العمال</h1>
        <div class="subtitle">تسجيل حضور يومي وأجور ودفعات كل عامل</div>
      </div>
      <button class="btn btn-cheese btn-sm" onclick="exportAllWorkers()">⭳ تصدير إكسيل لكل العمال</button>
    </div>
    <div class="card total-card">
      <div class="label">إجمالي المستحق لكل العمال</div>
      <div class="val ${totalOwed>0?'neg':'pos'}">${fmt(totalOwed)} ج</div>
      <div class="sub">${toArabicDigits(workers.length)} عدد العمال</div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>العمال</h3>
        <div class="form-group">
          <input type="text" id="newWorkerName" placeholder="اسم العامل الجديد..." class="tbl-input">
          <input type="text" inputmode="decimal" dir="ltr" id="newWorkerWage" placeholder="الأجر اليومي" class="tbl-input num-input" style="margin-top:8px;">
          <button class="btn btn-cheese btn-sm" style="margin-top:8px;" onclick="addWorker()">+ إضافة عامل</button>
        </div>
        <div>
          ${!workers.length ? `<div class="empty">لسه مفيش عمال مسجلين</div>` : workers.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(w=>{
            const bal = workerBalance(w);
            return `
              <div class="client-card" onclick="openWorker('${w.id}')">
                <div class="client-info"><div class="client-name">${esc(w.name)}</div><div style="font-size:12px;color:var(--ink-soft);">أجر يومي: ${fmt(w.dailyWage)} ج</div></div>
                <div class="client-balance ${bal>0?'neg':'pos'}">${fmt(bal)} ج مستحق</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderWorkerView(){
  const worker = getWorker(currentWorkerId); if(!worker) return goWorkersHome();
  const area = document.getElementById('mainArea');
  const bal = workerBalance(worker);
  const attTotal = (worker.attendance||[]).reduce((s,a)=>s+a.wageAmount,0);
  const payTotal = (worker.payments||[]).reduce((s,p)=>s+p.amount,0);
  area.innerHTML = `
    <div class="header">
      <div style="display:flex;align-items:center;gap:15px;">
        <button class="btn btn-ghost btn-sm" onclick="goWorkersHome()">→ كل العمال</button>
      </div>
      <button class="btn btn-cheese btn-sm" onclick="exportWorker('${worker.id}')">⭳ تصدير إكسيل</button>
    </div>
    <div style="display:flex;align-items:center;gap:15px;margin-bottom:15px;">
      <input type="text" class="h1-input" value="${esc(worker.name)}" onchange="updateWorkerField('${worker.id}','name',this.value)">
      <button class="btn btn-ghost btn-sm" style="color:#e53e3e;" onclick="deleteWorkerAction('${worker.id}')">حذف العامل</button>
    </div>
    <div class="card balance-card">
      <div class="label">مستحق للعامل</div>
      <div class="val ${bal>0?'neg':'pos'}">${fmt(bal)} ج</div>
      <div class="balance-stats">
        <div class="stat-mini"><span class="stat-val">${fmt(attTotal)}</span><span class="stat-label">إجمالي الحضور</span></div>
        <div class="stat-mini"><span class="stat-val">${fmt(payTotal)}</span><span class="stat-label">إجمالي المدفوع</span></div>
      </div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>الأجر اليومي</h3>
        <div class="form-group">
          <label class="mini-label">الأجر اليومي (ج)</label>
          <input type="text" inputmode="decimal" dir="ltr" class="tbl-input num-input" value="${toArabicDigits(worker.dailyWage)}" onchange="updateWorkerField('${worker.id}','dailyWage',this.value)">
        </div>
        <h3 style="margin-top:20px;">تسجيل حضور</h3>
        <div class="form-group">
          <label class="mini-label">ملحوظة (اختياري)</label>
          <input type="text" id="attNote" placeholder="مثال: نص يوم" class="tbl-input">
          <button class="btn btn-cheese" style="margin-top:8px;width:100%;" onclick="markAttendance()">✓ سجل حضور النهارده (${fmt(worker.dailyWage)} ج)</button>
        </div>
      </div>
      <div class="card">
        <h3>تسجيل دفعة (خصم من رصيد العامل)</h3>
        <div class="form-group">
          <label class="mini-label">المبلغ</label>
          <input type="text" inputmode="decimal" dir="ltr" id="workerPayAmount" placeholder="المبلغ" class="tbl-input num-input">
          <label class="mini-label">طريقة الدفع</label>
          <select id="workerPaySource" class="tbl-input">
            <option value="cash">نقدي</option>
            <option value="wallet">محفظة</option>
          </select>
          <label class="mini-label">ملاحظة</label>
          <input type="text" id="workerPayNote" placeholder="اختياري" class="tbl-input">
          <button class="btn btn-cheese" style="margin-top:8px;width:100%;" onclick="addWorkerPaymentAction()">تسجيل الدفعة</button>
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
        <h3 style="margin:0;">سجل العامل</h3>
        <input type="date" class="tbl-input" style="width:auto;" value="${workerHistoryAnchor}" onchange="changeWorkerHistoryAnchor(this.value)">
      </div>
      <div id="workerHistoryArea"></div>
    </div>
  `;
  renderWorkerHistory();
}

function changeWorkerHistoryAnchor(v){ workerHistoryAnchor = v; renderWorkerHistory(); }
function renderWorkerHistory(){
  const area = document.getElementById('workerHistoryArea'); if(!area) return;
  const worker = getWorker(currentWorkerId); if(!worker) return;
  const days = windowDates(workerHistoryAnchor, 7);
  const events = [
    ...(worker.attendance||[]).map(a=>({date:a.date, kind:'attendance', ref:a})),
    ...(worker.payments||[]).map(p=>({date:p.date, kind:'payment', ref:p})),
  ].filter(e=> days.includes(localDateStr(new Date(e.date))))
   .sort((a,b)=> new Date(b.date)-new Date(a.date));
  if(!events.length){ area.innerHTML = `<div class="empty">مفيش حضور أو دفعات من ${toArabicDigits(days[0])} لحد ${toArabicDigits(days[days.length-1])}</div>`; return; }
  area.innerHTML = events.map(e=>{
    const dt = new Date(e.date);
    const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
    if(e.kind==='attendance'){
      return `<div class="payment-line">
        <div><span class="tag item">حضور</span> <span style="margin-right:8px;color:var(--ink-soft);font-size:12px;">${dateStr}</span>
          ${e.ref.note?`<div style="font-size:12.5px;color:var(--ink-soft);margin-top:4px;">${esc(e.ref.note)}</div>`:''}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="color:var(--credit);font-weight:700;">+ ${fmt(e.ref.wageAmount)} ج</span>
          <button class="del-btn" onclick="deleteAttendanceEntry('${e.ref.id}')">✕</button>
        </div>
      </div>`;
    } else {
      return `<div class="payment-line">
        <div><span class="tag payment">دفعة</span> <span style="margin-right:8px;color:var(--ink-soft);font-size:12px;">${dateStr}</span>
          ${e.ref.note?`<div style="font-size:12.5px;color:var(--ink-soft);margin-top:4px;">${esc(e.ref.note)}</div>`:''}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="amt-minus">- ${fmt(e.ref.amount)} ج</span>
          <button class="del-btn" onclick="deleteWorkerPaymentEntry('${e.ref.id}')">✕</button>
        </div>
      </div>`;
    }
  }).join('');
}

function renderTill(){
  const area = document.getElementById('mainArea');
  const bals = tillBalances(currentTillDate);
  const openingBals = tillBalances(addDaysStr(currentTillDate, -1));
  const dayExpenses = expensesForDate(currentTillDate);
  const isToday = currentTillDate === todayStr();
  const dayTx = till.filter(t=> localDateStr(new Date(t.date)) === currentTillDate)
                     .sort((a,b)=> new Date(b.date)-new Date(a.date));
  area.innerHTML = `
    <div class="header">
      <div>
        <h1>الخزنة</h1>
        <div class="subtitle">حركة المصروفات والوارد اليومية (نقدي ومحفظة)</div>
      </div>
      <button class="btn btn-cheese btn-sm" onclick="exportTill()">⭳ تصدير إكسيل</button>
    </div>
    <div class="grid stats-grid">
        <div class="card stats-card">
            <div class="label">${isToday?'إجمالي مصاريف اليوم':'إجمالي مصاريف يوم ' + toArabicDigits(currentTillDate)}</div>
            <div class="val" style="color:var(--debit)">${fmt(dayExpenses)}</div>
        </div>
        <div class="card stats-card">
            <div class="label">إجمالي الخزنة ${isToday?'':'(آخر يوم ' + toArabicDigits(currentTillDate) + ')'}</div>
            <div class="val">${fmt(bals.total)}</div>
        </div>
        <div class="card stats-card">
            <div class="label">النقدية</div>
            <div class="val">${fmt(bals.cash)}</div>
        </div>
        <div class="card stats-card">
            <div class="label">رصيد المحفظة</div>
            <div class="val">${fmt(bals.wallet)}</div>
        </div>
    </div>
    <div class="card">
      <h3>تسجيل حركة جديدة</h3>
      <div class="form-group" style="max-width:420px;">
        <label class="mini-label">نوع الحركة</label>
        <select id="tillType" class="tbl-input">
          <option value="expense">مصروف</option>
          <option value="income">وارد</option>
        </select>
        <label class="mini-label">المصدر</label>
        <select id="tillSource" class="tbl-input">
          <option value="cash">نقدي</option>
          <option value="wallet">محفظة</option>
        </select>
        <label class="mini-label">المبلغ</label>
        <input type="text" inputmode="decimal" dir="ltr" id="tillAmount" placeholder="المبلغ" class="tbl-input num-input">
        <label class="mini-label">البيان</label>
        <input type="text" id="tillNote" placeholder="مثال: فاتورة كهرباء" class="tbl-input">
        <button class="btn btn-cheese" style="margin-top:8px;width:100%;" onclick="addTillTransaction()">تسجيل الحركة</button>
      </div>
    </div>
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px; flex-wrap:wrap; gap:10px;">
        <h3 style="margin:0;">حركة يوم ${toArabicDigits(currentTillDate)}</h3>
        <input type="date" class="tbl-input" style="width:auto;" value="${currentTillDate}" onchange="changeTillDate(this.value)">
      </div>
      <div style="font-size:12.5px;color:var(--ink-soft);margin-bottom:15px;">رصيد أول اليوم: نقدي ${fmt(openingBals.cash)} ج، محفظة ${fmt(openingBals.wallet)} ج — بيترحّل تلقائي من قفل اليوم اللي قبله</div>
      ${!dayTx.length ? `<div class="empty">مفيش حركات في يوم ${toArabicDigits(currentTillDate)}</div>` : `
      <div class="table-scroll">
      <table>
        <thead><tr><th>الوقت</th><th>النوع</th><th>المصدر</th><th>البيان</th><th>القيمة</th><th></th></tr></thead>
        <tbody>
          ${dayTx.map(t=>{
            const dt = new Date(t.date);
            const timeStr = toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
            const isIncome = t.type==='income';
            return `<tr>
              <td style="font-size:12px;color:var(--ink-soft);">${timeStr}</td>
              <td><span class="tag ${isIncome?'payment':'item'}">${isIncome?'وارد':'مصروف'}</span></td>
              <td>${t.source==='wallet'?'محفظة':'نقدي'}</td>
              <td>${esc(t.note||'')}</td>
              <td style="color:${isIncome?'var(--credit)':'var(--debit)'};font-weight:700;">${isIncome?'+':'-'} ${fmt(t.amount)}</td>
              <td>${t.refType ? `<span style="font-size:11px;color:var(--ink-soft);">🔒 تلقائي</span>` : `<button class="del-btn" onclick="deleteTillTransactionEntry('${t.id}')">✕</button>`}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
      </div>
      `}
    </div>
  `;
}

function renderClientView(){
  const client = getClient(currentClientId); if(!client) return goHome();
  const area = document.getElementById('mainArea');
  const bal = clientBalance(client);
  const invTotal = client.invoices.reduce((s,i)=>s+i.total,0);
  const payTotal = client.payments.reduce((s,p)=>s+p.amount,0);
  area.innerHTML = `
    <div class="header">
      <div style="display:flex;align-items:center;gap:15px;">
        <button class="btn btn-ghost btn-sm" onclick="goHome()">→ كل العملاء</button>
      </div>
      <button class="btn btn-cheese btn-sm" onclick="exportClient('${client.id}')">⭳ تصدير إكسيل</button>
    </div>
    <div style="display:flex;align-items:center;gap:15px;margin-bottom:8px;">
      <input type="text" class="h1-input" value="${esc(client.name)}" onchange="renameClient('${client.id}',this.value)">
      <button class="btn btn-ghost btn-sm" style="color:#e53e3e;" onclick="deleteClient('${client.id}')">حذف العميل</button>
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:15px;">
      <span class="mini-label" style="margin:0;">📞</span>
      <input type="text" class="tbl-input" style="max-width:220px;" placeholder="رقم الهاتف" value="${esc(client.phone||'')}" onchange="updateClientPhone('${client.id}',this.value)">
    </div>
    <div class="card balance-card">
      <div class="label">مطلوب من العميل</div>
      <div class="val ${bal>0?'neg':'pos'}">${fmt(bal)} ج</div>
      <div class="balance-stats">
        <div class="stat-mini"><span class="stat-val">${fmt(invTotal)}</span><span class="stat-label">إجمالي الفواتير</span></div>
        <div class="stat-mini"><span class="stat-val">${fmt(payTotal)}</span><span class="stat-label">إجمالي المدفوع</span></div>
      </div>
    </div>
    <div class="grid">
      <div class="card">
        <h3>فاتورة جديدة من رسايل واتساب</h3>
        <textarea id="pasteArea" placeholder="الصق رسايل الواتساب هنا. كل صنف في سطر:&#10;مثال:&#10;2 ثلاجة 8ك&#10;كيري 1ك&#10;بعتلك 300 جنيه"></textarea>
        <div class="row-actions">
          <input type="file" id="chatFile" accept=".txt" style="display:none" onchange="handleChatFile(this.files[0])">
          <button class="btn btn-ghost btn-sm" onclick="document.getElementById('chatFile').click()">📄 رفع ملف تصدير الشات (.txt)</button>
          <button class="btn btn-cheese btn-sm" onclick="doParse()">تحليل الرسايل</button>
        </div>
        <div id="stagedArea"></div>
      </div>
      <div class="card">
        <h3>إضافة فاتورة يدويًا</h3>
        <div class="form-group">
          <label class="mini-label">الصنف</label>
          <select id="draftProduct" class="tbl-input" onchange="onDraftProductChange()">
            <option value="">اختر صنف</option>
            ${coldProducts().map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}
          </select>
          <div style="display:flex; gap:8px; margin-top:8px;">
            <div style="flex:1;">
              <label class="mini-label">الكمية</label>
              <input type="text" inputmode="decimal" dir="ltr" id="draftQty" placeholder="الكمية" class="tbl-input num-input">
            </div>
            <div style="flex:1;">
              <label class="mini-label">السعر</label>
              <input type="text" inputmode="decimal" dir="ltr" id="draftPrice" placeholder="السعر" class="tbl-input num-input">
            </div>
          </div>
          <button class="btn btn-cheese btn-sm" style="margin-top:8px;width:100%;" onclick="addDraftItem()">+ إضافة للفاتورة</button>
        </div>
        <div id="draftList"></div>
      </div>
      <div class="card">
        <h3>تسجيل دفعة (خصم من الحساب)</h3>
        <div class="form-group">
          <label class="mini-label">المبلغ</label>
          <input type="text" inputmode="decimal" dir="ltr" id="payAmount" placeholder="المبلغ" class="tbl-input num-input">
          <label class="mini-label">طريقة الدفع</label>
          <select id="paySource" class="tbl-input">
            <option value="cash">نقدي</option>
            <option value="wallet">محفظة</option>
          </select>
          <label class="mini-label">ملاحظة</label>
          <input type="text" id="payNote" placeholder="اختياري" class="tbl-input">
          <button class="btn btn-cheese" style="margin-top:8px;width:100%;" onclick="addPayment()">تسجيل الدفعة</button>
        </div>
      </div>
    </div>
    <div class="card" style="margin-top:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px; flex-wrap:wrap; gap:10px;">
        <h3 style="margin:0;">سجل العميل</h3>
        <div style="display:flex; gap:8px; align-items:center;">
          <input type="date" class="tbl-input" style="width:auto;" value="${clientHistoryAnchor}" onchange="changeClientHistoryAnchor(this.value)">
          <button class="btn btn-ghost btn-sm" onclick="printClientSummary()">🖨️ طباعة الملخص</button>
        </div>
      </div>
      <div id="historyArea"></div>
    </div>
  `;
  renderStaged();
  renderDraft();
  renderHistory();
}

function renderStaged(){
  const area = document.getElementById('stagedArea'); if(!area) return;
  if(!staged.length){ area.innerHTML=''; return; }
  area.innerHTML = `
    <table class="staged-table">
      <thead><tr><th>النوع</th><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
      <tbody>
      ${staged.map(s=>`
        <tr>
          <td><select class="tbl-input" onchange="updateStagedField('${s.id}','type',this.value); renderStaged();">
            <option value="item" ${s.type==='item'?'selected':''}>صنف</option>
            <option value="payment" ${s.type==='payment'?'selected':''}>دفعة</option>
            <option value="unclear" ${s.type==='unclear'?'selected':''}>تجاهل</option>
          </select></td>
          <td>${s.type==='item' ? `<select class="tbl-input" onchange="updateStagedField('${s.id}','productId',this.value); renderStaged();">
              <option value="">اختر صنف</option>
              ${coldProducts().map(p=>`<option value="${p.id}" ${p.id===s.productId?'selected':''}>${esc(p.name)}</option>`).join('')}
            </select>` : '—'}</td>
          <td>${s.type==='item' ? `<input class="tbl-input num-input" type="text" inputmode="decimal" dir="ltr" value="${toArabicDigits(s.quantity??1)}" onchange="updateStagedField('${s.id}','quantity',this.value); renderStaged();">` : '—'}</td>
          <td>${s.type==='item' ? `<input class="tbl-input num-input" type="text" inputmode="decimal" dir="ltr" value="${toArabicDigits(s.unitPrice??0)}" onchange="updateStagedField('${s.id}','unitPrice',this.value); renderStaged();">` : '—'}</td>
          <td><input class="tbl-input num-input" type="text" inputmode="decimal" dir="ltr" value="${toArabicDigits(s.amount)}" onchange="updateStagedField('${s.id}','amount',this.value)"></td>
        </tr>
      `).join('')}
      </tbody>
    </table>
    <div class="row-actions">
      <button class="btn btn-cheese" onclick="confirmStaged()">✓ تأكيد</button>
      <button class="btn btn-ghost" onclick="discardStaged()">إلغاء</button>
    </div>
  `;
}

function renderDraft(){
  const area = document.getElementById('draftList'); if(!area) return;
  if(!draftItems.length){ area.innerHTML=''; return; }
  let total=0;
  const rows = draftItems.map(d=>{
    const p = productById(d.productId);
    const sub = (d.unitPrice||0)*d.quantity; total+=sub;
    return `<tr><td>${p?esc(p.name):'—'}</td><td>${toArabicDigits(d.quantity)}</td><td>${fmt(d.unitPrice)} ج</td><td>${fmt(sub)} ج</td>
      <td><button class="del-btn" onclick="removeDraftItem('${d.id}')">✕</button></td></tr>`;
  }).join('');
  area.innerHTML = `
    <table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <div class="row-actions">
      <div style="font-weight:700;">الإجمالي: ${fmt(total)} ج</div>
      <button class="btn btn-cheese btn-sm" onclick="saveDraftInvoice()">حفظ الفاتورة</button>
    </div>`;
}

function changeClientHistoryAnchor(v){ clientHistoryAnchor = v; renderHistory(); }
function printProductionBatch(batchId){
  const batch = productionBatches.find(b=>b.id===batchId); if(!batch){ showToast('الوجبة مش موجودة'); return; }
  const dt = new Date(batch.date);
  const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
  const rows = (batch.items||[]).map(it=>{
    const p = productById(it.productId);
    return `<tr><td>${esc(it.productName)}</td><td>${toArabicDigits(it.quantity)} ${p?esc(p.unit||''):''}</td></tr>`;
  }).join('');
  document.getElementById('printArea').innerHTML = `
    <div class="receipt">
      <h2>أمر تصنيع</h2>
      <div class="r-sub">${esc(batch.name)}</div>
      <div class="r-sub">${dateStr}</div>
      <hr>
      <table>
        <thead><tr><th>الخامة</th><th>الكمية</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <hr>
      <div class="r-total"><span>الناتج المطلوب</span><span>${esc(batch.outputProductName||'—')}</span></div>
      <div class="r-total"><span>الكمية</span><span>${toArabicDigits(batch.outputQuantity)}</span></div>
      <div class="r-foot">سلّم الورقة دي للعامل لتنفيذ الوجبة</div>
    </div>
  `;
  setTimeout(()=> window.print(), 50);
}

function printDispatch(recordId){
  const rec = dispatchRecords.find(r=>r.id===recordId); if(!rec){ showToast('السجل مش موجود'); return; }
  const totalDispatched = (rec.items||[]).reduce((s,it)=>s+it.dispatchedQty,0);
  const totalReturned = (rec.items||[]).reduce((s,it)=>s+it.returnedQty,0);
  const totalSold = (rec.items||[]).reduce((s,it)=>s+it.soldQty,0);
  const totalDeficit = Math.round((totalDispatched-totalReturned-totalSold)*100)/100;
  const rows = (rec.items||[]).map(it=>`
    <tr>
      <td>${esc(it.productName)}</td>
      <td>${toArabicDigits(it.dispatchedQty)}</td>
      <td>${toArabicDigits(it.returnedQty)}</td>
      <td>${toArabicDigits(it.soldQty)}</td>
      <td>${it.deficitQty?fmt(it.deficitQty):'—'}</td>
    </tr>
  `).join('');
  document.getElementById('printArea').innerHTML = `
    <div class="receipt">
      <h2>صرف بضاعة</h2>
      <div class="r-sub">الاسم: ${esc(rec.personName)}</div>
      <div class="r-sub">التاريخ: ${toArabicDigits(rec.date)}</div>
      ${rec.notes ? `<div class="r-sub">ملاحظات: ${esc(rec.notes)}</div>` : ''}
      <hr>
      <table>
        <thead><tr><th>الصنف</th><th>المحمّل</th><th>المردود</th><th>المباع</th><th>العجز</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <hr>
      <div class="r-total"><span>إجمالي المباع</span><span>${fmt(totalSold)}</span></div>
      <div class="r-total"><span>إجمالي المردود</span><span>${fmt(totalReturned)}</span></div>
      ${totalDeficit ? `<div class="r-total"><span>إجمالي العجز</span><span>${fmt(totalDeficit)}</span></div>` : ''}
      <div class="r-foot">دفتر حساب الجبنة 🧀</div>
    </div>
  `;
  setTimeout(()=> window.print(), 50);
}

function printClientSummary(){
  const client = getClient(currentClientId); if(!client) return;
  const days = windowDates(clientHistoryAnchor, 4);
  const events = [
    ...client.invoices.map(i=>({date:i.date, kind:'invoice', ref:i})),
    ...client.payments.map(p=>({date:p.date, kind:'payment', ref:p})),
  ].filter(e=> days.includes(localDateStr(new Date(e.date))))
   .sort((a,b)=> new Date(a.date)-new Date(b.date));
  if(!events.length){ showToast('مفيش عمليات في الفترة دي عشان تتطبع'); return; }

  const bal = clientBalance(client);
  const rangeStr = days.length>1 ? `${toArabicDigits(days[0])} → ${toArabicDigits(days[days.length-1])}` : toArabicDigits(days[0]);

  const rowsHtml = events.map(e=>{
    const dt = new Date(e.date);
    const timeStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
    if(e.kind==='invoice'){
      const itemsLine = (e.ref.items||[]).map(it=>`${esc(it.productName)} ×${toArabicDigits(it.quantity)}`).join('، ');
      return `<tr>
        <td>فاتورة — ${timeStr}<br><span style="color:#444;">${itemsLine}</span></td>
        <td>${fmt(e.ref.total)}</td>
      </tr>`;
    } else {
      return `<tr>
        <td>دفعة — ${timeStr}${e.ref.note?('<br><span style="color:#444;">'+esc(e.ref.note)+'</span>'):''}</td>
        <td>-${fmt(e.ref.amount)}</td>
      </tr>`;
    }
  }).join('');

  document.getElementById('printArea').innerHTML = `
    <div class="receipt">
      <h2>دفتر حساب الجبنة</h2>
      <div class="r-sub">ملخص حساب: ${esc(client.name)}${client.phone?(' — '+esc(client.phone)):''}</div>
      <div class="r-sub">الفترة: ${rangeStr}</div>
      <hr>
      <table>
        <thead><tr><th>العملية</th><th>القيمة</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <hr>
      <div class="r-total"><span>المطلوب من العميل حاليًا</span><span>${fmt(bal)} ج</span></div>
      <div class="r-foot">شكرًا لتعاملكم معنا 🧀</div>
    </div>
  `;
  setTimeout(()=> window.print(), 50);
}

function printInvoice(invoiceId){
  const client = getClient(currentClientId); if(!client) return;
  const inv = client.invoices.find(i=>i.id===invoiceId); if(!inv){ showToast('الفاتورة مش موجودة'); return; }
  const dt = new Date(inv.date);
  const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
  const bal = clientBalance(client);
  const rows = (inv.items||[]).map(it=>`
    <tr>
      <td>${esc(it.productName)}<br><span style="color:#444;">×${toArabicDigits(it.quantity)} @ ${fmt(it.unitPrice)}</span></td>
      <td>${fmt(it.subtotal)}</td>
    </tr>
  `).join('');
  document.getElementById('printArea').innerHTML = `
    <div class="receipt">
      <h2>دفتر حساب الجبنة</h2>
      <div class="r-sub">فاتورة عميل: ${esc(client.name)}${client.phone?(' — '+esc(client.phone)):''}</div>
      <div class="r-sub">${dateStr}</div>
      <hr>
      <table>
        <thead><tr><th>الصنف</th><th>الإجمالي</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <hr>
      <div class="r-total"><span>إجمالي الفاتورة</span><span>${fmt(inv.total)} ج</span></div>
      <div class="r-total"><span>المطلوب من العميل حاليًا</span><span>${fmt(bal)} ج</span></div>
      <div class="r-foot">شكرًا لتعاملكم معنا 🧀</div>
    </div>
  `;
  setTimeout(()=> window.print(), 50);
}

function renderHistory(){
  const area = document.getElementById('historyArea'); if(!area) return;
  const client = getClient(currentClientId); if(!client) return;
  const days = windowDates(clientHistoryAnchor, 4);
  const events = [
    ...client.invoices.map(i=>({date:i.date, kind:'invoice', ref:i})),
    ...client.payments.map(p=>({date:p.date, kind:'payment', ref:p})),
  ].filter(e=> days.includes(localDateStr(new Date(e.date))))
   .sort((a,b)=> new Date(b.date)-new Date(a.date));
  if(!events.length){ area.innerHTML = `<div class="empty">مفيش فواتير أو دفعات من ${toArabicDigits(days[0])} لحد ${toArabicDigits(days[days.length-1])}</div>`; return; }
  area.innerHTML = events.map(e=>{
    const dt = new Date(e.date);
    const dateStr = toArabicDigits(dt.toLocaleDateString('ar-EG')) + ' ' + toArabicDigits(dt.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}));
    if(e.kind==='invoice'){
      return `<div class="invoice-card">
        <div class="invoice-head"><span class="tag item">فاتورة</span><span class="dt">${dateStr}</span></div>
        <table>${e.ref.items.map(it=>`<tr><td>${esc(it.productName)}</td><td>×${toArabicDigits(it.quantity)}</td><td>${fmt(it.unitPrice)} ج</td><td>${fmt(it.subtotal)} ج</td></tr>`).join('')}</table>
        <div class="invoice-head" style="margin-top:6px;margin-bottom:0;">
          <span class="invoice-total">الإجمالي: ${fmt(e.ref.total)} ج</span>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-ghost btn-sm" style="padding:4px 10px;" onclick="printInvoice('${e.ref.id}')">🖨️ طباعة</button>
            <button class="del-btn" onclick="deleteInvoice('${e.ref.id}')">حذف ✕</button>
          </div>
        </div>
      </div>`;
    } else {
      return `<div class="payment-line">
        <div><span class="tag payment">دفعة</span> <span style="margin-right:8px;color:var(--ink-soft);font-size:12px;">${dateStr}</span>
          ${e.ref.note?`<div style="font-size:12.5px;color:var(--ink-soft);margin-top:4px;">${esc(e.ref.note)}</div>`:''}</div>
        <div style="display:flex;align-items:center;gap:10px;">
          <span class="amt-minus">- ${fmt(e.ref.amount)} ج</span>
          <button class="del-btn" onclick="deletePayment('${e.ref.id}')">✕</button>
        </div>
      </div>`;
    }
  }).join('');
}

loadState();