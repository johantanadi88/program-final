import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/common";
import { TBA, todayStr } from "@/lib/format";

export function ContactDialog({ sale, onClose, onSave }) {
  const [f, setF] = useState({ phone: "", delivery_address: "" });
  useEffect(() => { if (sale) setF({ phone: sale.customer?.phone || "", delivery_address: sale.delivery_address || sale.customer?.address || "" }); }, [sale]);
  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" data-testid="delivery-contact-dialog">
        <DialogHeader><DialogTitle className="font-heading text-2xl uppercase">Lengkapi Data Kirim · {sale?.customer?.name}</DialogTitle></DialogHeader>
        <Field label="No. HP / WA"><Input data-testid="delivery-contact-phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Alamat Pengiriman"><Textarea data-testid="delivery-contact-address" value={f.delivery_address} onChange={(e) => setF({ ...f, delivery_address: e.target.value })} /></Field>
        <Button data-testid="delivery-contact-save" className="h-11" onClick={() => onSave(sale, f)}>Simpan</Button>
      </DialogContent>
    </Dialog>
  );
}

export function PostponeDialog({ sale, onClose, onSave }) {
  const [f, setF] = useState({ tba: false, date: todayStr(1), note: "" });
  useEffect(() => { if (sale) setF({ tba: false, date: todayStr(1), note: "" }); }, [sale]);
  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" data-testid="delivery-postpone-dialog">
        <DialogHeader><DialogTitle className="font-heading text-2xl uppercase">Tunda Kirim · {sale?.invoice_no}</DialogTitle></DialogHeader>
        <div className="flex gap-2">
          <button type="button" data-testid="postpone-mode-date" onClick={() => setF({ ...f, tba: false })} className={`pill h-9 px-3 text-xs ${!f.tba ? "pill-on" : "bg-background"}`}>Jadwal Ulang</button>
          <button type="button" data-testid="postpone-mode-tba" onClick={() => setF({ ...f, tba: true })} className={`pill h-9 px-3 text-xs ${f.tba ? "pill-on" : "bg-background"}`}>TBA (Diinfokan Kembali)</button>
        </div>
        {!f.tba && <Field label="Tanggal Kirim Baru"><Input type="date" data-testid="postpone-date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>}
        <Field label="Alasan Tunda"><Textarea data-testid="postpone-note" value={f.note} placeholder="Contoh: konsumen tidak di lokasi, hujan, armada penuh" onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <Button data-testid="postpone-save" className="h-11" onClick={() => onSave(sale, { delivery_date: f.tba ? TBA : f.date, note: f.note, postpone: true })}>Simpan Penundaan</Button>
      </DialogContent>
    </Dialog>
  );
}
