import { ArrowRightCircle } from "lucide-react";
import { fdate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/common";
import { useSort } from "@/components/SortTh";
import { AddressCell, CustomerCell, ItemsCell, StatusMenu, readyDate } from "./shared";

export function ReadyTab({ items, act }) {
  const { sorted, th } = useSort(items, {
    ready_at: (s) => readyDate(s), customer: (s) => s.customer?.name, address: (s) => s.delivery_address || s.customer?.address,
    schedule: (s) => s.delivery_date, items: (s) => s.items.length,
  }, { id: "delivery-ready", key: "ready_at" });
  return (
    <div className="panel overflow-hidden">
      <div className="max-h-[70vh] overflow-auto" data-testid="delivery-ready-list">
        <table className="dtable dtable-compact">
          <thead><tr>{th("ready_at", "Tgl Barang Ready / Masuk Gudang")}{th("customer", "Konsumen")}{th("address", "Alamat / Lokasi")}{th("items", "Rincian Barang")}{th("schedule", "Jadwal Kirim")}<th className="text-right">Aksi</th></tr></thead>
          <tbody>
            {sorted.map((s, i) => (
              <tr key={s.id} data-testid={`delivery-ready-row-${i}`}>
                <td className="w-px whitespace-nowrap font-mono text-xs text-emerald-300" data-testid={`delivery-ready-date-${i}`}>{readyDate(s) ? fdate(readyDate(s)) : "-"}</td>
                <CustomerCell s={s} i={i} act={act} />
                <AddressCell s={s} i={i} act={act} />
                <ItemsCell s={s} i={i} max={3} />
                <td className="w-px whitespace-nowrap font-mono text-xs">{fdate(s.delivery_date)}</td>
                <td className="w-px whitespace-nowrap text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="sm" className="h-7 gap-1 px-2 text-xs" disabled={s.id === s.offline_id} data-testid={`delivery-move-today-${i}`} onClick={() => act.moveToday(s)}>
                      <ArrowRightCircle className="h-3.5 w-3.5" /> Masukkan ke Pengantaran Hari Ini
                    </Button>
                    <StatusMenu s={s} i={i} act={act} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!sorted.length && <Empty text="Tidak ada barang ready yang menunggu dikirim" />}
      </div>
      <div className="border-t-2 border-primary/60 bg-secondary/60 px-3 py-2 font-mono text-sm" data-testid="delivery-ready-summary">{items.length} pesanan siap kirim</div>
    </div>
  );
}
