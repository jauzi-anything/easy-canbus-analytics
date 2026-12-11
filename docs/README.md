# Dokumentasi Pengembangan — CANBus Processor Web

Paket dokumen untuk membangun versi web dari aplikasi desktop CANBus Processor sebagai **proyek portofolio pribadi**. Semua dokumen adalah living document: dipakai sebagai acuan dan diperbarui sambil jalan.

## Isi paket

| Dokumen | Isi | Pembaca utama | Status |
|---|---|---|---|
| [PRD.md](PRD.md) | Dokumen Requirement: latar masalah, alur pengguna, 71 requirement fungsional, 35 aturan bisnis, 16 requirement non-fungsional (termasuk beban backend, efisiensi, dan arsitektur event-driven), 77 acceptance criteria, di luar cakupan, asumsi dan pertanyaan terbuka | Pengembang | Living document (v0.3) |
| [TEST_CASES.md](TEST_CASES.md) | 120 test case, data uji, lingkungan uji, matriks keterlacakan, ringkasan cakupan | Pengembang, AI Agent | Referensi; mulai dari subset smoke |
| [OUTPUT_SPEC.md](OUTPUT_SPEC.md) | Nama, struktur, dan isi file Excel, CSV, PNG, ZIP yang harus sama dengan desktop | Pengembang | Draf |
| [DESIGN_HANDOFF.md](DESIGN_HANDOFF.md) | Peta layar desain ke rute dan requirement, token desain, catatan file Stitch | Pengembang | Draf |
| [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) | Status setiap requirement, hasil ukur NFR, perubahan dari TDD, dan pekerjaan berikutnya | Pengembang | Diperbarui per iterasi |
| [TDD.md](TDD.md) | Rancangan teknis awal: arsitektur event-driven, efisiensi dan beban backend, stack, engine, storage, ekspor, keamanan, uji, deployment | Pengembang | Usulan, diubah sambil jalan |

Bahan pendukung di luar folder ini:

| Lokasi | Isi |
|---|---|
| `design/stitch_canbus_processor_web/` | HTML per layar dan design system dari Stitch |
| `design/screenshots/` | Render 24 layar desain pada 1440 × 900 |
| `production_ui-redesign.zip` | Aplikasi desktop (acuan perhitungan): `canbus_processor.py`, `USER_GUIDE.md`, `DEVELOPMENT_DOCUMENTATION.md`, `CHANGELOG.md`, tes |
| `WEB_UI_UX_PROMPT.md`, `WEB_UI_SCREEN_PROMPTS.md`, `STITCH_NEXT_PROMPTS.md` | Prompt desain, untuk membuat layar turunan |

## Urutan baca

1. `PRD.md` bagian A dan B untuk memahami masalah dan alur.
2. `DESIGN_HANDOFF.md` sambil membuka `design/screenshots/`.
3. `PRD.md` bagian C sampai G untuk detail requirement.
4. `OUTPUT_SPEC.md` sebelum mengerjakan ekspor.
5. `TEST_CASES.md` sebelum dan selama implementasi.
6. `TDD.md` sebagai bahan diskusi rancangan teknis.

## Konvensi ID

| Unsur | Format | Contoh |
|---|---|---|
| Requirement fungsional | `CBW-FR-nn` | CBW-FR-29 |
| Aturan bisnis | `CBW-BR-nn` | CBW-BR-07 |
| Requirement non-fungsional | `CBW-NFR-nn` | CBW-NFR-03 |
| Acceptance criteria | `CBW-AC-nn.m` (nn = FR induk) | CBW-AC-29.2 |
| Test case | `CBW-TC-nnn` | CBW-TC-045 |
| Pertanyaan / asumsi / di luar cakupan | `CBW-Q-nn` / `CBW-A-nn` / `CBW-OOS-nn` | CBW-Q-04 |
| Frame desain | `Fnn` | F04 |
| Keputusan teknis (TDD) | `D-nn` | D-08 |

ID tidak pernah dipakai ulang. Requirement yang dihapus ditandai "Dihapus di vX.Y".

## Cara kerja dokumen

- Bangun R1 (MVP) dulu. Requirement R2 dikerjakan setelah R1 jalan.
- Asumsi `CBW-A-nn` di PRD berlaku sebagai keputusan. Bila berubah pikiran, ubah dokumennya dan catat satu baris di riwayat perubahan.
- Test case: mulai dari subset smoke di `TEST_CASES.md` bagian 0. Sisanya dipakai sebagai daftar periksa saat fitur terkait selesai.
- Repositori publik: jangan commit data log, file DBC, atau kode desktop milik perusahaan. Sample report memakai data sintetis (CBW-A-11).
