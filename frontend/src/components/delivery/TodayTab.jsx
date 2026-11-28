import { useState } from "react";
import { CalendarClock, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty } from "@/components/common";
import { useSort } from "@/components/SortTh";
import { AddressCell, CustomerCell, ItemsCell, PickupInfo, ReadyBadge, StatusMenu, pickupLate, shipState } from "./shared";

function RouteInput({ s, i, act }) {
  const [v, setV] = useState(s.route_note || "");
  const save = () => v !== (s.route_note || "") && act.info(s, { route_note: v }, "Catatan rute disimpan");
  return <Input data-testid={`delivery-route-${i}`} value={v} placeholder="Urutan / rute" onChange={(e) => setV(e.target.value)} onBlur={save}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="h-8 w-28 px-2 text-xs" />;
}

function TodayRow({ s, i, act }) {
  const done = shipState(s) === "done";
  return (
    <tr data-testid={`delivery-row-${i}`} className={pickupLate(s) ? "bg-red-500/10 shadow-[inset_3px_0_0_0_rgb(239_68_68)]" : done ? "opacity-60" : ""}>
      <td className="w-px"><RouteInput s={s} i={i} act={act} /></td>
      <CustomerCell s={s} i={i} act={act} />
      <AddressCell s={s} i={i} act={act} />
      <ItemsCell s={s} i={i} />
      <td className="w-px whitespace-nowrap"><ReadyBadge s={s} testid={`delivery-row-ready-${i}`} />{s.delivery_mode === "pickup" && <PickupInfo s={s} i={i} act={act} />}</td>
      <td className="w-px whitespace-nowrap text-right">
        <div className="flex justify-end gap-1">
          {s.delivery_mode !== "pickup" && (
            <>
              <Button size="sm" className="h-7 gap-1 bg-emerald-600 px-2 text-xs hover:bg-emerald-700" disabled={done || s.id === s.offline_id} data-testid={`delivery-confirm-${i}`} onClick={() => act.confirm(s)}><CheckCircle2 className="h-3.5 w-3.5" /> Konfirmasi Terkirim</Button>
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={done || s.id === s.offline_id} data-testid={`delivery-postpone-${i}`} onClick={() => act.postpone(s)}><CalendarClock className="h-3.5 w-3.5" /> Tunda Kirim</Button>
            </>
          )}
          <StatusMenu s={s} i={i} act={act} />
        </div>
      </td>
    </tr>
  );
}

export function TodayTab({ items, act }) {
  const { sorted, th } = useSort(items, {
    route: (s) => s.route_note || "~", customer: (s) => s.customer?.name, address: (s) => s.delivery_address || s.customer?.address,
    items: (s) => s.items.length, ready: (s) => (["ready", "partial", "close"].includes(s.order_status) ? 0 : 1),
  }, { id: "delivery-today", key: "route" });
  const count = (k) => items.filter((s) => shipState(s) === k).length;
  return (
    <div className="panel overflow-hidden">
      <div className="max-h-[70vh] overflow-auto" data-testid="delivery-list">
        <table className="dtable dtable-compact">
          <thead><tr>{th("route", "Catatan Rute / Urutan")}{th("customer", "Konsumen & No. HP")}{th("address", "Alamat Pengiriman")}{th("items", "Rincian Barang & Qty")}{th("ready", "Kesiapan")}<th className="text-right">Aksi</th></tr></thead>
          <tbody>{sorted.map((s, i) => <TodayRow key={s.id} s={s} i={i} act={act} />)}</tbody>
        </table>
        {!sorted.length && <Empty text="Belum ada pengantaran hari ini — pindahkan pesanan dari tab List Barang Ready" />}
      </div>
      <div className="border-t-2 border-primary/60 bg-secondary/60 px-3 py-2 font-mono text-sm" data-testid="delivery-summary">
        {items.length} pengantaran · Belum {count("none")} · Parsial {count("partial")} · Selesai {count("done")}
      </div>
    </div>
  );
}
