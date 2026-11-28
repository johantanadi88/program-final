from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from core import db, uid, now_iso, today, doc_number, get_user, require_admin, is_admin, strip_keys, NO_ID
from services import (prep_line, adjust_stock, stock_units, sale_totals, compute_status, create_indent_pos,
                      sync_indent_pos, log_stock, f, STATUS_LABELS)

router = APIRouter(prefix="/api")


def out(sale, user):
    return sale if is_admin(user) else strip_keys(sale)


async def get_sale(sid):
    sale = await db.sales.find_one({"id": sid}, NO_ID)
    if not sale:
        raise HTTPException(404, "Nota tidak ditemukan")
    return sale


async def upsert_customer(data: dict) -> dict:
    cust = dict(data.get("customer") or {})
    cust["name"] = (cust.get("name") or "").strip() or "Pelanggan Umum / CASH"
    if data.get("save_customer") and not cust.get("id") and cust["name"] != "Pelanggan Umum / CASH":
        doc = {"id": uid(), "name": cust["name"], "phone": cust.get("phone", ""), "address": cust.get("address", ""),
               "type": cust.get("type") or "Umum", "status": cust.get("status", ""), "created_at": now_iso()}
        await db.customers.insert_one(dict(doc))
        cust["id"] = doc["id"]
    return cust


async def resolve_bank(bank_id) -> Optional[dict]:
    if not bank_id:
        return None
    st = await db.settings.find_one({"id": "store"}, {"_id": 0, "bank_accounts": 1}) or {}
    acc = next((a for a in st.get("bank_accounts") or [] if a.get("id") == bank_id), None)
    if not acc:
        raise HTTPException(400, "Rekening bank tujuan tidak ditemukan di Pengaturan")
    return {k: acc.get(k) for k in ("id", "bank", "number", "holder")}


async def create_sale(data: dict, user: dict, date: Optional[str] = None) -> dict:
    if data.get("offline_id"):
        exist = await db.sales.find_one({"offline_id": data["offline_id"]}, NO_ID)
        if exist:
            return exist
    if not data.get("items"):
        raise HTTPException(400, "Keranjang masih kosong")
    items = [await prep_line(it, {}) for it in data["items"]]
    sale = {"id": uid(), "invoice_no": await doc_number("HB"), "date": date or data.get("date") or today(),
            "customer": await upsert_customer(data), "delivery_date": data.get("delivery_date"),
            "delivery_address": data.get("delivery_address") or (data.get("customer") or {}).get("address", ""),
            "notes": data.get("notes", ""), "items": items, "ongkir": f(data.get("ongkir")),
            "payment_method": data.get("payment_method", "Tunai"), "due_date": data.get("due_date"),
            "payments": [], "deliveries": [], "voided": False, "cashier": user["name"],
            "offline_id": data.get("offline_id"), "created_at": now_iso()}
    if data.get("delivery_mode") == "pickup":
        sale.update({"delivery_mode": "pickup", "delivery_date": sale["date"], "pickup_status": "Menunggu Dijemput"})
    sale_totals(sale)
    method = sale["payment_method"]
    sale["transfer_bank"] = await resolve_bank(data.get("transfer_bank_id")) if method == "Transfer" else None
    paid = sale["grand_total"] if method in ("Tunai", "Transfer") else (f(data.get("dp_amount")) if method == "DP" else 0)
    paid = min(paid, sale["grand_total"])
    if paid > 0:
        sale["payments"].append({"id": uid(), "date": sale["date"], "amount": paid, "method": data.get("dp_method") or method,
                                 "bank": sale["transfer_bank"], "note": "Pembayaran awal", "by": user["name"]})
    sale_totals(sale)
    sale["credit_approved"] = sale["balance"] <= 0
    for it in items:
        if it["mode"] == "ready":
            await adjust_stock(it.get("product_id"), it.get("warehouse"), -stock_units(it))
    await create_indent_pos(sale, [i for i in items if i["mode"] == "indent"])
    sale["order_status"] = compute_status(sale)
    await db.sales.insert_one(dict(sale))
    return sale


@router.post("/sales")
async def post_sale(body: dict, user=Depends(get_user)):
    return out(await create_sale(body, user), user)


@router.get("/sales")
async def list_sales(q: str = "", customer_id: str = "", status: str = "", payment_status: str = "",
                     date_field: str = "date", date_from: str = "", date_to: str = "", include_void: bool = False,
                     only_void: bool = False, bank_id: str = "", pickup_status: str = "",
                     user=Depends(get_user)):
    query = {"voided": True} if only_void else {} if include_void else {"voided": {"$ne": True}}
    if bank_id:
        query["$and"] = [{"$or": [{"transfer_bank.id": bank_id}, {"payments.bank.id": bank_id}]}]
    if customer_id:
        query["customer.id"] = customer_id
    if status:
        query["order_status"] = {"$in": status.split(",")} if "," in status else status
    if payment_status:
        query["payment_status"] = payment_status
    if pickup_status:
        query["pickup_status"] = pickup_status
    field = {"delivery": "delivery_date", "void": "voided_at"}.get(date_field, "date")
    rng = {}
    if date_from:
        rng["$gte"] = date_from
    if date_to:
        rng["$lte"] = date_to + ("T23:59:59.999999" if field == "voided_at" else "")
    if rng:
        query[field] = rng
    if q:
        rx = {"$regex": q, "$options": "i"}
        query["$or"] = [{"invoice_no": rx}, {"customer.name": rx}, {"customer.phone": rx}, {"notes": rx},
                        {"items.name": rx}, {"delivery_address": rx}, {"cashier": rx}]
    sales = await db.sales.find(query, NO_ID).sort("created_at", -1).to_list(2000)
    summary = {"count": len(sales), "grand_total": sum(s["grand_total"] for s in sales),
               "paid_total": sum(s["paid_total"] for s in sales), "balance": sum(s["balance"] for s in sales),
               "ongkir": sum(s["ongkir"] for s in sales)}
    return {"items": out(sales, user), "summary": summary}


@router.get("/sales/{sid}")
async def sale_detail(sid: str, user=Depends(get_user)):
    return out(await get_sale(sid), user)


@router.put("/sales/{sid}")
async def edit_sale(sid: str, body: dict, user=Depends(require_admin)):
    sale = await get_sale(sid)
    if sale.get("voided"):
        raise HTTPException(400, "Nota sudah di-void")
    old_lines = {i["line_id"]: i for i in sale["items"]}
    for it in sale["items"]:
        if it["mode"] == "ready":
            await adjust_stock(it.get("product_id"), it.get("warehouse"), stock_units(it))
    items = [await prep_line(it, old_lines) for it in body.get("items", [])]
    if not items:
        raise HTTPException(400, "Nota minimal 1 item")
    for it in items:
        if it["mode"] == "ready":
            await adjust_stock(it.get("product_id"), it.get("warehouse"), -stock_units(it))
    keep = {i["line_id"] for i in items}
    removed = [i for lid, i in old_lines.items() if lid not in keep and i["mode"] == "indent"]
    for k in ("delivery_date", "notes", "ongkir", "due_date", "delivery_address", "customer"):
        if k in body:
            sale[k] = body[k]
    sale["items"] = items
    sale_totals(sale)
    await create_indent_pos(sale, [i for i in items if i["mode"] == "indent" and not i.get("po_id")])
    await sync_indent_pos(sale, removed)
    sale["order_status"] = compute_status(sale)
    sale["edited_at"], sale["edited_by"] = now_iso(), user["name"]
    await db.sales.replace_one({"id": sid}, sale)
    return sale


OPEN_PO = ["Draft", "Dalam Proses", "Barang Belum Lengkap"]


async def cancel_indent_pos(sale: dict, reason: str, user: dict) -> list:
    canceled = []
    async for po in db.purchases.find({"sale_id": sale["id"], "voided": {"$ne": True}, "receive_status": {"$in": OPEN_PO}}, NO_ID):
        nothing_received = po["receive_status"] in ("Draft", "Dalam Proses")
        log = {"date": now_iso(), "status": "CANCELED", "by": user["name"], "note": f"Nota {sale['invoice_no']} di-void: {reason}"}
        upd = {"cancel_status": "CANCELED", "receive_status": "Dibatalkan", "canceled_at": now_iso(), "canceled_by": user["name"],
               "cancel_reason": f"VOID nota {sale['invoice_no']}: {reason}", "pending_incoming": 0}
        if nothing_received:
            upd["voided"] = True
        await db.purchases.update_one({"id": po["id"]}, {"$set": upd, "$push": {"status_log": log}})
        canceled.append({"po_id": po["id"], "po_no": po["po_no"], "supplier_name": po.get("supplier_name"),
                         "prev_status": po["receive_status"], "partial_received": not nothing_received})
    return canceled


@router.post("/sales/{sid}/void")
async def void_sale(sid: str, body: dict = None, user=Depends(require_admin)):
    sale = await get_sale(sid)
    if sale.get("voided"):
        return sale
    reason = ((body or {}).get("reason") or "").strip()
    if not reason:
        raise HTTPException(400, "Alasan void wajib diisi")
    for it in sale["items"]:
        if it["mode"] == "ready":
            await adjust_stock(it.get("product_id"), it.get("warehouse"), stock_units(it))
            await log_stock(it, it.get("warehouse"), stock_units(it), "VOID_RETURN", sale["invoice_no"],
                            f"Retur stok karena void: {reason}", user["name"])
    canceled = await cancel_indent_pos(sale, reason, user)
    upd = {"voided": True, "void_reason": reason, "voided_by": user["name"], "voided_at": now_iso(),
           "void_total": sale["grand_total"], "void_indent": any(i["mode"] == "indent" for i in sale["items"]),
           "canceled_pos": canceled}
    await db.sales.update_one({"id": sid}, {"$set": upd})
    return {**sale, **upd}


@router.post("/sales/{sid}/payments")
async def add_payment(sid: str, body: dict, user=Depends(get_user)):
    sale = await get_sale(sid)
    amount = f(body.get("amount"))
    if amount <= 0 or amount > sale["balance"] + 0.5:
        raise HTTPException(400, "Nominal pelunasan tidak valid")
    sale["payments"].append({"id": uid(), "date": body.get("date") or today(), "amount": amount,
                             "method": body.get("method", "Tunai"), "note": body.get("note", "Pelunasan"), "by": user["name"],
                             "bank": await resolve_bank(body.get("bank_id")) if body.get("method") == "Transfer" else None})
    sale_totals(sale)
    await db.sales.replace_one({"id": sid}, sale)
    return out(sale, user)


@router.post("/sales/{sid}/deliveries")
async def add_delivery(sid: str, body: dict, user=Depends(get_user)):
    sale = await get_sale(sid)
    lines = {i["line_id"]: i for i in sale["items"]}
    sj_items = []
    for d in body.get("items", []):
        ln, qty = lines.get(d.get("line_id")), f(d.get("qty"))
        if not ln or qty <= 0:
            continue
        if qty > f(ln["qty"]) - f(ln.get("delivered_qty")) + 1e-9:
            raise HTTPException(400, f"Qty kirim {ln['name']} melebihi sisa")
        ln["delivered_qty"] = f(ln.get("delivered_qty")) + qty
        sj_items.append({"line_id": ln["line_id"], "name": ln["name"], "qty": qty, "unit": ln.get("unit"),
                         "is_length": ln.get("is_length"), "length": ln.get("length"), "bend": ln.get("bend"),
                         "total_meter": round(qty * f(ln.get("length")), 2) if ln.get("is_length") else 0,
                         "warehouse": ln.get("warehouse")})
    if not sj_items:
        raise HTTPException(400, "Pilih minimal 1 item untuk dikirim")
    rit = {"id": uid(), "sj_no": await doc_number("SJ"), "rit": len(sale["deliveries"]) + 1,
           "date": body.get("date") or today(), "warehouse": body.get("warehouse", ""),
           "address": body.get("address") or sale.get("delivery_address", ""), "driver": body.get("driver", ""),
           "vehicle": body.get("vehicle", ""), "items": sj_items, "by": user["name"], "created_at": now_iso()}
    sale["deliveries"].append(rit)
    sale["order_status"] = compute_status(sale)
    await db.sales.replace_one({"id": sid}, sale)
    return {"sale": out(sale, user), "delivery": rit}


@router.patch("/sales/{sid}/status")
async def set_status(sid: str, body: dict, user=Depends(get_user)):
    st = body.get("order_status")
    if st not in STATUS_LABELS:
        raise HTTPException(400, "Status tidak valid")
    await db.sales.update_one({"id": sid}, {"$set": {"order_status": st}})
    return out(await get_sale(sid), user)


@router.post("/sales/{sid}/pickup-confirm")
async def confirm_pickup(sid: str, body: dict = None, user=Depends(get_user)):
    sale = await get_sale(sid)
    if sale.get("delivery_mode") != "pickup":
        raise HTTPException(400, "Transaksi ini bukan Jemput Sendiri")
    if sale.get("pickup_status") == "Sudah Dijemput":
        return out(sale, user)
    at = (body or {}).get("at") or now_iso()
    for it in sale["items"]:
        it["delivered_qty"] = f(it["qty"])
    sale.update({"pickup_status": "Sudah Dijemput", "picked_up_at": at, "picked_up_by": user["name"],
                 "picked_up_note": ((body or {}).get("note") or "").strip()})
    sale["order_status"] = compute_status(sale)
    await db.sales.replace_one({"id": sid}, sale)
    return out(sale, user)


@router.patch("/sales/{sid}/delivery-info")
async def set_delivery_info(sid: str, body: dict, user=Depends(get_user)):
    sale = await get_sale(sid)
    upd = {k: body[k] for k in ("delivery_date", "route_note", "delivery_address") if k in body}
    if "phone" in body:
        upd["customer.phone"] = (body.get("phone") or "").strip()
    if body.get("postpone"):
        upd["delivery_status"] = {"status": "Gagal / Ditunda", "receiver": "", "note": (body.get("note") or "").strip(),
                                  "at": body.get("at") or now_iso(), "by": user["name"], "rescheduled_to": body.get("delivery_date")}
    if not upd:
        raise HTTPException(400, "Tidak ada perubahan")
    ops = {"$set": upd}
    if body.get("postpone"):
        ops["$push"] = {"delivery_log": upd["delivery_status"]}
    await db.sales.update_one({"id": sid}, ops)
    cid = (sale.get("customer") or {}).get("id")
    cust = {k: v for k, v in (("phone", upd.get("customer.phone")), ("address", body.get("delivery_address"))) if v}
    if cid and cust:
        await db.customers.update_one({"id": cid}, {"$set": cust})
    return out(await get_sale(sid), user)


DELIVERY_STATUSES = ("Terkirim", "Gagal / Ditunda")


@router.patch("/sales/{sid}/delivery-status")
async def set_delivery_status(sid: str, body: dict, user=Depends(get_user)):
    st = body.get("status")
    if st not in DELIVERY_STATUSES:
        raise HTTPException(400, "Status pengiriman tidak valid")
    await get_sale(sid)
    entry = {"status": st, "receiver": (body.get("receiver") or "").strip(), "note": (body.get("note") or "").strip(),
             "at": body.get("at") or now_iso(), "by": user["name"], "offline": bool(body.get("offline"))}
    await db.sales.update_one({"id": sid}, {"$set": {"delivery_status": entry}, "$push": {"delivery_log": entry}})
    return out(await get_sale(sid), user)



@router.post("/sales/{sid}/approve-credit")
async def approve_credit(sid: str, user=Depends(require_admin)):
    await db.sales.update_one({"id": sid}, {"$set": {"credit_approved": True, "approved_by": user["name"]}})
    return {"ok": True}
