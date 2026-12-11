# Design Handoff — CANBus Processor Web

| ID dokumen | DSN-CBW |
|---|---|
| Versi | v0.1 |
| Tanggal | 2026-12-08 |
| Sumber desain | Google Stitch, ekspor final 2026-12-08 (`stitch_canbus_processor_web.zip`) |
| Lokasi | `design/stitch_canbus_processor_web/` (HTML per layar dan `canbus_processor_design_system.md`), `design/screenshots/` (render 1440 × 900) |
| Prompt desain | `WEB_UI_UX_PROMPT.md` (design system), `WEB_UI_SCREEN_PROMPTS.md` (prompt per frame F01–F44), `STITCH_NEXT_PROMPTS.md` (revisi) |

---

## 1. Cara memakai file desain

- **Screenshot** di `design/screenshots/` adalah acuan visual utama. Semua dirender di 1440 × 900.
- **HTML Stitch** adalah referensi struktur, teks, dan kelas Tailwind. HTML ini **bukan kode produksi**:
  - Semua 24 file memuat Tailwind dari CDN, ikon Lucide `@latest` dari unpkg, dan font dari Google Fonts. Ini melanggar CBW-NFR-01 dan CBW-NFR-06. Di produksi: Tailwind dibangun saat build, ikon diimpor per ikon, font di-host sendiri.
  - Stitch mengganti `min-h-screen` dengan `min-h-[1024px]` (dan `max-h-[70vh]` dengan `max-h-[716px]` di dialog Export). Kelas aslinya tercatat di atribut `data-stitch-vh="<kelas Stitch>===<kelas asli>"`. Pakai kelas asli.
  - Data di HTML adalah data contoh (Route 3 endurance, 8 m e-bus). Jangan dipakai sebagai nilai bawaan.
- **Token desain** (warna, tipografi, spasi, radius, motion) ada di `design/stitch_canbus_processor_web/canbus_processor_design_system.md` dan blok `tailwind.config` di setiap HTML. Ringkasannya di bagian 3.

## 2. Inventaris layar

Status: **Ada** = layar sudah didesain dan ada di folder desain. **Turunan** = belum didesain; bangun dari prompt di `WEB_UI_SCREEN_PROMPTS.md` dan komponen layar lain.

### 2.1 Landing dan alur New analysis (tool shell, tanpa sidebar)

| Frame | Layar | Status | Folder / screenshot | Rute (usulan) | Requirement |
|---|---|---|---|---|---|
| F01 | Landing, pengguna baru | Ada | `f01_landing_new_visitor` | `/` | FR-01, FR-02 |
| F02 | Landing, file diseret | Turunan | — | `/` | FR-02 |
| F03 | Files, scanning | Ada | `f03_files_scanning` | `/new/files` | FR-05 |
| F04 | Files, ready | Ada | `f04_files_ready` | `/new/files` | FR-06, FR-09, FR-10, FR-13, FR-14 |
| F05 | Landing, pengguna lama | Turunan | — | `/` | FR-13 |
| F06 | Files, DBC tidak terbaca | Ada | `f06_files_dbc_cannot_be_read` | `/new/files` | FR-07 |
| F07 | Files, melewati batas file | Turunan | — | `/new/files` | FR-12 |
| F08 | Files, DBC tidak cocok | Turunan | — | `/new/files` | FR-11 |
| F09 | Files, DBC belum ada | Ada | `f09_files_dbc_missing` | `/new/files` | FR-08 |
| F10 | Signals, workspace | Ada | `f10_signals_workspace` | `/new/signals` | FR-15–FR-19, FR-22 |
| F11 | Signals, peringatan efisiensi | Turunan | — | `/new/signals` | FR-20 |
| F12 | Signals, drawer detail | Ada | `f12_signals_signal_detail_drawer` | `/new/signals` | FR-21 |
| F13 | Settings, bawaan | Ada | `f13_settings_default` | `/new/settings` | FR-23–FR-27 |
| F14 | Settings, rincian energi tidak tersedia | Turunan | — | `/new/settings` | FR-26, FR-27 |
| F15 | Review, siap jalan | Ada | `f15_review_ready_to_run` | `/new/review` | FR-28–FR-30 |
| F16 | Review, diblokir | Ada | `f16_review_blocked` | `/new/review` | FR-29 |

### 2.2 Proses dan report (app shell)

| Frame | Layar | Status | Folder / screenshot | Rute (usulan) | Requirement |
|---|---|---|---|---|---|
| F17 | Processing | Ada | `f17_processing` | `/analyses/:id` | FR-31, FR-33, FR-34 |
| F18 | Stopped for safety | Ada | `f18_stopped_for_safety` | `/analyses/:id` | FR-35 |
| F19 | No data matched | Ada | `f19_no_data_matched` | `/analyses/:id` | FR-36 |
| F20 | Cancelled | Turunan | — | `/analyses/:id` | FR-32 |
| F21 | Overview, completed with notes | Ada | `f21_overview_completed_with_notes` | `/analyses/:id/overview` | FR-37 |
| F00 | Overview | Ada | `analysis_report_overview` | `/analyses/:id/overview` | FR-38–FR-41, FR-47 |
| F22 | Tab Efficiency | Ada | `f22_efficiency_tab` | `/analyses/:id/efficiency` | FR-42 |
| F23 | Tab Energy | Ada | `f23_energy_tab` | `/analyses/:id/energy` | FR-43 |
| F24 | Tab Signals | Ada | `f24_signals_tab` | `/analyses/:id/signals` | FR-44, FR-45 |
| F25 | Tab Data quality | Ada | `f25_data_quality_tab` | `/analyses/:id/quality` | FR-46 |
| F26 | Dialog Export | Ada | `f26_export_dialog` | modal di report | FR-48, FR-49 |
| F27 | Tab Exports | Ada | `f27_exports_tab` | `/analyses/:id/exports` | FR-52 |

### 2.3 Workspace dan sistem

| Frame | Layar | Status | Folder / screenshot | Rute (usulan) | Requirement |
|---|---|---|---|---|---|
| F28 | Home | Turunan | — | `/home` | FR-60 |
| F29 | Daftar Analyses | Ada | `f29_analyses_list` | `/analyses` | FR-53, FR-54 |
| F30 | Compare | Turunan | — | `/compare` | FR-55 |
| F31 | Vehicles | Ada | `f31_vehicles` | `/vehicles` | FR-57 |
| F32 | Editor vehicle | Ada | `f32_vehicle_editor` | modal di `/vehicles` | FR-58 |
| F33 | Signal templates | Turunan | — | `/templates` | FR-59 |
| F34 | Settings, umum | Turunan | — | `/settings/general` | FR-61 |
| F35 | Settings, storage | Turunan | — | `/settings/storage` | FR-62, FR-63 |
| F36 | Command palette | Turunan | — | overlay global | FR-64 |
| F37 | Panel Help | Turunan | — | panel global | FR-65 |
| F38 | Dialog batal analisis | Turunan | — | modal di processing | FR-32 |
| F39 | Component sheet | Turunan | — | — | Semua |
| F40 | Browser tidak didukung | Turunan | — | ditampilkan sebelum app dimuat | FR-66 |
| F41 | Halaman tidak ditemukan | Turunan | — | `*` | FR-67 |
| F42 | Landing mobile | Turunan | — | `/` | FR-68 |
| F43 | Report mobile | Turunan | — | `/analyses/:id` | FR-68 |
| F44 | Report tema gelap | Turunan | — | semua | FR-69 |

Total: 24 layar ada, 21 layar turunan.

### 2.4 Layar yang perlu dicek ulang terhadap PRD

| Layar | Hal yang berbeda dari PRD | Tindakan |
|---|---|---|
| F01 | Footer menyebut "Classic CAN and CAN FD" | Sesuaikan dengan keputusan CBW-Q-04 |
| F10 | Kartu template "Battery health · 24" dan "Auxiliary loads · 21" | Isi belum ditetapkan (CBW-Q-10); sembunyikan sampai ada keputusan (CBW-A-10) |
| F13 | Opsi "Custom" belum menampilkan daftar resolusi lengkap | Ikuti CBW-BR-07 |
| F31, F32 | Item sidebar aktif memakai latar biru muda, layar lain memakai pill putih berborder | Pakai satu gaya: pill putih berborder |
| F24 | Grafik contoh hanya beberapa titik | Data nyata padat; pakai decimation (TDD 9.2) |

## 3. Ringkasan token desain

Nilai lengkap ada di `canbus_processor_design_system.md`. Nilai utama:

| Token | Light | Dark |
|---|---|---|
| Background | `#FAFAFB` | `#0B0C0F` |
| Sidebar | `#F4F5F7` | `#0F1115` |
| Surface (kartu) | `#FFFFFF` | `#14161B` |
| Surface subtle | `#F1F2F5` | `#1B1E24` |
| Border | `#E7E8EC` | `#23262D` |
| Teks utama | `#0F1115` | `#EDEEF0` |
| Teks sekunder | `#5F6673` | `#8D93A0` |
| Tombol utama (dasar / hover) | `#1F56E0` / `#1A48BD` | `#5B8CFF` |
| Aksen chart dan tint | `#2F6BFF` / `#EEF3FF` | `#5B8CFF` |
| Success / warning / danger | `#16A34A` / `#D97706` / `#DC2626` | sama |
| Seri chart | `#2F6BFF`, `#14B8A6`, `#F59E0B`, `#EC4899`, `#8B5CF6`, `#64748B`, `#22C55E`, `#EF4444` | sama |
| Efficiency window | bergerak `#2F6BFF`, parkir `#A9C1FF`, charging `#DC2626`, idle `#D1D5DB` | — |

| Unsur | Nilai |
|---|---|
| Font | Plus Jakarta Sans 400/500/600/700; JetBrains Mono 400/500 hanya untuk nama signal, CAN ID, dan nama file |
| Skala teks | 12, 13, 14 (body), 16, 20, 24 (judul halaman), 28/40 (judul landing), 32 (KPI) px |
| Radius | 6 (chip), 8 (tombol, input), 12 (kartu), penuh (badge) |
| Spasi | grid 8 px; padding kartu 24; jarak antar seksi 32 |
| Shell | Sidebar 240 px; header konten 56 px; top bar tool 64 px; panel kanan flow 360 px sticky |
| Motion | 150–200 ms ease-out, hanya opacity dan transform; skeleton statis tanpa shimmer |

## 4. Aturan desain yang wajib dijaga

1. Checkbox persegi untuk pilihan banyak; radio dan kartu radio untuk pilihan tunggal.
2. Grafik batang selalu mulai dari 0. Setiap grafik punya label sumbu dengan satuan dan legenda dengan swatch warna.
3. Status selalu memakai ikon, teks, dan warna.
4. Panel kanan di alur New analysis sticky setinggi viewport; tombol utama selalu terlihat di 1280 × 720.
5. Kontrol yang nonaktif selalu disertai alasannya.
6. Tidak ada blur, gradien, glow, ilustrasi, foto stok, atau emoji.
7. Landing tanpa branding marketing: hanya judul, penjelasan, tombol pilih file, chip kebutuhan, kalimat privasi, dan footer satu baris.
