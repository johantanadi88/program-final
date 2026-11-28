import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Search } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { todayStr, STATUS } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/common";
import { DeliveryDialog } from "@/components/sales/SaleDialogs";
import { DeliveryStatusDialog } from "@/components/sales/DeliveryStatusDialog";
import { useDocs } from "@/components/docs/useDocs";
import { useData } from "@/context/DataContext";
import { useAuth } from "@/context/AuthContext";
import { cacheSales, isNetErr, localSales, localSaleUpdate } from "@/lib/offline";
import { TodayTab } from "@/components/delivery/TodayTab";
import { ReadyTab } from "@/components/delivery/ReadyTab";
import { CalendarTab, monthRange } from "@/components/delivery/CalendarTab";
import { ContactDialog, PostponeDialog } from "@/components/delivery/DeliveryDialogs";
import { PICKUP_LIMIT, isReady, pickupLate, shipState } from "@/components/delivery/shared";

const TABS = [["today", "Pengantaran Hari Ini"], ["ready", "List Barang Ready (Siap Kirim)"], ["calendar", "Kalender Jadwal Mendatang"]];

const paramsFor = (tab, q, ym) => {
  if (tab === "today") return { q, date_field: "delivery", date_from: todayStr(), date_to: todayStr() };
  if (tab === "pickup") return { q, pickup_status: "Menunggu Dijemput" };
  if (tab === "ready") return { q, status: "ready,partial" };
  const [from, to] = monthRange(ym);
  return { q, date_field: "delivery", date_from: from, date_to: to };
};
const post = {
  today: (rows) => rows,
  pickup: (rows) => rows.filter((s) => s.pickup_status === "Menunggu Dijemput"),
  ready: (rows) => rows.filter((s) => isReady(s) && s.delivery_mode !== "pickup" && shipState(s) !== "done" && s.delivery_date !== todayStr()),
  calendar: (rows) => rows.filter((s) => s.delivery_mode !== "pickup"),
};

function useDeliveryData(tab, q, ym) {
  const [items, setItems] = useState([]);
  const [offline, setOffline] = useState(false);
  const load = useCallback(() => {
    const params = paramsFor(tab, q, ym);
    return api.get("/sales", { params })
      .then((r) => { setItems(post[tab](r.data.items)); setOffline(false); cacheSales(r.data.items).catch(() => null); })
      .catch(async (e) => {
        if (!isNetErr(e)) return toast.error(errMsg(e));
        setOffline(true);
        const local = ["pickup", "ready"].includes(tab) ? { q } : params;
        return setItems(post[tab]((await localSales(local)).items));
      });
  }, [tab, q, ym]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  return { items, offline, load };
}

export default function Delivery() {
  const [tab, setTab] = useState("today");
  const [q, setQ] = useState("");
  const [ym, setYm] = useState(todayStr().slice(0, 7));
  const [day, setDay] = useState(todayStr());
  const [dlg, setDlg] = useState({});
  const { countQueue } = useData();
  const { isAdmin } = useAuth();
  const { printSJ, printPickup } = useDocs();
  const { items, offline, load } = useDeliveryData(tab, q, ym);
  const open = (k) => (s) => setDlg({ [k]: s });
  const close = () => setDlg({});

  const send = async (s, op, patch, ok) => {
    try {
      const { data } = await api.request({ method: op.method, url: op.url, data: op.body });
      toast.success(ok);
      return data;
    } catch (e) {
      if (!isNetErr(e)) { toast.error(errMsg(e)); return null; }
      await localSaleUpdate(s, op, patch);
      countQueue();
      toast.warning("Offline: perubahan disimpan lokal (Pending Sync)");
      return null;
    } finally { load(); }
  };
  const info = (s, body, ok, patch = body) => send(s, { kind: "delivery_info", method: "patch", url: `/sales/${s.id}/delivery-info`, body }, patch, ok);
  const act = {
    info,
    ship: open("ship"), confirm: open("status"), contact: open("contact"), postpone: open("postpone"), receipt: printPickup,
    viewSJ: (s) => printSJ(s, s.deliveries[s.deliveries.length - 1]),
    moveToday: (s) => info(s, { delivery_date: todayStr() }, `${s.customer?.name || s.invoice_no} masuk Pengantaran Hari Ini`),
    setStatus: (s, st) => send(s, { kind: "order_status", method: "patch", url: `/sales/${s.id}/status`, body: { order_status: st } }, { order_status: st }, `${s.invoice_no} → ${STATUS[st].label}`),
    pickup: async (s) => {
      if (!window.confirm(`Konfirmasi barang nota ${s.invoice_no} sudah dijemput konsumen?`)) return;
      const at = new Date().toISOString();
      const data = await send(s, { kind: "pickup", method: "post", url: `/sales/${s.id}/pickup-confirm`, body: { at } },
        { pickup_status: "Sudah Dijemput", picked_up_at: at, picked_up_by: "offline" }, `${s.invoice_no}: Sudah Dijemput`);
      if (data && window.confirm("Cetak Tanda Terima Jemput untuk ditandatangani konsumen?")) printPickup(data);
    },
  };
  const saveContact = async (s, f) => {
    close();
    await info(s, f, "Data kirim dilengkapi", { delivery_address: f.delivery_address, customer: { ...s.customer, phone: f.phone } });
  };
  const savePostpone = async (s, body) => {
    close();
    await info(s, body, "Pengiriman ditunda", { delivery_date: body.delivery_date, delivery_status: { status: "Gagal / Ditunda", note: body.note } });
  };

  return (
    <div>
      <PageHeader title="Pengiriman / Delivery" subtitle="Pengantaran hari ini, barang siap kirim & kalender jadwal" />
      <div className="panel mb-3 flex flex-wrap items-center gap-2 p-3" data-testid="delivery-filters">
        {TABS.map(([k, l]) => (
          <button key={k} data-testid={`delivery-tab-${k}`} onClick={() => setTab(k)} className={`pill h-10 px-4 ${tab === k ? "pill-on" : "bg-background"}`}>{l}</button>
        ))}
        <button data-testid="delivery-tab-pickup" onClick={() => setTab("pickup")} className={`pill h-10 px-4 text-xs ${tab === "pickup" ? "border-orange-500 bg-orange-500/20 text-orange-300" : "bg-background"}`}>Jemput Sendiri (Menunggu)</button>
        <div className="relative ml-auto min-w-[220px] flex-1 sm:max-w-xs"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input data-testid="delivery-search-input" className="h-10 pl-9" placeholder="Cari nota, konsumen, alamat..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {items.some(pickupLate) && (
        <div className="mb-3 rounded-md border border-red-500/60 bg-red-500/10 px-3 py-2 text-sm text-red-300" data-testid="delivery-pickup-late-alert">
          <b>{items.filter(pickupLate).length} nota jemput</b> sudah lebih dari {PICKUP_LIMIT} hari belum diambil konsumen.
        </div>
      )}
      {offline && <div className="mb-3 rounded-md border border-yellow-500/50 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-300" data-testid="delivery-offline-banner">Offline — data pengiriman & Surat Jalan dari memori lokal. Perubahan disimpan sebagai "Pending Sync".</div>}
      {(tab === "today" || tab === "pickup") && <TodayTab items={items} act={act} />}
      {tab === "ready" && <ReadyTab items={items} act={act} />}
      {tab === "calendar" && <CalendarTab items={items} ym={ym} setYm={setYm} day={day} setDay={setDay} canMove={isAdmin} act={act} />}
      <DeliveryDialog sale={dlg.ship} onClose={close} onDone={() => load()} />
      <DeliveryStatusDialog sale={dlg.status} onClose={close} onDone={() => load()} />
      <ContactDialog sale={dlg.contact} onClose={close} onSave={saveContact} />
      <PostponeDialog sale={dlg.postpone} onClose={close} onSave={savePostpone} />
    </div>
  );
}
