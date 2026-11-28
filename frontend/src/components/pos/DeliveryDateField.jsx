import { Input } from "@/components/ui/input";
import { Field } from "@/components/common";
import { todayStr, TBA } from "@/lib/format";

const MODES = [["pickup", "Jemput Hari Ini"], ["tba", "TBA (Diinfokan Kembali)"], ["date", "Pilih Tanggal Kirim"]];

export function DeliveryDateField({ value, onChange, mode, allowPickup, label = "Rencana Tanggal Pengantaran", testid = "pos-delivery-date", className = "" }) {
  const cur = mode === "pickup" ? "pickup" : value === TBA ? "tba" : "date";
  const pick = (m) => {
    const date = m === "pickup" ? todayStr() : m === "tba" ? TBA : value && value !== TBA && mode !== "pickup" ? value : todayStr(1);
    onChange(date, m === "pickup" ? "pickup" : "delivery");
  };
  return (
    <Field label={label} className={className}>
      <div className="flex flex-wrap gap-1.5" data-testid={`${testid}-modes`}>
        {MODES.filter(([m]) => m !== "pickup" || allowPickup).map(([m, l]) => (
          <button key={m} type="button" data-testid={`${testid}-mode-${m}`} onClick={() => pick(m)}
            className={`pill h-9 px-3 text-xs ${cur === m ? "pill-on" : "bg-background"}`}>{l}</button>
        ))}
      </div>
      <div className="mt-2">
        {cur === "pickup" && <div className="rounded-md border border-orange-500/50 bg-orange-500/10 px-3 py-2 text-xs text-orange-300" data-testid={`${testid}-pickup-note`}>Pengambilan: Jemput Sendiri di Toko · stok langsung dialokasikan, status gudang "Menunggu Dijemput"</div>}
        {cur === "tba" && <span className="font-mono text-xs text-muted-foreground" data-testid={`${testid}-tba-note`}>Tanggal kirim menyusul</span>}
        {cur === "date" && <Input type="date" className="w-44" data-testid={testid} value={value || ""} onChange={(e) => onChange(e.target.value)} />}
      </div>
    </Field>
  );
}
