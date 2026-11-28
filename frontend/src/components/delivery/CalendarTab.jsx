import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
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

function MonthGrid({ ym, byDate, day, setDay }) {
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
          <button key={d} type="button" data-testid={`delivery-cal-day-${d}`} onClick={() => setDay(d)}
            className={`relative flex h-16 flex-col items-start rounded-md border p-1.5 text-left transition-colors ${day === d ? "border-primary bg-primary/15" : "border-border hover:bg-secondary"} ${d < today ? "opacity-50" : ""}`}>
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

function DayList({ day, list }) {
  return (
    <div className="panel p-3" data-testid="delivery-cal-daylist">
      <div className="mb-2 font-heading text-lg uppercase">Jadwal {fdate(day)} · {list.length} konsumen</div>
      {!list.length && <Empty text="Tidak ada jadwal pengiriman di tanggal ini" />}
      <div className="grid gap-2">
        {list.map((s, i) => (
          <div key={s.id} className="rounded-md border border-border p-2" data-testid={`delivery-cal-item-${i}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div><b>{s.customer?.name || "-"}</b> <span className="font-mono text-xs text-muted-foreground">{s.customer?.phone || "No. HP kosong"} · {s.invoice_no}</span></div>
              <div className="flex gap-1"><ReadyBadge s={s} testid={`delivery-cal-ready-${i}`} /><ShipBadge state={shipState(s)} /></div>
            </div>
            <div className="text-xs text-muted-foreground">{s.delivery_address || s.customer?.address || "Alamat kosong"}</div>
            <div className="mt-1 text-xs">{s.items.map(lineText).join(" · ")}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function CalendarTab({ items, ym, setYm, day, setDay }) {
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
        <MonthGrid ym={ym} byDate={byDate} day={day} setDay={setDay} />
      </div>
      <DayList day={day} list={byDate[day] || []} />
    </div>
  );
}
