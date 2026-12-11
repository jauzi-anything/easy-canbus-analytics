# Spesifikasi Keluaran — CANBus Processor Web

| ID dokumen | OUT-CBW |
|---|---|
| Versi | v0.1 |
| Tanggal | 2026-12-08 |
| Status | Draf, bagian dari REQ-CBW v0.1 (CBW-FR-50) |
| Acuan kebenaran | Aplikasi desktop `canbus_processor.py` versi 2026-12-07, fungsi `run_job`, `write_excel`, `write_charts_zip`, `write_csv_chunked`, `write_fallback_csv`; perilaku Raw Data mengikuti v1.5 (`CHANGELOG.md`, CBW-A-05) |

Dokumen ini menetapkan nama, struktur, dan isi file yang dibuat oleh fitur Export. Tujuannya agar file dari versi web bisa dipakai di template, skrip, dan kebiasaan pengguna yang sama dengan versi desktop. Bila dokumen ini berbeda dengan kode desktop, laporkan ke Admin Project IT; jangan menebak.

Semua teks di dalam file keluaran berbahasa Inggris.

---

## 1. Penamaan

| Unsur | Format | Contoh |
|---|---|---|
| Waktu ekspor (`<stamp>`) | `YYYYMMDD_HHMMSS`, jam lokal perangkat saat ekspor dimulai | `20260919_101500` |
| Folder hasil | `CAN_Result_<stamp>` | `CAN_Result_20260919_101500` |
| Folder per hari | `YYYY-MM-DD` dari waktu rekaman (CBW-BR-15) | `2026-09-12` |
| Tag set satu hari | tanggal `YYYY-MM-DD` | `CAN_Output_2026-09-12.xlsx` |
| Tag set tanpa pemisahan | `<stamp>` | `CAN_Output_20260919_101500.xlsx` |
| Tag resolusi | `<n>ms` bila di bawah 1 detik atau bukan kelipatan detik, selain itu `<n>s` (fungsi desktop `tag_ms`) | `100ms`, `1s`, `300s` |
| Nama file grafik | `Chart_<nama signal>.png`; spasi dan karakter `\ / : * ? " < > |` diganti `_` (fungsi desktop `_safe_filename`) | `Chart_BMS_Current.png` |

## 2. Struktur folder

### 2.1 Data satu hari, atau "Split report by day" mati

```
CAN_Result_<stamp>/
    CAN_Output_<stamp>.xlsx            laporan Excel (sheet lengkap)
    CAN_Summary_<stamp>.csv            ringkasan per signal
    CAN_Charts_<stamp>.zip             grafik PNG (bila dipilih)
    CAN_TimeSeries_avg<res>_<stamp>.csv   bila "Time-series CSV" dipilih, atau sebagai cadangan
    CAN_RawData_<stamp>.csv            bila Raw Data tidak muat di Excel atau "Raw data CSV" dipilih
```

### 2.2 Data lebih dari satu hari dan "Split report by day" aktif

```
CAN_Result_<stamp>/
    CAN_Output_All_Days_<stamp>.xlsx   Info, Summary, Efficiency_Daily, Efficiency_PerFile (tanpa TimeSeries dan Raw Data)
    CAN_Summary_All_Days_<stamp>.csv
    2026-09-12/
        CAN_Output_2026-09-12.xlsx     semua sheet, hanya data tanggal ini
        CAN_Summary_2026-09-12.csv
        CAN_Charts_2026-09-12.zip      bila dipilih
        CAN_TimeSeries_avg<res>_2026-09-12.csv   bila dipilih atau sebagai cadangan
        CAN_RawData_2026-09-12.csv     bila dipilih atau tidak muat di Excel
    2026-09-13/
        ...
```

Hanya tanggal yang dipilih di dialog Export (CBW-FR-48) yang dibuat foldernya. File All_Days selalu mencakup semua hari analisis.

### 2.3 Bentuk penyimpanan

- "Save to a folder": struktur di atas ditulis langsung ke folder pilihan pengguna.
- "Download as ZIP": satu file `CAN_Result_<stamp>.zip` yang isinya struktur di atas, dengan folder `CAN_Result_<stamp>/` sebagai akar.

## 3. Excel report

Urutan sheet: **Info, Summary, Efficiency_Daily, Efficiency_PerFile, TimeSeries, Raw Data**. Sheet yang tidak berlaku tidak dibuat (misalnya efisiensi mati, atau file All_Days tanpa TimeSeries dan Raw Data). Tidak ada sheet yang melebihi 1.048.576 baris.

Format sel:
- Angka desimal: `0.000`.
- Tanggal-waktu: `yyyy-mm-dd hh:mm:ss`; kolom waktu TimeSeries dan Raw Data: `yyyy-mm-dd hh:mm:ss.000`.
- Nilai yang tidak bisa dihitung: sel kosong, bukan 0 (CBW-BR-16).
- Baris header ditebalkan; baris 1 dan kolom waktu dibekukan pada TimeSeries.

### 3.1 Sheet Info

Dua kolom: nama dan nilai. Baris, berurutan:

| Baris | Isi |
|---|---|
| Processed at | Waktu proses analisis, `YYYY-MM-DD HH:MM:SS` |
| DBC | Nama file DBC |
| DBC text encoding | Encoding yang terdeteksi |
| DBC IDs read as 29-bit (extended flag missing in the file) | Jumlah ID yang diperbaiki |
| ASC files read | Jumlah file terbaca |
| Output signals | Jumlah signal terpilih |
| Battery capacity (kWh) | Kapasitas, atau `not given (SOC-based energy not calculated)` |
| ASC lines, total | |
| Frame lines (all IDs) | |
| Frames used (selected IDs) | |
| Corrupt / unreadable frames | |
| Frames shorter than required (DLC) | |
| Frames with bad timestamp (left out of all results) | |
| Files with stale first timestamps (time zero corrected) | |
| 'Not available' values dropped (all bits 1) | |
| Files with unreadable date header | |
| Files with relative timestamps (not supported) | |
| Files without usable frames | |
| Files that failed to open | |
| Chart resolution | Resolusi grafik, atau `-` bila grafik tidak diekspor |
| Chart x-axis | `Elapsed time (from 0)` (web hanya mendukung opsi ini, CBW-A-05) |
| Signals with data / selected | `<berdata> / <terpilih>` |
| Days of data | Jumlah hari |
| Results split by day | `yes` / `no` |
| Peak app memory (MB) | Memori puncak proses di browser |
| Signals used for efficiency | `vehicle speed: <signal>, battery SOC: <signal>, ...` atau `-` |
| Signals with a separate sheet | `-` (fitur belum ada di web, CBW-A-05) |

Setelah baris di atas, sistem menambahkan catatan (resolusi dinaikkan, data dipindah ke CSV, frame bertimestamp rusak) sebagai baris teks.

### 3.2 Sheet Summary

Satu baris per signal yang punya data. Kolom:

`Signal_Name`, `Message`, `Description`, `Unit`, `Average`, `Minimum`, `Maximum`, `Samples`, `Constant`

- Statistik dihitung dari semua frame yang valid, tidak dipengaruhi detail level.
- `Average` adalah rata-rata semua sampel (bukan rata-rata dari rata-rata bin).
- `Constant` = `yes` bila nilai minimum sama dengan maksimum, selain itu kosong.

### 3.3 Sheet Efficiency_Daily

Kolom A = label baris. Kolom berikutnya = satu kolom per tanggal (`YYYY-MM-DD`), lalu `TOTAL` (tidak ada `TOTAL` pada file satu hari). Baris, berurutan (konstanta desktop `DAILY_ROWS`):

```
Date
Start
End
Hours of driving data (h)
Distance (km)
Onboard data (SOC)                                  ← judul seksi
SOC at start (%)                                    ← kosong di TOTAL
SOC at end (%)                                      ← kosong di TOTAL
SOC used (%)
Energy from SOC (kWh)
Efficiency from SOC (km/kWh)
CAN data (V x I)                                    ← judul seksi
Discharge energy, V x I (kWh)
Regen energy, V x I (kWh)
Net energy, V x I (kWh)
Efficiency from V x I (km/kWh)
Energy breakdown                                    ← judul seksi
Motor energy, torque x RPM (kWh)
Accessories + drivetrain losses (kWh)
  - Air compressor (kWh, V x I estimate)
  - Steering oil pump (kWh, V x I estimate)
  - Other: AC, DC-DC, fans, losses (kWh)
Motor share (%)
Accessories + losses share (%)
Average accessories + losses power (kW)
Running hours                                       ← judul seksi
Air compressor running (h)
Steering oil pump running (h)
AC enabled by VCU (h)
DC-DC enabled by VCU (h)
(baris kosong)
Difference CAN - SOC energy (kWh)
Difference (%)
SoH estimate = net / SOC energy (%)
Check against BMS counters                          ← judul seksi
Output counter increase (kWh, 1 kWh steps)
Charge counter increase (kWh, 1 kWh steps)
Discharge difference V x I - counter (kWh)
Regen difference V x I - counter (kWh)
BMS data coverage (%)
```

Baris seksi "Energy breakdown" dan "Running hours" tetap ada walau rincian energi tidak dihitung; selnya kosong.

### 3.4 Sheet Efficiency_PerFile

Satu baris per file ASC, urut waktu mulai file. Kolom (konstanta desktop `FILE_COLS`):

`File`, `Start`, `End`, `Duration (s)`, `Distance (km)`, `Max speed (km/h)`, `SOC start (%)`, `SOC end (%)`, `Discharge (kWh)`, `Regen (kWh)`, `Net energy (kWh)`, `SOC energy (kWh)`, `km/kWh (V x I)`, `km/kWh (SOC)`, `Output counter increase (kWh)`, `Charge counter increase (kWh)`, `Motor energy (kWh)`, `Accessories + losses (kWh)`, `Moving`, `Used in total`

### 3.5 Sheet TimeSeries

| Kolom | Header | Isi |
|---|---|---|
| A | `Time (average per <res>)`, misalnya `Time (average per 1 s)` atau `Time (average per 100 ms)` | Awal bin waktu |
| B | `Elapsed (s)` | Detik sejak titik data pertama set ini |
| C dst. | `<nama signal> [<unit>]`, atau `<nama signal>` bila tanpa satuan | Rata-rata berbobot jumlah sampel di bin; kosong bila tidak ada sampel |

- Satu kolom per signal terpilih yang punya data. Signal tanpa data tidak diberi kolom.
- Bila baris melebihi 1.000.000 atau sel melebihi 15.000.000, resolusi sheet dinaikkan ke kelipatan resolusi dasar dan catatan ditambahkan di Info. CSV time-series tetap pada resolusi pilihan (CBW-BR-18).

### 3.6 Sheet Raw Data

Hanya ada bila "Keep raw frames" aktif saat proses dan "Raw data CSV" dipilih (CBW-BR-26).

| Kolom | Header | Isi |
|---|---|---|
| A | `Time (original)` | Timestamp asli frame, milidetik |
| B | `Message` | Nama message pengirim |
| C | `Note` | Kosong, atau `bad timestamp: not used in results` |
| D dst. | Sama dengan kolom signal TimeSeries | Nilai signal milik message baris itu; kolom signal lain kosong |

Bila jumlah baris > 1.000.000 atau sel > 15.000.000, sheet hanya berisi satu catatan dan data lengkap ditulis ke `CAN_RawData_<tag>.csv`.

## 4. CSV

Semua CSV: UTF-8, pemisah koma, titik sebagai pemisah desimal, satu baris header, akhir baris `\n`. Format waktu `YYYY-MM-DD HH:MM:SS.fff`.

| File | Kolom |
|---|---|
| `CAN_Summary_*.csv` | Sama dengan sheet Summary |
| `CAN_TimeSeries_avg<res>_*.csv` | Sama dengan sheet TimeSeries, pada resolusi pilihan pengguna |
| `CAN_RawData_*.csv` | Sama dengan sheet Raw Data |
| CSV cadangan Efficiency (bila Excel gagal) | `CAN_Efficiency_Daily_*.csv` dan `CAN_Efficiency_PerFile_*.csv`, kolom sama dengan sheet terkait |

CSV dari menu grafik ("Download data (CSV, visible range)") memakai kolom: waktu, `Elapsed (s)`, lalu `<signal> [<unit>]` untuk signal di grafik tersebut. Nama file: `<nama analisis>_<signal>_<waktu mulai>_<waktu akhir>.csv`.

## 5. Grafik PNG (Charts ZIP)

| Unsur | Aturan |
|---|---|
| Isi ZIP | Satu PNG per signal terpilih yang punya data; signal konstan dilewati bila "Skip charts for constant signals" aktif |
| Batas | Maksimum 400 grafik per ekspor |
| Ukuran | 1200 × 576 px (desktop: 10 × 4,8 inci pada 120 dpi), latar putih |
| Garis | Satu seri; garis diputus di celah data; maksimum 20.000 titik dengan decimation min-max yang mempertahankan puncak |
| Garis rata-rata | Bila Avg line aktif untuk signal itu: garis putus-putus merah `#EF4444` tebal 1,5, legenda `Average (<nilai 2 desimal> (<unit>))`, teks `Avg: <nilai> (<unit>)` di awal garis |
| Sumbu x | Durasi sejak titik data pertama set (titik nol sama untuk semua grafik satu set). Satuan: detik bila rekaman ≤ 120 s, menit bila ≤ 2 jam, jam bila lebih. Label menyebut waktu mulai, misalnya `Elapsed time (s) since 2026-11-18 14:42:17` |
| Sumbu y | `Value (<unit>)`, atau `Value` bila tanpa satuan |
| Judul | `CAN Signal Chart: <nama signal> vs Elapsed Time` |

Grafik interaktif di website boleh memakai gaya visual aplikasi (warna, font). Opsi "Download PNG (report style)" di menu grafik memakai aturan tabel ini agar sama dengan isi Charts ZIP.

## 6. Kegagalan dan catatan

| Kejadian | Perilaku |
|---|---|
| TimeSeries terlalu besar | Resolusi sheet dinaikkan, catatan di Info, CSV tetap resolusi pilihan |
| Raw Data terlalu besar | Sheet berisi catatan, data ke `CAN_RawData_*.csv` |
| Penulisan Excel gagal | File Excel tidak ditinggalkan setengah jadi; CSV cadangan time-series dan efisiensi dibuat; ekspor berstatus selesai dengan catatan |
| Satu jenis keluaran gagal | Keluaran lain tetap dibuat (CBW-NFR-10) |
| Ekspor dibatalkan | Tidak ada file setengah jadi di folder tujuan (CBW-AC-49.1) |

## Riwayat perubahan

| Versi | Tanggal | Perubahan |
|---|---|---|
| v0.1 | 2026-12-08 | Draf awal dari kode desktop 2026-12-07 dan dokumentasi v1.5 |
