# Dokumen Requirement (PRD) — CANBus Processor Web

| ID dokumen | REQ-CBW |
|---|---|
| Versi | v0.3 |
| Tanggal | 2026-12-08 |
| Status | Living document. Proyek portofolio pribadi: asumsi CBW-A-nn berlaku sebagai keputusan sampai diubah, dokumen diperbarui sambil jalan. |
| Disusun oleh | Pemilik proyek (draf dibantu Claude) |
| Sumber | Business Solution dari pemilik produk, sesi desain 2026-12-07 s.d. 2026-12-08; aplikasi desktop `canbus_processor.py` (versi 2026-12-07); desain final Stitch (`design/`) |
| Prioritas | R1 = MVP portofolio, R2 = penyempurnaan (kolom "Rilis" di bagian C). |
| Dokumen terkait | `TEST_CASES.md` (test case dan matriks keterlacakan), `OUTPUT_SPEC.md` (format file keluaran), `DESIGN_HANDOFF.md` (peta layar), `TDD.md` (rancangan teknis awal) |

Kode fitur: **CBW** (CANBus Web). Skema ID: `CBW-FR-nn` requirement fungsional, `CBW-BR-nn` aturan bisnis, `CBW-NFR-nn` requirement non-fungsional, `CBW-AC-nn.m` acceptance criteria, `CBW-TC-nnn` test case, `CBW-Q-nn` pertanyaan terbuka, `CBW-A-nn` asumsi, `CBW-OOS-nn` di luar cakupan.

---

## A. Latar masalah dan tujuan

### Business Solution (kutipan apa adanya)

> "jadi ini adalah desktop app untuk convert data raw canbus (asc dan dbc) menjadi data analitikal dalam fomrat excel dan analitikal chart. nah rencananya aku pengen bikin versi web nya."

> "aku ingin ada segi estetiknya tapi not too much karena aku ngga ingin membenai website nya secara berlebihan karena pemrosesan data canbus akan dilakukan oleh client."

> "aku rencana pengen mendisplay chart nya langsung di website tapi tetap dengan opsi untuk mendownload excel dan chart aslinay"

> "aku cuma perlu landing page yang to the point nih masukin file asc dan dbc dengan keterangan kalo ini adlaha website untuk proses data canbus."

### Masalah user (fakta dari aplikasi desktop dan dokumentasinya)

1. Aplikasi desktop hanya berjalan di Windows 10/11 dan butuh instalasi Python, virtual environment, dan 7 langkah perintah di Command Prompt (`USER_GUIDE.md` bagian 3). Pengguna tanpa latar pemrograman harus melewati langkah ini sebelum bisa memproses data.
2. Hasil desktop hanya berupa file (Excel, ZIP berisi PNG, CSV). Untuk melihat grafik, pengguna harus membuka ZIP atau Excel secara terpisah. Tidak ada tampilan interaktif.
3. Kapasitas baterai harus diketik ulang setiap kali proses (nilai bawaan 210 kWh hanya benar untuk bus 8 m data uji). Salah isi membuat km/kWh berbasis SOC salah (`USER_GUIDE.md` 7.2).
4. Opsi efisiensi pernah nonaktif tanpa penjelasan untuk DBC lain (CHANGELOG v1.5, masalah 1).

### Tujuan fitur

Versi web dari CANBus Processor yang:
- memproses log CAN (`.asc`) dengan DBC (`.dbc`) **seluruhnya di browser pengguna**, tanpa instalasi dan tanpa mengunggah file;
- menampilkan hasil analitik (efisiensi km/kWh, energi, signal) sebagai grafik interaktif langsung di website;
- tetap menyediakan unduhan Excel, grafik PNG, dan CSV dengan format yang sama dengan aplikasi desktop;
- ringan: tampilan tidak boleh mengambil CPU, GPU, atau memori dari mesin pemroses.

### Pengguna yang terlibat

| Peran | Keterangan |
|---|---|
| Engineer / analis kendaraan | Pengguna utama. Memproses log uji jalan, membaca efisiensi, mengekspor laporan. Banyak yang bukan programmer. |
| Pemilik proyek | Pengembang dan pemilik portofolio; menetapkan cakupan dan keputusan di bagian Q. |

Aplikasi tidak memiliki akun atau peran login (CBW-A-01). Semua pengguna yang membuka aplikasi memiliki kemampuan yang sama, dan datanya hanya tersimpan di browser masing-masing.

### Ukuran keberhasilan

Belum ditetapkan pemilik produk (CBW-Q-07).

### Istilah penting

| Istilah | Arti di seluruh dokumen |
|---|---|
| Analysis (analisis) | Satu kali proses: satu DBC, sekumpulan file ASC, pilihan signal, pengaturan, dan hasilnya (report). |
| Report | Halaman hasil analisis dengan tab Overview, Efficiency, Energy, Signals, Data quality, Exports. |
| Vehicle profile | Data kendaraan yang disimpan di browser: nama, tipe, kapasitas baterai, DBC bawaan, template bawaan, pemetaan signal efisiensi, arah arus. |
| Signal template | Daftar nama signal yang disimpan untuk dipakai ulang. Ada template bawaan (built-in) dan template buatan pengguna (custom). |
| Detail level | Resolusi waktu rata-rata untuk time series, grafik, dan ekspor (desktop: "Time resolution (average per)"). Pilihan: Standard (Auto, minimal 1 s), High detail (100 ms), Custom. |
| Feasibility check | Perkiraan memori dan waktu sebelum proses, beserta status boleh/tidaknya proses dijalankan (desktop: "Input Size Check"). |
| Efficiency window | Rentang waktu per hari dari gerak pertama sampai gerak terakhir; waktu parkir dihitung, waktu charging dibuang (`USER_GUIDE.md` 7.2). |
| Sample file | Satu file ASC berukuran median yang dibaca lebih dulu untuk estimasi dan pengecekan DBC. |
| Raw frames | Setiap frame CAN dari signal terpilih pada timestamp aslinya, tanpa dirata-ratakan. |
| Browser storage | Penyimpanan lokal browser (IndexedDB dan Origin Private File System) tempat analisis, vehicle profile, template, dan DBC disimpan. |
| Frame desain (F-nn) | Layar di desain final, misalnya F04 = "Files, ready". Peta lengkap ada di `DESIGN_HANDOFF.md`. |

---

## B. Alur pengguna

Hanya ada satu peran: pengguna. Nomor frame merujuk ke desain final.

### B.1 Alur utama (berhasil)

1. Pengguna membuka aplikasi dan melihat landing page (F01).
2. Pengguna memilih file DBC dan log ASC lewat "Select files", "Select folder", atau drag-and-drop ke halaman. Saat file diseret, overlay tampil (F02).
3. Sistem memindai file (F03): membaca DBC dan header setiap log.
4. Sistem menampilkan ringkasan file (F04): info DBC, pemetaan signal efisiensi, ringkasan log, kalender hari terekam, folder, ID yang tidak dikenal DBC, dan vehicle profile yang cocok.
5. Pengguna menekan "Continue" dan memilih signal (F10): memilih template, lalu menambah atau mengurangi signal. Pengguna dapat membuka detail signal (F12).
6. Pengguna mengatur analisis (F13): nama, vehicle, detail level, perhitungan, split per hari, opsi lanjutan.
7. Pengguna meninjau ringkasan dan feasibility check (F15), lalu menekan "Run analysis".
8. Sistem memproses data dan menampilkan progres (F17).
9. Sistem menampilkan report tab Overview (F00). Pengguna berpindah ke tab Efficiency (F22), Energy (F23), Signals (F24), Data quality (F25).
10. Pengguna membuka dialog Export (F26), memilih isi ekspor, lalu menyimpan ke folder atau mengunduh ZIP. Riwayat ekspor tampil di tab Exports (F27).

### B.2 Alur alternatif dan gagal

| No | Kondisi | Perilaku | Frame |
|---|---|---|---|
| 1 | DBC tidak bisa dibaca | Kartu DBC merah dengan pesan dan nomor baris bila ada; "Continue" nonaktif | F06 |
| 2 | Log sudah ada, DBC belum | Slot DBC kosong, pilihan DBC tersimpan; "Continue" nonaktif | F09 |
| 3 | Jumlah file atau ukuran melewati batas | Kartu log merah dengan saran; "Continue" nonaktif | F07 |
| 4 | Sebagian besar ID log tidak ada di DBC | Peringatan amber; tombol menjadi "Continue anyway" | F08 |
| 5 | File berformat lain atau duplikat ikut terpilih | File dilewati, dihitung, dan bisa dilihat daftarnya | F04 (catatan) |
| 6 | Signal wajib efisiensi dibuang | Peringatan amber di panel seleksi dengan tombol "Add it back" | F11 |
| 7 | DBC tidak punya signal rincian energi | Toggle "Energy breakdown" nonaktif dengan alasan | F14 |
| 8 | Estimasi memori melebihi anggaran | Feasibility merah, saran dengan tombol "Apply", "Run analysis" nonaktif | F16 |
| 9 | Pengguna membatalkan proses | Dialog konfirmasi, lalu status Cancelled | F38, F20 |
| 10 | Memori tab hampir habis saat proses | Proses dihentikan, status Stopped dengan saran | F18 |
| 11 | Tidak ada data yang cocok dengan signal terpilih | Status No data dengan kemungkinan penyebab | F19 |
| 12 | Proses selesai dengan catatan | Status amber "Completed with notes (n)" dengan banner | F21 |
| 13 | Pengguna menutup tab atau pindah halaman saat proses | Peringatan sebelum keluar | — |
| 14 | Browser tidak mendukung kemampuan wajib | Halaman Unsupported browser | F40 |
| 15 | Pengguna kembali lagi | Landing menampilkan DBC tersimpan dan analisis terbaru | F05 |
| 16 | Pengguna menjalankan ulang analisis | Setup lama dipakai ulang; file sumber dipilih ulang | — |

---

## C. Requirement fungsional

Kolom **Rilis**: R1 = MVP portofolio, R2 = penyempurnaan berikutnya. Kolom **Frame** merujuk ke desain final.

### C.1 Landing dan input file

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-01 | Sistem harus menampilkan landing page berisi judul "Process CAN bus data", satu kalimat penjelasan bahwa website ini memproses data CAN bus menjadi Excel, chart, dan efisiensi, tombol "Select files" dan "Select folder", petunjuk drop, chip kebutuhan "DBC file" dan "ASC logs", dan kalimat privasi. Landing tidak berisi hero image, screenshot produk, section fitur, testimoni, atau FAQ. | F01 | R1 | Business Solution (landing to the point) |
| CBW-FR-02 | Sistem harus menerima file lewat pemilih file (banyak file), pemilih folder (termasuk subfolder), dan drag-and-drop file atau folder di area mana pun pada halaman Files. Selama file diseret di atas halaman, sistem harus menampilkan overlay "Drop files to add them". | F01, F02 | R1 | Desktop: Add ASC Files, Add Folder |
| CBW-FR-03 | Ketika pengguna menambahkan file `.zip`, sistem harus membaca file `.asc` dan `.dbc` di dalamnya tanpa meminta pengguna mengekstrak ZIP. | F01 | R1 | Desktop: Add ZIP |
| CBW-FR-04 | Ketika file ditambahkan, sistem harus mengelompokkan file menurut jenis (CBW-BR-03), melewati file berjenis lain dan file duplikat (CBW-BR-04), lalu menampilkan jumlah file yang dilewati beserta daftar nama dan alasannya. | F04 | R1 | — |
| CBW-FR-05 | Ketika file ditambahkan, sistem harus memindai DBC dan header setiap log, menampilkan progres "Scanning logs… n of N files", dan menonaktifkan "Continue" sampai pemindaian selesai. | F03 | R1 | — |
| CBW-FR-06 | Ketika DBC berhasil dibaca, sistem harus menampilkan nama file, jumlah signal, jumlah message, jumlah signal yang tidak didukung (dapat diklik untuk melihat daftarnya), encoding teks, status "Efficiency-ready" beserta signal yang dipetakan ke setiap peran efisiensi (CBW-BR-10), dan status ketersediaan rincian energi (CBW-BR-11). | F04 | R1 | Desktop `load_dbc`, CHANGELOG v1.5 |
| CBW-FR-07 | Jika DBC tidak bisa dibaca, maka sistem harus menampilkan kartu DBC berstatus error dengan pesan penyebab (termasuk nomor baris bila tersedia), tombol "Choose another DBC", dan menonaktifkan "Continue" dengan alasan "Fix the DBC file to continue". Log yang sudah ditambahkan tetap tersimpan. | F06 | R1 | — |
| CBW-FR-08 | Selama log sudah ditambahkan tetapi DBC belum ada, sistem harus menampilkan slot DBC kosong dengan tombol "Select DBC" dan pilihan DBC tersimpan, serta menonaktifkan "Continue" dengan alasan "Add a DBC file to continue". | F09 | R1 | — |
| CBW-FR-09 | Ketika log selesai dipindai, sistem harus menampilkan jumlah file, total ukuran, perkiraan jumlah baris, jenis CAN, rentang tanggal, kalender bulan dengan intensitas jam terekam per hari, dan daftar folder beserta jumlah file. | F04 | R1 | — |
| CBW-FR-10 | Ketika DBC dan log tersedia, sistem harus menjalankan pengecekan sample file (CBW-BR-08) dan menampilkan CAN ID di sample file yang tidak ada di DBC, dengan penjelasan bahwa signal dari ID tersebut dilewati. | F04 | R1 | Desktop "Sample file check" |
| CBW-FR-11 | Jika porsi CAN ID sample file yang dikenal DBC di bawah ambang (CBW-BR-09), maka sistem harus menampilkan peringatan "Only x of y CAN IDs in your logs are in this DBC" dengan tombol "Choose another DBC" dan "Continue anyway". | F08 | R1 | — |
| CBW-FR-12 | Jika jumlah file ASC atau total ukuran melewati batas (CBW-BR-05), maka sistem harus menampilkan kartu log berstatus blocked dengan angka dan batasnya, saran pengurangan (pilih rentang tanggal atau hapus folder), dan menonaktifkan "Continue". | F07 | R1 | Desktop `MAX_FILES`, `MAX_INPUT_GB` |
| CBW-FR-13 | Ketika DBC yang ditambahkan sama dengan DBC bawaan sebuah vehicle profile (CBW-BR-32), sistem harus menerapkan vehicle profile tersebut dan menampilkan "Matched by DBC" dengan tautan "Change". Sistem juga harus menawarkan DBC tersimpan sebagai chip "Or use a saved DBC" di landing (pengguna lama) dan di slot DBC kosong. | F04, F05, F09 | R1 | — |
| CBW-FR-14 | Sistem harus memungkinkan pengguna menambah file lagi, mengganti DBC, menghapus DBC, menghapus folder dari daftar, dan mengosongkan semua log sebelum melanjutkan. | F04, F07 | R1 | Desktop "Clear Files" |

### C.2 Pemilihan signal

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-15 | Sistem harus menampilkan baris template signal (built-in dan custom) dengan jumlah signal masing-masing. Ketika pengguna memilih template, sistem harus mengganti pilihan signal dengan isi template. Ketika pilihan diubah setelah template dipilih, sistem harus menampilkan tag "Modified" pada template itu. | F10, F11 | R1 | Desktop "Standard EV Preset" |
| CBW-FR-16 | Sistem harus menampilkan daftar kategori signal beserta jumlahnya (termasuk "All" dan "Selected"), kolom pencarian berdasarkan nama signal, nama message, satuan, atau CAN ID, filter satuan dan rate, serta toggle "Only signals found in logs" dan "Hide unsupported". | F10 | R1 | Desktop Search |
| CBW-FR-17 | Sistem harus menampilkan setiap signal sebagai baris berisi checkbox persegi, nama signal, deskripsi dari DBC, nama message, satuan (CBW-BR-30), rate dari sample file, dan sparkline dari sample file. Signal yang tidak muncul di sample file diberi tag "No data in sample". Signal yang dipakai efisiensi diberi badge "Used for efficiency". | F10 | R1 | — |
| CBW-FR-18 | Sistem harus menampilkan signal yang tidak bisa didecode (definisi DBC bermasalah) sebagai baris nonaktif dengan ikon kunci dan alasan pada tooltip, dan tidak mengizinkannya dipilih. | F10 | R1 | Desktop baris abu-abu, `signal_problem` |
| CBW-FR-19 | Sistem harus menampilkan panel "Your selection" berisi jumlah signal dan message terpilih, estimasi memori dan waktu untuk data pengguna yang diperbarui setiap kali pilihan berubah, status kesiapan efisiensi, daftar signal terpilih per kategori dengan tombol hapus, dan tombol "Save as template". | F10 | R1 | Desktop Input Size Check |
| CBW-FR-20 | Jika signal yang wajib untuk sebuah peran efisiensi tidak dipilih, maka sistem harus menampilkan peringatan amber yang menyebut signal dan perhitungan yang terdampak, dengan tombol "Add it back". | F11 | R1 | CHANGELOG v1.5 masalah 1 |
| CBW-FR-21 | Ketika pengguna membuka detail signal, sistem harus menampilkan drawer berisi nama, deskripsi, badge peran dan rate, checkbox "Include in analysis", grafik preview dari sample file dengan min, rata-rata, maks, dan jumlah frame, definisi DBC (message, CAN ID dan jenisnya, sender, start bit, length, byte order, factor, offset, unit, range), value table bila ada, toggle "Average line on charts", serta tombol signal sebelumnya dan berikutnya. | F12 | R1 | Desktop kolom Avg Line |
| CBW-FR-22 | Ketika pengguna menekan "Save as template" dan mengisi nama, sistem harus menyimpan daftar nama signal terpilih sebagai template custom di browser storage dan menampilkannya di baris template. | F10 | R1 | Desktop save selection `.json` |

### C.3 Pengaturan analisis

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-23 | Sistem harus mengisi nama analisis secara otomatis (CBW-BR-29) dan mengizinkan pengguna mengubahnya. Nama tidak boleh kosong. | F13 | R1 | — |
| CBW-FR-24 | Sistem harus menampilkan vehicle profile sebagai kartu pilihan beserta kapasitas baterainya, kartu "+ New vehicle", dan tautan untuk mengubah kapasitas baterai. Kapasitas baterai wajib berupa angka lebih dari 0. | F13 | R1 | Desktop "Battery capacity (kWh)" |
| CBW-FR-25 | Sistem harus menampilkan pilihan detail level "Standard · 1 s", "High detail · 100 ms", dan "Custom" (CBW-BR-07), masing-masing dengan perkiraan memori dan waktu untuk data pengguna. Pilihan yang tidak muat anggaran memori ditandai merah dengan teks penjelasan. | F13 | R1 | Desktop "Time resolution" |
| CBW-FR-26 | Sistem harus menampilkan toggle "Calculate efficiency (km/kWh)" dan "Energy breakdown (motor vs accessories, running hours)". Jika DBC tidak memiliki signal yang dibutuhkan (CBW-BR-10, CBW-BR-11), maka toggle terkait harus nonaktif dengan alasan yang terlihat di bawahnya. Ketika "Calculate efficiency" dimatikan, "Energy breakdown" juga harus nonaktif. | F13, F14 | R1 | CHANGELOG v1.5 |
| CBW-FR-27 | Sistem harus menampilkan toggle "Split report by day" dengan keterangan jumlah hari data, dan bagian "Advanced" berisi "Keep raw frames for raw data export" (dengan perkiraan ruang penyimpanan) dan "Skip charts for constant signals". | F13, F14 | R1 | Desktop "Split results by day", "No chart for constant signals" |

### C.4 Review dan menjalankan analisis

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-28 | Sistem harus menampilkan ringkasan semua pilihan (nama, vehicle, file, signal, detail level, perhitungan, report) dengan tautan "Edit" yang membuka langkah terkait. | F15 | R1 | — |
| CBW-FR-29 | Sistem harus menampilkan feasibility check berisi gauge memori terhadap anggaran (CBW-BR-06) dan perkiraan waktu. Jika estimasi melebihi anggaran, maka sistem harus menampilkan status merah, minimal satu saran yang muat beserta perkiraannya dengan tombol "Apply", dan menonaktifkan "Run analysis". Ketika saran diterapkan, sistem harus menghitung ulang feasibility. | F15, F16 | R1 | Desktop kotak merah |
| CBW-FR-30 | Ketika pengguna menekan "Run analysis", sistem harus menyimpan setup analisis, memulai proses, dan membuka halaman analisis. | F15, F17 | R1 | — |

### C.5 Proses

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-31 | Selama proses berjalan, sistem harus menampilkan daftar tahap dengan status dan durasi, progress bar total, waktu berjalan, perkiraan sisa waktu, memori terpakai, kecepatan (file/s), panel log yang bisa dibuka, dan persentase progres di judul tab browser. | F17 | R1 | Desktop bagian 5 Progress |
| CBW-FR-32 | Ketika pengguna menekan "Cancel", sistem harus meminta konfirmasi. Ketika pembatalan dikonfirmasi, sistem harus menghentikan proses, tidak menyimpan hasil parsial, dan menampilkan status "Cancelled" dengan tombol "Run again" dan "Edit setup". | F38, F20 | R1 | Desktop CANCEL |
| CBW-FR-33 | Selama proses berjalan, jika pengguna menutup tab, me-reload, atau berpindah halaman di dalam aplikasi, maka sistem harus menampilkan peringatan bahwa proses akan berhenti. | F17 | R1 | — |
| CBW-FR-34 | Pada toggle "Notify me when done" yang aktif dan izin notifikasi browser yang diberikan, sistem harus mengirim notifikasi browser ketika proses selesai, gagal, atau dihentikan. | F17 | R1 | — |
| CBW-FR-35 | Jika memori yang dipakai proses mendekati batas aman (CBW-BR-06), maka sistem harus menghentikan proses sebelum tab crash, menampilkan status "Stopped" dengan penjelasan dan saran yang bisa diklik, serta tombol "Back to setup" dan "Copy log". | F18 | R1 | Desktop MemoryGuard |
| CBW-FR-36 | Jika tidak ada data di file ASC yang cocok dengan signal terpilih, maka sistem harus menampilkan status "No data" dengan kemungkinan penyebab dan tombol "Change signals" serta "Choose another DBC". | F19 | R1 | Desktop NoDataError |
| CBW-FR-37 | Jika proses selesai dengan catatan (misalnya resolusi dinaikkan, frame bertimestamp rusak, data disimpan sebagai CSV), maka sistem harus menampilkan status amber "Completed with notes (n)" dan banner berisi setiap catatan dengan tautan ke tab Data quality. | F21 | R1 | Desktop "Completed with notes" |

### C.6 Report

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-38 | Sistem harus menampilkan header report berisi nama analisis, status, vehicle dan kapasitas baterai, rentang tanggal, jumlah file, template dan jumlah signal, durasi proses, serta tombol "Export", "Run again", dan menu "…" (Rename, Delete). | F00 | R1 | — |
| CBW-FR-39 | Sistem harus menampilkan chip cakupan hari ("All days" dan satu chip per tanggal). Ketika chip dipilih, isi tab Overview, Efficiency, Energy, dan Signals harus hanya memakai data hari tersebut. | F00, F24 | R1 | Desktop split per hari |
| CBW-FR-40 | Sistem harus menampilkan kartu KPI Overview: Efficiency (V × I) dalam km/kWh, Distance dalam km, Net energy dalam kWh dengan regen dan porsinya, dan SoH estimate dalam % dengan efisiensi metode SOC. Ketika analisis pembanding dipilih di "Compare with", kartu Efficiency harus menampilkan selisih dalam %. | F00 | R1 | `Efficiency_Daily` |
| CBW-FR-41 | Sistem harus menampilkan di Overview: grafik "Efficiency per day" (batang V × I dengan sumbu y mulai 0, titik metode SOC, dan garis rata-rata), kartu "Insights" (CBW-BR-20), diagram "Where the energy went", kartu "Running hours", dan timeline "Efficiency window" per hari (CBW-BR-14). | F00 | R1 | Business Solution (chart di website) |
| CBW-FR-42 | Sistem harus menampilkan tab Efficiency berisi tampilan "Daily" (tabel dengan baris yang sama seperti sheet `Efficiency_Daily` dan kolom per tanggal plus "Total") dan "Per file" (tabel seperti sheet `Efficiency_PerFile`), scatter "Distance vs energy per file", serta tombol "Copy table" dan "Download Excel". | F22 | R1 | `OUTPUT_SPEC.md` |
| CBW-FR-43 | Sistem harus menampilkan tab Energy berisi KPI discharge, regen, net energy, dan energy per km; grafik energi harian bertumpuk (traksi, aksesoris, rugi-rugi, regen di bawah 0); donut "Accessories and losses"; grafik daya baterai per hari; dan tabel jam nyala per hari. Jika rincian energi tidak dihitung, maka bagian rincian harus diganti keterangan alasannya. | F23 | R1 | Desktop Energy breakdown |
| CBW-FR-44 | Sistem harus menampilkan tab Signals berisi daftar signal yang bisa disembunyikan, tata letak "Stacked" dan "Overlay", pilihan rentang (Full day, 1 h, 10 min), zoom dengan brush, crosshair yang sinkron di semua grafik dengan tooltip nilai, statistik per grafik (min, avg, max, samples), toggle "Avg line" per grafik, dan toggle "Show raw frames when zoomed in" (CBW-BR-26). | F24 | R1 | Business Solution (chart interaktif) |
| CBW-FR-45 | Sistem harus menyediakan menu di setiap kartu grafik untuk "Download PNG (report style)", "Download SVG", "Copy image", dan "Download data (CSV, visible range)". | F00, F24 | R1 | Business Solution (unduh chart) |
| CBW-FR-46 | Sistem harus menampilkan tab Data quality berisi skor data health (CBW-BR-22), kartu pengecekan (files, frames, timestamps, DBC coverage, signals with data, efficiency inputs), strip cakupan data per hari, dan "Run details" dengan tombol "Copy diagnostics". | F25 | R1 | Desktop sheet Info |
| CBW-FR-47 | Sistem harus menampilkan nilai yang tidak bisa dihitung sebagai "—" dengan tooltip "Not enough data (not zero)" di semua kartu, tabel, dan tooltip grafik. | F00, F22 | R1 | `USER_GUIDE.md` 7.2 |

### C.7 Ekspor

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-48 | Ketika pengguna menekan "Export", sistem harus menampilkan dialog berisi pilihan "Excel report", "Charts (PNG)", "Time-series CSV", "Raw data CSV" dengan perkiraan ukuran masing-masing, pilihan hari, pilihan "Save to a folder" atau "Download as ZIP", dan total perkiraan ukuran. | F26 | R1 | Business Solution (unduh Excel dan chart asli) |
| CBW-FR-49 | Ketika pengguna menekan "Export" di dialog, sistem harus membuat file di perangkat pengguna dengan toast progres yang bisa dibatalkan, lalu menyimpannya ke folder pilihan pengguna atau sebagai satu file ZIP (CBW-BR-27). | F26, F27 | R1 | — |
| CBW-FR-50 | Sistem harus membuat struktur folder, nama file, sheet, kolom, dan baris label keluaran sesuai `OUTPUT_SPEC.md`, sehingga sama dengan aplikasi desktop. | — | R1 | Desktop `write_excel`, `run_job` |
| CBW-FR-51 | Jika sheet Excel melewati batas (CBW-BR-18), maka sistem harus menaikkan resolusi sheet atau menulis data lengkap ke CSV, dan menuliskan catatannya di sheet Info dan di banner "Completed with notes" ekspor tersebut. | — | R1 | Desktop `fit_step`, fallback CSV |
| CBW-FR-52 | Sistem harus menampilkan tab Exports berisi riwayat ekspor (waktu, isi, ukuran), pohon file setiap ekspor, tombol "Download again" dan "Delete", serta kartu "Inside the Excel report". | F27 | R1 | — |

### C.8 Library

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-53 | Sistem harus menampilkan halaman Analyses berisi tabel analisis (nama, vehicle, tanggal, jarak, efisiensi, status, dibuat), pencarian, filter vehicle, tanggal, dan status, serta pilihan banyak baris dengan bar aksi "Compare" dan "Delete". | F29 | R1 | — |
| CBW-FR-54 | Ketika pengguna menghapus analisis dan mengonfirmasi, sistem harus menghapus report, raw frames, dan riwayat ekspornya dari browser storage. File yang sudah diekspor ke komputer tidak terpengaruh. | F29 | R1 | — |
| CBW-FR-55 | Ketika pengguna memilih dua analisis lalu "Compare", sistem harus menampilkan perbandingan KPI dengan selisih, grafik efisiensi per hari kedua analisis, dan rincian energi keduanya. | F30 | R2 | — |
| CBW-FR-56 | Ketika pengguna menekan "Run again", sistem harus membuka alur New analysis dengan DBC, signal, dan pengaturan analisis sebelumnya sudah terisi, dan meminta pengguna memilih ulang file log (CBW-BR-24). | F00 | R1 | — |
| CBW-FR-57 | Sistem harus menampilkan halaman Vehicles berisi kartu setiap vehicle profile (nama, tipe, kapasitas baterai, DBC bawaan, template bawaan, sparkline efisiensi, jumlah analisis, tanggal terakhir), tombol "Add vehicle", "New analysis", dan menu edit/hapus. | F31 | R1 | — |
| CBW-FR-58 | Sistem harus menyediakan editor vehicle profile berisi nama, tipe, catatan, kapasitas baterai (angka > 0), DBC bawaan, template bawaan, tabel pemetaan peran efisiensi ke signal (terisi otomatis, bisa diganti lewat pilihan), pilihan arah arus (CBW-BR-12), keterangan ketersediaan rincian energi, dan tombol "Delete vehicle". | F32 | R1 | CHANGELOG v1.5 (alias Synland) |
| CBW-FR-59 | Sistem harus menampilkan halaman Signal templates berisi daftar template (built-in dan custom), jumlah signal, kecocokan dengan DBC tersimpan, pratinjau isi, tombol "Duplicate" dan "Use in new analysis". Template built-in tidak bisa diubah (CBW-BR-25). | F33 | R2 | — |

### C.9 Workspace dan sistem

| ID | Requirement | Frame | Rilis | Sumber / catatan |
|---|---|---|---|---|
| CBW-FR-60 | Sistem harus menampilkan halaman Home berisi KPI 30 hari terakhir, tren efisiensi per vehicle, daftar vehicle, dan analisis terbaru. | F28 | R2 | — |
| CBW-FR-61 | Sistem harus menyediakan Settings: tema (Light, Dark, System), format angka, format tanggal, detail level bawaan, split per hari bawaan, keep raw frames bawaan, anggaran memori, dan notifikasi bawaan. | F34 | R2 | — |
| CBW-FR-62 | Sistem harus menyediakan Settings > Storage berisi pemakaian browser storage per kategori, ukuran setiap analisis, aksi "Delete raw frames" dan "Delete" per analisis, "Clear all raw frames", dan "Delete all local data" dengan konfirmasi. | F35 | R1 | — |
| CBW-FR-63 | Sistem harus menampilkan versi aplikasi dan daftar kemampuan browser (WebAssembly, Web Workers, folder access, private file storage, notifications) beserta statusnya. | F35 | R1 | — |
| CBW-FR-64 | Sistem harus menyediakan command palette (⌘K / Ctrl+K) untuk aksi utama, signal di report yang terbuka, analisis, dan artikel bantuan. | F36 | R2 | — |
| CBW-FR-65 | Sistem harus menyediakan panel Help berisi quick start, pertanyaan umum, dan glosarium tanpa menutup halaman yang sedang dibuka. | F37 | R1 | `USER_GUIDE.md` |
| CBW-FR-66 | Jika browser tidak memiliki kemampuan wajib (CBW-BR-33), maka sistem harus menampilkan halaman "This browser can't run the local engine" dengan daftar kemampuan yang ada dan tidak ada, serta tombol membuka sample report. | F40 | R1 | — |
| CBW-FR-67 | Ketika pengguna membuka URL yang tidak ada, sistem harus menampilkan halaman "Signal lost" dengan tombol ke halaman awal. | F41 | R2 | — |
| CBW-FR-68 | Pada layar dengan lebar di bawah 1024 px, sistem harus menampilkan landing dengan catatan bahwa pemrosesan log besar paling baik di desktop, dan menampilkan report dalam mode baca saja. | F42, F43 | R2 | — |
| CBW-FR-69 | Sistem harus menyediakan tema gelap dengan isi dan perilaku yang sama dengan tema terang. | F44 | R2 | — |
| CBW-FR-70 | Setelah aplikasi dimuat sekali, sistem harus tetap bisa dibuka dan memproses data tanpa koneksi internet. | — | R1 | Privasi dan pemakaian di lapangan |
| CBW-FR-71 | Sistem harus menyediakan sample report berisi data sintetis (CBW-A-11) yang bisa dibuka dari landing, halaman unsupported browser, dan Home, dengan label yang jelas bahwa data tersebut adalah contoh. | F40 | R2 | — |

---

## D. Aturan bisnis

| ID | Jenis | Aturan | Berlaku untuk |
|---|---|---|---|
| CBW-BR-01 | Data | Isi file DBC, file ASC, hasil analisis, dan ekspor tidak boleh dikirim ke server mana pun. Satu-satunya permintaan jaringan yang diizinkan adalah memuat aset aplikasi dari origin aplikasi sendiri. | Semua |
| CBW-BR-02 | Validasi | Satu analisis memakai tepat satu DBC. Jika lebih dari satu file `.dbc` ditambahkan sekaligus, sistem memakai file pertama menurut urutan nama dan mencantumkan DBC lain sebagai file yang dilewati (CBW-A-19). | FR-04, FR-06 |
| CBW-BR-03 | Validasi | Jenis file diterima: `.dbc`, `.asc`, `.zip` (tidak peka huruf besar/kecil). Di dalam ZIP, hanya `.asc` dan `.dbc` yang dibaca; ZIP di dalam ZIP tidak dibaca. File lain dilewati dengan alasan "not a DBC or ASC file". | FR-03, FR-04 |
| CBW-BR-04 | Validasi | File dianggap duplikat bila jalur relatif dan ukurannya sama dengan file yang sudah ada di daftar (CBW-A-20). Duplikat dihitung sekali. | FR-04 |
| CBW-BR-05 | Batas | Maksimum 10.000 file ASC dan 8 GB total ukuran log per analisis (sama dengan desktop, CBW-Q-18). | FR-12 |
| CBW-BR-06 | Batas | Anggaran memori proses bawaan 1.000 MB (dapat diubah di Settings, CBW-FR-61). Proses tidak boleh dijalankan bila estimasi melebihi anggaran. Selama proses, sistem menghentikan proses bila pemakaian memori melewati batas aman yang ditetapkan di `TDD.md` (bagian 6.9). | FR-29, FR-35 |
| CBW-BR-07 | Batas | Detail level: Standard (Auto) memilih langkah pertama dari 1 s, 2 s, 5 s, 10 s, 30 s, 60 s, 300 s yang muat anggaran, tidak pernah di bawah 1 s. High detail = 100 ms. Custom = 10, 20, 50, 100, 200, 250, 500 ms atau 1, 2, 5, 10, 30, 60, 300 s. Pilihan sub-detik yang tidak muat diblokir dengan saran resolusi terhalus yang muat. | FR-25, FR-29 |
| CBW-BR-08 | Data | Sample file adalah file ASC berukuran median dari daftar log (file pertama sering file pembuka logger yang hampir kosong). | FR-10, FR-17, FR-19 |
| CBW-BR-09 | Batas | Peringatan cakupan DBC tampil bila kurang dari 50% CAN ID di sample file ada di DBC (CBW-A-21). | FR-11 |
| CBW-BR-10 | Data | Peran efisiensi dan nama signal yang diterima, urut prioritas: kecepatan `VCU_VehicleSpeed`, `VCU_VehicleSpd`; SOC `BMS_SOC`, `B2V_ST2_SOC`; tegangan `BMS_Voltage`, `B2V_ST2_PackInsideVolt`; arus `BMS_Current`, `B2V_ST2_PackCurrent`; counter discharge `BMS_TotalOutputEnergy`, `B2V_TotDischgEnergy`; counter charge `BMS_TotalchargeEnergy`, `B2V_TotChgEnergy`. Nama pertama yang ada dan bisa didecode yang dipakai, kecuali vehicle profile menetapkan pemetaan lain. Efisiensi butuh kecepatan, SOC, tegangan, dan arus. Efisiensi V × I butuh tegangan dan arus dari message yang sama; bila tidak, Efficiency (V × I) ditandai tidak tersedia dengan alasan. | FR-06, FR-20, FR-26, FR-58 |
| CBW-BR-11 | Data | Rincian energi butuh semua signal efisiensi ditambah `VCUA_MotTorque_Scaled` dan `VCUA_MotRpm` (satu message), `AIRP_DCLinkV`, `AIRP_Iout`, `AIRP_MotRpm`, `STP_DCLinkV`, `STP_Iout`, `STP_MotRpm`, `VCU_HVACEN`, `VCU_LDCOn`. Nama alternatif belum didukung (sama dengan desktop). | FR-06, FR-26, FR-43 |
| CBW-BR-12 | Data | Arah arus bawaan: arus positif = discharge (keluar dari baterai). Vehicle profile dapat membalik arah ini. | FR-58, perhitungan |
| CBW-BR-13 | Data | Konstanta perhitungan sama dengan desktop: bergerak bila kecepatan maksimum file > 1 km/h; file diam dianggap charging bila regen > 0,2 kWh atau SOC naik ≥ 0,4%; selisih waktu > 2 s tidak diintegrasikan; frame yang menyimpang ≥ 120 s dari median file dibuang dari hasil; komponen dianggap menyala bila rpm > 100 atau flag > 0,5; daya motor = torsi × rpm / 9549,3. | Perhitungan |
| CBW-BR-14 | Data | Efficiency window per hari: dari file pertama yang bergerak sampai file terakhir yang bergerak; file parkir di antaranya dihitung; file diam yang charging dibuang. Penurunan SOC dan kenaikan counter dijumlahkan hanya pada file yang dihitung, dengan jembatan antar file bila jedanya ≤ 120 s. | FR-41, perhitungan |
| CBW-BR-15 | Data | Pembagian hari memakai waktu rekaman di log apa adanya (tanpa konversi zona waktu). Summary, time series, dan grafik dibagi menurut waktu frame; efisiensi per file dikelompokkan menurut waktu mulai file. | FR-39, FR-50 |
| CBW-BR-16 | Data | Nilai yang tidak bisa dihitung tidak pernah ditampilkan atau diekspor sebagai 0. Tampilan memakai "—"; Excel dan CSV memakai sel kosong. | FR-47, FR-50 |
| CBW-BR-17 | Data | Kolom Total: "SOC at start" dan "SOC at end" selalu kosong karena kendaraan di-charge antar hari. | FR-42, FR-50 |
| CBW-BR-18 | Batas | Sheet TimeSeries maksimal 1.000.000 baris dan 15.000.000 sel; bila lebih, resolusi sheet dinaikkan otomatis (kelipatan resolusi dasar) dengan catatan, sedangkan CSV time-series tetap pada resolusi pilihan. Sheet Raw Data hanya dibuat bila muat batas yang sama; bila tidak, data lengkap ditulis ke `CAN_RawData_*.csv` dan sheet berisi catatan. Tidak ada sheet yang melewati 1.048.576 baris. | FR-51 |
| CBW-BR-19 | Batas | Grafik PNG: maksimum 400 per ekspor; signal konstan dilewati bila "Skip charts for constant signals" aktif; maksimum 20.000 titik per grafik dengan decimation min-max yang mempertahankan puncak; sumbu x berupa durasi sejak titik data pertama dengan waktu mulai di label sumbu; garis putus pada celah data. | FR-45, FR-49 |
| CBW-BR-20 | Data | Insights dibuat dengan aturan tetap, bukan AI: (1) hari dengan km/kWh V × I tertinggi; (2) setiap hari dengan selisih km/kWh V × I dan SOC > 5% diberi peringatan "check battery capacity" dengan tautan ke vehicle profile; (3) regen sebagai persen dari discharge; (4) persen aksesoris dan rugi-rugi bila rincian energi tersedia; (5) jumlah CAN ID yang tidak ada di DBC bila > 0. Maksimal 5 insight. | FR-41 |
| CBW-BR-21 | Hak akses | Analisis pembanding di "Compare with" dan Compare hanya dari vehicle profile yang sama (CBW-A-22). | FR-40, FR-55 |
| CBW-BR-22 | Data | Skor data health = 100 − 1 untuk setiap pengecekan amber − 5 untuk setiap pengecekan merah, minimal 0. Label: Good ≥ 95, Fair 80–94, Poor < 80 (CBW-A-23). | FR-46 |
| CBW-BR-23 | Data | Analisis, vehicle profile, template, dan DBC tersimpan di browser storage sampai pengguna menghapusnya. Sistem meminta penyimpanan persisten dari browser dan menampilkan peringatan bila pemakaian melewati 80% kuota (CBW-A-13). | FR-62 |
| CBW-BR-24 | Data | Browser tidak menyimpan akses ke file asli. "Run again" memakai ulang DBC tersimpan dan pengaturan, tetapi log harus dipilih ulang, kecuali browser masih memberi izin ke folder yang sama. | FR-56 |
| CBW-BR-25 | Hak akses | Template built-in tidak bisa diubah atau dihapus; pengguna dapat menduplikasinya. Template menyimpan nama signal, sehingga bisa dipakai di DBC lain; kecocokan = jumlah nama yang ada di DBC ÷ jumlah nama di template. | FR-15, FR-22, FR-59 |
| CBW-BR-26 | Data | "Raw data CSV", sheet Raw Data, dan "Show raw frames when zoomed in" hanya tersedia bila "Keep raw frames for raw data export" aktif saat proses. Bila tidak, opsi tersebut nonaktif dengan alasan. | FR-27, FR-44, FR-48 |
| CBW-BR-27 | Data | "Save to a folder" hanya tersedia di browser yang mendukung akses folder. "Download as ZIP" tersedia di semua browser yang didukung; bila total perkiraan ukuran > 2 GB, sistem menyarankan "Save to a folder" atau mengurangi isi ekspor (CBW-A-26). | FR-48, FR-49 |
| CBW-BR-28 | Data | Notifikasi browser hanya dikirim setelah pengguna mengaktifkan toggle dan memberi izin di browser. | FR-34 |
| CBW-BR-29 | Data | Nama analisis bawaan: nama folder teratas yang ditambahkan, diikuti rentang tanggal data (contoh: "route3_week38 · 12–18 Sep 2026"). Bila hanya file lepas yang ditambahkan: "Analysis" diikuti rentang tanggal (CBW-A-24). | FR-23 |
| CBW-BR-30 | Data | Satuan signal: satuan pasti untuk signal penting (`BMS_SOC` %, `BMS_Voltage` V, `BMS_Current` A, `VCU_VehicleSpeed` km/h, `VCUA_MotRpm` rpm, `VCUA_MotTorque_Scaled` Nm, `BMS_TotalOutputEnergy` kWh, `BMS_TotalchargeEnergy` kWh), selain itu satuan dari DBC. | FR-17, FR-50 |
| CBW-BR-31 | Data | Nilai "semua bit 1" pada signal J1939 (daftar `NA_ALL_ONES` desktop) dianggap "tidak tersedia" dan dibuang, dan jumlahnya dicatat di Data quality dan sheet Info. | Perhitungan, FR-46 |
| CBW-BR-32 | Data | DBC dianggap sama bila isi filenya sama (bukan hanya namanya). | FR-13 |
| CBW-BR-33 | Batas | Kemampuan browser wajib: WebAssembly, Web Workers, IndexedDB, Origin Private File System, dan pembacaan file lokal. Akses folder untuk menyimpan ekspor bersifat opsional (CBW-BR-27). | FR-66 |
| CBW-BR-34 | Validasi | Hanya file ASC dengan header `date` yang bisa dibaca dan `timestamps absolute` yang diproses. File dengan timestamp relatif, header rusak, atau tanpa frame data dilewati dan dihitung di Data quality. Hanya frame data (`d`) yang diproses (CBW-Q-04 untuk CAN FD). | FR-05, FR-46 |
| CBW-BR-35 | Data | Setiap analisis menyimpan salinan pengaturan vehicle saat dijalankan (nama, kapasitas baterai, pemetaan signal, arah arus). Mengubah atau menghapus vehicle profile tidak mengubah hasil analisis lama (CBW-A-27). | FR-57, FR-58 |

### Matriks hak akses

Aplikasi tidak memiliki login dan peran (CBW-A-01). Semua aksi tersedia untuk siapa pun yang membuka aplikasi di browser tersebut, dengan batas berikut:

| Aksi | Pengguna di browser yang sama | Pengguna di browser atau perangkat lain |
|---|---|---|
| Melihat, mengekspor, menghapus analisis | ✓ | ✗ (data tidak pernah meninggalkan browser) |
| Mengubah template built-in | ✗ (CBW-BR-25) | ✗ |
| Mengubah template custom, vehicle profile | ✓ | ✗ |

---

## E. Requirement non-fungsional

| ID | Kategori | Requirement | Cara verifikasi |
|---|---|---|---|
| CBW-NFR-01 | Privasi | Selama alur lengkap (tambah file sampai ekspor), tidak ada permintaan jaringan selain aset statis dari origin aplikasi. Tidak ada font, skrip, atau analytics dari pihak ketiga saat runtime. | TC-109 |
| CBW-NFR-02 | Offline | Setelah kunjungan pertama, aplikasi termasuk mesin pemroses bisa dibuka dan memproses data dengan jaringan dimatikan. | TC-107 |
| CBW-NFR-03 | Kinerja | Pada laptop referensi (AMD Ryzen 5 7520U, RAM 16 GB, SSD) dengan Chrome terbaru: dataset 1 hari (±1.200 file, 18 signal, 1 s) selesai ≤ 90 detik; dataset 7 hari (6.710 file, 4,84 GB, 18 signal, 1 s) selesai ≤ 5 menit (CBW-A-25). | TC-110 |
| CBW-NFR-04 | Responsif | Selama proses, tidak ada task di main thread yang lebih dari 200 ms, dan klik tab atau tombol mendapat respons visual ≤ 100 ms. | TC-110 (Performance panel DevTools) |
| CBW-NFR-05 | Memori | Pemakaian memori puncak proses untuk dataset 7 hari referensi tidak melewati anggaran 1.000 MB, dan estimasi feasibility berada dalam rentang −10% s.d. +40% dari pemakaian terukur. | TC-111 |
| CBW-NFR-06 | Muat awal | Landing tampil lengkap (LCP) ≤ 2 detik pada koneksi 10 Mbps. JavaScript awal ≤ 200 KB gzip; mesin pemroses dimuat terpisah setelah landing tampil. | Lighthouse |
| CBW-NFR-07 | Dukungan browser | Dukungan penuh: Chrome dan Edge desktop, dua versi terbaru. Browser lain: lihat CBW-Q-03. Layar minimal 1280 × 720 untuk alur pemrosesan. | TC-078, TC-103 |
| CBW-NFR-08 | Aksesibilitas | Memenuhi WCAG 2.2 level AA: kontras teks ≥ 4,5:1, seluruh alur bisa dijalankan dengan keyboard, fokus selalu terlihat, progres diumumkan ke screen reader, status tidak hanya dibedakan warna. | TC-036, TC-112 |
| CBW-NFR-09 | Kesetaraan hasil | Untuk input dan pengaturan yang sama dengan desktop: jumlah sampel, min, dan maks per signal identik; rata-rata selisih relatif ≤ 1e-9; metrik efisiensi harian dan total dalam ±0,5% dari desktop (CBW-A-06). | TC-113 |
| CBW-NFR-10 | Keandalan | Pembatalan berlaku ≤ 2 detik setelah dikonfirmasi. Kegagalan satu jenis ekspor tidak menggagalkan jenis ekspor lain. | TC-049, TC-084 |
| CBW-NFR-11 | Keamanan | Content Security Policy tanpa inline script dan tanpa origin pihak ketiga. Versi dependensi dikunci. | TC-109 |
| CBW-NFR-12 | Kompatibilitas file | File `.xlsx` terbuka di Microsoft Excel 365 tanpa pesan perbaikan. CSV berformat UTF-8 dengan baris header. | TC-083 |
| CBW-NFR-13 | Beban backend | Server hanya menyajikan file statis: tidak ada API, database, atau komputasi server. Transfer kunjungan pertama ≤ 1 MB terkompresi (tanpa sample report), kunjungan berikutnya ≤ 50 KB, dan 0 byte selama proses dan ekspor. | TC-118 |
| CBW-NFR-14 | Efisiensi idle | Saat tidak ada proses atau ekspor, aplikasi tidak menjalankan timer berkala atau polling, worker dihentikan ≤ 30 detik setelah idle, dan pemakaian CPU tab ≤ 1% selama 60 detik. | TC-119 |
| CBW-NFR-15 | Satu engine per browser | Hanya satu analisis diproses pada satu waktu di semua tab browser yang sama. Tab lain menampilkan "Processing in another tab" dan tidak bisa memulai proses sampai proses itu selesai (CBW-A-28). | TC-120 |
| CBW-NFR-16 | Arsitektur | Komponen berkomunikasi lewat command dan event bertipe; state tampilan diturunkan dari event; tidak ada polling status (permintaan pemilik proyek, `TDD.md` bagian 2). | Review kode, TC-119 |

---

## F. Acceptance criteria

Format: Diketahui (kondisi awal) · Ketika (aksi) · Maka (hasil yang bisa diamati).

| ID | Untuk | Diketahui | Ketika | Maka |
|---|---|---|---|---|
| CBW-AC-01.1 | FR-01 | Pengguna baru membuka aplikasi | Landing tampil | Terlihat judul "Process CAN bus data", kalimat penjelasan, tombol "Select files" dan "Select folder", teks "or drop ASC, DBC, folders, or .zip anywhere on this page", dua chip kebutuhan, dan kalimat privasi; tidak ada hero image, screenshot, section fitur, testimoni, atau FAQ |
| CBW-AC-02.1 | FR-02 | Folder berisi subfolder dengan file `.asc` | Pengguna memilih folder lewat "Select folder" | Semua `.asc` di folder dan subfolder masuk daftar log |
| CBW-AC-02.2 | FR-02 | Landing terbuka | Pengguna menyeret file DBC dan folder log ke halaman | Overlay tampil saat diseret; setelah dilepas, DBC dan log masuk daftar |
| CBW-AC-03.1 | FR-03 | ZIP berisi 30 file `.asc` dan 1 `.dbc` | Pengguna menambahkan ZIP | 30 log dan 1 DBC terbaca tanpa ekstraksi manual |
| CBW-AC-04.1 | FR-04 | Pilihan berisi 1 `.dbc`, 10 `.asc`, 2 `.txt`, dan 1 `.asc` duplikat | File ditambahkan | Daftar berisi 1 DBC dan 10 log; teks "3 files skipped" dengan daftar dan alasan |
| CBW-AC-05.1 | FR-05 | 6.710 log ditambahkan | Pemindaian berjalan | Progres "Scanning logs… n of 6,710 files" naik; "Continue" nonaktif dengan teks "Scanning files…" |
| CBW-AC-06.1 | FR-06 | DBC `DBCV162.dbc` | Pemindaian selesai | Kartu DBC menampilkan 393 signal, jumlah message, "1 unsupported", encoding, badge "Efficiency-ready" dan empat peran efisiensi dengan nama signalnya |
| CBW-AC-06.2 | FR-06 | DBC berencoding GB18030 dengan komentar Mandarin dan ID 29-bit tanpa marker | DBC ditambahkan | DBC terbaca, encoding tampil "GB18030", komentar tampil tanpa karakter rusak, message terbaca sebagai extended |
| CBW-AC-07.1 | FR-07 | File `.dbc` dengan sintaks rusak | DBC ditambahkan | Kartu merah dengan pesan dan nomor baris; log tetap ada; "Continue" nonaktif dengan alasan |
| CBW-AC-08.1 | FR-08 | Log sudah ditambahkan tanpa DBC | Halaman Files tampil | Slot DBC kosong dengan "Select DBC"; "Continue" nonaktif dengan "Add a DBC file to continue" |
| CBW-AC-09.1 | FR-09 | Log 7 hari (12–18 Sep 2026) di 2 folder | Pemindaian selesai | Tampil jumlah file, ukuran, perkiraan baris, kalender September dengan 7 hari ditandai, dan 2 folder dengan jumlah filenya |
| CBW-AC-10.1 | FR-10 | Sample file berisi 21 CAN ID, 2 tidak ada di DBC | Pemindaian selesai | Peringatan menyebut 2 ID tersebut dan bahwa signalnya dilewati |
| CBW-AC-11.1 | FR-11 | Hanya 3 dari 21 ID sample ada di DBC | Pemindaian selesai | Peringatan "Only 3 of 21 CAN IDs…" dengan "Choose another DBC" dan "Continue anyway" |
| CBW-AC-12.1 | FR-12 | 10.001 file ASC | File ditambahkan | Kartu log blocked menampilkan 10,001 dan batas 10,000; "Continue" nonaktif |
| CBW-AC-12.2 | FR-12 | Tepat 10.000 file ASC dengan total < 8 GB | File ditambahkan | Tidak ada status blocked karena batas |
| CBW-AC-13.1 | FR-13 | Vehicle "8 m e-bus" memakai DBC yang isinya sama | DBC ditambahkan | Vehicle "8 m e-bus" diterapkan dengan teks "Matched by DBC" dan "Change" |
| CBW-AC-14.1 | FR-14 | DBC dan 2 folder log ada di daftar | Pengguna menghapus satu folder | Jumlah file dan ukuran berkurang sesuai folder itu |
| CBW-AC-15.1 | FR-15 | Template "Efficiency report" terpilih | Pengguna menghapus satu signal | Tag "Modified" tampil di kartu template |
| CBW-AC-16.1 | FR-16 | DBC 393 signal | Pengguna mengetik "bms volt" | Daftar hanya berisi signal yang namanya, message, satuan, atau ID cocok dengan kedua kata |
| CBW-AC-17.1 | FR-17 | Signal `BMS_InsulationRes` tidak ada di sample file | Daftar tampil dengan "Only signals found in logs" mati | Baris menampilkan tag "No data in sample" tanpa sparkline |
| CBW-AC-18.1 | FR-18 | Signal dengan bit di luar panjang message | Daftar tampil | Baris nonaktif dengan ikon kunci, tooltip alasan, dan checkbox tidak bisa dicentang |
| CBW-AC-19.1 | FR-19 | 18 signal terpilih | Pengguna menambah 1 signal | Jumlah menjadi 19 dan estimasi memori/waktu berubah tanpa memuat ulang halaman |
| CBW-AC-20.1 | FR-20 | Template "Efficiency report" terpilih | Pengguna menghapus `BMS_Current` | Peringatan amber menyebut `BMS_Current` dan km/kWh (V × I); "Add it back" mengembalikannya |
| CBW-AC-21.1 | FR-21 | Daftar signal tampil | Pengguna membuka detail `BMS_Current` | Drawer menampilkan preview dengan min, avg, max, frames dan semua field definisi DBC |
| CBW-AC-22.1 | FR-22 | 26 signal terpilih | Pengguna menyimpan template bernama "Route test" | Kartu "Route test · 26 signals" tampil dan tetap ada setelah reload |
| CBW-AC-23.1 | FR-23 | Halaman Settings | Pengguna mengosongkan nama | "Continue" nonaktif dengan pesan nama wajib diisi |
| CBW-AC-24.1 | FR-24 | Halaman Settings | Pengguna mengisi kapasitas 0 atau teks | Pesan validasi tampil dan "Continue" nonaktif |
| CBW-AC-25.1 | FR-25 | Data 7 hari | Halaman Settings tampil | "High detail · 100 ms" bertanda merah dengan perkiraan memori di atas anggaran |
| CBW-AC-26.1 | FR-26 | DBC tanpa signal torsi/rpm | Halaman Settings tampil | "Energy breakdown" nonaktif dengan alasan "this DBC has no motor torque or RPM signals" |
| CBW-AC-26.2 | FR-26 | Kedua toggle aktif | Pengguna mematikan "Calculate efficiency" | "Energy breakdown" ikut nonaktif |
| CBW-AC-27.1 | FR-27 | Data 7 hari | Halaman Settings tampil | Keterangan split menyebut 7 hari; opsi "Keep raw frames" menampilkan perkiraan ruang |
| CBW-AC-28.1 | FR-28 | Halaman Review | Pengguna klik "Edit" di baris Signals | Langkah Signals terbuka dengan pilihan sebelumnya utuh |
| CBW-AC-29.1 | FR-29 | Estimasi 3,1 GB dengan anggaran 1.000 MB | Halaman Review tampil | Status merah, saran "Use 500 ms detail" dengan "Apply", "Run analysis" nonaktif |
| CBW-AC-29.2 | FR-29 | Kondisi AC-29.1 | Pengguna klik "Apply" pada saran | Feasibility dihitung ulang, status hijau, "Run analysis" aktif |
| CBW-AC-30.1 | FR-30 | Feasibility hijau | Pengguna klik "Run analysis" | Halaman analisis terbuka dengan status Processing |
| CBW-AC-31.1 | FR-31 | Proses berjalan | Halaman processing tampil | Tahap aktif, progres, elapsed, time left, memori, file/s terlihat; judul tab diawali persentase |
| CBW-AC-32.1 | FR-32 | Proses berjalan | Pengguna klik "Cancel" lalu "Cancel analysis" | Proses berhenti ≤ 2 detik; status Cancelled; analisis tidak muncul sebagai Completed di daftar |
| CBW-AC-33.1 | FR-33 | Proses berjalan | Pengguna menekan tombol close tab | Browser menampilkan konfirmasi keluar |
| CBW-AC-34.1 | FR-34 | Toggle notifikasi aktif dan izin diberikan | Proses selesai saat tab tidak aktif | Notifikasi browser tampil dengan nama analisis |
| CBW-AC-35.1 | FR-35 | Pemakaian memori melewati batas aman | Proses berjalan | Proses berhenti dengan status Stopped, saran yang bisa diklik, "Back to setup", "Copy log" |
| CBW-AC-36.1 | FR-36 | DBC tidak cocok dengan log | Proses selesai membaca | Status No data dengan daftar kemungkinan penyebab |
| CBW-AC-37.1 | FR-37 | Data berisi 3 frame bertimestamp rusak | Proses selesai | Status "Completed with notes (n)" dan banner menyebut 3 frame tersebut |
| CBW-AC-38.1 | FR-38 | Report selesai | Pengguna pilih "Rename" dan mengisi nama baru | Nama baru tampil di header, breadcrumb, dan daftar Analyses |
| CBW-AC-39.1 | FR-39 | Report 7 hari | Pengguna memilih chip "14 Sep" | KPI, grafik, dan tabel hanya memakai data 14 Sep |
| CBW-AC-40.1 | FR-40 | Report dan analisis pembanding dari vehicle yang sama | Pengguna memilih analisis di "Compare with" | Kartu Efficiency menampilkan selisih % dengan tanda naik/turun |
| CBW-AC-41.1 | FR-41 | Report 7 hari | Tab Overview tampil | Sumbu y "Efficiency per day" mulai dari 0; ada titik SOC dan garis rata-rata; insights sesuai CBW-BR-20 |
| CBW-AC-42.1 | FR-42 | Report 7 hari | Tab Efficiency "Daily" tampil | Label baris sama dengan sheet `Efficiency_Daily`; ada 7 kolom tanggal dan kolom Total |
| CBW-AC-43.1 | FR-43 | Analisis tanpa rincian energi | Tab Energy tampil | Bagian rincian diganti keterangan alasan; KPI discharge, regen, net tetap tampil |
| CBW-AC-44.1 | FR-44 | Tab Signals dengan 4 grafik | Pengguna menggeser kursor di satu grafik | Crosshair muncul di semua grafik pada waktu yang sama; tooltip menampilkan nilai keempat signal |
| CBW-AC-45.1 | FR-45 | Grafik `BMS_Current` di-zoom ke 10 menit | Pengguna memilih "Download data (CSV, visible range)" | CSV hanya berisi baris dalam 10 menit tersebut |
| CBW-AC-46.1 | FR-46 | Analisis dengan 2 pengecekan amber dan 0 merah | Tab Data quality tampil | Skor 98 dengan label "Good" |
| CBW-AC-47.1 | FR-47 | Hari tanpa data SOC | Tab Efficiency tampil | Sel terkait berisi "—" dengan tooltip "Not enough data (not zero)" |
| CBW-AC-48.1 | FR-48 | "Keep raw frames" mati saat proses | Dialog Export dibuka | "Raw data CSV" nonaktif dengan alasan |
| CBW-AC-49.1 | FR-49 | Ekspor Excel + Charts dipilih | Pengguna klik "Export" lalu "Cancel" di toast | Ekspor berhenti dan tidak ada file parsial di folder tujuan |
| CBW-AC-50.1 | FR-50 | Data 7 hari, split aktif | Ekspor Excel + Charts selesai | Struktur folder, nama file, sheet, dan header sesuai `OUTPUT_SPEC.md` |
| CBW-AC-51.1 | FR-51 | TimeSeries melebihi 1.000.000 baris pada resolusi pilihan | Ekspor Excel | Resolusi sheet dinaikkan, catatan tertulis di sheet Info, CSV tetap pada resolusi pilihan |
| CBW-AC-52.1 | FR-52 | Sudah ada 2 ekspor | Tab Exports tampil | Dua baris riwayat, terbaru di atas; pohon file bisa dibuka |
| CBW-AC-53.1 | FR-53 | 5 analisis tersimpan | Pengguna mencentang 2 baris | Bar "2 selected · Compare · Delete" tampil |
| CBW-AC-54.1 | FR-54 | Analisis 1,1 GB | Pengguna menghapusnya dan mengonfirmasi | Analisis hilang dari daftar dan pemakaian storage turun sekitar 1,1 GB |
| CBW-AC-55.1 | FR-55 | Dua analisis vehicle yang sama dipilih | Pengguna klik "Compare" | KPI kedua analisis dengan selisih dan grafik per hari tampil |
| CBW-AC-56.1 | FR-56 | Report selesai | Pengguna klik "Run again" | Alur New analysis terbuka dengan DBC, signal, dan pengaturan terisi; daftar log kosong dan meminta pemilihan file |
| CBW-AC-57.1 | FR-57 | 3 vehicle profile | Halaman Vehicles dibuka | 3 kartu dan kartu "+ Add vehicle" tampil |
| CBW-AC-58.1 | FR-58 | DBC dengan nama signal Synland | Pengguna membuat vehicle dengan DBC itu | Tabel peran efisiensi terisi otomatis dengan nama Synland dan tag "Auto-detected" |
| CBW-AC-58.2 | FR-58 | Editor vehicle | Pengguna mengisi kapasitas −5 | Pesan validasi tampil dan "Save vehicle" nonaktif |
| CBW-AC-59.1 | FR-59 | Halaman Signal templates | Pengguna memilih template built-in | Tidak ada aksi edit atau hapus; tersedia "Duplicate" |
| CBW-AC-60.1 | FR-60 | 9 analisis | Home dibuka | KPI 30 hari, tren efisiensi, vehicle, dan analisis terbaru tampil |
| CBW-AC-61.1 | FR-61 | Settings | Pengguna memilih format angka "1.234,5" | Angka di report memakai format tersebut |
| CBW-AC-62.1 | FR-62 | Storage berisi raw frames 980 MB | Pengguna klik "Clear all raw frames" dan mengonfirmasi | Kategori raw frames menjadi 0 dan opsi raw di report terkait menjadi nonaktif |
| CBW-AC-63.1 | FR-63 | Settings > About | Halaman tampil | Versi dan status setiap kemampuan browser tampil |
| CBW-AC-64.1 | FR-64 | Report terbuka | Pengguna menekan Ctrl+K dan mengetik "BMS_Current" | Hasil "Open in Signals tab" tampil dan membuka tab Signals dengan signal itu |
| CBW-AC-65.1 | FR-65 | Report terbuka | Pengguna membuka Help | Panel tampil di samping tanpa menutup report |
| CBW-AC-66.1 | FR-66 | Browser tanpa salah satu kemampuan wajib | Aplikasi dibuka | Halaman unsupported tampil dengan status per kemampuan |
| CBW-AC-67.1 | FR-67 | — | Pengguna membuka `/tidak-ada` | Halaman "Signal lost" dengan tombol ke halaman awal |
| CBW-AC-68.1 | FR-68 | Layar 390 px | Report dibuka | KPI 2 kolom, grafik lebar penuh, tidak ada aksi pemrosesan |
| CBW-AC-69.1 | FR-69 | Tema Dark dipilih | Report dibuka | Semua teks memenuhi kontras AA dan isi sama dengan tema terang |
| CBW-AC-70.1 | FR-70 | Aplikasi sudah dimuat sekali | Jaringan dimatikan, aplikasi dibuka ulang dan memproses 30 file | Aplikasi terbuka dan proses selesai |
| CBW-AC-71.1 | FR-71 | Landing | Pengguna membuka sample report | Report contoh terbuka dengan label data contoh |

---

## G. Di luar cakupan

| ID | Di luar cakupan |
|---|---|
| CBW-OOS-01 | Akun pengguna, login, sinkronisasi cloud, berbagi report lewat tautan, kolaborasi. |
| CBW-OOS-02 | Pemrosesan di server atau unggah file ke server. |
| CBW-OOS-03 | Format log selain Vector ASC (BLF, MF4, TRC, CSV logger). |
| CBW-OOS-04 | Signal multiplexed, signal float IEEE, timestamp relatif (sama dengan desktop). |
| CBW-OOS-05 | Mengedit file DBC. |
| CBW-OOS-06 | Streaming CAN langsung dari perangkat keras. |
| CBW-OOS-07 | Insights berbasis AI atau model bahasa. |
| CBW-OOS-08 | Bahasa antarmuka selain Inggris. |
| CBW-OOS-09 | Halaman marketing atau company profile. |
| CBW-OOS-10 | Pemrosesan log di perangkat mobile (mobile hanya membaca report). |
| CBW-OOS-11 | Fitur desktop setelah v1.5 yang belum ada di desain: resolusi "Original (no averaging)", "Separate sheet" per signal, sumbu x grafik jam dinding (menunggu CBW-Q-05). |
| CBW-OOS-12 | Perbandingan lebih dari dua analisis sekaligus. |

---

## Asumsi dan pertanyaan terbuka

Proyek portofolio pribadi: semua asumsi berstatus "Berlaku" dipakai sebagai keputusan. Pertanyaan yang masih relevan bisa dijawab kapan saja; perubahan dicatat di riwayat perubahan.

| ID | Isi | Dampak bila salah | Status | Ditanyakan ke / tanggal |
|---|---|---|---|---|
| CBW-Q-01 | Pengguna aplikasi: hanya internal perusahaan, atau publik? | Menentukan hosting, perlu tidaknya login, syarat hukum, dan tampilan | Terjawab 2026-12-08: portofolio pribadi, bukan proyek klien | Pemilik proyek |
| CBW-A-01 | Demo portofolio yang bisa dibuka publik lewat URL, tanpa login. Login tidak dibutuhkan karena tidak ada data di server. Repositori dan sample data tidak memuat data, DBC, atau nama perusahaan (CBW-A-11). | — | Berlaku | — |
| CBW-Q-02 | Di mana aplikasi di-hosting dan dengan domain apa (jaringan internal atau internet)? | Header keamanan, HTTPS, dan proses rilis | Pakai asumsi | Pemilik produk |
| CBW-A-02 | Hosting statis dengan HTTPS dan kemampuan mengatur header HTTP. | Bila hosting tidak bisa mengatur header, beberapa fitur memori dan offline perlu penyesuaian | Berlaku | — |
| CBW-Q-03 | Browser apa yang wajib didukung untuk pemrosesan? Firefox dan Safari belum mendukung akses folder untuk menyimpan ekspor. | Cakupan uji dan fitur "Save to a folder" | Pakai asumsi | Pemilik produk |
| CBW-A-03 | Chrome dan Edge desktop didukung penuh. Browser lain boleh memproses bila memenuhi CBW-BR-33, tanpa "Save to a folder". | Bila Firefox/Safari wajib penuh, ekspor besar perlu jalur lain | Berlaku | — |
| CBW-Q-04 | Apakah CAN FD (payload > 8 byte) masuk rilis pertama? `USER_GUIDE.md` menyebut CAN FD didukung, tetapi kode desktop terbaru (2026-12-07) memproses Classic CAN saja (`CAN_BYTES = 8`) dan DEVELOPMENT_DOCUMENTATION batasan #16 menyatakan jalur GUI belum mendukung CAN FD. Landing di desain juga menyebut CAN FD. | Klaim di landing bisa salah; cakupan parser dan tes | Pakai asumsi | Pemilik produk |
| CBW-A-04 | Rilis pertama Classic CAN; frame CAN FD dilewati dan dihitung. Teks landing disesuaikan sampai CAN FD didukung. | Bila CAN FD wajib, tambah pekerjaan parser dan tes | Berlaku | — |
| CBW-Q-05 | Fitur desktop setelah v1.5 ("Original (no averaging)", "Separate sheet" per signal, sumbu x jam dinding, simpan pilihan ke `.json`) ikut ke web? | Kesetaraan dengan desktop | Pakai asumsi | Pemilik produk |
| CBW-A-05 | Tidak di rilis pertama, kecuali simpan pilihan yang digantikan Signal templates. Data asli tersedia lewat Raw data CSV. | Pengguna desktop kehilangan fitur tersebut di web | Berlaku | — |
| CBW-Q-06 | Berapa toleransi selisih hasil web terhadap desktop yang diterima? | Kriteria lulus CBW-NFR-09 | Pakai asumsi | Pemilik proyek |
| CBW-A-06 | Statistik decode identik; metrik efisiensi ±0,5%. | Bila lebih ketat, implementasi harus meniru urutan operasi floating point desktop | Berlaku | — |
| CBW-Q-07 | Bagaimana pemilik produk menilai keberhasilan web app setelah sebulan dipakai? | Tidak ada ukuran keberhasilan | Opsional untuk portofolio | Pemilik produk |
| CBW-Q-08 | Rincian energi untuk DBC Synland (usulan `MCUVoltage × MCUCurrent` di CHANGELOG v1.5) ikut ke web? | Tab Energy kosong untuk kendaraan Synland | Pakai asumsi | Pemilik produk |
| CBW-A-08 | Mengikuti desktop: rincian energi nonaktif untuk DBC tanpa signal BREAKDOWN. | — | Berlaku | — |
| CBW-Q-09 | Vehicle profile awal apa saja (nama, tipe, kapasitas baterai) yang perlu disediakan? Pemetaan signal Synland dan kapasitasnya belum dikonfirmasi pemilik DBC (CHANGELOG v1.5). | Kapasitas salah membuat km/kWh SOC salah | Pakai asumsi | Pemilik produk |
| CBW-A-09 | Tidak ada vehicle bawaan; pengguna membuat sendiri. Nilai di desain hanya contoh. | — | Berlaku | — |
| CBW-Q-10 | Isi template "Battery health" (24 signal) dan "Auxiliary loads" (21 signal) di desain belum didefinisikan. Signal apa saja? | Template kosong atau salah | Pakai asumsi | Pemilik produk |
| CBW-A-10 | Rilis pertama hanya template built-in "Efficiency report" (18 signal Standard EV Preset desktop) dan "All signals". | Dua kartu template di desain disembunyikan sampai isinya ditetapkan | Berlaku | — |
| CBW-Q-11 | Boleh tidaknya sample report memakai data turunan log perusahaan? | Kerahasiaan data | Pakai asumsi | Pemilik produk |
| CBW-A-11 | Sample report memakai data sintetis yang dibuat dari model, bukan log perusahaan. | — | Berlaku | — |
| CBW-Q-12 | Apakah analytics pemakaian (tanpa isi data) boleh dipasang? | Bertentangan dengan CBW-NFR-01 | Pakai asumsi | Pemilik produk |
| CBW-A-12 | Tidak ada analytics. | Tidak ada data pemakaian untuk ukuran keberhasilan | Berlaku | — |
| CBW-A-13 | Data disimpan sampai pengguna menghapus; tidak ada penghapusan otomatis. | Storage browser bisa penuh | Berlaku | — |
| CBW-Q-14 | Aplikasi desktop tetap dipakai berdampingan atau dihentikan? | Rencana dukungan dan sumber kebenaran perhitungan | Pakai asumsi | Pemilik produk |
| CBW-A-14 | Berdampingan; desktop menjadi acuan perhitungan sampai web lulus uji kesetaraan. | — | Berlaku | — |
| CBW-A-16 | Pembagian rilis R1/R2 di bagian C mengikuti prioritas frame desain (Core dan state wajib = R1). | Urutan kerja berubah | Berlaku | — |
| CBW-Q-18 | Batas 10.000 file dan 8 GB sama dengan desktop. Apakah tetap berlaku di browser? | Batas memori tab browser berbeda dengan aplikasi desktop | Pakai BR-05; ukur ulang di M0 | Pemilik proyek |
| CBW-A-19 | Beberapa DBC sekaligus: pakai file pertama menurut nama, sisanya dilewati. | Pengguna bisa salah DBC tanpa sadar | Berlaku | — |
| CBW-A-20 | Duplikat = jalur relatif dan ukuran sama. | File berbeda dengan nama dan ukuran sama dianggap duplikat | Berlaku | — |
| CBW-A-21 | Ambang peringatan cakupan DBC 50%. | Peringatan terlalu sering atau terlalu jarang | Berlaku | — |
| CBW-A-22 | Perbandingan hanya antar analisis vehicle yang sama. | Pengguna tidak bisa membandingkan antar kendaraan | Berlaku | — |
| CBW-A-23 | Rumus skor data health di CBW-BR-22. | Skor tidak mencerminkan kualitas yang dirasakan | Berlaku | — |
| CBW-A-24 | Aturan nama analisis bawaan di CBW-BR-29. | — | Berlaku | — |
| CBW-A-25 | Target waktu proses CBW-NFR-03 diturunkan dari hasil desktop (1 hari 57 detik; 7 hari 2:22–4:32). | Target terlalu longgar atau tidak tercapai di browser | Berlaku | — |
| CBW-A-27 | Analisis menyimpan salinan pengaturan vehicle (CBW-BR-35). | Bila pemilik produk ingin hasil lama ikut diperbarui, analisis harus dihitung ulang | Berlaku | — |
| CBW-A-28 | Satu engine per browser (CBW-NFR-15): proses kedua di tab lain ditolak sampai proses pertama selesai. | Pengguna tidak bisa memproses dua analisis paralel | Berlaku | — |
| CBW-A-26 | Ambang saran "Save to a folder" untuk ZIP > 2 GB. | Unduhan ZIP besar gagal di browser | Berlaku | — |

---

## Riwayat perubahan

| Versi | Tanggal | Perubahan | Alasan / sumber | ID terdampak |
|---|---|---|---|---|
| v0.1 | 2026-12-08 | Draf awal | Business Solution, aplikasi desktop, desain final | — |
| v0.3 | 2026-12-08 | Tambah NFR-13 s.d. NFR-16 (beban backend, efisiensi idle, satu engine per browser, arsitektur event-driven) dan A-28 | Arahan pemilik proyek | NFR-13–16, A-28 |
| v0.2 | 2026-12-08 | Status menjadi living document; asumsi berlaku sebagai keputusan; Q-01 terjawab (portofolio pribadi) | Arahan pemilik proyek | Q-01, A-01, semua A |
