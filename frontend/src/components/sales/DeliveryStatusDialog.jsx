import { useState } from "react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/api";
import { isNetErr, localSaleUpdate } from "@/lib/offline";
import { useData } from "@/context/DataContext";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/common";

const OPTS = [
  ["Terkirim", "Selesai / Terkirim", "border-emerald-500 bg-emerald-500/15 text-emerald-300"],
  ["Gagal / Ditunda", "Gagal / Ditunda", "border-red-500 bg-red-500/15 text-red-300"],
];

export function DeliveryStatusDialog({ sale, onClose, onDone }) {
  const { countQueue } = useData();
  const [f, setF] = useState({ status: "Terkirim", receiver: "", note: "" });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (f.status === "Terkirim" && !f.receiver.trim()) return toast.error("Isi nama penerima barang");
    setBusy(true);
    const body = { ...f, at: new Date().toISOString() };
    const url = `/sales/${sale.id}/delivery-status`;
    try {
      if (!navigator.onLine) throw new Error("offline");
      await api.patch(url, body);
      toast.success(`${sale.invoice_no}: ${f.status}`);
    } catch (e) {
      if (!isNetErr(e)) { toast.error(errMsg(e)); setBusy(false); return null; }
      await localSaleUpdate(sale, { kind: "delivery_status", method: "patch", url, body: { ...body, offline: true } }, { delivery_status: { ...body, by: "offline" } });
      countQueue();
      toast.warning("Offline: status pengiriman disimpan lokal (Pending Sync)");
    }
    setBusy(false);
    onDone?.();
    onClose();
    return null;
  };
  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" data-testid="delivery-status-dialog">
        <DialogHeader><DialogTitle className="font-heading text-2xl uppercase">Update Status Pengiriman · {sale?.invoice_no}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {OPTS.map(([v, l, on]) => (
            <button key={v} type="button" data-testid={`delivery-status-opt-${v === "Terkirim" ? "done" : "failed"}`} onClick={() => setF({ ...f, status: v })}
              className={`rounded-md border px-3 py-3 text-sm font-semibold transition-colors ${f.status === v ? on : "border-border hover:bg-secondary"}`}>{l}</button>
          ))}
        </div>
        <Field label={f.status === "Terkirim" ? "Nama Penerima" : "Nama Penerima (opsional)"}>
          <Input data-testid="delivery-receiver-input" value={f.receiver} onChange={(e) => setF({ ...f, receiver: e.target.value })} placeholder="Nama yang menerima barang" />
        </Field>
        <Field label="Catatan Pengiriman">
          <Textarea data-testid="delivery-note-input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={f.status === "Terkirim" ? "Contoh: diterima di gudang proyek" : "Contoh: alamat tutup, kirim ulang besok"} />
        </Field>
        <Button data-testid="delivery-status-submit" disabled={busy} onClick={submit} className="h-11">{busy ? "Menyimpan..." : "Simpan Status"}</Button>
      </DialogContent>
    </Dialog>
  );
}
