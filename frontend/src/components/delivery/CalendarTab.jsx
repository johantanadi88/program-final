import { useMemo, useState } from "react";
import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useTouchDrag } from "./useTouchDrag";
import { fdate, todayStr } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Empty } from "@/components/common";
import { ReadyBadge, ShipBadge, isReady, lineText, shipState } from "./shared";

const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const pad = (n) => String(n).padStart(2, "0");
export const monthRange = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return [`${ym}-01`, `${ym}-${pad(new Date(y, m, 0).getDate())}`];
};
const shiftMonth = (ym, d) => {
  const [y, m] = ym.split("-").map(Number);
  const t = new Date(y, m - 1 + d, 1);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}`;
};

function MonthGrid({ ym, byDate, day, setDay, onDropSale, over, setOver }) {
  const [y, m] = ym.split("-").map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const total = new Date(y, m, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => `${ym}-${pad(i + 1)}`)];
  const today = todayStr();
  return (
    <div className="grid grid-cols-7 gap-1" data-testid="delivery-calendar-grid">
      {DAYS.map((d) => <div key={d} className="py-1 text-center font-mono text-[11px] uppercase text-muted-foreground">{d}</div>)}
      {cells.map((d, i) => {
        if (!d) return <div key={`e${i}`} />;
        const list = byDate[d] || [];
        const notReady = list.filter((s) => !isReady(s)).length;
        return (
          <button key={d} type="button" data-testid={`delivery-cal-day-${d}`} data-cal-date={d >= today ? d : undefined} onClick={() => setDay(d)}
            onDragOver={(e) => { if (onDropSale && d >= today) { e.preventDefault(); setOver(d); } }}
            onDragLeave={() => setOver((o) => (o === d ? null : o))}
            onDrop={(e) => { e.preventDefault(); setOver(null); const id = e.dataTransfer.getData("text/sale-id"); if (id && d >= today) onDropSale(id, d); }}
            className={`relative flex h-16 flex-col items-start rounded-md border p-1.5 text-left transition-colors ${over === d ? "border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400" : day === d ? "border-primary bg-primary/15" : "border-border hover:bg-secondary"} ${d < today ? "opacity-50" : ""}`}>
            <span className={`font-mono text-sm ${d === today ? "font-bold text-orange-300" : ""}`}>{Number(d.slice(8))}</span>
            {list.length > 0 && (
              <span className="mt-auto flex gap-1">
                <span className="rounded-full bg-primary px-1.5 font-mono text-[10px] font-bold text-white" data-testid={`delivery-cal-count-${d}`}>{list.length}</span>
                {notReady > 0 && <span className="rounded-full bg-orange-500/30 px-1.5 font-mono text-[10px] text-orange-200">{notReady} indent</span>}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function MoveDate({ s, i, onMove }) {
  const [d, setD] = useState(s.delivery_date);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2" data-testid={`delivery-cal-move-${i}`}>
      <span className="text-[11px] text-muted-foreground">Pindah jadwal ke</span>
      <Input type="date" min={todayStr()} className="h-8 w-40 text-xs" data-testid={`delivery-cal-move-date-${i}`} value={d} onChange={(e) => setD(e.target.value)} />
      <Button size="sm" className="h-8 gap-1 px-2 text-xs" disabled={!d || d === s.delivery_date || s.id === s.offline_id} data-testid={`delivery-cal-move-btn-${i}`} onClick={() => onMove(s, d)}>
        <CalendarCheck className="h-3.5 w-3.5" /> Pindahkan
      </Button>
    </div>
  );
}

function DayList({ day, list, canMove, onMove, touchStart }) {
  return (
    <div className="panel p-3" data-testid="delivery-cal-daylist">
      <div className="mb-2 font-heading text-lg uppercase">Jadwal {fdate(day)} · {list.length} konsumen</div>
      {canMove && list.length > 0 && <div className="mb-2 text-[11px] text-muted-foreground" data-testid="delivery-cal-drag-hint">Tips: seret kartu konsumen ke kotak tanggal lain di kalender untuk memindahkan jadwal. Di tablet: tekan & tahan kartu sebentar, lalu geser dengan jari.</div>}
      {!list.length && <Empty text="Tidak ada jadwal pengiriman di tanggal ini" />}
      <div className="grid gap-2">
        {list.map((s, i) => (
          <div key={s.id} data-testid={`delivery-cal-item-${i}`}
            draggable={canMove && shipState(s) !== "done" && s.id !== s.offline_id}
            onDragStart={(e) => { e.dataTransfer.setData("text/sale-id", s.id); e.dataTransfer.effectAllowed = "move"; }}
            onPointerDown={(e) => canMove && shipState(s) !== "done" && s.id !== s.offline_id && !e.target.closest("input,button") && touchStart(e, s, s.customer?.name || s.invoice_no)}
            onContextMenu={(e) => canMove && e.preventDefault()}
            style={canMove ? { WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none" } : undefined}
            className={`rounded-md border border-border p-2 ${canMove && shipState(s) !== "done" ? "cursor-grab active:cursor-grabbing hover:border-primary" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><b>{s.customer?.name || "-"}</b> <span className="font-mono text-xs text-muted-foreground">{s.customer?.phone || "No. HP kosong"} · {s.invoice_no}</span></div>
              <div className="flex gap-1"><ReadyBadge s={s} testid={`delivery-cal-ready-${i}`} /><ShipBadge state={shipState(s)} /></div>
            </div>
            <div className="text-xs text-muted-foreground">{s.delivery_address || s.customer?.address || "Alamat kosong"}</div>
            <div className="mt-1 text-xs">{s.items.map(lineText).join(" · ")}</div>
            {canMove && shipState(s) !== "done" && <MoveDate key={s.delivery_date} s={s} i={i} onMove={onMove} />}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CalendarTab({ items, ym, setYm, day, setDay, canMove, act }) {
  const onMove = async (s, d) => {
    if (!window.confirm(`Pindahkan jadwal kirim ${s.customer?.name || s.invoice_no} dari ${fdate(s.delivery_date)} ke ${fdate(d)}?`)) return;
    await act.info(s, { delivery_date: d }, `Jadwal ${s.invoice_no} dipindah ke ${fdate(d)}`);
    setDay(d);
    if (d.slice(0, 7) !== ym) setYm(d.slice(0, 7));
  };
  const [over, setOver] = useState(null);
  const { start: touchStart, ghostEl } = useTouchDrag({ setOver, onDrop: (s, d) => s.delivery_date !== d && onMove(s, d) });
  const byDate = useMemo(() => items.reduce((a, s) => ({ ...a, [s.delivery_date]: [...(a[s.delivery_date] || []), s] }), {}), [items]);
  const [y, m] = ym.split("-").map(Number);
  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="panel p-3">
        <div className="mb-2 flex items-center justify-between">
          <Button size="icon" variant="ghost" data-testid="delivery-cal-prev" onClick={() => setYm(shiftMonth(ym, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <div className="font-heading text-xl uppercase" data-testid="delivery-cal-month">{new Date(y, m - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" })}</div>
          <Button size="icon" variant="ghost" data-testid="delivery-cal-next" onClick={() => setYm(shiftMonth(ym, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
        <MonthGrid ym={ym} byDate={byDate} day={day} setDay={setDay} over={over} setOver={setOver}
          onDropSale={canMove ? (id, d) => { const s = items.find((x) => x.id === id); if (s && s.delivery_date !== d) onMove(s, d); } : null} />
      </div>
      <DayList day={day} list={byDate[day] || []} canMove={canMove} onMove={onMove} touchStart={touchStart} />
      {ghostEl}
    </div>
  );
}
