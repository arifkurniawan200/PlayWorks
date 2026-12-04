# PlayWorks — Virtual Office 2D Pixel-Art (Gather-Style & Ultra-Lightweight)

**PlayWorks** adalah platform **Virtual Office 2D Pixel-Art** bergaya *Gather.town* yang dirancang **sangat ringan** secara *tech stack* (~147 KB gzipped JS, tanpa game engine berat), memiliki **Dashboard Pembuat Room** dengan arsitektur **SaaS Multi-Tenant & Feature Gating Paket**, serta dilengkapi **In-App Custom Mapmaker (PlayWorks Studio)** langsung di browser.

> Dibangun dengan estetika **Obsidian-Emerald Glassmorphism + Warm Amber-Gold** dan **Custom HTML5 Canvas 2D Engine (60 FPS)** — tanpa aset gambar eksternal karena seluruh tileset 32×32 px & karakter 4-arah di-generate secara prosedural.

---

## Pratinjau Desain & Antarmuka

| Ruang Kantor 2D & Floating-Island HUD | Command Center Admin Dashboard | PlayWorks Studio (In-App Mapmaker) |
| :---: | :---: | :---: |
| ![Office HUD](docs/assets/design-1-office-hud.jpg) | ![Admin Dashboard](docs/assets/design-2-admin-dashboard.jpg) | ![Studio Mapmaker](docs/assets/design-3-studio-mapmaker.jpg) |

*(Lihat audit UI/UX dan rincian desain lengkap di [`docs/DESIGN_AND_SKILLS.md`](docs/DESIGN_AND_SKILLS.md) serta Master Plan di [`docs/PLAN.md`](docs/PLAN.md).)*

---

## Fitur Utama & Pembeda dari Gather Biasa

### 1. Dunia Virtual 2D & Mekanik Unik
- **Floating-Island HUD (~85%+ Peta Terbuka)**: *Top-Left Slim Pill*, *Top-Center Dynamic Island (`⌘K`)*, *Collapsible `Warga` Drawer*, dan *Bottom-Center Ergonomic Dock*.
- **Co-Focus Pomodoro Aura (`Fokus 25m` / tombol `F`)**: Cincin aura amber hangat + *countdown* langsung di atas avatar, otomatis mengaktifkan *Quiet Mode*, dan rekan tim bisa klik **`Ikut Fokus`** untuk menyinkronkan timer sesi *deep work* bersama.
- **Suasana Kantor Hidup (*Living Lighting & Lo-Fi Ambient*)**: Cahaya jendela miring yang berubah mengikuti waktu lokal + toggle **Lo-Fi Ambient** prosedural via WebAudio (0 KB file audio).
- **Radial Emote Wheel (`Space`) & Pixel Confetti**: Menu radial melingkar di sekitar avatar (*Hai*, *Kopi*, *Sip*, *Yay!* dengan selebrasi confetti).
- **Basic Layout Siap Pakai**: Setiap kantor baru otomatis terisi peta Lantai 1 lengkap (*Engineering & Product Pods*, *Co-Focus Pods*, *Ruang Sprint Alpha* Private Zone, *Breakout Lounge*, *Copy & Utility*, koridor batu, *Spawn Rug*, *Tangga Lt. 2*, dan 4 item koleksi tersembunyi).
- **Navigasi Halus**: `WASD` / tombol panah, *Click-to-Move* (A\* Pathfinding), duduk di kursi (`E` / klik), *Command Palette* (`⌘K` / `Ctrl+K`), dan interaksi objek (*Whiteboard*, *Bulletin Board*, *Coffee Machine*, *Collectibles*).

### 2. Multiplayer Real-Time (`ws`) & Privasi Ruangan
- Sinkronisasi posisi 15Hz dengan interpolasi mulus, status kehadiran (`Available`, `Fokus`, `Sibuk`, `Away`), dan *custom status*.
- **Floating Chat Panel** 3 saluran: *Kantor (Global)*, *Zona Saat Ini*, dan *Direct Message (DM 1-on-1)*.
- **Panggil (`Ring`)** & **Ikuti (`Follow` auto-walk)** antar rekan kerja lintas zona/lantai.
- **`Kunci Ruangan` + `Ketuk Pintu`**: Mengunci *Private Zone* secara real-time (memblokir akses dari luar) dilengkapi alur *Ketuk Pintu* → *Izinkan / Tolak*.

### 3. LiveKit SFU Spatial Audio, Video & Whiteboard Kolaboratif
- **Selective Track Subscription (`autoSubscribe: false`)**: Isolasi suara penuh di *Private Zone*, *proximity volume attenuation* di area terbuka, dan siaran *Spotlight* — disertai garis putus-putus kuning koneksi spasial di kanvas.
- **Top-Center Floating Screen Share PiP** (`Perbesar / Kecilkan`) + strip kamera spasial; `livekit-client` di-*lazy-load* agar bundle awal tetap sangat ringan.
- **Whiteboard Kolaboratif Real-Time**: Klik tombol **`Papan`** di dock atau objek papan tulis di kantor (5 warna pena, ketebalan, penghapus, bersihkan, unduh PNG, tersinkron via `/ws`).

### 4. Dashboard Pembuat Room, SaaS Packages & PlayWorks Studio
- **Auth Hybrid**: **Google OAuth 2.0** (PKCE + HttpOnly JWT cookie) untuk pembuat/anggota kantor + **Guest Mode (Tanpa Login)** dengan kustomisasi avatar pixel-art 4-arah & proteksi password ruangan.
- **Command Center Dashboard (`/dashboard/:slug`)**:
  - **Live Office Heartbeat**: Mini-floorplan 2D real-time menampilkan titik kehadiran karyawan & kepadatan tiap zona.
  - **Manajemen Tim, Peran & Undangan**: Role `Owner`, `Admin`, `Mapmaker`, `Member`, `Guest`, penetapan meja, link undangan, serta pengaturan batas kursi kustom (`customSeatLimit`).
  - **Keamanan & Tamu**: Toggle akses Guest tanpa login, *Guest Check-In Approval*, *Password Ruangan*, dan *Email Domain Whitelist*.
  - **Sistem Paket SaaS & Entitlement Guard**: Pembatasan kuota & fitur terpusat di server (`Starter Gratis`, `Pro Team`, `Business`) untuk kursi karyawan, tamu online, jumlah lantai, jumlah ruang privat, kualitas video, dan fitur keamanan.
- **PlayWorks Studio (`/studio/:slug`)**: In-App Mapmaker dengan *4-Step Segmented Bar* (`Arsitektur`, `Furnitur`, `Zona & Audio`, `Gamifikasi` + `Template Dasar`), *Undo/Redo*, *Inspector Properti Zona*, dan tombol **`Publikasikan`** yang langsung menyiarkan peta terbaru ke seluruh pengguna di lantai tersebut.

---

## Arsitektur & Tech Stack Ultra-Ringan

```mermaid
flowchart TB
    subgraph Client["Frontend (Vite + React 19 + Tailwind v4 + Zustand — ~147 KB gzipped)"]
        Canvas["Custom HTML5 Canvas 2D Engine (60 FPS, 32x32 Procedural Pixel Art)"]
        HUD["Floating-Island HUD + Admin Command Center + PlayWorks Studio"]
        WB["Lightweight Canvas Whiteboard"]
        LKClient["livekit-client SDK (Lazy-loaded, autoSubscribe: false)"]
    end

    subgraph Server["Single Monolith Backend (Node.js 22 + Hono + Native ws)"]
        API["Hono HTTP API (Auth Google/Guest, Entitlement Guard, Workspaces, Maps)"]
        WS["Native WebSocket (/ws — Presence, Chat, Lock/Knock, Whiteboard, Map Sync)"]
        Hub["In-Memory Room Hub (Redis-ready Interface)"]
        DB[("SQLite via @libsql/client + Drizzle ORM (tanpa Python/node-gyp, siap Turso/Postgres)")]
    end

    SFU["LiveKit SFU Server (Single Go Binary / Docker)"]

    HUD <--> Canvas
    HUD <--> API
    Canvas <--> WS
    WB <--> WS
    LKClient <--> SFU
    API --> SFU
    API <--> DB
    WS <--> Hub
    WS <--> DB
```

| Lapisan | Teknologi | Alasan Pemilihan |
| :--- | :--- | :--- |
| **2D World & Mapmaker** | Custom HTML5 Canvas 2D | Tanpa overhead Phaser/Pixi (~1.2 MB+), 60 FPS stabil, nol konflik WebGL dengan video WebRTC, kode renderer dipakai ulang oleh Studio Mapmaker & Dashboard Heartbeat. |
| **Frontend UI** | React 19 + Vite + Tailwind CSS v4 + Zustand | Bundle utama **147 KB gzipped JS** & **7.9 KB gzipped CSS**; `livekit-client` dimuat *on-demand*. |
| **Backend & Realtime** | Hono + native `ws` (TypeScript) | Satu proses ringan (~60 MB RAM), validasi Zod penuh, latensi rendah. |
| **Database** | SQLite (`@libsql/client`) + Drizzle ORM | Prebuilt binary (tanpa Python/`node-gyp` di Windows), nol container DB tambahan, & siap migrasi ke Turso/PostgreSQL. |
| **Auth** | Arctic (Google OAuth 2.0 PKCE) + JWT Cookie + scrypt | Aman, standar industri, mendukung Google OAuth sekaligus Guest tanpa login. |
| **Audio/Video/Screen** | LiveKit SFU (`livekit-server-sdk` v2) | Binary Go ringan dengan *selective subscription* untuk audio spasial & ruang rapat privat. |

---

## Struktur Repositori

```text
PlayWorks/
├── packages/
│   └── shared/                 # Kontrak bersama: plans, map, basicLayout, api, ws
├── apps/
│   ├── server/                 # Backend Hono + native ws + Drizzle SQLite + LiveKit token
│   │   ├── drizzle/            # File migrasi SQL Drizzle
│   │   └── src/
│   │       ├── db/             # Schema & inisialisasi + plan seeding
│   │       ├── realtime/       # Room Hub & WebSocket handler (/ws)
│   │       ├── routes/         # auth, plans, workspaces, members, floors, rooms/media
│   │       └── entitlements.ts # SaaS Quota & Feature Gating Guard
│   └── web/                    # Frontend React + Canvas 2D Engine + Studio Mapmaker
│       └── src/
│           ├── engine/         # Pixel-art atlas, A* pathfinder, 2D world, preview, WebAudio
│           ├── components/     # Floating-Island HUD, Whiteboard, Media PiP, UI Primitives
│           ├── lib/            # Typed API client, auth store, wsClient, LiveKit spatial
│           └── pages/          # landing, dashboard, room, studio
├── docs/
│   ├── PLAN.md                 # Master Plan (Riset Gather, PRD, Skema DB, Roadmap)
│   ├── DESIGN_AND_SKILLS.md    # Audit UI/UX, 5 Konsep Unik, 3 Desain & Daftar Skills
│   └── assets/                 # Mockup visual desain UI PlayWorks
├── .agents/skills/             # 11 Agent Skills (Hono, Drizzle, LiveKit, UI/UX, Game UI, dll.)
├── AGENTS.md                   # Panduan ringkas untuk developer & AI coding agents
├── docker-compose.yml          # LiveKit SFU dev server lokal
└── .env.example                # Template variabel lingkungan
```

---

## Cara Menjalankan (Quick Start)

### Prasyarat
- **Node.js 22+** dan **npm** (tanpa Python, tanpa C++ Build Tools, dan **tanpa wajib Docker**!)

### 1. Instalasi & Konfigurasi
```bash
git clone https://github.com/arifkurniawan200/PlayWorks.git
cd PlayWorks
cp .env.example .env
npm install
```

> **Catatan Auth Lokal**: Jika `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET` di `.env` dibiarkan kosong saat mode development, tombol **Mode Pengembangan Lokal (Dev Login)** aktif otomatis agar Anda bisa langsung membuat kantor dan menguji seluruh fitur. Untuk Google OAuth asli, daftarkan redirect URI `${PUBLIC_URL}/api/auth/google/callback` di Google Cloud Console lalu isi kredensialnya di `.env`.

### 2. Menjalankan Aplikasi (Development)
```bash
# Jalankan backend (:8787) dan frontend Vite (:5173) bersamaan
npm run dev

# Opsional (terminal terpisah): nyalakan LiveKit SFU lokal untuk Mic/Kamera/Screen Share
# Tidak butuh Docker — otomatis mengunduh & menjalankan binary Go ringan livekit-server!
npm run livekit
```
*(Alternatif tanpa menjalankan server LiveKit lokal: daftar gratis di [LiveKit Cloud](https://cloud.livekit.io) lalu isi `LIVEKIT_URL`, `LIVEKIT_API_KEY`, dan `LIVEKIT_API_SECRET` di `.env`.)*

Buka `http://localhost:5173` di browser Anda.

### 3. Build & Jalankan Produksi (Single Process)
```bash
npm run build
npm run start
```
Pada mode produksi (`NODE_ENV=production`), `apps/server` melayani API, WebSocket `/ws`, sekaligus static bundle SPA dari `apps/web/dist` dalam satu proses ringan.

---

## Pintasan Keyboard di Ruang Kantor

| Tombol | Fungsi |
| :--- | :--- |
| `W A S D` / Panah | Menggerakkan avatar |
| Klik Lantai | Berjalan otomatis (*A\* Pathfinding*) |
| `E` / Klik Kursi atau Objek | Duduk di kursi, buka Whiteboard, ambil kopi, baca papan pengumuman |
| `Space` | Buka **Radial Emote Wheel** (*Hai*, *Kopi*, *Sip*, *Yay!* confetti) |
| `F` | Mulai / hentikan **Co-Focus Pomodoro 25m** |
| `⌘K` / `Ctrl+K` | Buka **Command Palette** (cari & hampiri rekan atau ruangan) |
| `+` / `-` / Scroll | Perbesar / perkecil kamera |
| `?` | Tampilkan bantuan pintasan |

---

## Dokumentasi & Skills dalam Repositori
- [`docs/PLAN.md`](docs/PLAN.md) — Riset Gather 1.0/2.0, arsitektur SaaS & skema paket, skema database, dan roadmap 4 fase.
- [`docs/DESIGN_AND_SKILLS.md`](docs/DESIGN_AND_SKILLS.md) — Audit UI/UX, 5 konsep unik PlayWorks, 3 desain UI utama, dan daftar 11 skills.
- [`.agents/skills/`](.agents/skills/) — 11 `SKILL.md` terkurasi (`hono`, `drizzle`, `tailwindcss`, `frontend-design`, `ui-ux-pro-max`, `ui-design`, `game-ui-design`, `pixel-art-sprites`, `websocket-realtime`, `authentication-oauth`, `livekit-spatial-sfu`).
- [`AGENTS.md`](AGENTS.md) — Panduan konvensi & perintah untuk developer dan AI coding agent.
