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
  return { synced, customers, ops: await syncOps().catch(() => 0), remaining: items.length - synced };
}

export async function pendingCount() {
  const [s, c, o] = await Promise.all([queueAll(), custQueueAll(), opsAll()]);
  return (s || []).length + c.length + o.length;
}

// ---------- Generic offline operations (PO, Goods Receipt, Delivery status) ----------
export const localId = () => `local-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
export const opsAll = async () => (await kvGet("op_queue")) || [];
export async function queueOp(op) {
  await kvSet("op_queue", [...(await opsAll()), { op_id: localId(), created_at: new Date().toISOString(), ...op }]);
}

const resolveOp = (op, idMap, created) => {
  let { url } = op;
  Object.entries(idMap).forEach(([l, r]) => { url = url.replace(l, r); });
  let { body } = op;
  const src = created[op.ref];
  if (op.remapLines && src) body = { ...body, items: body.items.map(({ _idx, ...it }) => ({ ...it, line_id: src.items[_idx]?.line_id })) };
  return { ...op, url, body, remapLines: op.remapLines && !src };
};

async function syncOps() {
  const ops = await opsAll();
  const idMap = {};
  const created = {};
  let synced = 0;
  let left = [];
  for (let i = 0; i < ops.length; i += 1) {
    const op = resolveOp(ops[i], idMap, created);
    try {
      const { data } = await api.request({ method: op.method, url: op.url, data: op.body });
      if (op.localId) { idMap[op.localId] = data.id; created[op.localId] = data; }
      synced += 1;
    } catch (e) {
      if (isNetErr(e)) { left = ops.slice(i).map((o) => resolveOp(o, idMap, created)); break; }
    }
  }
  await kvSet("op_queue", left);
  return synced;
}

// ---------- Local caches (merge by id) ----------
export async function cacheMerge(key, items, limit = 1500) {
  const map = new Map(((await kvGet(key)) || []).map((s) => [s.id, s]));
  items.forEach((s) => map.set(s.id, s));
  const all = [...map.values()].sort((a, b) => String(b.created_at || b.date).localeCompare(String(a.created_at || a.date))).slice(0, limit);
  await kvSet(key, all);
}
export async function cacheUpsert(key, row) {
  const list = (await kvGet(key)) || [];
  const i = list.findIndex((x) => x.id === row.id);
  if (i >= 0) list[i] = row; else list.unshift(row);
  await kvSet(key, list);
}

export async function localPOs(fl = {}) {
  const q = (fl.q || "").toLowerCase();
  const rows = ((await kvGet("po_cache")) || []).filter((p) => {
    if (p.voided) return false;
    if (q && !`${p.po_no} ${p.invoice_no || ""} ${p.customer_name || ""} ${p.supplier_name || ""}`.toLowerCase().includes(q)) return false;
    if (fl.supplier_id && p.supplier_id !== fl.supplier_id) return false;
    if (fl.status && p.receive_status !== fl.status) return false;
    if (fl.date_from && !(String(p.date) >= fl.date_from)) return false;
    if (fl.date_to && !(String(p.date) <= fl.date_to)) return false;
    return true;
  });
  const sum = (k) => rows.reduce((a, p) => a + Number(p[k] || 0), 0);
  return { items: rows, summary: { count: rows.length, total: sum("total"), debt: sum("debt") }, offline: true };
}

export async function localCreatePO(body, suppliers, warehouse) {
  const id = localId();
  const sup = suppliers.find((s) => s.id === body.supplier_id);
  const items = body.items.map((it, i) => ({ ...it, line_id: `${id}-${i}`, received_qty: 0,
    subtotal: Number(it.qty) * Number(it.hpp_unit || 0) * (it.is_length ? Number(it.length) || 1 : 1) + (it.bend === "lengkung" ? Number(it.qty) * (Number(it.bend_fee) || 0) : 0) }));
  const total = body.total_manual ?? items.reduce((a, it) => a + it.subtotal, 0);
  const po = { ...body, id, po_no: `DRAFT-OFFLINE-${id.slice(-4).toUpperCase()}`, type: "manual", supplier_name: sup?.name, items, total,
    debt: total - Number(body.paid_amount || 0), receive_status: "Draft", warehouse: body.warehouse || warehouse, status_log: [],
    created_at: new Date().toISOString(), pending_sync: true };
  await queueOp({ kind: "po_create", method: "post", url: "/purchases", body, localId: id, label: po.po_no });
  await cacheUpsert("po_cache", po);
  return po;
}

export async function localReceivePO(po, body) {
  const given = Object.fromEntries(body.items.map((i) => [i.line_id, Number(i.received_qty) || 0]));
  const boot = await kvGet("bootstrap");
  const items = po.items.map((it) => {
    const qty = Number(it.qty);
    let rq = { "Barang Diterima": qty, "Barang Direject Semua": 0 }[body.status] ?? Number(it.received_qty || 0);
    if (body.status === "Barang Belum Lengkap") rq = Math.min(given[it.line_id] ?? Number(it.received_qty || 0), qty);
    if (po.type === "manual" && it.product_id && boot) {
      const p = boot.products.find((x) => x.id === it.product_id);
      const units = rq * (Number(it.ratio) || 1);
      if (p) p.stock[body.warehouse] = (Number(p.stock[body.warehouse]) || 0) + units - Number(it.stock_applied || 0);
      return { ...it, received_qty: rq, stock_applied: units };
    }
    return { ...it, received_qty: rq };
  });
  if (boot) await kvSet("bootstrap", boot);
  const got = items.reduce((a, it) => a + Number(it.received_qty || 0), 0);
  const next = { ...po, items, receive_status: body.status, warehouse: body.warehouse, stock_wh: body.warehouse,
    received_date: got > 0 ? body.received_date : null, pending_sync: true };
  const local = String(po.id).startsWith("local-");
  await queueOp({ kind: "po_receive", method: "patch", url: `/purchases/${po.id}/receive`, ref: local ? po.id : undefined, remapLines: local,
    body: { ...body, items: body.items.map((it) => ({ ...it, _idx: po.items.findIndex((x) => x.line_id === it.line_id) })) }, label: po.po_no });
  await cacheUpsert("po_cache", next);
  return { po: next, boot };
}

export async function localSaleUpdate(sale, op, patch) {
  await queueOp({ ...op, label: sale.invoice_no });
  const next = { ...sale, ...patch, pending_sync: true };
  await cacheUpsert("sales_cache", next);
  return next;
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
