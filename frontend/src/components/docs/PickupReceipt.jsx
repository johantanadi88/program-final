import { num, fdate, fdt, bendLabel, qtyUnit } from "@/lib/format";

export function PickupReceipt({ sale, settings = {}, variant = "thermal80" }) {
  const s = settings || {};
  const done = sale.pickup_status === "Sudah Dijemput";
  return (
    <div className={`doc doc-${variant}`} data-testid="pickup-receipt-doc">
      <div className="text-center">
        <div className="doc-title">{s.name || "HORAS BAJA"}</div>
        <div>{s.address}</div>
        <div>Telp: {s.phone}{s.wa1 ? ` | WA: ${s.wa1}` : ""}</div>
      </div>
      <div className="doc-hr" />
      <div className="text-center font-bold">TANDA TERIMA PENGAMBILAN BARANG</div>
      <div className="text-center">(Jemput Sendiri di Toko)</div>
      <div className="doc-hr" />
      <div className="flex justify-between gap-2"><span>No. Nota</span><b>{sale.invoice_no}</b></div>
      <div className="flex justify-between gap-2"><span>Tgl Transaksi</span><span>{fdate(sale.date)}</span></div>
      <div className="flex justify-between gap-2"><span>Diambil</span><span>{done ? fdt(sale.picked_up_at) : "...... / ...... / ......  Jam ......"}</span></div>
      <div className="flex justify-between gap-2"><span>Konsumen</span><span className="text-right">{sale.customer?.name}{sale.customer?.phone ? ` · ${sale.customer.phone}` : ""}</span></div>
      <div className="doc-hr" />
      <table className="doc-table w-full">
        <thead><tr><th className="text-left">No</th><th className="text-left">Barang</th><th className="r">Qty</th></tr></thead>
        <tbody>
          {sale.items.map((it, i) => (
            <tr key={it.line_id || i}>
              <td>{i + 1}</td>
              <td>{it.name}{it.is_length ? <div className="doc-sub">{num(it.length)} m · {bendLabel(it.bend)}</div> : null}</td>
              <td className="r whitespace-nowrap">{num(it.qty)} {qtyUnit(it)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="doc-hr" />
      <div>Barang di atas telah diterima dalam keadaan baik dan jumlah sesuai.</div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-center">
        <div><div className="font-bold">Pengambil / Konsumen</div><div className="mt-10">( ........................ )</div><div className="text-[10px]">Nama jelas</div></div>
        <div><div className="font-bold">Petugas Gudang</div><div className="mt-10">( {done && sale.picked_up_by ? sale.picked_up_by : "........................"} )</div></div>
      </div>
    </div>
  );
}
