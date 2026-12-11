# Status Implementasi — CANBus Processor Web

| Versi aplikasi | 0.2.0 |
|---|---|
| Tanggal | 2026-12-11 |
| Acuan | `PRD.md` v0.3, `TDD.md` v0.1 |

Status: **Selesai** = sesuai requirement; **Sebagian** = jalan dengan catatan; **R2** = sengaja ditunda ke rilis berikutnya.

## 1. Requirement fungsional

| ID | Ringkas | Status | Catatan |
|---|---|---|---|
| FR-01, FR-02 | Landing, pilih file/folder, drop di seluruh halaman | Selesai | Overlay drag (F02) |
| FR-03 | Baca ZIP tanpa ekstrak | Selesai | Pembaca ZIP/ZIP64 sendiri (`src/engine/zip.ts`) dengan `Blob.slice` + `DecompressionStream` |
| FR-04 – FR-12 | Klasifikasi, scan, ringkasan DBC/log, sample check, batas | Selesai | |
| FR-13 | Vehicle cocok via DBC, DBC tersimpan | Selesai | Chip "Or use a saved DBC" di landing dan slot DBC kosong |
| FR-14 | Tambah, ganti, hapus folder, kosongkan | Selesai | |
| FR-15 – FR-22 | Template, kategori, pencarian, baris signal, drawer detail, simpan template | Selesai | Filter Unit & Rate serta virtualisasi daftar terpasang |
| FR-23 – FR-27 | Nama, vehicle, detail level, perhitungan, split, advanced | Selesai | |
| FR-28 – FR-30 | Review, feasibility, saran "Apply", run | Selesai | |
| FR-31, FR-32, FR-34 – FR-37 | Progres, batal, notifikasi, stopped, no data, completed with notes | Selesai | |
| FR-33 | Peringatan saat keluar | Selesai | Tutup/reload tab (`beforeunload`) dan pindah rute dalam aplikasi (`useBlocker`) |
| FR-38, FR-39, FR-41 – FR-44, FR-46, FR-47 | Header, chip hari, Overview, Efficiency, Energy, Signals, Data quality | Selesai | |
| FR-40 | KPI dengan "Compare with" | Selesai | Dropdown "Compare with" di Overview menampilkan selisih % terhadap analisis pembanding dan tautan ke halaman Compare |
| FR-45 | Unduh dari grafik | Selesai | Menu PNG (report style), SVG, Copy image, dan CSV di setiap kartu grafik |
| FR-48 – FR-52 | Dialog Export, folder/ZIP, struktur file, fallback, riwayat | Selesai | "Download again" membuka dialog Export lagi (file tidak di-cache) |
| FR-53, FR-54, FR-55, FR-56, FR-57 | Daftar analisis, hapus, compare, run again, vehicles | Selesai | Compare 2 analisis tersedia dari daftar (`/compare`) maupun Overview |
| FR-58 | Editor vehicle | Selesai | Nama, tipe, catatan, kapasitas, DBC & template bawaan, tabel override peran efisiensi, arah arus, status rincian energi |
| FR-62, FR-63 | Storage dan About | Selesai | |
| FR-65, FR-66, FR-67 | Help, browser tidak didukung, 404 | Selesai | |
| FR-70 | Offline | Selesai | Service worker (vite-plugin-pwa), diuji di E2E |
| FR-59, FR-60, FR-61, FR-64, FR-68, FR-69, FR-71 | Halaman template, Home, Settings umum, command palette, mobile, dark, sample report | R2 | Settings saat ini hanya anggaran memori |

## 2. Requirement non-fungsional (hasil ukur)

| ID | Hasil | Cara ukur |
|---|---|---|
| NFR-01, NFR-13 | Tidak ada request ke origin lain selama alur lengkap | `scripts/e2e-flow.mjs` (daftar `foreign` kosong) |
| NFR-02 | Aplikasi terbuka offline setelah kunjungan pertama | Langkah "offline" di E2E |
| NFR-03 | Engine ±20 ms per file realistis (14 ribu baris) → 6.710 file ≈ 2,2 menit di satu thread; ≈ 3,7 menit dengan raw frames | `npm run bench` (Node 24, laptop pengembang). Perlu diukur ulang di browser dengan data asli |
| NFR-06 | JS awal 113 KB gzip; worker engine 43 KB dan ekspor 48 KB dimuat terpisah | `vite build` |
| NFR-09 | Algoritma di-port langsung dari desktop; belum dibandingkan dengan output desktop pada data asli | Perlu uji golden (TC-113) |
| NFR-12 | File `.xlsx` terbaca `openpyxl`; sheet dan header sesuai `OUTPUT_SPEC.md` | Pengecekan ZIP ekspor E2E. Uji Excel 365 manual belum |

## 3. Perubahan dari TDD

| Keputusan | TDD (usulan) | Implementasi | Alasan |
|---|---|---|---|
| D-08 Engine | TypeScript di worker | Diterima | Kinerja cukup (lihat NFR-03) |
| Pool parse worker | `min(cores − 1, 4)` worker | Belum; satu coordinator worker | Satu thread sudah memenuhi target; pool ditambah bila data asli lebih lambat |
| D-09 Baca ZIP | `@zip.js/zip.js` | Pembaca sendiri + `DecompressionStream` | Tanpa dependensi, ±100 baris |
| D-10, D-11 Tulis ZIP/XLSX | fflate + penulis XLSX streaming | Diterima | `src/export/xlsx.ts` |
| D-12 Storage | IndexedDB + OPFS | IndexedDB saja (store `blobs` untuk grid dan raw frames) | Lebih sederhana, jalan di semua browser; OPFS bisa ditambah bila kuota jadi masalah |
| D-15 Virtualisasi | TanStack Virtual | Virtualisasi fixed-height tanpa dependensi (`Signals.tsx`) | Baris daftar signal divirtualisasi; tabel per file pakai "Show more" |
| D-16 Uji | Vitest + Playwright test runner | Vitest + skrip `playwright-core` dengan Chrome lokal | Tanpa unduh browser Playwright |
| D-19 Event-driven | Diterima | Diterima | Command bus → worker → event bus → store reducer, tanpa polling |
| D-20 Satu engine per browser | Web Locks | Selesai (`src/app/engineLock.ts`) | Web Locks + BroadcastChannel; tab lain menampilkan "Processing in another tab" |

## 4. Pengujian otomatis

| Perintah | Isi |
|---|---|
| `npm test` | 37 unit test: DBC (encoding, ID 29-bit, multiplexer, error baris), decode, ASC, intake, ZIP/ZIP64, agregasi, jendela efisiensi, tabel harian, estimasi |
| `npm run e2e` | Alur penuh di Chrome lokal: files → signals → settings → review → run → semua tab → export ZIP → library → offline |
| `npm run bench` | Throughput engine pada file sintetis berukuran realistis |

## 5. Yang perlu dilakukan berikutnya

1. Uji kesetaraan dengan output desktop pada data asli (TC-113), uji kinerja di browser dengan 1 hari dan 7 hari data (TC-110), dan buka manual `.xlsx` di Excel 365 (NFR-12).
2. Fitur R2 (`halaman template`, `Home`, `Settings umum`, `command palette`, `mobile`, `dark mode`, `sample report`).
