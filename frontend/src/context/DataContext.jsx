import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { kvGet, kvSet, syncQueue, pendingCount, custQueueAll, cacheSales, cacheMerge } from "@/lib/offline";
import { useAuth } from "./AuthContext";

const DataCtx = createContext(null);
const EMPTY = { settings: {}, warehouses: [], categories: [], suppliers: [], products: [], customers: [] };

export function DataProvider({ children }) {
  const { user } = useAuth();
  const [data, setData] = useState(EMPTY);
  const [online, setOnline] = useState(navigator.onLine);
  const [queueCount, setQueueCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const countQueue = useCallback(() => pendingCount().then(setQueueCount).catch(() => null), []);

  const refresh = useCallback(async () => {
    try {
      const { data: d } = await api.get("/bootstrap");
      const pend = await custQueueAll().catch(() => []);
      const merged = { ...d, customers: [...pend.filter((c) => !d.customers.some((x) => x.name === c.name && x.phone === c.phone)), ...d.customers] };
      setData(merged);
      await kvSet("bootstrap", merged);
      api.get("/sales", { params: { include_void: true } }).then((r) => cacheSales(r.data.items)).catch(() => null);
      api.get("/purchases").then((r) => cacheMerge("po_cache", r.data.items)).catch(() => null);
    } catch (e) {
      const c = await kvGet("bootstrap").catch(() => null);
      if (c) setData(c);
    }
  }, []);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    const r = await syncQueue().catch(() => ({ synced: 0 }));
    setSyncing(false);
    const n = (r.synced || 0) + (r.customers || 0) + (r.ops || 0);
    if (n) toast.success(`Sync selesai: ${r.synced || 0} transaksi, ${r.customers || 0} pelanggan, ${r.ops || 0} perubahan PO/pengiriman di-upload ke server`);
    await countQueue();
    if (n) refresh();
  }, [countQueue, refresh]);

  useEffect(() => {
    if (!user) return;
    kvGet("bootstrap").then((c) => c && setData(c)).catch(() => null);
    refresh();
    countQueue();
  }, [user, refresh, countQueue]);

  useEffect(() => {
    const on = () => { setOnline(true); toast.success("Koneksi kembali online"); syncNow(); };
    const off = () => { setOnline(false); toast.warning("Offline — data tersimpan lokal, transaksi akan auto-sync saat online"); };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [syncNow]);

  useEffect(() => { if (user && online && queueCount > 0) syncNow(); }, [user]); // eslint-disable-line

  return (
    <DataCtx.Provider value={{ ...data, setData, refresh, online, queueCount, countQueue, syncNow, syncing }}>
      {children}
    </DataCtx.Provider>
  );
}

export const useData = () => useContext(DataCtx);
