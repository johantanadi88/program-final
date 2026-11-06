import { api } from "./api";

const DB_NAME = "horasbaja-pos";

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("kv");
      r.result.createObjectStore("queue", { keyPath: "offline_id" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function run(store, mode, fn) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req?.result);
    t.onerror = () => rej(t.error);
  });
}

export const isNetErr = (e) => !e?.response;
export const kvGet = (k) => run("kv", "readonly", (s) => s.get(k));
export const kvSet = (k, v) => run("kv", "readwrite", (s) => s.put(v, k));
export const queueAdd = (sale) => run("queue", "readwrite", (s) => s.put(sale));
export const queueAll = () => run("queue", "readonly", (s) => s.getAll());
export const queueDel = (id) => run("queue", "readwrite", (s) => s.delete(id));

// ---------- Customers (pending sync) ----------
export const custQueueAll = async () => (await kvGet("cust_queue")) || [];
const isLocalId = (id) => String(id || "").startsWith("local-");

export async function addLocalCustomer(c) {
  const boot = await kvGet("bootstrap");
  if (!boot) return null;
  if (!boot.customers.some((x) => x.id === c.id)) boot.customers = [c, ...boot.customers];
  await kvSet("bootstrap", boot);
  return boot;
}

export async function queueCustomer(c) {
  const row = { ...c, id: `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, _pending: true };
  await kvSet("cust_queue", [...(await custQueueAll()), row]);
  return addLocalCustomer(row);
}

async function syncCustomers() {
  const q = await custQueueAll();
  let synced = 0;
  const left = [];
  for (let i = 0; i < q.length; i += 1) {
    const { id, _pending, ...body } = q[i];
    try {
      await api.post("/customers", body);
      synced += 1;
    } catch (e) {
      if (isNetErr(e)) { left.push(...q.slice(i)); break; }
    }
  }
  await kvSet("cust_queue", left);
  return synced;
}

// ---------- Sales (pending sync) ----------
const cleanSale = ({ _display, ...sale }) => ({
  ...sale, customer: isLocalId(sale.customer?.id) ? { ...sale.customer, id: undefined, _pending: undefined } : sale.customer,
});

export async function syncQueue() {
  const customers = await syncCustomers().catch(() => 0);
  const items = (await queueAll()) || [];
  let synced = 0;
  for (const it of items) {
    try {
      await api.post("/sales", cleanSale(it));
      await queueDel(it.offline_id);
      synced += 1;
    } catch (e) {
      if (isNetErr(e)) break;
    }
  }
  return { synced, customers, remaining: items.length - synced };
}

export async function pendingCount() {
  const [s, c] = await Promise.all([queueAll(), custQueueAll()]);
  return (s || []).length + c.length;
}

export async function deductLocalStock(lines) {
  const boot = await kvGet("bootstrap");
  if (!boot) return null;
  lines.filter((l) => l.mode === "ready").forEach((l) => {
    const p = boot.products.find((x) => x.id === l.product_id);
    if (p) p.stock[l.warehouse] = (Number(p.stock[l.warehouse]) || 0) - Number(l.qty) * (Number(l.ratio) || 1);
  });
  await kvSet("bootstrap", boot);
  return boot;
}

// ---------- Sales history cache ----------
export async function cacheSales(items) {
  const map = new Map(((await kvGet("sales_cache")) || []).map((s) => [s.id, s]));
  items.forEach((s) => map.set(s.id, s));
  const all = [...map.values()].sort((a, b) => String(b.created_at || b.date).localeCompare(String(a.created_at || a.date))).slice(0, 1500);
  await kvSet("sales_cache", all);
}

const pendingRow = (p) => ({
  ...p, ...(p._display || {}), id: p.offline_id, items: p.items || [], deliveries: [], voided: false,
  invoice_no: `OFFLINE-${p.offline_id.slice(0, 6).toUpperCase()}`, order_status: "pending", payment_status: "Pending Sync", pending_sync: true,
});

export async function localSales(fl = {}) {
  const [cache, queue] = await Promise.all([kvGet("sales_cache"), queueAll()]);
  const q = (fl.q || "").toLowerCase();
  const field = { delivery: "delivery_date", void: "voided_at" }[fl.date_field] || "date";
  const rows = [...(fl.only_void ? [] : (queue || []).map(pendingRow)), ...(cache || [])].filter((s) => {
    if (fl.only_void ? !s.voided : s.voided) return false;
    if (q && !`${s.invoice_no} ${s.customer?.name || ""} ${s.customer?.phone || ""} ${s.delivery_address || ""}`.toLowerCase().includes(q)) return false;
    if (fl.customer_id && s.customer?.id !== fl.customer_id) return false;
    if (fl.status && s.order_status !== fl.status) return false;
    if (fl.payment_status && s.payment_status !== fl.payment_status) return false;
    const d = String(s[field] || "").slice(0, 10);
    if (fl.date_from && !(d >= fl.date_from)) return false;
    if (fl.date_to && !(d <= fl.date_to)) return false;
    return true;
  });
  const sum = (k) => rows.reduce((a, s) => a + Number(s[k] || 0), 0);
  return { items: rows, summary: { count: rows.length, grand_total: sum("grand_total"), paid_total: sum("paid_total"), balance: sum("balance"), ongkir: sum("ongkir") }, offline: true };
}
