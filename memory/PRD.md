# HORAS BAJA – All-in-One POS & Management (PRD)

## Original Problem Statement
All-in-One Management & POS System untuk Toko Bahan Bangunan Spesialis Seng, Roofing & Material Konstruksi "HORAS BAJA" (Jln Ade Irma Suryani No 68, Pematang Siantar; Gudang Mojopahit & Wahidin). Web responsive + PWA offline-first, role Admin/Pemilik & Kasir, 6 modul: Master Data, POS (ready + indent builder, kalkulator meter, upah lengkung, ongkir, catatan, pembayaran, nota 80mm, surat jalan parsial), Riwayat Penjualan (dot status, filter, edit admin + tambah item, void), Pembelian (auto PO indent PREFIX+YY+0001, PO manual, status penerimaan kasir tanpa harga, edit HPP admin, utang dagang), Keuangan (laba rugi, produk menguntungkan, stok, rekap PO, piutang), dummy data.

## User Choices
- Stack: React + FastAPI + MongoDB + backup Export/Import JSON/CSV (bukan Node/PostgreSQL)
- Auth: login username + password (JWT); akun demo admin/admin123, kasir/kasir123
- WA: link wa.me dengan teks nota otomatis
- Semua 6 modul dibangun sekaligus (versi inti); tema industrial gelap dengan aksen oranye
- User: JANGAN jalankan test otomatis setelah setiap perubahan

## Architecture
- Backend: core.py (db, auth, penomoran), services.py (kalkulasi, status, auto-PO), routes_master/sales/purchases/reports.py, seed.py
- Frontend: context Auth/Data (bootstrap cache IndexedDB), lib offline.js (queue + auto-sync), public/sw.js (service worker), PrintProvider (preview + window.print), halaman: Dashboard, POS, Sales, Purchases, Stock, Products, Customers, Suppliers, Reports, Settings

## Implemented (2026-09-30)
- Semua 6 modul, RBAC (field HPP/uang dihapus di API untuk kasir), PWA + antrian offline + sinkronisasi otomatis, nota thermal/standard, surat jalan multi-rit, backup
- Tes E2E pertama: backend 29/29 lulus, smoke test frontend lulus
- Perbaikan: tab kategori POS bisa di-scroll horizontal (shrink-0, scrollbar tipis, snap)
- Cetak nota: dialog pilihan printer sebelum mencetak — Thermal 58mm / 80mm (tanpa margin) atau Printer Biasa SmartTank A4 / F4 (faktur lengkap). Setelah dipilih, pratinjau terbuka dan dialog print browser otomatis muncul; tombol "Ganti Printer" ada di pratinjau
- Data uji TEST_ dari testing agent dihapus (stok dikembalikan)
- Cetak PO Pembelian (A4/A5): tombol cetak di tiap baris PO & detail; layout resmi (header toko, No PO, tanggal, supplier, gudang), tabel No/Deskripsi/Qty Fisik/Total Meter/HPP/Subtotal (HPP & Rp disembunyikan untuk kasir), footer total qty per satuan, total meter, total Rp, catatan, 3 kolom tanda tangan
- Indent Builder: cascading dropdown Pabrik → Jenis Material → Merk/Tipe (hanya produk berpanjang milik supplier terpilih); ganti pabrik mereset jenis/merk/tebal/warna; fallback pesan "Tidak ada material kustom untuk pabrik ini" + input merk manual
- POS: urutkan tabel produk dengan klik header (Nama, Stok, Harga; naik/turun)
- Toggle Lengkung dinamis: field produk baru `is_lengkung` (bool, default false) & `upah_lengkung` (number, default 0), produk lama dimigrasi dari bend_fee; toggle hanya muncul untuk kategori Seng/Spandek/Deck/Atap/Alderon; Lurus = upah Rp 0 & field disembunyikan; berlaku di form produk, POS ready, indent builder, keranjang
- POS Ready Stock: daftar produk diubah dari card grid menjadi tabel ringkas (Nama+badge kategori, Stok G1|G2, Harga Satuan, tombol Pilih), container scroll max 58vh dengan sticky header; di mobile stok pindah di bawah nama
- Nota A4/F4: daftar item kini tabel bergaris (No, Nama Barang, Qty, Satuan, Harga Satuan, Disc, Total) + baris rincian upah lengkung; format thermal tidak berubah

## Backlog
- P1: Hapus password_hash dari backup JSON; cetak ulang nota offline setelah sync memakai nomor resmi
- P1: Laporan stok per gudang ke PDF/Excel; riwayat harga beli per supplier
- P2: Scan barcode di POS; ringkasan harian otomatis ke WA pemilik; mode terang

## 2026-10-14
- Repo di-clone ulang dari GitHub ke /app, backend .env dibuat ulang (JWT_SECRET, ADMIN/KASIR creds), app berjalan normal
- Supplier: field Kontak Sales 2 (sales_contact2) & Note/Keterangan (note, textarea); tampil di tabel Master Supplier & Cetak PO A4/A5 (kasir juga menerima field kontak & note)
- PO: daftar PO jadi tabel ringkas (No PO|Tgl, Supplier, Gudang, Ringkasan Item, Badge Status, Total admin-only, Aksi Detail/Cetak/Edit/Void), detail di modal dengan kolom No/Kategori-Merk/Spesifikasi/Qty (tanpa meter)/Total Meter/HPP/Subtotal; kelas .dtable-compact (py-2 px-3), sticky header
- Sorting global: components/SortTh.jsx (useSort hook + SortTh, ikon ArrowUp/Down/UpDown) dipakai di PO, PO detail, Riwayat Penjualan, detail nota, Produk, Stok+Mutasi, semua laporan Keuangan, dan semua EntityManager (Pelanggan, Supplier, Kategori, Beban, User). Nilai kosong selalu di bawah
- Fix Indent Builder: kategori kini semua produk milik supplier + kategori standar (Seng/Kanal C/Reng/Alderon/Plafon PVC/Talang); kategori non-berpanjang (Kanal C, Reng, Talang) → label Qty sesuai satuan (Batang), panjang kustom & toggle lengkung disembunyikan, panjang standar 6 m; mengalir ke Auto PO dengan unit Batang
- POS layout swap: kiri 42% (konsumen, keranjang, catatan, ongkir, metode bayar — scroll mandiri; footer Total + Simpan selalu terlihat), kanan 58% (Ready Stock & Indent Builder). <lg menumpuk, footer sticky bawah
- Keranjang POS: baris inline grid (Produk | Qty×Panjang | Harga | Subtotal kanan | X), items-center, py-1.5, header kolom, toggle lengkung inline ringkas di bawah baris
- POS resizable splitter (components/pos/useSplit.jsx): drag/keyboard panah/dblclick reset 50:50, batas 30–70%, disimpan di localStorage key hb_pos_split_left_pct, default 50:50, aktif >=lg
- Mode Layar Penuh Kasir (AppShell usePosFocus): tombol di header hanya di /pos; sembunyikan sidebar & bottom nav, header ringkas, padding rapat, requestFullscreen browser; disimpan localStorage hb_pos_fullscreen; keluar via tombol/Esc
- Menu baru Pengiriman / Delivery (/delivery, admin & kasir): tab Hari Ini/Besok/Rentang (filter delivery_date), cari, filter status kirim (Belum Dikirim/Parsial/Selesai dihitung dari delivered_qty), tabel ringkas sortable, aksi Atur Pengiriman/SJ (DeliveryDialog: checklist, Kirim Semua/Kosongkan, Cetak Surat Jalan tanpa harga) & Update Status (PATCH /sales/{id}/status)
- Theme Switcher (components/ThemeSwitcher.jsx) di header: light / dark (hitam pekat) / slate warm focus; html[data-theme], localStorage hb_theme, script anti-flash di public/index.html; override warna aksen hardcoded per tema; sidebar pakai --sidebar; chart grid/tooltip pakai CSS var
- Ukuran huruf Normal/Besar/Ekstra Besar (html[data-font] md/lg/xl → root 100/112.5/125%, override text-[Npx]); di menu Tema & Huruf; localStorage hb_font; cetak tetap 100%
- Keranjang: saat item baru ditambah (Ready/Indent) → smooth scrollIntoView ke baris baru di panel kiri, highlight 1.4 dtk, fokus+select input Qty (hanya perangkat mouse)
- Export PDF (jspdf+html2canvas, lib/pdf.js, components/PdfProvider.jsx, docs/PdfMenu.jsx): Nota A4/A5, Struk 80mm, Surat Jalan (rit terakhir atau DRAFT sisa item); preview iframe, Unduh (nama Nota_INV_Pelanggan.pdf), Cetak, Tab Baru; tombol di dialog sukses POS, baris Riwayat Penjualan, detail nota. Nota: kolom Qty (tanpa meter) + Panjang (m), ringkasan Diskon/Metode/Jumlah Bayar/Sisa, TTD Konsumen & Kasir; varian cetak a5 ditambah
- Void: alasan wajib; retur stok ready + log db.stock_history (GET /api/stock/history, tampil di halaman Stok); PO indent terkait (Draft/Dalam Proses → voided+CANCELED, Belum Lengkap → CANCELED, sisa antrean dihapus), receive diblokir untuk PO CANCELED; sale menyimpan void_total/void_indent/canceled_pos. GET /sales?only_void=true & date_field=void. UI: tab Void/Dibatalkan di Riwayat Penjualan + tab Void di Keuangan (VoidTable), banner alasan void & tag [VOID INDENT - PO PABRIK BATAL] di detail, badge Canceled di PO
- Rencana kirim TBA: checkbox "TBA (Diinfokan Kembali)" (default aktif di POS, juga di Edit Nota) menyimpan delivery_date="TBA"; fdate menampilkan "TBA (Diinfokan Kembali)"; nota/struk/WA "Rencana Kirim: ..."; tab TBA di menu Pengiriman
- Rekening Bank: settings.bank_accounts [{id,bank,number,holder}] dikelola di tab Pengaturan "Data Rekening Bank Toko" (tambah/edit/hapus, semua aktif); POS metode Transfer → pilih bank (wajib jika ada rekening), backend snapshot ke sale.transfer_bank & payments[].bank (juga pelunasan Transfer); nota/struk/PDF/WA "Transfer via Bank: no a/n"; Riwayat Penjualan tampil bank + filter bank_id; detail nota
- PO tabel: kolom Ringkasan Item dibatasi (max 260px, clamp 2 baris + link Lihat Detail), kolom filler di kanan agar Status/Aksi tidak mepet kanan; kolom baru "Penerimaan Barang" (Barang Lengkap/Diterima Parsial/Belum Diterima dari received_qty + "Diterima: tgl"). Backend receive menyimpan po.received_date (input tanggal di panel terima, default hari ini) & received_by; PO lama fallback dari status_log
- PO Terlambat: field eta_date "Rencana Kirim Pabrik (ETA)" di form PO (create/edit); ETA efektif = eta_date || delivery_date (indent, bukan TBA); terlambat jika ETA < hari ini & belum diterima lengkap & bukan batal/reject → baris merah + badge TERLAMBAT N HR + "ETA: tgl"; banner jumlah & toggle Hanya PO Terlambat
- Offline lengkap (lib/offline.js IndexedDB): cache bootstrap (produk/stok/pelanggan) + sales_cache (Riwayat Penjualan, di-refresh tiap bootstrap & tiap load Sales); offline: Sales baca lokal + baris Pending Sync dari queue, Pelanggan baru via EntityManager → cust_queue, pelanggan baru dari POS ditambah lokal; auto-sync on online (pelanggan dulu lalu transaksi, id local- dibuang); header badge Online hijau / Offline - Data Tersimpan Lokal kuning + N Pending Sync
- Offline PO & Delivery: op_queue generik (queueOp/syncOps, remap id local- & line_id by index setelah PO dibuat), po_cache; Purchases offline baca lokal + Draf PO offline (DRAFT-OFFLINE-xxxx) + Terima Barang offline (update stok lokal bootstrap utk PO manual); Delivery offline baca sales_cache + Lihat/Cetak SJ terakhir + Update Status Pengiriman (Terkirim/Gagal-Ditunda, penerima, catatan) via PATCH /api/sales/{id}/delivery-status (simpan delivery_status & delivery_log); semua ditandai Pending Sync & auto-sync saat online
- Jemput Sendiri: DeliveryDateField 3 pill (Jemput Hari Ini / TBA / Pilih Tanggal); POS kirim delivery_mode=pickup → backend set delivery_date=hari ini, pickup_status "Menunggu Dijemput" (stok ready tetap langsung terpotong); nota/struk/PDF/WA "Pengambilan: Jemput Sendiri di Toko"; Pengiriman tab "Menunggu Dijemput" (GET /sales?pickup_status=) + badge oranye + tombol Konfirmasi Sudah Dijemput → POST /api/sales/{id}/pickup-confirm (pickup_status Sudah Dijemput, picked_up_at/by, delivered_qty=qty, status close); offline didukung via op_queue
- Pengingat jemput lama: nota pickup Menunggu Dijemput > 3 hari sejak tanggal transaksi → baris merah + badge BELUM DIAMBIL N HARI + banner jumlah di halaman Pengiriman
- Tanda Terima Jemput (docs/PickupReceipt.jsx, useDocs.printPickup, 80mm/A5 tanpa harga): tombol "Tanda Terima" di baris nota jemput (Pengiriman) + tawaran cetak otomatis setelah Konfirmasi Sudah Dijemput; TTD Pengambil/Konsumen & Petugas Gudang
- Pengiriman dirombak 3 tab (pages/Delivery.jsx + components/delivery/*): (1) Pengantaran Hari Ini: catatan rute/urutan inline, warning merah HP/alamat kosong + dialog lengkapi, Konfirmasi Terkirim (DeliveryStatusDialog), Tunda Kirim (jadwal ulang/TBA + alasan), menu Lainnya (SJ parsial, lihat SJ, status pesanan); (2) List Barang Ready (status ready,partial belum selesai & bukan hari ini, Tgl Barang Ready dari item.ready_at indent/tgl transaksi) + tombol Masukkan ke Pengantaran Hari Ini; (3) Kalender bulanan dgn badge jumlah & indent, klik tanggal → daftar konsumen + badge Barang Ready/Belum Ready. Chip Jemput Sendiri (Menunggu) dipertahankan. Backend: PATCH /api/sales/{id}/delivery-info (delivery_date, route_note, delivery_address, phone→sale+customer, postpone→delivery_status Gagal/Ditunda), list_sales status multi (koma), receive PO set item.ready_at. Semua aksi punya fallback offline (op_queue)
- Kalender Pengiriman: admin bisa pindah jadwal per konsumen (input tanggal + Pindahkan, konfirmasi) via delivery-info; kalender pindah ke tanggal/bulan tujuan; offline didukung
- Kalender: drag & drop (HTML5) kartu konsumen ke kotak tanggal (admin, >= hari ini, highlight hijau) → konfirmasi → pindah jadwal
- Kalender: seret dengan jari di tablet (useTouchDrag: tekan-tahan 280ms, ghost label, drop ke [data-cal-date])
- Indent POS: warna default kosong, placeholder "Ketik warna sesuai request konsumen" (template tidak mengisi warna)
- PO: Upah Lengkung Standart dari Pabrik (bend_fee per lembar) untuk item lengkung → bend_subtotal masuk subtotal & total PO (backend calc_po_item: material_subtotal + bend_subtotal); pilihan barang PO hanya produk milik supplier terpilih, ganti supplier menghapus item pabrik lain
