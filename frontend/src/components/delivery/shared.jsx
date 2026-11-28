import { ChevronDown, Printer } from "lucide-react";
import { num, fdate, fdt, todayStr, qtyUnit, STATUS } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export const SHIP = {
  none: ["Belum Dikirim", "bg-sky-500/15 text-sky-300 border-sky-500/40"],
  partial: ["Dikirim Parsial", "bg-orange-500/15 text-orange-300 border-orange-500/40"],
  done: ["Selesai", "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"],
};
export const shipState = (s) => {
  if (s.delivery_status?.status === "Terkirim" || s.pickup_status === "Sudah Dijemput") return "done";
  const total = s.items.reduce((a, i) => a + Number(i.qty || 0), 0);
  const sent = s.items.reduce((a, i) => a + Number(i.delivered_qty || 0), 0);
  if (s.order_status === "close" || (total > 0 && sent >= total - 1e-9)) return "done";
  return sent > 0 ? "partial" : "none";
};
export const isReady = (s) => ["ready", "partial", "close"].includes(s.order_status);
export const readyDate = (s) => {
  const ind = s.items.filter((i) => i.mode === "indent");
  if (!ind.length) return String(s.date || "").slice(0, 10);
  return ind.map((i) => i.ready_at || "").sort().pop() || null;
};
export const isLocal = (s) => s.id === s.offline_id;
export const lineText = (i) => `${num(i.qty)} ${qtyUnit(i)} ${i.name}${i.is_length ? ` (${num(i.length)} m)` : ""}`;

export const PICKUP_LIMIT = 3;
export const pickupAge = (s) => (s.delivery_mode === "pickup" && s.pickup_status !== "Sudah Dijemput" && s.date
  ? Math.floor((new Date(`${todayStr()}T00:00:00`) - new Date(`${String(s.date).slice(0, 10)}T00:00:00`)) / 86400000) : 0);
export const pickupLate = (s) => pickupAge(s) > PICKUP_LIMIT;

export function ShipBadge({ state, testid }) {
  const [label, cls] = SHIP[state];
  return <span data-testid={testid} className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[11px] ${cls}`}>{label}</span>;
}

export function ReadyBadge({ s, testid }) {
  const ok = isReady(s);
  return (
    <span data-testid={testid} className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${ok ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300" : "border-orange-500/60 bg-orange-500/20 text-orange-300"}`}>
      {ok ? "Barang Ready" : "Belum Ready / Indent"}
    </span>
  );
}

export const WarnBadge = ({ children, testid }) => (
  <span data-testid={testid} className="inline-block whitespace-nowrap rounded border border-red-500/60 bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-300">{children}</span>
);

export const PendingTag = ({ testid }) => <span className="rounded bg-yellow-500/20 px-1.5 py-0.5 font-mono text-[10px] text-yellow-300" data-testid={testid}>Pending Sync</span>;

export function ShipStatusLine({ s, i }) {
  if (!s.delivery_status) return null;
  const ok = s.delivery_status.status === "Terkirim";
  return (
    <div className={`mt-1 text-[11px] ${ok ? "text-emerald-300" : "text-red-300"}`} data-testid={`delivery-row-ship-status-${i}`}>
      {ok ? "Terkirim" : "Gagal / Ditunda"}{s.delivery_status.receiver ? ` · diterima ${s.delivery_status.receiver}` : ""}{s.delivery_status.note ? ` · ${s.delivery_status.note}` : ""}
    </div>
  );
}

export function StatusMenu({ s, i, act }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" disabled={isLocal(s)} title={isLocal(s) ? "Transaksi offline belum di-sync" : ""} data-testid={`delivery-status-btn-${i}`}>Lainnya <ChevronDown className="h-3 w-3" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem data-testid={`delivery-sj-${i}`} disabled={!navigator.onLine || shipState(s) === "done"} onClick={() => act.ship(s)}>Atur Pengiriman / Surat Jalan Parsial</DropdownMenuItem>
        {s.deliveries?.length > 0 && <DropdownMenuItem data-testid={`delivery-view-sj-${i}`} onClick={() => act.viewSJ(s)}>Lihat / Cetak Surat Jalan Terakhir</DropdownMenuItem>}
        <DropdownMenuItem data-testid={`delivery-fix-contact-${i}`} onClick={() => act.contact(s)}>Lengkapi Alamat / No. HP</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs">Status Pesanan</DropdownMenuLabel>
        {Object.entries(STATUS).map(([k, v]) => (
          <DropdownMenuItem key={k} data-testid={`delivery-status-${k}-${i}`} disabled={s.order_status === k} onClick={() => act.setStatus(s, k)}>
            <span className="mr-2 inline-block h-2 w-2 rounded-full" style={{ background: v.color }} />{v.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PickupInfo({ s, i, act }) {
  const done = s.pickup_status === "Sudah Dijemput";
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2" data-testid={`delivery-row-pickup-${i}`}>
      <span className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${done ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" : "border-orange-500/60 bg-orange-500/20 text-orange-300"}`}>
        Jemput Sendiri · {s.pickup_status || "Menunggu Dijemput"}
      </span>
      {done && <span className="font-mono text-[10px] text-muted-foreground">{fdt(s.picked_up_at)} · {s.picked_up_by}</span>}
      {pickupLate(s) && <WarnBadge testid={`delivery-row-pickup-late-${i}`}>BELUM DIAMBIL {pickupAge(s)} HARI</WarnBadge>}
      <Button size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" data-testid={`delivery-pickup-receipt-${i}`} onClick={() => act.receipt(s)}><Printer className="h-3.5 w-3.5" /> Tanda Terima</Button>
      {!done && <Button size="sm" className="h-7 bg-emerald-600 px-2 text-xs hover:bg-emerald-700" disabled={isLocal(s)} data-testid={`delivery-pickup-confirm-${i}`} onClick={() => act.pickup(s)}>Konfirmasi Sudah Dijemput</Button>}
    </div>
  );
}

export function CustomerCell({ s, i, act }) {
  const noPhone = !s.customer?.phone;
  return (
    <td className="w-px whitespace-nowrap">
      <div className="font-medium">{s.customer?.name || "-"}</div>
      <div className="font-mono text-xs text-muted-foreground">{s.customer?.phone || ""}</div>
      {noPhone && <button type="button" onClick={() => act.contact(s)} data-testid={`delivery-row-nophone-${i}`}><WarnBadge>NO. HP KOSONG · Lengkapi</WarnBadge></button>}
      <div className="font-mono text-[10px] text-muted-foreground">{s.invoice_no} · {fdate(s.date)}</div>
    </td>
  );
}

export function AddressCell({ s, i, act }) {
  const addr = s.delivery_address || s.customer?.address;
  return (
    <td className="min-w-[170px] max-w-[260px]">
      {addr ? <div className="text-xs leading-snug">{addr}</div>
        : <button type="button" onClick={() => act.contact(s)} data-testid={`delivery-row-noaddr-${i}`}><WarnBadge>ALAMAT KOSONG · Lengkapi</WarnBadge></button>}
      {s.notes && <div className="mt-0.5 text-[11px] italic text-yellow-300/90">Catatan: {s.notes}</div>}
    </td>
  );
}

export function ItemsCell({ s, i, max = 4 }) {
  const lines = s.items.map(lineText);
  return (
    <td className="w-full min-w-[200px]">
      <ul className="text-xs leading-snug" title={lines.join("\n")}>
        {lines.slice(0, max).map((l, k) => <li key={k}>• {l}</li>)}
        {lines.length > max && <li className="text-muted-foreground">+{lines.length - max} item lain</li>}
      </ul>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <ShipBadge state={shipState(s)} testid={`delivery-row-status-${i}`} />
        {s.deliveries?.length > 0 && <span className="font-mono text-[10px] text-muted-foreground">{s.deliveries.length} rit</span>}
        {s.pending_sync && <PendingTag testid={`delivery-row-pending-${i}`} />}
      </div>
      <ShipStatusLine s={s} i={i} />
    </td>
  );
}
