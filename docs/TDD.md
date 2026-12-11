# Technical Design Document — CANBus Processor Web

| ID dokumen | TDD-CBW |
|---|---|
| Versi | v0.1 |
| Tanggal | 2026-12-08 |
| Status | Rancangan awal pemilik proyek. Keputusan `D-nn` berstatus Usulan sampai dicoba; ubah sambil jalan. |
| Acuan | `PRD.md` (REQ-CBW v0.1), `OUTPUT_SPEC.md`, `TEST_CASES.md`, kode desktop `canbus_processor.py` (2026-12-07), `DEVELOPMENT_DOCUMENTATION.md` (v1.5) |

Keputusan yang sudah dicoba dan perubahannya dari dokumen ini tercatat di `IMPLEMENTATION_STATUS.md` bagian 3.

Setiap keputusan diberi ID `D-nn` dengan status **Usulan**. Setelah dicoba, ganti statusnya menjadi Diterima, Diubah, atau Ditolak dan catat alasannya di tabel keputusan (bagian 16).

---

## 1. Ringkasan

CANBus Processor Web adalah single-page application statis. Semua pemrosesan berjalan di browser:

- **UI thread** hanya merender tampilan dan tidak pernah memproses data.
- **Engine** berjalan di Web Worker: membaca file, decode signal, meringkas per bin waktu, menghitung efisiensi.
- **Storage lokal** (IndexedDB dan Origin Private File System) menyimpan analisis, vehicle profile, template, DBC, raw frames, dan cache ekspor.
- **Export worker** membuat Excel, CSV, PNG, dan ZIP secara streaming.
- **Service worker** menyimpan aset aplikasi untuk pemakaian offline.
- **Event bus** menghubungkan semua komponen lewat command dan event bertipe (bagian 2).

Tidak ada backend selain hosting file statis. Beban server hanya pengiriman aset; semua komputasi terjadi di perangkat pengguna (bagian 3 dan 13).

Kendala utama dari PRD:

| Kendala | Sumber | Dampak ke rancangan |
|---|---|---|
| Data tidak boleh keluar dari perangkat | CBW-BR-01, NFR-01 | Tanpa backend, tanpa pihak ketiga saat runtime, font dan ikon di-host sendiri |
| 7 hari / 6.710 file / 4,84 GB ≤ 5 menit | NFR-03 | Parser cepat, worker paralel, streaming per file |
| UI responsif selama proses | NFR-04 | Semua kerja berat di worker; transfer data dengan transferable buffer |
| Memori ≤ anggaran 1.000 MB | BR-06, NFR-05 | Memori bergantung pada (bin × signal), bukan jumlah frame, sama dengan desktop |
| Hasil setara desktop | NFR-09, FR-50 | Port algoritma desktop apa adanya; uji golden terhadap desktop |
| Offline | FR-70, NFR-02 | Service worker precache untuk app shell dan engine |
| Arsitektur event-driven | Pemilik proyek (D-19), NFR-16 | Command dan event bertipe, state diturunkan dari event, tanpa polling |
| Beban backend minimal, klien hemat | NFR-13, NFR-14, NFR-15 | Hosting statis, anggaran transfer, code splitting, worker berhenti saat idle, satu engine per browser |

## 2. Arsitektur event-driven

Keputusan pemilik proyek (D-19): semua komponen berkomunikasi lewat **command** dan **event** bertipe. Tidak ada modul yang memanggil modul lain lintas thread secara langsung, dan tidak ada polling status.

### 2.1 Komponen

```mermaid
flowchart LR
  subgraph Main["Main thread"]
    V[View: React] -->|command| CB[Command bus]
    EB[Event bus] --> ST[Store: reducer]
    ST --> V
    EB --> PR[Projector: IndexedDB]
    EB --> NT[Notifier: judul tab, notifikasi]
    EB --> LG[Event log]
  end
  subgraph W["Web Workers"]
    CO[Engine coordinator]
    PW[Parse workers]
    EX[Export worker]
  end
  CB -->|postMessage| CO
  CB -->|postMessage| EX
  CO -->|event| EB
  EX -->|event| EB
  CO <-->|task / result| PW
  CO --> OPFS[(OPFS)]
  EX --> OPFS
  EB <-->|BroadcastChannel| OT[Tab lain]
```

| Komponen | Tugas | Tidak boleh |
|---|---|---|
| View | Menampilkan state dari Store; mengirim command saat pengguna beraksi | Mengubah state analisis langsung; memanggil engine |
| Command bus | Meneruskan command ke handler yang tepat (coordinator, export worker, storage service) | Menyimpan state |
| Handler command | Memvalidasi command, menjalankan kerja, menerbitkan event | Mengakses DOM |
| Event bus | Menyiarkan event ke semua subscriber di main thread dan ke tab lain | Mengubah isi event |
| Store | Menurunkan state UI dari event lewat reducer murni | Melakukan I/O |
| Projector | Menulis status dan ringkasan analisis ke IndexedDB dari event | Mengirim command |
| Notifier | Memperbarui judul tab dan notifikasi browser dari event | — |
| Event log | Menyimpan event untuk "Show log" dan "Copy diagnostics" | — |

### 2.2 Command dan event

- **Command**: permintaan dalam bentuk perintah (`analysis.run`). Tepat satu handler. Boleh ditolak.
- **Event**: fakta yang sudah terjadi, bentuk lampau (`analysis.started`). Banyak subscriber. Tidak bisa ditolak.

Envelope yang sama untuk keduanya:

```ts
interface Env<T extends string, P> {
  type: T;      // contoh "analysis.started"
  id: string;   // unik
  ts: number;   // epoch ms
  corr?: string; // analysisId atau exportId
  seq?: number;  // urutan per corr, mulai 1
  v: 1;          // versi skema
  payload: P;
}
```

Katalog command:

| Command | Handler | Event hasil |
|---|---|---|
| `files.add` | Intake (coordinator) | `files.added`, `scan.progressed`, `dbc.parsed` atau `dbc.failed`, `scan.completed` |
| `files.remove`, `files.clear`, `dbc.replace` | Intake | `files.changed` |
| `estimate.request` | Coordinator (debounce 200 ms) | `estimate.updated` |
| `analysis.run` | Coordinator | `analysis.started` lalu event proses, atau `command.rejected` |
| `analysis.cancel` | Coordinator | `analysis.cancelled` |
| `analysis.delete` | Storage service | `analysis.deleted`, `storage.changed` |
| `export.run` | Export worker | `export.started`, `export.progressed`, lalu `export.completed` atau `export.failed` |
| `export.cancel` | Export worker | `export.cancelled` |

Katalog event:

| Event | Penerbit | Subscriber utama | Payload ringkas |
|---|---|---|---|
| `files.added`, `files.changed` | Intake | Store | jumlah per jenis, file dilewati dan alasannya |
| `scan.progressed` | Intake | Store | done, total |
| `dbc.parsed` | Intake | Store, Projector (simpan DBC) | ringkasan DBC, sha256, peran efisiensi |
| `dbc.failed` | Intake | Store | pesan, nomor baris |
| `scan.completed` | Intake | Store | ringkasan log, hari, hasil sample check |
| `estimate.updated` | Coordinator | Store | memori, waktu, status, saran |
| `analysis.started` | Coordinator | Store, Projector, Notifier, Event log | analysisId, setup ringkas, daftar tahap |
| `analysis.stageChanged` | Coordinator | Store, Event log | tahap ke-k dari n |
| `analysis.progressed` | Coordinator | Store, Notifier | done, total, elapsed, file/s, memori (maks 4 per detik) |
| `analysis.fileProcessed` | Coordinator | Event log (ringkasan saja) | indeks file, jumlah frame, penghitung kualitas |
| `analysis.noteAdded` | Coordinator | Store, Event log | teks catatan |
| `analysis.completed` | Coordinator | Store, Projector, Notifier | warnings, ukuran storage |
| `analysis.noData`, `analysis.stopped`, `analysis.cancelled`, `analysis.failed` | Coordinator | Store, Projector, Notifier | alasan |
| `export.started`, `export.progressed`, `export.completed`, `export.failed`, `export.cancelled` | Export worker | Store (toast), Projector | isi, progres, pohon file, alasan |
| `storage.changed` | Storage service | Store (meter sidebar), tab lain | pemakaian per kategori |
| `engine.busy`, `engine.idle` | Coordinator | Store, tab lain | tab pemegang lock |
| `command.rejected` | Handler mana pun | Store | command, alasan |

Aturan:

1. Payload event kecil (< 16 KB). Data besar tidak lewat event bus: hasil per file dikirim sebagai `ArrayBuffer` transferable di kanal `pool`, hasil akhir ditulis ke OPFS dan dirujuk lewat kunci (contoh `analyses/<id>/grid/2026-09-12.bin`).
2. Event `*.progressed` digabung (coalesce) di penerbit: maksimal 4 per detik. Store menerapkan perubahan sekali per frame animasi.
3. Urutan dijaga dengan `seq` per `corr`. Subscriber mengabaikan event dengan `seq` yang sudah diterapkan (idempoten).
4. State UI hanya berubah lewat reducer event.
5. Event terminal (`completed`, `noData`, `stopped`, `cancelled`, `failed`) terbit tepat satu kali per analisis atau ekspor.
6. Handler yang menolak command menerbitkan `command.rejected` dengan alasan, misalnya `analysis.run` saat estimasi diblokir.

### 2.3 Siklus hidup analisis

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> Scanning: files.add
  Scanning --> Ready: scan.completed
  Scanning --> Draft: dbc.failed
  Ready --> Running: analysis.started
  Running --> Completed: analysis.completed
  Running --> CompletedWithNotes: analysis.completed (warnings > 0)
  Running --> Stopped: analysis.stopped
  Running --> NoData: analysis.noData
  Running --> Cancelled: analysis.cancelled
  Running --> Failed: analysis.failed
```

Draft, Scanning, dan Ready hanya ada di memori sesi. Projector menyimpan Running dan semua status terminal.

### 2.4 Event log dan pemulihan

- Projector menyimpan event per analisis ke store `events` di IndexedDB. `analysis.progressed` tidak disimpan; `analysis.fileProcessed` disimpan sebagai ringkasan per 100 file.
- Event log dipakai untuk "Show log", "Copy diagnostics", dan pemulihan: saat aplikasi dibuka, analisis yang event terakhirnya `analysis.started` tanpa event terminal diberi `analysis.failed` dengan alasan "Interrupted (tab closed)".
- Ini bukan event sourcing penuh untuk data numerik. Data numerik ada di OPFS; event hanya membawa ringkasan dan rujukan.

### 2.5 Antar tab

- `navigator.locks.request("cbw-engine")`: hanya satu tab yang menjalankan engine (CBW-NFR-15). Tab lain menerima `engine.busy` dan menampilkan "Processing in another tab".
- `BroadcastChannel("cbw-events")` meneruskan event terminal `analysis.*`, `storage.changed`, dan `engine.*` ke tab lain, sehingga daftar analisis dan meter storage sinkron tanpa polling.

## 3. Efisiensi dan beban backend

### 3.1 Backend: hosting statis saja

| Komponen server | Dipakai | Alasan |
|---|---|---|
| API, database, server compute, antrian | Tidak | Semua pemrosesan di browser (CBW-BR-01) |
| File statis (HTML, JS, CSS, font) lewat CDN | Ya | Satu-satunya beban server |
| Header HTTP (CSP, COOP, COEP, cache) | Ya | Diatur di konfigurasi hosting |

Biaya server hanya tumbuh dengan jumlah pengunjung baru × ukuran aset. Tidak ada biaya per analisis, per file, atau per GB data pengguna. Hosting statis gratis (Cloudflare Pages, Netlify, Vercel) cukup; GitHub Pages tidak bisa mengatur header COOP/COEP.

Anggaran transfer (CBW-NFR-13), ukuran terkompresi:

| Kondisi | Anggaran | Isi |
|---|---|---|
| Kunjungan pertama, landing | ≤ 250 KB | HTML, CSS, JS app shell, font subset |
| Engine, dimuat saat file pertama ditambahkan | ≤ 300 KB | Worker engine, parser, decoder |
| Report, dimuat saat report dibuka | ≤ 200 KB | uPlot, komponen chart |
| Ekspor, dimuat saat dialog Export dibuka | ≤ 150 KB | fflate, penulis XLSX, renderer PNG |
| Total kunjungan pertama | ≤ 1 MB | — |
| Kunjungan berikutnya | ≤ 50 KB | `index.html` dan cek versi service worker; aset lain dari cache |
| Selama proses dan ekspor | 0 byte | Tidak ada request jaringan |
| Sample report | ≤ 500 KB, hanya bila dibuka | Data sintetis terkompresi |

Cara mencapai:
- Code splitting per rute dan per fitur (engine, report, ekspor) dengan `import()` dinamis.
- Aset ber-hash dengan `Cache-Control: immutable` dan kompresi Brotli dari CDN.
- Service worker precache hanya app shell; chunk lain di-cache saat pertama dipakai.
- Tidak ada font, ikon, skrip, atau analytics dari CDN pihak ketiga.
- `size-limit` di CI menggagalkan build yang melewati anggaran.

### 3.2 Klien: hemat CPU, memori, dan baterai

| Prinsip | Penerapan |
|---|---|
| Tanpa polling | Semua perubahan status lewat event (bagian 2). Tidak ada `setInterval` untuk membaca status; desktop memakai `poll_queue` tiap 100 ms, web tidak. |
| Kerja hanya saat diminta | Worker dibuat saat file pertama ditambahkan. Pool dihentikan dengan `terminate()` setelah 30 detik tanpa command (CBW-NFR-14). |
| Paralel secukupnya | Pool `min(cores − 1, 4)`. Coordinator memberi file berikutnya hanya setelah worker mengirim hasil (pull), sehingga antrian dan memori terbatas (backpressure). |
| Data besar tidak disalin | `ArrayBuffer` transferable antar worker; satu file ASC dilepas sebelum file berikutnya; hasil ke OPFS. |
| Render seperlunya | Update UI dibatch per frame animasi; chart berhenti menggambar saat tab tersembunyi (`visibilitychange`); data chart didecimate sesuai lebar piksel. |
| Satu engine per browser | Web Locks (bagian 2.5) mencegah dua tab memproses bersamaan dan berebut memori. |
| Hitung sekali | Hasil analisis disimpan. Membuka report tidak memproses ulang log; perubahan resolusi chart dihitung dari grid tersimpan. |
| Storage ramping | Grid biner padat, raw frames mati secara bawaan, cache ekspor bisa dihapus, peringatan kuota 80%. |

### 3.3 Bila nanti butuh backend

Berbagi report dan sinkronisasi antar perangkat ada di luar cakupan (CBW-OOS-01). Bila suatu saat dibutuhkan, tambahkan sebagai layanan terpisah yang hanya menerima ringkasan yang dipilih pengguna (bukan file log), dan biarkan alur utama tetap berjalan tanpa server.

## 4. Usulan stack

| ID | Bidang | Usulan | Alternatif | Alasan |
|---|---|---|---|---|
| D-01 | Bahasa | TypeScript `strict` | — | Tipe untuk protokol worker dan model data |
| D-02 | Framework UI | React 19 + Vite, React Router | Svelte 5, SolidJS | Ekosistem dan ketersediaan engineer; ±45 KB gzip masih di bawah anggaran 200 KB (NFR-06). Svelte/Solid lebih kecil bila anggaran ketat. |
| D-03 | Styling | Tailwind CSS (build time) dengan token dari `design/stitch_canbus_processor_web/canbus_processor_design_system.md` | CSS Modules | Token sudah ada di konfigurasi Tailwind hasil Stitch |
| D-04 | Ikon | `lucide-react` dengan import per ikon | SVG manual | Tree-shaking; tidak memuat seluruh set |
| D-05 | Font | Plus Jakarta Sans dan JetBrains Mono, file `woff2` subset Latin di-host sendiri | — | NFR-01: tanpa Google Fonts saat runtime |
| D-06 | Chart time series | uPlot | ECharts, Chart.js | ±45 KB, canvas, cepat untuk ratusan ribu titik, sinkronisasi kursor bawaan |
| D-07 | Chart lain | Komponen SVG sendiri; `d3-sankey` dan `d3-shape` hanya untuk perhitungan tata letak | ECharts | Bar, donut, heat table, timeline, Sankey berukuran kecil |
| D-08 | Engine | TypeScript di Web Worker (bagian 6) | Pyodide; Rust → WASM | Lihat perbandingan di bawah |
| D-09 | Baca ZIP | `@zip.js/zip.js` (akses acak lewat `Blob.slice`, inflate streaming) | `fflate` | Tidak perlu memuat ZIP 475 MB ke memori |
| D-10 | Tulis ZIP | `fflate` streaming (`Zip` + `ZipDeflate`) | `@zip.js/zip.js` | Kecil, streaming, jalan di worker |
| D-11 | Tulis XLSX | Penulis XLSX streaming sendiri (bagian 10.2) di atas `fflate` | ExcelJS, SheetJS | Setara `xlsxwriter` `constant_memory`; pustaka lain menahan workbook di memori atau berat |
| D-12 | Storage | `idb` untuk IndexedDB; OPFS untuk blob biner | Dexie | `idb` ±1 KB; kueri sederhana |
| D-13 | Offline | Service worker dengan Workbox precache | Service worker manual | Pola pembaruan versi yang teruji |
| D-14 | State | Zustand untuk state setup dan UI; data analisis dibaca dari IndexedDB lewat hook | Redux Toolkit | Ringan |
| D-15 | Virtualisasi | TanStack Virtual untuk daftar signal (393+) dan tabel per file (6.710 baris) | react-window | — |
| D-16 | Uji | Vitest (unit), Playwright (E2E Chromium + Firefox), axe-core (aksesibilitas) | Jest, Cypress | Vitest cocok dengan Vite; Playwright mendukung beberapa browser |

### Perbandingan opsi engine (D-08)

| Kriteria | A. TypeScript di worker (usulan) | B. Pyodide (Python di WASM) | C. Rust → WASM |
|---|---|---|---|
| Pemakaian ulang kode desktop | Port manual, ±3.000 baris logika | Tinggi: numpy, xlsxwriter, logika desktop bisa dipakai | Port manual |
| Ukuran unduhan engine | ±100–200 KB | ±15–25 MB (Python, numpy, pandas) | ±300–800 KB |
| Waktu mulai | Instan | 3–8 detik di kunjungan pertama | Instan |
| Kecepatan parse dan decode | Tinggi (V8 JIT, typed array) | Sedang; numpy WASM lebih lambat dari native | Paling tinggi |
| Risiko memori | Terkendali | Tinggi: heap WASM tunggal, file sementara `xlsxwriter` di memori | Terkendali |
| Kesetaraan hasil | Perlu uji golden | Paling mudah | Perlu uji golden |
| Kemampuan tim | Umum | Perlu pengalaman Pyodide | Perlu Rust |

Usulan: **A**. Bila hasil M0 (bagian 15) menunjukkan NFR-03 tidak tercapai, pindahkan hanya fungsi panas (parse baris, decode bit) ke C tanpa mengubah antarmuka modul. Opsi B layak sebagai prototipe cepat untuk memvalidasi alur, tetapi berisiko pada NFR-05 dan NFR-06.

## 5. Peta modul: desktop ke web

| Desktop (`canbus_processor.py`) | Modul web (usulan) | Catatan |
|---|---|---|
| `load_dbc`, `_smart_read_dbc`, `_patch_dbc_extended_ids` | `engine/dbc/load.ts` | Parser DBC sendiri (bagian 6.3); `cantools` tidak tersedia di JS |
| `SigSpec`, `MsgSpec`, `Dbc`, `signal_problem`, `infer_unit`, `UNIT_OVERRIDES` | `engine/dbc/model.ts` | |
| `parse_header`, `parse_asc_text` | `engine/asc/parse.ts` | |
| `extract_signal`, `payload_views`, `NA_ALL_ONES` | `engine/decode.ts` | |
| `scan_sample`, `SampleInfo` | `engine/sample.ts` | |
| `Source`, `list_folder`, `list_zip`, `read_source` | `engine/sources.ts` | Sumber: `File`, `FileSystemFileHandle`, entri ZIP |
| `Aggregator` (`add`, `finalize`, `mean_grid`, `day_ids`, `day_view`, `_spill_raw`, `raw_blocks`) | `engine/aggregate/*.ts` | |
| `file_metrics`, `breakdown_metrics`, `summarize_efficiency`, `chain`, `mark_used` | `engine/efficiency/*.ts` | Port tanpa mengubah urutan operasi |
| `estimate`, `Estimate`, `fit_step` | `engine/estimate.ts` | Konstanta dikalibrasi ulang untuk browser |
| `check_memory`, `preflight` | `engine/guard.ts` | Bagian 5.9 |
| `write_excel`, `tabel_hasil`, `DAILY_ROWS`, `FILE_COLS` | `export/xlsx/*.ts` | Bagian 9 |
| `write_summary_csv`, `write_csv_chunked`, `write_fallback_csv` | `export/csv.ts` | |
| `write_charts_zip`, `decimate_minmax`, `_duration_unit` | `export/charts/*.ts` | OffscreenCanvas di worker |
| `run_job`, `write_set`, `_StageProg` | `engine/coordinator.ts`, `export/run.ts` | |
| `ASCProcessorApp` (GUI) | `app/*` (React) | Diganti total sesuai desain |
| Konstanta bagian KONFIGURASI | `engine/config.ts` | Satu file, nilai sama dengan desktop kecuali kalibrasi |

## 6. Engine

### 6.1 Sumber file

Satu antarmuka untuk semua sumber:

```ts
interface SourceRef {
  id: string;             // stabil dalam satu sesi
  relPath: string;        // jalur relatif dari folder/ZIP yang ditambahkan
  size: number;
  kind: "dbc" | "asc" | "skipped";
  skipReason?: "not_dbc_or_asc" | "duplicate" | "nested_zip" | "extra_dbc";
  open(): Promise<Blob>;  // File, FileSystemFileHandle.getFile(), atau entri ZIP
}
```

- Pemilih file: `<input type="file" multiple>`. Pemilih folder: `<input webkitdirectory>` atau `showDirectoryPicker()` bila ada (handle bisa disimpan untuk "Run again", CBW-BR-24).
- Drag-and-drop: `DataTransferItem.getAsFileSystemHandle()` bila ada, selain itu `webkitGetAsEntry()` dengan penelusuran rekursif.
- ZIP: baca central directory lewat `@zip.js/zip.js` `BlobReader`; setiap entri `.asc`/`.dbc` menjadi `SourceRef` yang meng-inflate saat dibaca.
- Duplikat (CBW-BR-04): kunci `relPath + size`.

### 6.2 Pemindaian header

Untuk setiap ASC, baca 4 KB pertama dan 4 KB terakhir (`Blob.slice`):
- awal: baris `date` dan `base … timestamps absolute|relative`;
- akhir: timestamp frame terakhir, untuk durasi dan "jam terekam" di kalender (CBW-FR-09).

Pemindaian berjalan di parse worker secara paralel. Untuk 6.710 file, data yang dibaca ±55 MB.

### 6.3 DBC

1. Baca byte file. Decode bertingkat: `TextDecoder('utf-8', {fatal: true})`, lalu `gb18030`, lalu `windows-1252`. Catat encoding yang berhasil (CBW-FR-06).
2. Parse subset DBC: `BO_`, `SG_` (termasuk penanda multiplexing), `CM_`, `VAL_`, `BA_`/`BA_DEF_` yang relevan, `SIG_VALTYPE_` (float). Simpan nomor baris untuk pesan error (CBW-FR-07).
3. Perbaiki ID 29-bit tanpa marker: `BO_` dengan ID > `0x7FF` dan bit 31 belum aktif diperlakukan sebagai extended (desktop `_patch_dbc_extended_ids`), di memori saja.
4. Tandai signal bermasalah sesuai `signal_problem` desktop: bit melewati panjang message, float, multiplexed, message > 8 byte selama CAN FD belum didukung (CBW-Q-04).
5. Hitung hash SHA-256 isi file (`crypto.subtle.digest`) untuk pencocokan vehicle (CBW-BR-32) dan penyimpanan DBC tanpa duplikasi.

Uji: untuk setiap DBC uji, ekspor hasil `cantools` (message, signal, start, length, byte order, signed, factor, offset, min, max, unit, komentar, value table) ke JSON dengan skrip Python, lalu bandingkan dengan hasil parser web.

### 6.4 Parse ASC

- Decode teks file sebagai ASCII/Latin-1 (`TextDecoder('latin1')`).
- Iterasi baris tanpa membuat array semua baris: cari `\n` dengan `indexOf`, parse token secara manual.
- Cache token ID: string ID → indeks message terpilih atau −1, sama dengan desktop.
- Hanya frame data (`d`) dari ID terpilih yang diparse penuh. Simpan per message: `Float64Array` timestamp dan `Uint8Array` payload 8 byte per frame (Classic CAN).
- Penghitung kualitas (frame rusak, DLC pendek, nilai NA, dsb.) sama dengan kunci `q[...]` desktop.
- File tunggal yang sangat besar (> 256 MB) dibaca bertahap dengan `Blob.stream()` dan sisa baris dibawa ke potongan berikutnya.

### 6.5 Decode bit

Untuk setiap signal, siapkan rencana decode sekali: indeks byte awal, jumlah byte, shift, mask, endian, signed, factor, offset.

- Panjang ≤ 32 bit (hampir semua signal): gabungkan byte yang dibutuhkan ke `Uint32` dan pakai operasi bit 32-bit.
- Panjang 33–53 bit: gabungkan sebagai dua bagian 32-bit dan hitung dengan aritmetika `Number` (aman sampai 2^53).
- Panjang > 53 bit: `BigInt` (jarang; uji khusus).
- Intel: `raw = (le >> start) & mask`. Motorola: `msb = (7 − ⌊start/8⌋)·8 + start mod 8`, `raw = (be >> (msb − length + 1)) & mask`. Signed: `raw ≥ 2^(len−1)` → `raw − 2^len`. Nilai fisik `raw × factor + offset`. NA: signal di `NA_ALL_ONES` dengan `raw` semua bit 1 → `NaN` dan dihitung (CBW-BR-31).

Uji: payload acak × semua signal DBC uji dibandingkan dengan `cantools.decode` (golden JSON), seperti `ExtractSignalTest` desktop.

### 6.6 Agregasi per bin

Port langsung dari desktop `Aggregator.add` dan bagian 4.5 dokumentasi:

1. Buang frame yang menyimpang ≥ 120 s dari median file (dicatat; disimpan di raw frames dengan catatan).
2. Waktu absolut = epoch header + (ts − t0). Koreksi `t0` bila baris pertama menyimpang (desktop langkah 4).
3. `bin = floor(t_ms / bin_ms) × bin_ms`. Per file, hitung jumlah dan banyaknya sampel per (bin, signal) dengan `Float64Array`/`Uint32Array` lokal.
4. Statistik per signal (count, sum, min, max) dan statistik per hari dari semua frame.
5. Worker mengirim potongan per file ke coordinator sebagai transferable buffer.

Coordinator menyusun matriks `S` (jumlah) dan `C` (banyaknya) per hari berukuran (bin × signal berdata). `mean_grid(step)` = jumlah `S` / jumlah `C` per kelompok bin (rata-rata berbobot), dengan `step` kelipatan `bin_ms` yang membagi satu hari.

### 6.7 Paralelisme

- Pool parse worker: `min(navigator.hardwareConcurrency − 1, 4)`, minimal 1.
- Coordinator mengurutkan file menurut waktu header dan membagikannya. Hasil per file digabung menurut urutan waktu, bukan urutan selesai, agar hasil deterministik dan sama dengan desktop.
- Desktop memproses satu file per waktu; paralelisme ini sumber utama untuk mencapai NFR-03 di browser.

### 6.8 Efisiensi

Port `file_metrics`, `breakdown_metrics`, `summarize_efficiency`, `chain`, dan `mark_used` **tanpa mengubah urutan operasi floating point**. Metrik per file dihitung di parse worker dari frame mentah (bukan dari bin), lalu dikirim ke coordinator. Konstanta di CBW-BR-13. Arah arus (CBW-BR-12): bila vehicle menetapkan "Positive = charge", arus dikalikan −1 sebelum perhitungan daya.

Perbaikan dari desktop yang diminta PRD: bila tegangan dan arus berasal dari message berbeda, tandai Efficiency (V × I) tidak tersedia dengan alasan (CBW-BR-10), jangan dikosongkan diam-diam (desktop batasan #4).

### 6.9 Estimasi, anggaran, dan pengaman memori

- Port model `estimate()` desktop (bagian 7.1 dokumentasi). Konstanta (`MEM_BASE_MB`, `BYTES_PER_SIGNAL_BIN`, `PER_FILE_FIXED_B`, `MS_PER_FILE`, `US_PER_FRAME`) dikalibrasi ulang di M0 pada ENV-REF.
- Saran pada status blocked (CBW-FR-29): cari resolusi terhalus dari `RESAMPLE_STEPS_MS` yang muat, dan rentang hari terbesar yang muat.
- Akuntansi memori: coordinator menjumlahkan ukuran semua buffer yang dipegang engine. Bila halaman cross-origin isolated (bagian 13), ambil juga `performance.measureUserAgentSpecificMemory()` tiap 20 file.
- Pengaman: hentikan proses bila akuntansi > anggaran × 1,3 atau pengukuran browser > 2.500 MB (setara `MEM_ABORT_MB`). Angka ini usulan dan perlu divalidasi di M0.

### 6.10 Pembatalan

Coordinator memeriksa flag batal di antara file. Bila cross-origin isolated, flag memakai `SharedArrayBuffer` + `Atomics` sehingga parse worker juga berhenti di tengah file. Tanpa isolasi, coordinator menghentikan worker dengan `terminate()` dan membuat ulang pool. Target ≤ 2 detik (NFR-10).

### 6.11 Raw frames

Bila "Keep raw frames" aktif, setiap parse worker menulis blok biner per file ke OPFS (`analyses/<id>/raw/<fileIndex>.bin`): header, `Float64Array` waktu, `Uint16Array` indeks message, lalu nilai signal per message (`Float64Array`). Ini setara `.npz` desktop dan tidak ditahan di memori.

## 7. Protokol worker

Semua pesan memakai envelope di bagian 2.2. Kanal:

| Kanal | Arah | Isi |
|---|---|---|
| `engine` (MessagePort) | Main ↔ coordinator | Command dan event engine |
| `export` (MessagePort) | Main ↔ export worker | Command dan event ekspor |
| `pool` (MessagePort per worker) | Coordinator ↔ parse worker | `task.assign` (indeks file, rencana decode) dan `task.result` (potongan bin, statistik, metrik file sebagai transferable) |

```ts
type Command =
  | Env<"files.add", { sources: SourceRef[] }>
  | Env<"estimate.request", { setup: AnalysisSetup }>
  | Env<"analysis.run", { setup: AnalysisSetup }>
  | Env<"analysis.cancel", { analysisId: string }>
  | Env<"export.run", { analysisId: string; options: ExportOptions }>
  | Env<"export.cancel", { exportId: string }>;

type EngineEvent =
  | Env<"scan.progressed", { done: number; total: number }>
  | Env<"analysis.progressed", { stage: "read" | "combine" | "efficiency" | "build"; done: number; total: number;
        elapsedMs: number; step: number; steps: number; filesPerSec?: number; memMb?: number }>
  | Env<"analysis.completed", { warnings: string[]; storageBytes: number }>
  | Env<"analysis.stopped", { reason: string; atPercent: number; peakMb: number }>
  | Env<"analysis.noData", { reason: string }>
  | Env<"analysis.cancelled", Record<string, never>>
  | Env<"analysis.failed", { message: string; stack?: string }>;
  // daftar lengkap: katalog di bagian 2.2
```

Pemetaan dari antrian desktop (`DEVELOPMENT_DOCUMENTATION.md` bagian 8): `prog` → `analysis.progressed`, `log` → `analysis.noteAdded`, `done` → `analysis.completed`, `cancelled` → `analysis.cancelled`, `nodata` → `analysis.noData`, `memguard` → `analysis.stopped`, `outputerr` dan `error` → `analysis.failed` atau `export.failed`.

## 8. Model data dan storage

### 8.1 IndexedDB (database `cbw`, versi skema 1)

| Store | Kunci | Isi |
|---|---|---|
| `analyses` | `id` | Nama, status, waktu, salinan setup (DBC hash, signal, pengaturan, **salinan vehicle** CBW-BR-35), penghitung kualitas, Summary, tabel efisiensi harian dan per file, daftar hari, catatan, ukuran storage |
| `vehicles` | `id` | Nama, tipe, catatan, kapasitas, DBC hash bawaan, template bawaan, pemetaan peran, arah arus |
| `templates` | `id` | Nama, built-in/custom, daftar nama signal, deskripsi |
| `dbcs` | `sha256` | Nama file, encoding, ukuran, waktu simpan (isi di OPFS) |
| `exports` | `id` | `analysisId`, waktu, isi, ukuran, pohon file, status |
| `settings` | `key` | Tema, format angka dan tanggal, bawaan pemrosesan, anggaran memori, notifikasi |
| `events` | auto, indeks `corr` | Event log per analisis dan ekspor (bagian 2.4); maks 5.000 event per analisis |

### 8.2 OPFS

```
/dbc/<sha256>.dbc
/analyses/<id>/grid/<yyyy-mm-dd>.bin     S dan C per hari pada resolusi dasar
/analyses/<id>/raw/<fileIndex>.bin       raw frames (opsional)
/analyses/<id>/exports/<exportId>/...    cache ekspor untuk "Download again"
```

Perkiraan ukuran grid: (bin per hari × signal berdata × 12 byte). Contoh 7 hari, ±16 jam data per hari, 1 s, 18 signal: ±7 × 57.600 × 18 × 12 B ≈ 87 MB. Alternatif hemat (rata-rata `Float32` + banyaknya `Uint16`): ±44 MB. Pilih format setelah melihat kebutuhan "Download again" dan resolusi ulang.

### 8.3 Kuota

`navigator.storage.persist()` diminta saat analisis pertama disimpan. `navigator.storage.estimate()` dipakai untuk Settings > Storage dan peringatan 80% (CBW-BR-23).

## 9. UI

### 9.1 Rute

| Rute | Layar (frame) |
|---|---|
| `/` | Landing (F01, F05) |
| `/new/files`, `/new/signals`, `/new/settings`, `/new/review` | Alur New analysis (F03–F16) |
| `/analyses` | Daftar (F29) |
| `/analyses/:id` dan `/analyses/:id/:tab` | Processing dan report (F17–F27) |
| `/compare?a=&b=` | Compare (F30) |
| `/vehicles` | Vehicles (F31, F32 modal) |
| `/templates` | Signal templates (F33) |
| `/home` | Home (F28) |
| `/settings/:section` | Settings (F34, F35) |
| `/sample` | Sample report (CBW-FR-71) |
| `*` | 404 (F41) |

Setup New analysis disimpan di state selama sesi; file sumber tidak bisa diserialisasi, jadi reload di tengah alur meminta file dipilih ulang.

### 9.2 Komponen dan desain

- Token warna, tipografi, spasi, radius, dan motion diambil dari `design/stitch_canbus_processor_web/canbus_processor_design_system.md` dan konfigurasi Tailwind di file HTML Stitch.
- HTML Stitch adalah **referensi visual, bukan kode produksi**. Masalah yang diketahui (lihat `DESIGN_HANDOFF.md`): `min-h-[1024px]` menggantikan `min-h-screen`, Tailwind dari CDN, Lucide `@latest` dari unpkg, Google Fonts.
- Daftar signal dan tabel per file divirtualisasi (D-15).
- Grafik time series: uPlot dengan kursor tersinkron; data yang dikirim ke grafik sudah didecimate (min-max) sesuai lebar piksel.
- Aksesibilitas: urutan fokus mengikuti urutan visual; `aria-live="polite"` untuk progres; semua status memakai ikon dan teks (NFR-08).

## 10. Ekspor

### 10.1 Alur

1. UI mengirim permintaan ke export worker: analisis, isi, hari, tujuan.
2. Tujuan "Save to a folder": `showDirectoryPicker()` lalu `FileSystemWritableFileStream` per file. File ditulis dengan nama sementara `*.partial` lalu di-rename (atau dihapus saat batal) agar tidak ada file setengah jadi (CBW-AC-49.1).
3. Tujuan "Download as ZIP": bila `showSaveFilePicker()` tersedia, tulis ZIP streaming langsung ke file. Bila tidak (Firefox, Safari), bangun ZIP sebagai `Blob` dari potongan; batasi ≤ 2 GB (CBW-BR-27).
4. Progres per tahap (Excel baris, CSV baris, grafik) dikirim ke toast; pembatalan diperiksa tiap 2.000 baris.
5. Isolasi kegagalan: setiap jenis keluaran di blok `try` sendiri; kegagalan dicatat sebagai catatan ekspor (CBW-NFR-10).

### 10.2 Penulis XLSX streaming (D-11)

- Bagian paket: `[Content_Types].xml`, `_rels/.rels`, `docProps/app.xml`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml`, `xl/worksheets/sheetN.xml`.
- String memakai `inlineStr` (tanpa `sharedStrings.xml`) agar memori tetap kecil.
- `styles.xml` berisi format `0.000`, `yyyy-mm-dd hh:mm:ss`, `yyyy-mm-dd hh:mm:ss.000`, dan header tebal.
- Waktu ditulis sebagai serial date Excel (hari sejak 1899-12-30 + pecahan hari).
- Baris ditulis berurutan langsung ke `ZipDeflate`; satu sheet ditulis selesai sebelum sheet berikutnya (urutan di `OUTPUT_SPEC.md` 3).
- Penjaga baris: tolak sheet > 1.048.576 baris; terapkan `fit_step` sebelum menulis (CBW-BR-18).
- Uji: buka hasil dengan `openpyxl` di CI dan bandingkan isi sel dengan keluaran desktop; uji manual di Excel 365 (NFR-12).

### 10.3 Grafik PNG

OffscreenCanvas 2D di export worker. Renderer kecil mengikuti `OUTPUT_SPEC.md` bagian 5: ukuran 1200 × 576, judul, label sumbu, grid, garis putus di celah, garis rata-rata merah, decimation min-max 20.000 titik. Tidak harus identik per piksel dengan matplotlib (perlu konfirmasi pemilik produk bila diharuskan).

## 11. Keamanan dan privasi

- Tidak ada `fetch` ke origin lain. Uji otomatis di E2E: kegagalan bila ada request ke origin selain aplikasi (TC-109).
- CSP usulan:

```
default-src 'self';
script-src 'self' 'wasm-unsafe-eval';
style-src 'self';
img-src 'self' blob: data:;
font-src 'self';
connect-src 'self';
worker-src 'self' blob:;
object-src 'none';
base-uri 'none';
frame-ancestors 'none';
```

- `Cross-Origin-Opener-Policy: same-origin` dan `Cross-Origin-Embedder-Policy: require-corp` untuk cross-origin isolation (`SharedArrayBuffer`, pengukuran memori).
- Versi dependensi dikunci (`package-lock.json`), audit dependensi di CI.
- "Copy diagnostics" hanya berisi metadata (versi, browser, pengaturan, penghitung, durasi, memori); tidak berisi nilai signal, isi DBC, atau isi ASC (TC-072).

## 12. Strategi uji

| Lapis | Alat | Isi |
|---|---|---|
| Unit | Vitest | Port 95 tes desktop (`test_canbus_processor.py` 57, `test_fixes.py` 15, `test_qa_format_resilience.py` 23) ke TypeScript |
| Golden / kesetaraan | Vitest + skrip Python | Skrip Python menjalankan fungsi desktop pada data uji dan menyimpan JSON/CSV/XLSX acuan; tes web membandingkan dengan toleransi NFR-09 |
| Generator data sintetis | Skrip Node | Port pembuat DBC/ASC sintetis dari tes desktop; membuat DS-GBK, DS-BADDBC, DS-COV, DS-MIX, DS-BADASC, DS-LIM, DS-GAP, DS-NA, DS-CHG, DS-MID, DS-WIDE (`TEST_CASES.md` 1.2) |
| E2E | Playwright (Chromium, Firefox) | Satu spec per TC di `TEST_CASES.md`; nama tes diawali ID TC agar hasil bisa dilacak |
| Kinerja | Playwright + `performance` API di ENV-REF | TC-110, TC-111; dijalankan manual per rilis karena memakai data perusahaan |
| Aksesibilitas | `@axe-core/playwright` | TC-112 di setiap rute |
| Ukuran bundle | `size-limit` di CI | Gagal bila JS awal > 200 KB gzip (NFR-06) |

Data perusahaan (DS-31, DS-1D, DS-7D, DS-SYN) tidak masuk repositori. Simpan di folder lokal di luar repositori.

## 13. Deployment

- Hosting statis dengan HTTPS. Syarat: bisa mengatur header (CSP, COOP, COEP, cache), fallback SPA ke `index.html`.
- Cache: aset ber-hash `Cache-Control: public, max-age=31536000, immutable`; `index.html` dan service worker `no-cache`.
- Pembaruan: service worker baru menunggu; UI menampilkan toast "New version available · Reload". Tidak boleh reload otomatis saat proses atau ekspor berjalan.
- Versi semver ditampilkan di Settings > About (CBW-FR-63) dan di "Copy diagnostics".
- CI: lint, typecheck, unit, golden (data sintetis), E2E, axe, size-limit. Rilis hanya dari cabang utama yang lulus semua tahap.

## 14. Observabilitas

Tanpa telemetry (CBW-A-12). Event log (store `events`, bagian 2.4) menjadi sumber "Show log" dan "Copy diagnostics". Error tak terduga ditampilkan dengan pesan ramah dan tombol salin log.

## 15. Tahapan teknis (usulan)

| Tahap | Isi | Kriteria selesai |
|---|---|---|
| M0 · Spike engine | Parser DBC, parse ASC, decode, agregasi, efisiensi di worker; golden test; kalibrasi estimasi | TC-113 lulus pada DS-31 dan DS-1D; DS-7D ≤ 5 menit di ENV-REF (TC-110) |
| M1 · Intake dan setup | Landing, Files (semua state), Signals, Settings, Review | TC-001 s.d. TC-047 lulus |
| M2 · Proses dan report | Processing, outcome states, semua tab report | TC-048 s.d. TC-074 lulus |
| M3 · Ekspor | XLSX streaming, CSV, PNG, ZIP, folder, riwayat ekspor | TC-075 s.d. TC-086 lulus; file terbuka di Excel 365 |
| M4 · Library dan sistem | Analyses, Vehicles, Storage, About, Help, offline, unsupported | TC-087 s.d. TC-120 untuk requirement R1 lulus |
| M5 · R2 | Compare, Templates, Home, Settings umum, command palette, 404, mobile, dark, sample report | TC untuk requirement R2 lulus |

## 16. Keputusan teknis

| ID | Keputusan | Status | Diputuskan oleh / tanggal | Catatan |
|---|---|---|---|---|
| D-01 s.d. D-16 | Lihat bagian 4 | Usulan | — | — |
| D-17 | Format grid di OPFS (bagian 8.2) | Usulan | — | — |
| D-18 | Ambang pengaman memori (bagian 6.9) | Usulan | — | Validasi di M0 |
| D-19 | Arsitektur event-driven: command dan event bertipe, tanpa polling (bagian 2) | Diterima | Pemilik proyek, 2026-12-08 | Permintaan pemilik proyek |
| D-20 | Satu engine per browser lewat Web Locks; sinkronisasi antar tab lewat BroadcastChannel (bagian 2.5) | Usulan | — | — |
| D-21 | Event log per analisis di IndexedDB, bukan event sourcing penuh (bagian 2.4) | Usulan | — | — |
| D-22 | Anggaran transfer dan code splitting per fitur (bagian 3.1) | Usulan | — | — |

## 17. Risiko

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Batas memori tab browser lebih ketat dari aplikasi desktop | Proses besar berhenti | Anggaran 1.000 MB, pengaman memori, saran resolusi lebih kasar |
| Firefox dan Safari tanpa File System Access | Ekspor besar sulit | ZIP sebagai Blob ≤ 2 GB; dukungan penuh Chrome/Edge (CBW-A-03) |
| Kuota OPFS dan penghapusan data oleh browser | Analisis hilang | `storage.persist()`, peringatan 80%, ekspor sebagai cadangan |
| Kecepatan decode di JS tidak cukup | NFR-03 gagal | Paralel worker; pindahkan fungsi panas ke WASM (opsi C) |
| Penulis XLSX sendiri menghasilkan file yang diperbaiki Excel | NFR-12 gagal | Uji `openpyxl` di CI dan Excel 365 manual tiap rilis |
| Hasil berbeda dari desktop | Kepercayaan pengguna turun | Golden test di CI, port tanpa mengubah urutan operasi |
| Event bus terbebani payload besar atau event terlalu sering | UI tersendat | Payload < 16 KB, data besar lewat transferable/OPFS, coalescing progres 4 per detik |
| Dokumentasi desktop tertinggal dari kode (CAN FD, fitur 2026-12-07) | Requirement salah | Kode desktop sebagai acuan; CBW-Q-04, CBW-Q-05 |

## 18. Pertanyaan teknis yang masih terbuka

| ID | Pertanyaan |
|---|---|
| T-Q-01 | Apakah opsi engine A diterima, atau perlu prototipe B/C dulu? |
| T-Q-02 | Hosting yang dipakai bisa mengatur COOP/COEP? Tanpa itu, pembatalan dan pengukuran memori memakai jalur cadangan. |
| T-Q-03 | Format grid di OPFS: presisi penuh (`Float64` + `Uint32`) atau hemat (`Float32` + `Uint16`)? |
| T-Q-04 | Apakah PNG ekspor harus identik per piksel dengan matplotlib desktop? (bila ya, perlu keputusan pemilik produk) |
| T-Q-05 | Lokasi data uji perusahaan dan siapa yang menjalankan uji kinerja di ENV-REF? |
