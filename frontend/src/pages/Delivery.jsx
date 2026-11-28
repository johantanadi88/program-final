import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Printer, Search, Truck } from "lucide-react";
import { api, errMsg } from "@/lib/api";
import { num, fdate, fdt, todayStr, qtyUnit, STATUS, TBA } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PageHeader, Sel, Empty } from "@/components/common";
import { DeliveryDialog } from "@/components/sales/SaleDialogs";
import { useSort } from "@/components/SortTh";
import { DeliveryStatusDialog } from "@/components/sales/DeliveryStatusDialog";
import { useDocs } from "@/components/docs/useDocs";
import { useData } from "@/context/DataContext";
import { cacheSales, isNetErr, localSales, localSaleUpdate } from "@/lib/offline";

const SHIP = {
  none: ["Belum Dikirim", "bg-sky-500/15 text-sky-300 border-sky-500/40"],
  partial: ["Dikirim Parsial", "bg-orange-500/15 text-orange-300 border-orange-500/40"],
  done: ["Selesai", "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"],
};
const shipState = (s) => {
  if (s.delivery_status?.status === "Terkirim" || s.pickup_status === "Sudah Dijemput") return "done";
  const total = s.items.reduce((a, i) => a + Number(i.qty || 0), 0);
  const sent = s.items.reduce((a, i) => a + Number(i.delivered_qty || 0), 0);
  if (s.order_status === "close" || (total > 0 && sent >= total - 1e-9)) return "done";
  return sent > 0 ? "partial" : "none";
};
const itemSummary = (items = []) => items.map((i) => `${num(i.qty)} ${qtyUnit(i)} ${i.name}`);
const TABS = [["today", "Pengiriman Hari Ini"], ["tomorrow", "Pengiriman Besok"], ["range", "Rentang Tanggal"], ["tba", "TBA (Belum Dijadwalkan)"], ["pickup", "Menunggu Dijemput"]];

function ShipBadge({ state, testid }) {
  const [label, cls] = SHIP[state];
  return <span data-testid={testid} className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[11px] ${cls}`}>{label}</span>;
}

function StatusMenu({ s, i, onSet, onDelivery, onViewSJ }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={s.id === s.offline_id} title={s.id === s.offline_id ? "Transaksi offline belum di-sync" : ""} data-testid={`delivery-status-btn-${i}`}>Update Status <ChevronDown className="h-3 w-3" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem data-testid={`delivery-update-ship-${i}`} onClick={() => onDelivery(s)}>Update Status Pengiriman (Terkirim / Gagal)</DropdownMenuItem>
        {s.deliveries?.length > 0 && <DropdownMenuItem data-testid={`delivery-view-sj-${i}`} onClick={() => onViewSJ(s)}>Lihat / Cetak Surat Jalan Terakhir</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs">Status Pesanan</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {Object.entries(STATUS).map(([k, v]) => (
          <DropdownMenuItem key={k} data-testid={`delivery-status-${k}-${i}`} disabled={s.order_status === k} onClick={() => onSet(s, k)}>
            <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: v.color }} />{v.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const PICKUP_LIMIT = 3;
const pickupAge = (s) => (s.delivery_mode === "pickup" && s.pickup_status !== "Sudah Dijemput" && s.date
  ? Math.floor((new Date(`${todayStr()}T00:00:00`) - new Date(`${String(s.date).slice(0, 10)}T00:00:00`)) / 86400000) : 0);
const pickupLate = (s) => pickupAge(s) > PICKUP_LIMIT;

function PickupInfo({ s, i, onPickup, onReceipt }) {
  const done = s.pickup_status === "Sudah Dijemput";
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2" data-testid={`delivery-row-pickup-${i}`}>
      <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${done ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" : "border-orange-500/60 bg-orange-500/20 text-orange-300"}`}>
        Jemput Sendiri · {s.pickup_status || "Menunggu Dijemput"}
      </span>
      {done && <span className="font-mono text-[10px] text-muted-foreground">{fdt(s.picked_up_at)} · {s.picked_up_by}</span>}
      {pickupLate(s) && <span className="rounded border border-red-500/60 bg-red-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-red-300" data-testid={`delivery-row-pickup-late-${i}`}>BELUM DIAMBIL {pickupAge(s)} HARI</span>}
      <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" data-testid={`delivery-pickup-receipt-${i}`} onClick={() => onReceipt(s)}><Printer className="h-3.5 w-3.5" /> Tanda Terima</Button>
      {!done && <Button size="sm" className="h-7 bg-emerald-600 px-2 text-xs hover:bg-emerald-700" disabled={s.id === s.offline_id} data-testid={`delivery-pickup-confirm-${i}`} onClick={() => onPickup(s)}>Konfirmasi Sudah Dijemput</Button>}
    </div>
  );
}

function DeliveryRow({ s, i, onShip, onSet, onDelivery, onViewSJ, onPickup, onReceipt }) {
  const st = shipState(s);
  const lines = itemSummary(s.items);
  return (
    <tr data-testid={`delivery-row-${i}`} className={pickupLate(s) ? "bg-red-500/10 shadow-[inset_3px_0_0_0_rgb(239_68_68)]" : ""}>
      <td className="w-px whitespace-nowrap">
        <div className="font-mono font-semibold text-orange-300" data-testid={`delivery-row-invoice-${i}`}>{s.invoice_no}</div>
        <div className="font-mono text-[11px] text-muted-foreground">Trx {fdate(s.date)}</div>
        <div className="font-mono text-[11px] text-sky-300">Kirim {fdate(s.delivery_date)}</div>
      </td>
      <td className="w-px whitespace-nowrap">
        <div className="font-medium">{s.customer?.name || "-"}</div>
        <div className="font-mono text-xs text-muted-foreground">{s.customer?.phone || "-"}</div>
      </td>
      <td className="min-w-[180px] max-w-[280px]">
        <div className="text-xs leading-snug">{s.delivery_address || s.customer?.address || "-"}</div>
        {s.notes && <div className="mt-0.5 text-[11px] italic text-yellow-300/90">Catatan: {s.notes}</div>}
      </td>
      <td className="w-full min-w-[200px]">
        <div className="line-clamp-2 text-xs" title={lines.join("\n")}>{lines[0]}{lines.length > 1 ? ` +${lines.length - 1} item` : ""}</div>
        <div className="mt-1 flex items-center gap-2">
          <ShipBadge state={st} testid={`delivery-row-status-${i}`} />
          {s.deliveries?.length > 0 && <span className="font-mono text-[10px] text-muted-foreground">{s.deliveries.length} rit</span>}
          {s.pending_sync && <span className="rounded bg-yellow-500/20 px-1.5 py-0.5 font-mono text-[10px] text-yellow-300" data-testid={`delivery-row-pending-${i}`}>Pending Sync</span>}
        </div>
        {s.delivery_mode === "pickup" && <PickupInfo s={s} i={i} onPickup={onPickup} onReceipt={onReceipt} />}
        {s.delivery_status && (
          <div className={`mt-1 text-[11px] ${s.delivery_status.status === "Terkirim" ? "text-emerald-300" : "text-red-300"}`} data-testid={`delivery-row-ship-status-${i}`}>
            {s.delivery_status.status === "Terkirim" ? "Terkirim" : "Gagal / Ditunda"}{s.delivery_status.receiver ? ` · diterima ${s.delivery_status.receiver}` : ""}{s.delivery_status.note ? ` · ${s.delivery_status.note}` : ""}
          </div>
        )}
      </td>
      <td className="w-px whitespace-nowrap text-right">
        <div className="flex justify-end gap-1">
          <Button size="sm" className="h-7 gap-1 px-2 text-xs" disabled={st === "done" || s.pending_sync || !navigator.onLine} data-testid={`delivery-ship-btn-${i}`} onClick={() => onShip(s)}>
            <Truck className="h-3.5 w-3.5" /> Atur Pengiriman / SJ
          </Button>
          <StatusMenu s={s} i={i} onSet={onSet} onDelivery={onDelivery} onViewSJ={onViewSJ} />
        </div>
      </td>
    </tr>
  );
}

export default function Delivery() {
  const [tab, setTab] = useState("today");
  const [range, setRange] = useState({ from: todayStr(), to: todayStr(7) });
  const [q, setQ] = useState("");
  const [shipFl, setShipFl] = useState("");
  const [items, setItems] = useState([]);
  const [ship, setShip] = useState(null);

  const dates = tab === "today" ? [todayStr(), todayStr()] : tab === "tomorrow" ? [todayStr(1), todayStr(1)] : tab === "tba" ? [TBA, TBA] : [range.from, range.to];
  const [offline, setOffline] = useState(false);
  const [shipSt, setShipSt] = useState(null);
  const { countQueue } = useData();
  const { printSJ, printPickup } = useDocs();
  const params = tab === "pickup" ? { q, pickup_status: "Menunggu Dijemput" } : { q, date_field: "delivery", date_from: dates[0], date_to: dates[1] };
  const load = useCallback(() => api.get("/sales", { params })
    .then((r) => { setItems(r.data.items); setOffline(false); cacheSales(r.data.items).catch(() => null); })
    .catch(async (e) => {
      if (!isNetErr(e)) return toast.error(errMsg(e));
      setOffline(true);
      const rows = (await localSales(tab === "pickup" ? { q } : params)).items;
      return setItems(tab === "pickup" ? rows.filter((s) => s.pickup_status === "Menunggu Dijemput") : rows.filter((s) => !s.pending_sync || s.delivery_date));
    }), [q, tab, dates[0], dates[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const rows = items.filter((s) => !shipFl || shipState(s) === shipFl);
  const { sorted, th } = useSort(rows, {
    invoice: (s) => `${s.delivery_date || ""} ${s.invoice_no}`, customer: (s) => s.customer?.name, address: (s) => s.delivery_address || s.customer?.address,
    status: (s) => ["none", "partial", "done"].indexOf(shipState(s)),
  }, { id: "delivery" });
  const count = (k) => items.filter((s) => shipState(s) === k).length;

  const confirmPickup = async (s) => {
    if (!window.confirm(`Konfirmasi barang nota ${s.invoice_no} sudah dijemput konsumen?`)) return null;
    const url = `/sales/${s.id}/pickup-confirm`;
    const at = new Date().toISOString();
    try {
      const { data } = await api.post(url, { at });
      toast.success(`${s.invoice_no}: Sudah Dijemput`);
      if (window.confirm("Cetak Tanda Terima Jemput untuk ditandatangani konsumen?")) printPickup(data);
    } catch (e) {
      if (!isNetErr(e)) return toast.error(errMsg(e));
      await localSaleUpdate(s, { kind: "pickup", method: "post", url, body: { at } }, { pickup_status: "Sudah Dijemput", picked_up_at: at, picked_up_by: "offline" });
      countQueue();
      toast.warning("Offline: serah terima disimpan lokal (Pending Sync)");
    }
    return load();
  };
  const setStatus = async (s, st) => {
    const url = `/sales/${s.id}/status`;
    try {
      await api.patch(url, { order_status: st });
      toast.success(`${s.invoice_no} → ${STATUS[st].label}`);
    } catch (e) {
      if (!isNetErr(e)) return toast.error(errMsg(e));
      await localSaleUpdate(s, { kind: "order_status", method: "patch", url, body: { order_status: st } }, { order_status: st });
      countQueue();
      toast.warning("Offline: status disimpan lokal (Pending Sync)");
    }
    return load();
  };

  return (
    <div>
      <PageHeader title="Pengiriman / Delivery" subtitle="Jadwal antar, Surat Jalan parsial & status pengiriman" />
      <div className="panel mb-3 flex flex-wrap items-center gap-2 p-3" data-testid="delivery-filters">
        {TABS.map(([k, l]) => (
          <button key={k} data-testid={`delivery-tab-${k}`} onClick={() => setTab(k)} className={`pill h-10 px-4 ${tab === k ? "pill-on" : "bg-background"}`}>{l}</button>
        ))}
        {tab === "range" && (
          <div className="flex items-center gap-2">
            <Input type="date" className="h-10 w-40" data-testid="delivery-date-from" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
            <span className="text-muted-foreground">–</span>
            <Input type="date" className="h-10 w-40" data-testid="delivery-date-to" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          </div>
        )}
        <div className="relative ml-auto min-w-[220px] flex-1 sm:max-w-xs"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input data-testid="delivery-search-input" className="h-10 pl-9" placeholder="Cari nota, pelanggan, alamat..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Sel testid="delivery-ship-filter" value={shipFl} onChange={setShipFl} placeholder="Semua Status" options={Object.entries(SHIP).map(([k, [l]]) => ({ value: k, label: l }))} />
      </div>
      {items.some(pickupLate) && (
        <div className="mb-3 rounded-md border border-red-500/60 bg-red-500/10 px-3 py-2 text-sm text-red-300" data-testid="delivery-pickup-late-alert">
          <b>{items.filter(pickupLate).length} nota jemput</b> sudah lebih dari {PICKUP_LIMIT} hari belum diambil konsumen. Hubungi konsumen atau buka tab Menunggu Dijemput.
        </div>
      )}
      {offline && <div className="mb-3 rounded-md border border-yellow-500/50 bg-yellow-500/10 px-3 py-2 text-sm text-yellow-300" data-testid="delivery-offline-banner">Offline — daftar pengiriman & Surat Jalan dari memori lokal. Update status pengiriman disimpan sebagai "Pending Sync".</div>}
      <div className="panel overflow-hidden">
        <div className="max-h-[70vh] overflow-auto" data-testid="delivery-list">
          <table className="dtable dtable-compact">
            <thead><tr>{th("invoice", "No. Nota | Tanggal")}{th("customer", "Pelanggan & HP/WA")}{th("address", "Alamat & Catatan Kirim")}{th("status", "Item & Status Kirim")}<th className="text-right">Aksi</th></tr></thead>
            <tbody>{sorted.map((s, i) => <DeliveryRow key={s.id} s={s} i={i} onShip={setShip} onSet={setStatus} onDelivery={setShipSt} onViewSJ={(x) => printSJ(x, x.deliveries[x.deliveries.length - 1])} onPickup={confirmPickup} onReceipt={printPickup} />)}</tbody>
          </table>
          {!sorted.length && <Empty text="Tidak ada jadwal pengiriman pada periode ini" />}
        </div>
        <div className="border-t-2 border-primary/60 bg-secondary/60 px-3 py-2 font-mono text-sm" data-testid="delivery-summary">
          {items.length} nota · Belum Dikirim {count("none")} · Parsial {count("partial")} · Selesai {count("done")}
        </div>
      </div>
      <DeliveryDialog sale={ship} onClose={() => setShip(null)} onDone={() => load()} />
      <DeliveryStatusDialog sale={shipSt} onClose={() => setShipSt(null)} onDone={() => load()} />
    </div>
  );
}
