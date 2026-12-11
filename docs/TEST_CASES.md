# Test Case — CANBus Processor Web

| ID dokumen | TC-CBW |
|---|---|
| Versi | v0.1 |
| Tanggal | 2026-12-08 |
| Status | Living document, mengikuti REQ-CBW v0.3 |
| Disusun oleh | Pemilik proyek (draf dibantu Claude) |
| Acuan | `PRD.md` (REQ-CBW v0.1), `OUTPUT_SPEC.md`, desain final di `design/` |

Kolom **Hasil aktual** dan **Status** (Lulus / Gagal / Terblokir) diisi oleh pelaksana QA. Test case ditulis agar bisa dijalankan oleh orang atau AI Agent yang tidak ikut rapat klarifikasi.

---

## 0. Subset smoke (jalankan dulu)

Untuk proyek portofolio, cukup 15 test case ini untuk setiap rilis R1. Test case lain dipakai sebagai daftar periksa ketika fitur terkait dikerjakan.

| Alur | Test case |
|---|---|
| Landing dan file | TC-001, TC-003, TC-010, TC-012, TC-013 |
| Signal, pengaturan, review | TC-026, TC-032, TC-045, TC-046 |
| Proses | TC-047, TC-049 |
| Report dan ekspor | TC-060, TC-079 |
| Privasi dan kesetaraan | TC-109, TC-113 |

---

## 1. Lingkungan dan data uji

### 1.1 Lingkungan

| Kode | Lingkungan |
|---|---|
| ENV-A | Chrome desktop versi terbaru, Windows 11, jendela 1440 × 900, profil browser baru (storage kosong) |
| ENV-B | Edge desktop versi terbaru, Windows 11, 1440 × 900 |
| ENV-C | Firefox desktop versi terbaru (untuk CBW-Q-03) |
| ENV-M | Chrome di ponsel Android, lebar 390 px |
| ENV-REF | Laptop referensi: AMD Ryzen 5 7520U, RAM 16 GB, SSD, Windows 11, Chrome terbaru, hanya satu tab terbuka |
| ENV-TEST | Build uji dengan flag simulasi (memory guard, kemampuan browser hilang, kegagalan tulis, kuota penuh). Flag tidak ada di build produksi. |

Bila sebuah TC tidak menyebut lingkungan, pakai ENV-A.

### 1.2 Data uji

Data perusahaan tidak disimpan di repositori (proyek portofolio publik); simpan di lokasi lokal di luar repositori. Data sintetis dibuat dengan generator yang disediakan tim pengembang (`TDD.md` bagian 12).

| Kode | Isi | Asal |
|---|---|---|
| DS-31 | 31 file ASC CBU (23,1 MB) + `DBCV162.dbc` (393 signal) | Data uji desktop (perusahaan) |
| DS-1D | 1 hari CKD, 1.187 file + `DBCV162.dbc` | Data uji desktop (perusahaan) |
| DS-7D | 7 hari CKD 12–18 Sep 2026, 6.710 file, 4,84 GB, 2 folder + `DBCV162.dbc` | Data uji desktop (perusahaan) |
| DS-7Z | DS-7D dalam satu ZIP (±475 MB) | Dibuat dari DS-7D |
| DS-SYN | Log Synland `new flashing` (3 file) + `外发协议DBC_v01.dbc` (GB18030, ID 29-bit tanpa marker) | Data uji desktop (perusahaan) |
| DS-GBK | DBC sintetis GB18030 dengan komentar Mandarin dan ID 29-bit tanpa marker, 2 file ASC | Sintetis |
| DS-BADDBC | `vehicle_old.dbc` dengan teks tidak valid di baris 412 | Sintetis |
| DS-NOMATCH | `body_controller.dbc` (86 signal, 9 message, ID tidak terkait) + DS-31 | Sintetis + DS-31 |
| DS-COV | Sample ASC dengan tepat 10 CAN ID; DBC-5 berisi 5 ID tersebut, DBC-4 berisi 4 ID tersebut | Sintetis |
| DS-MIX | 1 `.dbc`, 10 `.asc`, 2 `.txt`, 1 `.blf`, 1 salinan `.asc` dengan jalur dan ukuran sama | Sintetis |
| DS-TWODBC | `a_vehicle.dbc`, `b_vehicle.dbc`, 5 ASC | Sintetis |
| DS-ZIPN | ZIP berisi 3 ASC, 1 DBC, 1 ZIP lain di dalamnya, 1 `.txt` | Sintetis |
| DS-BADASC | 10 ASC: 1 timestamp relatif, 1 header `date` rusak, 1 tanpa frame data, 1 dengan 3 frame bertimestamp menyimpang ≥ 120 s, 6 normal | Sintetis |
| DS-LIM | 10.001 file ASC kecil; DS-LIM0 = 10.000 file yang sama | Sintetis |
| DS-BIG | Log dengan total 8,01 GB; DS-BIG0 = 7,99 GB | Sintetis |
| DS-GAP | Data 2 hari dengan selisih km/kWh V × I dan SOC tepat 5,0% di hari 1 dan 5,1% di hari 2 | Sintetis |
| DS-NA | Log dengan nilai semua-bit-1 pada `BMS_SOC` di 20 frame | Sintetis |
| DS-CHG | 1 hari dengan file parkir yang charging (regen 0,3 kWh) dan file parkir biasa di tengah hari | Sintetis |
| DS-MID | File yang melintasi tengah malam | Sintetis |
| DS-WIDE | 1 hari dengan TimeSeries > 1.000.000 baris pada 100 ms | Sintetis |

### 1.3 Akun, vehicle, dan pengaturan awal

- Tidak ada akun. Mulai setiap TC dari profil browser baru, kecuali prasyarat menyebut data tersimpan.
- Vehicle "8 m e-bus": 210 kWh, DBC `DBCV162.dbc`, template Efficiency report.
- Vehicle "Prototype B": 280 kWh, DBC dari DS-SYN.
- Bila TC memerlukan analisis yang sudah selesai, gunakan "Analisis R7": DS-7D, vehicle 8 m e-bus, Efficiency report, Standard, split per hari aktif, "Keep raw frames" mati, kecuali disebut lain.

---

## 2. Test case

### 2.1 Landing dan input file

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-001 | FR-01 / AC-01.1 | Landing menampilkan elemen wajib dan tidak berisi section marketing | Positif | Profil browser baru | 1. Buka URL aplikasi. 2. Gulir sampai bawah. | — | Judul "Process CAN bus data", kalimat penjelasan, "Select files", "Select folder", teks drop, chip "DBC file · required · .dbc" dan "ASC logs · required · .asc, folders, or .zip", kalimat privasi, footer satu baris. Tidak ada hero image, screenshot produk, section fitur, testimoni, atau FAQ. | | |
| CBW-TC-002 | FR-02 / AC-02.1 | "Select folder" membaca file di subfolder | Positif | Landing terbuka | 1. Klik "Select folder". 2. Pilih folder induk DS-7D. 3. Tunggu pemindaian selesai. | DS-7D (2 subfolder) | Daftar log berisi 6.710 file dari kedua subfolder. | | |
| CBW-TC-003 | FR-02 / AC-02.2 | Drag-and-drop DBC dan folder menampilkan overlay lalu menambahkan file | Positif | Landing terbuka | 1. Seret `DBCV162.dbc` dan folder DS-31 bersamaan ke tengah halaman, tahan 1 detik. 2. Lepaskan. | DS-31 | Saat diseret: overlay "Drop files to add them". Setelah dilepas: 1 DBC dan 31 log masuk daftar. | | |
| CBW-TC-004 | FR-02 | "Select files" menerima banyak file sekaligus | Positif | Landing terbuka | 1. Klik "Select files". 2. Pilih `DBCV162.dbc` dan 5 file ASC dari DS-31. | DS-31 | 1 DBC dan 5 log masuk daftar. | | |
| CBW-TC-005 | FR-03 / AC-03.1 | ZIP dibaca tanpa ekstraksi | Positif | Landing terbuka | 1. Tambahkan ZIP berisi DS-31 dan DBC-nya. | ZIP dari DS-31 | 31 log dan 1 DBC terbaca. Tidak ada permintaan untuk mengekstrak. | | |
| CBW-TC-006 | FR-03 / BR-03 | ZIP di dalam ZIP dan file lain di ZIP dilewati | Negatif | Landing terbuka | 1. Tambahkan DS-ZIPN. 2. Buka daftar file yang dilewati. | DS-ZIPN | 3 log dan 1 DBC terbaca. ZIP dalam dan `.txt` tercantum sebagai dilewati dengan alasan. | | |
| CBW-TC-007 | FR-04 / AC-04.1 | File berjenis lain dan duplikat dilewati dengan daftar | Negatif | Landing terbuka | 1. Tambahkan semua file DS-MIX. 2. Klik teks jumlah file yang dilewati. | DS-MIX | 1 DBC dan 10 log terdaftar. "4 files skipped": 2 `.txt` dan 1 `.blf` (alasan "not a DBC or ASC file"), 1 duplikat (alasan duplikat). | | |
| CBW-TC-008 | FR-04 / BR-02 | Dua DBC sekaligus: DBC pertama menurut nama dipakai | Edge | Landing terbuka | 1. Tambahkan DS-TWODBC sekaligus. | DS-TWODBC | `a_vehicle.dbc` dipakai. `b_vehicle.dbc` tercantum sebagai dilewati. | | |
| CBW-TC-009 | FR-05 / AC-05.1 | Pemindaian menampilkan progres dan mengunci Continue | Positif | Landing terbuka | 1. Tambahkan DS-7D. 2. Amati halaman selama pemindaian. | DS-7D | Teks "Scanning logs… n of 6,710 files" dengan n naik dan progress bar. "Continue" nonaktif dengan "Scanning files…". Setelah selesai, "Continue" aktif. | | |
| CBW-TC-010 | FR-06 / AC-06.1 | Ringkasan DBC dan pemetaan efisiensi | Positif | — | 1. Tambahkan DS-31. 2. Tunggu pemindaian. | DS-31 | Kartu DBC: `DBCV162.dbc`, 393 signals, jumlah message, "1 unsupported", encoding, badge "Efficiency-ready", Speed → `VCU_VehicleSpeed`, SOC → `BMS_SOC`, Voltage → `BMS_Voltage`, Current → `BMS_Current`, "Energy breakdown: available". | | |
| CBW-TC-011 | FR-06 / AC-06.2 | DBC GB18030 dan ID 29-bit tanpa marker terbaca | Edge | — | 1. Tambahkan DS-GBK. 2. Buka detail salah satu signal yang berkomentar Mandarin. | DS-GBK | Encoding "GB18030". Komentar Mandarin tampil utuh. CAN ID tampil sebagai 29-bit extended. Signal bisa dipilih. | | |
| CBW-TC-012 | FR-07 / AC-07.1 | DBC rusak menampilkan error dengan nomor baris | Negatif | — | 1. Tambahkan DS-BADDBC dan DS-31 (tanpa DBC-nya). | DS-BADDBC | Kartu DBC merah: `vehicle_old.dbc`, pesan menyebut baris 412, tombol "Choose another DBC". Log 31 file tetap ada. "Continue" nonaktif dengan "Fix the DBC file to continue". | | |
| CBW-TC-013 | FR-08 / AC-08.1 | Log tanpa DBC mengunci Continue | Negatif | — | 1. Tambahkan hanya log DS-31. | DS-31 tanpa DBC | Slot DBC kosong dengan "Select DBC". "Continue" nonaktif dengan "Add a DBC file to continue". | | |
| CBW-TC-014 | FR-09 / AC-09.1 | Ringkasan log, kalender, dan folder | Positif | — | 1. Tambahkan DS-7D. | DS-7D | "6,710 ASC files · 4.84 GB · ≈ 93 M lines". Kalender September 2026 menandai 12–18. Dua folder dengan jumlah file masing-masing (jumlahnya 6.710). | | |
| CBW-TC-015 | FR-10 / AC-10.1 | ID yang tidak dikenal DBC tercantum | Positif | — | 1. Tambahkan DS-31. | DS-31 | Peringatan menyebut `0x18F104F3` dan `0x18F106F3` dan bahwa signalnya dilewati. | | |
| CBW-TC-016 | FR-11 / AC-11.1 | Cakupan DBC rendah memunculkan "Continue anyway" | Edge | — | 1. Tambahkan DS-NOMATCH. | DS-NOMATCH | Peringatan "Only x of y CAN IDs in your logs are in this DBC" dengan "Choose another DBC" dan "Continue anyway". Tombol utama berbunyi "Continue anyway". | | |
| CBW-TC-017 | FR-11 / BR-09 | Batas ambang cakupan 50% | Batas | — | 1. Tambahkan sample DS-COV dengan DBC-5. 2. Catat ada/tidaknya peringatan. 3. Ganti DBC dengan DBC-4. | DS-COV | Langkah 2: tidak ada peringatan (50%). Langkah 3: peringatan tampil (40%). | | |
| CBW-TC-018 | FR-12 / AC-12.1 | 10.001 file diblokir | Batas | — | 1. Tambahkan DS-LIM. | DS-LIM | Kartu log blocked menyebut 10,001 dan batas 10,000, ada saran pengurangan. "Continue" nonaktif. | | |
| CBW-TC-019 | FR-12 / AC-12.2 | Tepat 10.000 file diterima | Batas | — | 1. Tambahkan DS-LIM0. | DS-LIM0 | Tidak ada status blocked karena jumlah file. | | |
| CBW-TC-020 | FR-12 / BR-05 | Batas ukuran 8 GB | Batas | — | 1. Tambahkan DS-BIG0, catat status. 2. Kosongkan, tambahkan DS-BIG. | DS-BIG0, DS-BIG | Langkah 1: tidak diblokir karena ukuran. Langkah 2: diblokir dengan ukuran dan batas 8 GB. | | |
| CBW-TC-021 | FR-13 / AC-13.1 | Vehicle diterapkan otomatis bila DBC sama | Positif | Vehicle "8 m e-bus" tersimpan | 1. Tambahkan DS-31. | DS-31 | Panel ringkasan: "8 m e-bus · 210 kWh", "Matched by DBC", tautan "Change". | | |
| CBW-TC-022 | FR-13 / BR-32 | DBC bernama sama tetapi isi berbeda tidak dicocokkan | Negatif | Vehicle "8 m e-bus" tersimpan | 1. Ubah satu komentar di salinan `DBCV162.dbc` (nama file tetap). 2. Tambahkan salinan itu dan DS-31. | Salinan DBC berubah | Tidak ada "Matched by DBC". Pengguna diminta memilih vehicle. | | |
| CBW-TC-023 | FR-13 | DBC tersimpan ditawarkan ke pengguna lama | Positif | Pernah menjalankan satu analisis dengan `DBCV162.dbc` | 1. Buka landing. 2. Klik chip "`DBCV162.dbc` · 8 m e-bus". 3. Tambahkan log DS-31. | DS-31 | Landing menampilkan chip DBC tersimpan dan analisis terbaru. Setelah chip diklik, DBC terpasang tanpa memilih file DBC. | | |
| CBW-TC-024 | FR-14 / AC-14.1 | Hapus folder, ganti DBC, kosongkan log | Positif | DS-7D ditambahkan | 1. Hapus folder `day5-7`. 2. Klik "Replace" dan pilih DBC dari DS-GBK. 3. Klik "Clear all". | DS-7D, DS-GBK | Langkah 1: jumlah file turun sebanyak isi folder itu. Langkah 2: kartu DBC berganti. Langkah 3: daftar log kosong dan "Continue" nonaktif. | | |
| CBW-TC-025 | BR-34, FR-46 | File ASC yang tidak didukung dilewati dan dihitung | Negatif | — | 1. Tambahkan DS-BADASC dengan DBC-nya. 2. Jalankan analisis dengan pengaturan bawaan. 3. Buka tab Data quality. | DS-BADASC | Proses selesai dengan catatan. Data quality menyebut 1 file timestamp relatif, 1 header rusak, 1 tanpa frame, dan 3 frame bertimestamp rusak. Hasil hanya dari file yang valid. | | |

### 2.2 Pemilihan signal

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-026 | FR-15 / AC-15.1 | Template diterapkan dan tag Modified tampil setelah diubah | Positif | DS-31 di langkah Signals | 1. Pilih "Efficiency report". 2. Catat jumlah terpilih. 3. Hapus centang `BMS_SOC`. | DS-31 | Langkah 2: 18 signal. Langkah 3: tag "Modified" pada kartu Efficiency report, jumlah 17. | | |
| CBW-TC-027 | FR-16 / AC-16.1 | Pencarian dua kata | Positif | DS-31 di langkah Signals | 1. Ketik "bms volt" di pencarian. | DS-31 | Semua baris yang tampil mengandung "bms" dan "volt" di nama, message, satuan, atau ID; `BMS_Voltage` tampil. | | |
| CBW-TC-028 | FR-16 | Pencarian CAN ID dan toggle filter | Positif | DS-31 di langkah Signals | 1. Ketik "18F212F3". 2. Kosongkan pencarian, matikan "Only signals found in logs". 3. Matikan "Hide unsupported". | DS-31 | Langkah 1: hanya signal message `0x18F212F3`. Langkah 2: jumlah "All" bertambah dengan signal tanpa data di sample. Langkah 3: signal unsupported tampil nonaktif. | | |
| CBW-TC-029 | FR-17 / AC-17.1 | Isi baris signal dan tag "No data in sample" | Positif | DS-31, "Only signals found in logs" mati | 1. Cari `BMS_SOC`. 2. Cari signal yang tidak ada di sample. | DS-31 | `BMS_SOC`: checkbox persegi, deskripsi, message, satuan "%", rate, sparkline. Signal tanpa data: tag "No data in sample", tanpa sparkline. | | |
| CBW-TC-030 | FR-18 / AC-18.1 | Signal unsupported tidak bisa dipilih | Negatif | DS-31, "Hide unsupported" mati | 1. Cari signal unsupported. 2. Klik checkbox-nya. 3. Arahkan kursor ke ikon kunci. | DS-31 | Checkbox tidak berubah. Tooltip menjelaskan definisi DBC bermasalah. | | |
| CBW-TC-031 | FR-19 / AC-19.1 | Estimasi berubah langsung saat pilihan berubah | Positif | DS-7D, 18 signal terpilih | 1. Catat estimasi memori dan waktu. 2. Centang `BMS_MaxCellTemp`. | DS-7D | Jumlah menjadi 19 signal. Estimasi memori dan waktu berubah ≤ 1 detik tanpa reload. | | |
| CBW-TC-032 | FR-20 / AC-20.1 | Peringatan signal efisiensi dan "Add it back" | Negatif | DS-31, Efficiency report terpilih | 1. Hapus centang `BMS_Current`. 2. Klik "Add it back". | DS-31 | Langkah 1: peringatan amber menyebut `BMS_Current` dan km/kWh (V × I). Langkah 2: `BMS_Current` tercentang lagi dan peringatan hilang. | | |
| CBW-TC-033 | FR-21 / AC-21.1 | Drawer detail signal | Positif | DS-31 di langkah Signals | 1. Klik "Details" pada `BMS_Current`. 2. Hapus centang "Include in analysis". 3. Klik "Next signal". 4. Tutup drawer. | DS-31 | Drawer berisi preview, min/avg/max/frames, message, CAN ID (29-bit), sender, start bit, length, byte order, factor, offset, unit, range, value table. Langkah 2: baris di daftar ikut tidak tercentang. Langkah 3: signal berikutnya tampil. | | |
| CBW-TC-034 | FR-22 / AC-22.1 | Template custom tersimpan setelah reload | Positif | DS-31, 26 signal terpilih | 1. Klik "Save as template", isi "Route test", simpan. 2. Reload halaman dan buka alur baru dengan DS-31. | DS-31 | Kartu "Route test · 26 signals" tampil setelah reload, dan memilihnya mencentang 26 signal yang sama. | | |
| CBW-TC-035 | FR-22 | Nama template kosong ditolak | Negatif | DS-31 di langkah Signals | 1. Klik "Save as template". 2. Biarkan nama kosong atau isi spasi saja. 3. Klik simpan. | — | Pesan validasi nama wajib. Template tidak tersimpan. | | |
| CBW-TC-036 | FR-16, NFR-08 | Memilih signal dengan keyboard | Akses | DS-31 di langkah Signals | 1. Tekan Tab sampai fokus di daftar signal. 2. Pindah baris dengan panah. 3. Tekan Spasi. | — | Fokus terlihat. Spasi mencentang dan menghapus centang baris yang difokus. | | |

### 2.3 Pengaturan, review, dan menjalankan

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-037 | FR-23 / AC-23.1, BR-29 | Nama bawaan dan nama kosong | Negatif | DS-7D ditambahkan lewat folder `route3_week38` | 1. Buka langkah Settings. 2. Catat nama bawaan. 3. Kosongkan nama. | DS-7D | Langkah 2: "route3_week38 · 12–18 Sep 2026". Langkah 3: pesan nama wajib; "Continue" nonaktif. | | |
| CBW-TC-038 | FR-24 / AC-24.1 | Validasi kapasitas baterai | Batas | Langkah Settings | 1. Isi kapasitas 0. 2. Isi −5. 3. Isi "abc". 4. Isi 0.1. | — | Langkah 1–3: pesan validasi, "Continue" nonaktif. Langkah 4: diterima. | | |
| CBW-TC-039 | FR-25 / AC-25.1 | Biaya per detail level | Positif | DS-7D, Efficiency report | 1. Buka langkah Settings. | DS-7D | "Standard · 1 s" dengan perkiraan memori dan waktu. "High detail · 100 ms" bertanda merah dengan perkiraan di atas anggaran. | | |
| CBW-TC-040 | FR-25 / BR-07 | Standard tidak pernah memilih sub-detik | Edge | DS-31 (data kecil) | 1. Pilih "Standard". 2. Lanjut ke Review. | DS-31 | Detail di Review tertulis 1 s, bukan resolusi di bawah 1 s. | | |
| CBW-TC-041 | FR-26 / AC-26.1 | Rincian energi nonaktif dengan alasan | Negatif | DS-SYN ditambahkan | 1. Buka langkah Settings. | DS-SYN | "Calculate efficiency" aktif. "Energy breakdown" nonaktif dengan alasan "this DBC has no motor torque or RPM signals". | | |
| CBW-TC-042 | FR-26 / AC-26.2 | Mematikan efisiensi menonaktifkan rincian | Positif | DS-31, kedua toggle aktif | 1. Matikan "Calculate efficiency". | DS-31 | "Energy breakdown" ikut mati dan nonaktif. | | |
| CBW-TC-043 | FR-27 / AC-27.1 | Keterangan split dan perkiraan ruang raw frames | Positif | DS-7D | 1. Buka langkah Settings. 2. Buka "Advanced". | DS-7D | Keterangan split menyebut 7 hari. "Keep raw frames" menampilkan perkiraan ruang storage. | | |
| CBW-TC-044 | FR-28 / AC-28.1 | Tautan Edit di Review menjaga pilihan | Positif | Sampai langkah Review dengan 26 signal | 1. Klik "Edit" di baris Signals. 2. Klik "Continue" dua kali. | DS-31 | Langkah Signals terbuka dengan 26 signal tercentang. Kembali ke Review tanpa perubahan. | | |
| CBW-TC-045 | FR-29 / AC-29.1 | Feasibility memblokir saat melebihi anggaran | Negatif | DS-7D, detail "High detail · 100 ms" | 1. Buka langkah Review. | DS-7D | Gauge merah, pesan "Too large for this browser", minimal satu saran dengan "Apply", "Run analysis" nonaktif. | | |
| CBW-TC-046 | FR-29 / AC-29.2 | Menerapkan saran mengubah status menjadi hijau | Positif | Kondisi TC-045 | 1. Klik "Apply" pada "Use 500 ms detail". | DS-7D | Detail berubah menjadi 500 ms, gauge hijau, "Run analysis" aktif. | | |
| CBW-TC-047 | FR-30 / AC-30.1 | Run membuka halaman analisis | Positif | Review hijau dengan DS-31 | 1. Klik "Run analysis". | DS-31 | Halaman analisis terbuka dengan status "Processing". | | |

### 2.4 Proses

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-048 | FR-31 / AC-31.1 | Elemen progres dan judul tab | Positif | Run dengan DS-7D | 1. Amati halaman selama 30 detik. | DS-7D | Tahap aktif, progress bar, elapsed, time left, memori, file/s, "Show log". Judul tab diawali persentase yang naik. | | |
| CBW-TC-049 | FR-32 / AC-32.1, NFR-10 | Pembatalan berhenti ≤ 2 detik | Positif | Run DS-7D sedang berjalan | 1. Klik "Cancel". 2. Klik "Cancel analysis". 3. Ukur waktu sampai status berubah. 4. Buka Analyses. | DS-7D | Status "Cancelled" ≤ 2 detik setelah konfirmasi. Teks "Nothing was saved". Analisis tidak tercantum sebagai Completed. | | |
| CBW-TC-050 | FR-32 | "Keep running" melanjutkan proses | Negatif | Run DS-7D sedang berjalan | 1. Klik "Cancel". 2. Klik "Keep running". | DS-7D | Dialog tertutup; progres terus naik; hasil akhir Completed. | | |
| CBW-TC-051 | FR-33 / AC-33.1 | Peringatan saat keluar dari proses | Negatif | Run DS-7D sedang berjalan | 1. Klik "Analyses" di sidebar. 2. Pilih "Stay". 3. Tekan Ctrl+W. | DS-7D | Langkah 1: dialog "Leave this page?". Langkah 2: tetap di halaman, proses berjalan. Langkah 3: konfirmasi keluar dari browser. | | |
| CBW-TC-052 | FR-34 / AC-34.1, BR-28 | Notifikasi selesai | Positif | Run DS-31 | 1. Aktifkan "Notify me when done", izinkan notifikasi. 2. Pindah ke tab lain sampai selesai. 3. Ulangi dengan izin notifikasi ditolak. | DS-31 | Langkah 2: notifikasi browser dengan nama analisis. Langkah 3: tidak ada notifikasi; toggle menampilkan bahwa izin ditolak. | | |
| CBW-TC-053 | FR-35 / AC-35.1 | Memory guard menghentikan proses | Negatif | ENV-TEST, flag simulasi memory guard | 1. Jalankan DS-1D. 2. Picu simulasi memory guard di 61%. | DS-1D | Status "Stopped", judul "Processing stopped for safety", empat saran yang bisa diklik, "Back to setup", "Copy log". Tab tidak crash. | | |
| CBW-TC-054 | FR-36 / AC-36.1 | Tidak ada data yang cocok | Negatif | — | 1. Tambahkan DS-NOMATCH, klik "Continue anyway". 2. Pilih semua signal yang tersedia. 3. Jalankan. | DS-NOMATCH | Status "No data" dengan kemungkinan penyebab, "Change signals", "Choose another DBC". | | |
| CBW-TC-055 | FR-37 / AC-37.1 | Selesai dengan catatan | Positif | — | 1. Jalankan DS-BADASC dengan pengaturan bawaan. | DS-BADASC | Status "Completed with notes (n)". Banner menyebut 3 frame bertimestamp rusak dan file yang dilewati, dengan tautan ke Data quality. | | |
| CBW-TC-056 | FR-31 | Proses tetap berjalan saat tab di latar belakang | Edge | Run DS-1D | 1. Setelah proses mulai, pindah ke tab lain selama 60 detik. 2. Kembali. | DS-1D | Progres terus maju selama di latar belakang; proses selesai normal. | | |

### 2.5 Report

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-057 | FR-38 / AC-38.1 | Rename dan Delete dari menu report | Positif | Analisis R7 | 1. Menu "…" → "Rename", isi "Route 3 endurance". 2. Buka Analyses. 3. Kembali, menu "…" → "Delete" → batal. | — | Nama baru di header, breadcrumb, dan daftar. Batal hapus tidak mengubah apa pun. | | |
| CBW-TC-058 | FR-39 / AC-39.1 | Chip hari memfilter isi report | Positif | Analisis R7 | 1. Pilih chip "14 Sep" di Overview. 2. Buka tab Efficiency dan Signals. | — | KPI dan grafik hanya berisi 14 Sep; nilai Distance sama dengan kolom 14 Sep di tabel Daily. Tab lain mengikuti chip yang sama. | | |
| CBW-TC-059 | FR-40 / AC-40.1, BR-21 | Selisih terhadap analisis pembanding | Positif | Analisis R7 dan analisis lain dari 8 m e-bus dan dari Prototype B | 1. Buka "Compare with". 2. Pilih analisis 8 m e-bus lain. | — | Daftar hanya berisi analisis 8 m e-bus. Kartu Efficiency menampilkan selisih % dengan tanda arah. | | |
| CBW-TC-060 | FR-41 / AC-41.1 | Grafik Overview dan insights | Positif | Analisis R7 | 1. Buka Overview. 2. Bandingkan grafik dengan tab Efficiency. | — | Sumbu y "Efficiency per day" mulai 0. Tinggi batang = km/kWh V × I per hari, titik = metode SOC. Insight hari terbaik sesuai nilai tertinggi. Timeline efficiency window tampil untuk 7 hari. | | |
| CBW-TC-061 | FR-41 / BR-20 | Batas insight selisih metode 5% | Batas | Analisis dari DS-GAP | 1. Buka Overview. 2. Baca Insights. | DS-GAP | Tidak ada peringatan untuk hari 1 (5,0%). Ada peringatan "check battery capacity" untuk hari 2 (5,1%). | | |
| CBW-TC-062 | FR-42 / AC-42.1 | Tabel Daily sama dengan sheet Efficiency_Daily | Positif | Analisis R7 | 1. Buka tab Efficiency "Daily". 2. Ekspor Excel dan buka sheet `Efficiency_Daily`. | — | Label baris dan urutannya sama. 7 kolom tanggal dan "Total". Nilai sama dengan sel Excel. | | |
| CBW-TC-063 | FR-42 | Tampilan Per file, scatter, Copy table | Positif | Analisis R7 | 1. Pilih "Per file". 2. Kembali ke "Daily", klik "Copy table", tempel di Excel. 3. Arahkan kursor ke satu titik scatter. | — | Per file berisi kolom seperti sheet `Efficiency_PerFile`. Tabel tertempel dengan header dan nilai. Tooltip scatter menampilkan nama file, energi, dan jarak. | | |
| CBW-TC-064 | FR-43 / AC-43.1 | Tab Energy tanpa rincian energi | Negatif | Analisis dari DS-SYN | 1. Buka tab Energy. | DS-SYN | KPI discharge, regen, net tampil. Bagian rincian dan jam nyala diganti keterangan alasan. | | |
| CBW-TC-065 | FR-43 | Tab Energy dengan rincian sesuai tabel Daily | Positif | Analisis R7 | 1. Buka tab Energy. 2. Bandingkan dengan tab Efficiency. | — | Discharge, regen, net, energi motor, aksesoris, dan jam nyala sama dengan baris terkait di tabel Daily. Regen tampil di bawah 0 pada grafik harian. | | |
| CBW-TC-066 | FR-44 / AC-44.1 | Crosshair sinkron | Positif | Analisis R7, tab Signals, 4 grafik | 1. Arahkan kursor ke grafik `BMS_SOC`. | — | Garis vertikal tampil di keempat grafik pada waktu yang sama. Tooltip menampilkan waktu dan nilai keempat signal. | | |
| CBW-TC-067 | FR-44 | Zoom, rentang, tata letak, avg line, sembunyikan signal | Positif | Analisis R7, tab Signals | 1. Seret brush ke 10 menit. 2. Klik "1 h". 3. Pilih "Overlay". 4. Matikan "Avg line" `BMS_Current`. 5. Sembunyikan `BMS_Voltage`. 6. Klik "Reset zoom". | — | Setiap langkah mengubah tampilan sesuai aksi; statistik per grafik mengikuti rentang terlihat; reset mengembalikan rentang penuh. | | |
| CBW-TC-068 | FR-44 / BR-26 | Raw frames hanya bila disimpan | Positif | Analisis R7 (raw mati) dan analisis DS-31 dengan "Keep raw frames" aktif | 1. Di R7, lihat toggle "Show raw frames when zoomed in". 2. Di analisis DS-31, aktifkan toggle dan zoom ke < 2 menit. | DS-31 | Langkah 1: toggle nonaktif dengan alasan. Langkah 2: titik frame asli tampil di atas garis rata-rata. | | |
| CBW-TC-069 | FR-45 / AC-45.1 | CSV rentang terlihat | Positif | Tab Signals, `BMS_Current` di-zoom 10 menit | 1. Menu grafik → "Download data (CSV, visible range)". 2. Buka CSV. | — | Baris pertama dan terakhir berada di dalam 10 menit tersebut. Header berisi kolom waktu dan `BMS_Current [A]`. | | |
| CBW-TC-070 | FR-45 | PNG, SVG, dan salin gambar | Positif | Tab Overview | 1. Menu "Efficiency per day" → "Download PNG (report style)". 2. → "Download SVG". 3. → "Copy image", tempel di aplikasi gambar. | — | PNG dan SVG terunduh dan berisi grafik yang sama. Gambar tertempel. | | |
| CBW-TC-071 | FR-46 / AC-46.1, BR-22 | Skor data health | Positif | Analisis dengan tepat 2 pengecekan amber dan 0 merah | 1. Buka tab Data quality. | — | Skor 98, label "Good". Jumlah file, frame, frame rusak sama dengan sheet Info hasil ekspor. | | |
| CBW-TC-072 | FR-46, BR-01 | "Copy diagnostics" tidak berisi isi data | Keamanan | Tab Data quality | 1. Klik "Copy diagnostics". 2. Tempel di editor teks. | — | Berisi versi, browser, durasi, memori, pengaturan, jumlah file. Tidak berisi nilai signal, isi DBC, atau isi file ASC. | | |
| CBW-TC-073 | FR-47 / AC-47.1, BR-16 | Nilai kosong tampil "—", bukan 0 | Edge | Analisis dengan satu hari tanpa data SOC | 1. Buka tab Efficiency. 2. Arahkan kursor ke sel kosong. 3. Ekspor Excel dan cek sel yang sama. | Sintetis | UI: "—" dengan tooltip "Not enough data (not zero)". Excel: sel kosong, bukan 0. | | |
| CBW-TC-074 | BR-17 | SOC awal dan akhir kosong di kolom Total | Positif | Analisis R7 | 1. Cek kolom Total di tab Efficiency. 2. Cek kolom TOTAL di Excel. | — | "SOC at start" dan "SOC at end" kosong di keduanya. | | |

### 2.6 Ekspor

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-075 | FR-48 / AC-48.1, BR-26 | Raw data CSV nonaktif tanpa raw frames | Negatif | Analisis R7 | 1. Klik "Export". | — | "Raw data CSV" nonaktif dengan alasan. | | |
| CBW-TC-076 | FR-48 | Perkiraan ukuran dan pilihan hari | Positif | Analisis R7 | 1. Buka dialog Export. 2. Centang "Time-series CSV". 3. Pilih hanya "14 Sep". | — | Total bertambah di langkah 2 dan berkurang di langkah 3. | | |
| CBW-TC-077 | FR-49 / AC-49.1 | Pembatalan ekspor tanpa file parsial | Negatif | Analisis R7 | 1. Export Excel + Charts ke folder kosong. 2. Klik "Cancel" di toast saat progres < 50%. 3. Buka folder. | — | Ekspor berhenti. Folder tidak berisi file `.xlsx` atau `.zip` setengah jadi. | | |
| CBW-TC-078 | FR-49 / BR-27, NFR-07 | Save to folder dan Download as ZIP di berbagai browser | Positif | Analisis DS-31 di ENV-A dan ENV-C | 1. ENV-A: ekspor ke folder. 2. ENV-A: ekspor sebagai ZIP. 3. ENV-C: buka dialog Export. | DS-31 | Langkah 1–2: file tersimpan. Langkah 3: "Save to a folder" nonaktif dengan alasan; ZIP tersedia. | | |
| CBW-TC-079 | FR-50 / AC-50.1 | Struktur dan isi file sesuai OUTPUT_SPEC | Positif | Analisis R7 | 1. Ekspor Excel + Charts + Time-series CSV ke folder. 2. Bandingkan dengan `OUTPUT_SPEC.md`. | — | Folder `CAN_Result_<waktu>/` dengan file All_Days dan 7 folder tanggal. Nama file, urutan sheet, header kolom, label baris sesuai spesifikasi. | | |
| CBW-TC-080 | FR-50 | Satu hari atau split mati menghasilkan satu set | Positif | Analisis DS-31 (satu hari) dan analisis R7 dengan split mati | 1. Ekspor keduanya. | DS-31 | Tidak ada folder per tanggal; satu set file di folder hasil. | | |
| CBW-TC-081 | FR-51 / AC-51.1, BR-18 | Resolusi sheet dinaikkan saat melewati batas | Batas | Analisis DS-WIDE pada 100 ms | 1. Ekspor Excel + Time-series CSV. 2. Buka sheet Info, TimeSeries, dan CSV. | DS-WIDE | Sheet TimeSeries ≤ 1.000.000 baris pada resolusi lebih kasar dengan catatan di Info. CSV tetap 100 ms. | | |
| CBW-TC-082 | FR-51 / BR-18 | Raw data terlalu besar ditulis ke CSV | Batas | Analisis DS-1D dengan "Keep raw frames" aktif | 1. Ekspor Excel + Raw data CSV. | DS-1D | Sheet Raw Data berisi catatan. `CAN_RawData_*.csv` berisi semua frame (±2,9 juta baris). | | |
| CBW-TC-083 | NFR-12 | File Excel dan CSV kompatibel | Positif | Hasil TC-079 | 1. Buka setiap `.xlsx` di Excel 365. 2. Buka CSV di editor teks. | — | Tidak ada pesan perbaikan di Excel. CSV UTF-8 dengan baris header. | | |
| CBW-TC-084 | NFR-10 | Satu jenis ekspor gagal, lainnya tetap jadi | Negatif | ENV-TEST, flag gagal tulis untuk Charts | 1. Ekspor Excel + Charts. | DS-31 | Excel tersimpan. Charts gagal dengan catatan yang jelas. Riwayat ekspor menandai ekspor sebagai berhasil sebagian. | | |
| CBW-TC-085 | FR-52 / AC-52.1 | Riwayat ekspor | Positif | Dua ekspor sudah dibuat | 1. Buka tab Exports. 2. Buka pohon file ekspor terbaru. 3. Klik "Download again". 4. Hapus ekspor lama. | — | Dua baris, terbaru di atas. Pohon file sesuai isi. Unduhan ulang berhasil. Baris lama hilang. | | |
| CBW-TC-086 | BR-19 | Aturan grafik PNG | Positif | Analisis R7 dengan "Skip charts for constant signals" aktif | 1. Ekspor Charts. 2. Buka ZIP satu hari. 3. Buka satu PNG. | — | Satu PNG per signal tidak konstan (`Chart_<signal>.png`). Sumbu x durasi mulai 0 dengan waktu mulai di label. Garis rata-rata tampil untuk signal dengan Avg line aktif. | | |

### 2.7 Library

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-087 | FR-53 / AC-53.1 | Daftar analisis, pencarian, filter, pilihan | Positif | 5 analisis tersimpan | 1. Cari "Route". 2. Filter vehicle "8 m e-bus". 3. Hapus filter, centang 2 baris. | — | Hasil sesuai pencarian dan filter. Bar "2 selected · Compare · Delete" tampil. | | |
| CBW-TC-088 | FR-54 / AC-54.1 | Hapus analisis membebaskan storage | Positif | Analisis DS-1D dengan raw frames | 1. Catat pemakaian storage. 2. Hapus analisis, konfirmasi. 3. Cek Settings > Storage. | DS-1D | Analisis hilang dari daftar. Pemakaian storage turun sebesar ukuran analisis itu (selisih ≤ 5%). | | |
| CBW-TC-089 | FR-55 / AC-55.1 | Compare dua analisis | Positif | Dua analisis 8 m e-bus | 1. Centang keduanya, klik "Compare". | — | KPI kedua analisis dengan selisih, grafik per hari keduanya, rincian energi keduanya. | | |
| CBW-TC-090 | FR-56 / AC-56.1, BR-24 | Run again memakai ulang setup dan meminta log | Positif | Analisis DS-31 selesai, tab di-reload | 1. Klik "Run again". | DS-31 | DBC, signal, dan pengaturan terisi. Daftar log kosong dengan permintaan memilih file. | | |
| CBW-TC-091 | FR-57 / AC-57.1 | Halaman Vehicles | Positif | 3 vehicle tersimpan | 1. Buka Vehicles. | — | 3 kartu dengan nama, tipe, kapasitas, DBC, template, sparkline, jumlah analisis, dan kartu "+ Add vehicle". | | |
| CBW-TC-092 | FR-58 / AC-58.1 | Pemetaan efisiensi terdeteksi untuk DBC Synland | Positif | — | 1. "Add vehicle", isi nama "Prototype B", kapasitas 280, pilih DBC DS-SYN. | DS-SYN | Peran terisi: `VCU_VehicleSpd`, `B2V_ST2_SOC`, `B2V_ST2_PackInsideVolt`, `B2V_ST2_PackCurrent`, `B2V_TotDischgEnergy`, `B2V_TotChgEnergy`, masing-masing "Auto-detected". Keterangan rincian energi tidak tersedia. | | |
| CBW-TC-093 | FR-58 / AC-58.2, BR-35 | Validasi editor dan efek ubah vehicle ke analisis lama | Batas | Vehicle 8 m e-bus dengan satu analisis selesai | 1. Edit kapasitas menjadi −5. 2. Ubah menjadi 250, simpan. 3. Buka analisis lama. | — | Langkah 1: validasi, "Save vehicle" nonaktif. Langkah 3: analisis lama tetap menampilkan 210 kWh dan angka lamanya. | | |
| CBW-TC-094 | BR-12 | Arah arus dibalik | Edge | Vehicle dengan "Positive = charge" | 1. Jalankan DS-31 dengan vehicle bawaan. 2. Jalankan DS-31 dengan vehicle yang arahnya dibalik. 3. Bandingkan. | DS-31 | Discharge run 2 = regen run 1 dan sebaliknya. | | |
| CBW-TC-095 | FR-59 / AC-59.1, BR-25 | Template built-in tidak bisa diubah | Negatif | Halaman Signal templates | 1. Pilih "Efficiency report". 2. Klik "Duplicate". | — | Tidak ada aksi edit/hapus untuk built-in. Duplikat custom muncul dan bisa diedit. Kecocokan DBC tampil per DBC tersimpan. | | |

### 2.8 Workspace dan sistem

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-096 | FR-60 / AC-60.1 | Home dashboard | Positif | 9 analisis | 1. Buka Home. | — | KPI 30 hari, tren efisiensi per vehicle, daftar vehicle, analisis terbaru. | | |
| CBW-TC-097 | FR-61 / AC-61.1 | Format angka | Positif | Analisis R7 | 1. Settings: format "1.234,5". 2. Buka report. | — | Distance tampil "1.142", efisiensi "1,27". | | |
| CBW-TC-098 | FR-62 / AC-62.1 | Hapus semua raw frames | Positif | Storage berisi raw frames | 1. Settings > Storage → "Clear all raw frames", konfirmasi. 2. Buka report terkait. | — | Raw frames 0 MB. Opsi raw di report dan Export nonaktif dengan alasan. | | |
| CBW-TC-099 | FR-62 / BR-23 | Peringatan kuota storage 80% | Edge | ENV-TEST, flag kuota | 1. Simulasikan pemakaian 81% kuota. 2. Buka aplikasi. | — | Peringatan storage tampil dengan tautan ke Settings > Storage. | | |
| CBW-TC-100 | FR-63 / AC-63.1 | About dan kemampuan browser | Positif | — | 1. Settings > About. | — | Versi aplikasi dan status lima kemampuan browser. | | |
| CBW-TC-101 | FR-64 / AC-64.1 | Command palette | Positif | Report terbuka | 1. Tekan Ctrl+K. 2. Ketik "BMS_Current". 3. Tekan Enter. | — | Tab Signals terbuka dengan `BMS_Current` tampil. | | |
| CBW-TC-102 | FR-65 / AC-65.1 | Panel Help | Positif | Report terbuka | 1. Klik Help. 2. Buka "Why do the two km/kWh values differ?". | — | Panel tampil di samping, report tetap terlihat, jawaban terbuka. | | |
| CBW-TC-103 | FR-66 / AC-66.1, NFR-07 | Browser tanpa kemampuan wajib | Negatif | ENV-TEST, flag tanpa OPFS | 1. Buka aplikasi. | — | Halaman "This browser can't run the local engine" dengan status per kemampuan dan tombol sample report. | | |
| CBW-TC-104 | FR-67 / AC-67.1 | Halaman tidak ditemukan | Negatif | — | 1. Buka `/tidak-ada`. | — | Halaman "Signal lost" dengan tombol ke halaman awal. | | |
| CBW-TC-105 | FR-68 / AC-68.1 | Mobile: landing dan report | Positif | ENV-M, analisis R7 ada di browser ponsel (dari sample report) | 1. Buka landing. 2. Buka report. | — | Landing menampilkan catatan desktop. Report dalam mode baca: KPI 2 kolom, grafik lebar penuh, tanpa aksi proses. | | |
| CBW-TC-106 | FR-69 / AC-69.1 | Tema gelap | Positif | Analisis R7 | 1. Pilih tema Dark. 2. Buka report dan jalankan audit kontras. | — | Isi sama dengan tema terang. Kontras teks ≥ 4,5:1. | | |
| CBW-TC-107 | FR-70 / AC-70.1, NFR-02 | Offline setelah muat pertama | Positif | Aplikasi sudah dibuka sekali | 1. Matikan jaringan (DevTools Offline). 2. Reload. 3. Jalankan DS-31. | DS-31 | Aplikasi terbuka dan proses selesai tanpa jaringan. | | |
| CBW-TC-108 | FR-71 / AC-71.1 | Sample report | Positif | Profil baru | 1. Buka sample report dari landing. | — | Report contoh terbuka dengan label data contoh di header. | | |

### 2.9 Non-fungsional dan perhitungan

| ID TC | Requirement / AC | Judul | Jenis | Prasyarat | Langkah | Data uji | Hasil yang diharapkan | Hasil aktual | Status |
|---|---|---|---|---|---|---|---|---|---|
| CBW-TC-109 | NFR-01, NFR-11, BR-01 | Tidak ada data yang dikirim ke jaringan | Keamanan | DevTools Network terekam sejak landing | 1. Jalankan alur lengkap DS-31 sampai ekspor. 2. Simpan HAR. 3. Periksa header CSP. | DS-31 | Semua request ke origin aplikasi dan hanya aset statis. Tidak ada request POST/PUT, font atau skrip pihak ketiga. CSP tanpa `unsafe-inline` untuk skrip. | | |
| CBW-TC-110 | NFR-03, NFR-04 | Waktu proses dan responsif UI | Kinerja | ENV-REF | 1. Jalankan DS-1D, catat waktu. 2. Jalankan DS-7D dengan Performance panel merekam. | DS-1D, DS-7D | DS-1D ≤ 90 detik. DS-7D ≤ 5 menit. Tidak ada main-thread task > 200 ms. | | |
| CBW-TC-111 | NFR-05 | Memori puncak dan akurasi estimasi | Kinerja | ENV-REF | 1. Catat estimasi di Review untuk DS-7D. 2. Jalankan, catat memori puncak dari Data quality. | DS-7D | Puncak ≤ 1.000 MB. Estimasi berada di −10% s.d. +40% dari puncak terukur. | | |
| CBW-TC-112 | NFR-08 | Alur lengkap dengan keyboard dan audit aksesibilitas | Akses | — | 1. Jalankan alur DS-31 hanya dengan keyboard. 2. Jalankan audit axe di setiap layar. | DS-31 | Semua langkah bisa diselesaikan tanpa mouse, fokus selalu terlihat. Audit tanpa pelanggaran serius atau kritis. | | |
| CBW-TC-113 | NFR-09 | Kesetaraan hasil dengan desktop | Regresi | Hasil desktop untuk data yang sama | 1. Jalankan DS-31, DS-1D, DS-SYN di web dan desktop dengan pengaturan yang sama. 2. Bandingkan Summary dan Efficiency_Daily. | DS-31, DS-1D, DS-SYN | Samples, min, max identik; average selisih relatif ≤ 1e-9; metrik efisiensi dalam ±0,5%. | | |
| CBW-TC-114 | NFR-06 | Kinerja muat awal | Kinerja | Build produksi | 1. Jalankan Lighthouse untuk landing (desktop, 10 Mbps). 2. Cek ukuran bundle awal. | — | LCP ≤ 2 detik. JS awal ≤ 200 KB gzip. Mesin pemroses tidak dimuat sebelum landing tampil. | | |
| CBW-TC-115 | BR-13, BR-14, BR-15 | Aturan jendela efisiensi, charging, dan tengah malam | Regresi | — | 1. Jalankan DS-CHG. 2. Jalankan DS-MID. 3. Bandingkan dengan desktop. | DS-CHG, DS-MID | File charging dibuang, file parkir biasa dihitung. Data DS-MID terbagi ke dua tanggal; efisiensi file masuk tanggal mulai file. Nilai sama dengan desktop (NFR-09). | | |
| CBW-TC-116 | BR-31 | Nilai "semua bit 1" dibuang dan dihitung | Edge | — | 1. Jalankan DS-NA. 2. Buka Data quality dan sheet Info. | DS-NA | 20 nilai tercatat sebagai "not available" dan tidak masuk statistik `BMS_SOC`. | | |
| CBW-TC-117 | BR-24 | Run again tanpa memilih ulang bila izin folder masih ada | Edge | ENV-A, analisis dijalankan dari folder dengan izin dipertahankan | 1. Klik "Run again" tanpa reload. | DS-31 | Log terisi otomatis dari folder yang sama, atau browser meminta izin ulang satu klik. | | |

| CBW-TC-118 | NFR-13 | Anggaran transfer dan tanpa beban server | Kinerja | Build produksi di hosting; profil browser baru; DevTools Network dengan "Disable cache" mati | 1. Buka landing, catat total transfer. 2. Tambahkan DS-31, jalankan analisis, buka report, ekspor; catat request selama langkah ini. 3. Tutup tab, buka lagi landing, catat transfer. | DS-31 | Langkah 1 + chunk engine, report, dan ekspor ≤ 1 MB terkompresi. Langkah 2: tidak ada request selama proses dan ekspor. Langkah 3: ≤ 50 KB. Tidak ada request ke API atau origin lain. | | |
| CBW-TC-119 | NFR-14, NFR-16 | Tanpa polling dan hemat saat idle | Kinerja | Analisis DS-31 baru selesai | 1. Biarkan tab di report selama 60 detik tanpa interaksi sambil merekam Performance panel. 2. Cek daftar worker di DevTools setelah 30 detik. | DS-31 | Tidak ada timer berkala atau aktivitas skrip berulang. CPU tab ≤ 1%. Worker engine sudah berhenti. | | |
| CBW-TC-120 | NFR-15 | Satu engine untuk semua tab | Edge | Dua tab aplikasi terbuka | 1. Tab A: jalankan DS-1D. 2. Tab B: coba jalankan DS-31. 3. Tunggu tab A selesai, ulangi langkah 2. | DS-1D, DS-31 | Langkah 2: tab B menampilkan "Processing in another tab" dan "Run analysis" nonaktif. Langkah 3: tab B bisa memproses. Daftar Analyses di tab B memuat hasil tab A tanpa reload. | | |

---

## 3. Matriks keterlacakan

| Requirement | Acceptance criteria | Aturan bisnis | Test case | Cakupan |
|---|---|---|---|---|
| CBW-FR-01 | AC-01.1 | — | TC-001 | Lengkap |
| CBW-FR-02 | AC-02.1, AC-02.2 | — | TC-002, TC-003, TC-004 | Lengkap |
| CBW-FR-03 | AC-03.1 | BR-03 | TC-005, TC-006 | Lengkap |
| CBW-FR-04 | AC-04.1 | BR-02, BR-03, BR-04 | TC-007, TC-008 | Lengkap |
| CBW-FR-05 | AC-05.1 | BR-34 | TC-009, TC-025 | Lengkap |
| CBW-FR-06 | AC-06.1, AC-06.2 | BR-10, BR-11 | TC-010, TC-011 | Lengkap |
| CBW-FR-07 | AC-07.1 | — | TC-012 | Lengkap |
| CBW-FR-08 | AC-08.1 | — | TC-013 | Lengkap |
| CBW-FR-09 | AC-09.1 | — | TC-014 | Lengkap |
| CBW-FR-10 | AC-10.1 | BR-08 | TC-015 | Lengkap |
| CBW-FR-11 | AC-11.1 | BR-09 | TC-016, TC-017 | Lengkap |
| CBW-FR-12 | AC-12.1, AC-12.2 | BR-05 | TC-018, TC-019, TC-020 | Lengkap |
| CBW-FR-13 | AC-13.1 | BR-32 | TC-021, TC-022, TC-023 | Lengkap |
| CBW-FR-14 | AC-14.1 | — | TC-024 | Lengkap |
| CBW-FR-15 | AC-15.1 | BR-25 | TC-026 | Lengkap |
| CBW-FR-16 | AC-16.1 | — | TC-027, TC-028, TC-036 | Lengkap |
| CBW-FR-17 | AC-17.1 | BR-08, BR-30 | TC-029 | Lengkap |
| CBW-FR-18 | AC-18.1 | — | TC-030 | Lengkap |
| CBW-FR-19 | AC-19.1 | — | TC-031 | Lengkap |
| CBW-FR-20 | AC-20.1 | BR-10 | TC-032 | Lengkap |
| CBW-FR-21 | AC-21.1 | — | TC-033 | Lengkap |
| CBW-FR-22 | AC-22.1 | BR-25 | TC-034, TC-035 | Lengkap |
| CBW-FR-23 | AC-23.1 | BR-29 | TC-037 | Lengkap |
| CBW-FR-24 | AC-24.1 | — | TC-038 | Lengkap |
| CBW-FR-25 | AC-25.1 | BR-07 | TC-039, TC-040 | Lengkap |
| CBW-FR-26 | AC-26.1, AC-26.2 | BR-10, BR-11 | TC-041, TC-042 | Lengkap |
| CBW-FR-27 | AC-27.1 | BR-26 | TC-043 | Lengkap |
| CBW-FR-28 | AC-28.1 | — | TC-044 | Lengkap |
| CBW-FR-29 | AC-29.1, AC-29.2 | BR-06, BR-07 | TC-045, TC-046 | Lengkap |
| CBW-FR-30 | AC-30.1 | — | TC-047 | Lengkap |
| CBW-FR-31 | AC-31.1 | — | TC-048, TC-056 | Lengkap |
| CBW-FR-32 | AC-32.1 | — | TC-049, TC-050 | Lengkap |
| CBW-FR-33 | AC-33.1 | — | TC-051 | Lengkap |
| CBW-FR-34 | AC-34.1 | BR-28 | TC-052 | Lengkap |
| CBW-FR-35 | AC-35.1 | BR-06 | TC-053 | Lengkap |
| CBW-FR-36 | AC-36.1 | — | TC-054 | Lengkap |
| CBW-FR-37 | AC-37.1 | — | TC-055 | Lengkap |
| CBW-FR-38 | AC-38.1 | — | TC-057 | Lengkap |
| CBW-FR-39 | AC-39.1 | BR-15 | TC-058 | Lengkap |
| CBW-FR-40 | AC-40.1 | BR-21 | TC-059 | Lengkap |
| CBW-FR-41 | AC-41.1 | BR-14, BR-20 | TC-060, TC-061 | Lengkap |
| CBW-FR-42 | AC-42.1 | BR-16, BR-17 | TC-062, TC-063 | Lengkap |
| CBW-FR-43 | AC-43.1 | BR-11 | TC-064, TC-065 | Lengkap |
| CBW-FR-44 | AC-44.1 | BR-26 | TC-066, TC-067, TC-068 | Lengkap |
| CBW-FR-45 | AC-45.1 | BR-19 | TC-069, TC-070 | Lengkap |
| CBW-FR-46 | AC-46.1 | BR-22, BR-31, BR-34 | TC-025, TC-071, TC-072 | Lengkap |
| CBW-FR-47 | AC-47.1 | BR-16 | TC-073 | Lengkap |
| CBW-FR-48 | AC-48.1 | BR-26, BR-27 | TC-075, TC-076 | Lengkap |
| CBW-FR-49 | AC-49.1 | BR-27 | TC-077, TC-078 | Lengkap |
| CBW-FR-50 | AC-50.1 | BR-15, BR-16, BR-17, BR-19 | TC-079, TC-080, TC-086 | Lengkap |
| CBW-FR-51 | AC-51.1 | BR-18 | TC-081, TC-082 | Lengkap |
| CBW-FR-52 | AC-52.1 | — | TC-085 | Lengkap |
| CBW-FR-53 | AC-53.1 | — | TC-087 | Lengkap |
| CBW-FR-54 | AC-54.1 | — | TC-088 | Lengkap |
| CBW-FR-55 | AC-55.1 | BR-21 | TC-089 | Lengkap |
| CBW-FR-56 | AC-56.1 | BR-24 | TC-090, TC-117 | Lengkap |
| CBW-FR-57 | AC-57.1 | — | TC-091 | Lengkap |
| CBW-FR-58 | AC-58.1, AC-58.2 | BR-10, BR-12, BR-35 | TC-092, TC-093, TC-094 | Lengkap |
| CBW-FR-59 | AC-59.1 | BR-25 | TC-095 | Lengkap |
| CBW-FR-60 | AC-60.1 | — | TC-096 | Lengkap |
| CBW-FR-61 | AC-61.1 | BR-06 | TC-097 | Lengkap |
| CBW-FR-62 | AC-62.1 | BR-23 | TC-098, TC-099 | Lengkap |
| CBW-FR-63 | AC-63.1 | BR-33 | TC-100 | Lengkap |
| CBW-FR-64 | AC-64.1 | — | TC-101 | Lengkap |
| CBW-FR-65 | AC-65.1 | — | TC-102 | Lengkap |
| CBW-FR-66 | AC-66.1 | BR-33 | TC-103 | Lengkap |
| CBW-FR-67 | AC-67.1 | — | TC-104 | Lengkap |
| CBW-FR-68 | AC-68.1 | — | TC-105 | Lengkap |
| CBW-FR-69 | AC-69.1 | — | TC-106 | Lengkap |
| CBW-FR-70 | AC-70.1 | — | TC-107 | Lengkap |
| CBW-FR-71 | AC-71.1 | — | TC-108 | Lengkap |
| CBW-NFR-01 | — | BR-01 | TC-109 | Lengkap |
| CBW-NFR-02 | — | — | TC-107 | Lengkap |
| CBW-NFR-03 | — | — | TC-110 | Lengkap |
| CBW-NFR-04 | — | — | TC-110 | Lengkap |
| CBW-NFR-05 | — | — | TC-111 | Lengkap |
| CBW-NFR-06 | — | — | TC-114 | Lengkap |
| CBW-NFR-07 | — | BR-27, BR-33 | TC-078, TC-103 | Lengkap |
| CBW-NFR-08 | — | — | TC-036, TC-112 | Lengkap |
| CBW-NFR-09 | — | BR-13, BR-14, BR-15 | TC-113, TC-115 | Lengkap |
| CBW-NFR-10 | — | — | TC-049, TC-084 | Lengkap |
| CBW-NFR-11 | — | — | TC-109 | Lengkap |
| CBW-NFR-12 | — | — | TC-083 | Lengkap |
| CBW-NFR-13 | — | BR-01 | TC-118 | Lengkap |
| CBW-NFR-14 | — | — | TC-119 | Lengkap |
| CBW-NFR-15 | — | — | TC-120 | Lengkap |
| CBW-NFR-16 | — | — | TC-119 (+ review kode) | Lengkap |

Aturan bisnis yang diuji langsung lewat TC sendiri: BR-02 (TC-008), BR-09 (TC-017), BR-12 (TC-094), BR-13–15 (TC-115), BR-17 (TC-074), BR-19 (TC-086), BR-20 (TC-061), BR-24 (TC-090, TC-117), BR-31 (TC-116), BR-32 (TC-022), BR-34 (TC-025).

### Ringkasan cakupan

| Ukuran | Jumlah | Punya TC | Persen |
|---|---|---|---|
| Requirement fungsional (FR) | 71 | 71 | 100% |
| Acceptance criteria (AC) | 77 | 77 | 100% |
| Requirement non-fungsional (NFR) | 16 | 16 | 100% |
| Aturan validasi dan batas dengan TC negatif atau batas (BR-02, 03, 04, 05, 07, 09, 18, 19, 20, 25, 26, 27, 34) | 13 | 13 | 100% |
| Total test case | 120 | — | — |

Catatan: aplikasi tidak memiliki login dan peran, sehingga test case akses berbasis peran (tanpa login, peran salah, data milik user lain) tidak berlaku. Pengganti untuk kerahasiaan data adalah TC-072 dan TC-109.
