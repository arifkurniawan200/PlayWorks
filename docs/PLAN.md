# Master Plan PlayWorks — Virtual Office SaaS (Gather-Style & Ultra-Lightweight)

Dokumen ini merupakan **Product Requirements Document (PRD)** dan **Blueprint Arsitektur Ringan** untuk membangun **PlayWorks** berdasarkan:
1. **Riset mendalam fitur & model bisnis Gather (Gather 1.0 & 2.0)**.
2. **Desain visual referensi** (*2D Top-Down Pixel Art* + *Dark Emerald Glassmorphism HUD*).
3. **Kebutuhan bisnis & produk Anda**:
   - **Basic Layout siap pakai** (sesuai referensi) + **Custom Mapmaker** agar ruang kantor, zona spasial, dan gamifikasi dapat dikustomisasi pembuat room.
   - **Dashboard Pembuat Room (Admin)** untuk mengatur jumlah karyawan/kapasitas, role, akses tamu, dan pengaturan ruangan.
   - **Arsitektur SaaS siap monetisasi** dengan sistem **Package / Tier Berbayar** (*feature gating* & limitasi kuota sejak hari pertama).
   - **Login Google OAuth + Guest Mode (tanpa login)** & **LiveKit SFU**.
   - **Tech Stack Ultra-Ringan** (hemat RAM/CPU, *bundle* kecil, *deployment* simpel & murah).

---

## 1. Hasil Riset Gather & Requirement Fitur PlayWorks

Dari riset terhadap **Gather 1.0 & Gather 2.0** (hingga 2026 — di mana Gather menghentikan paket gratis sejak Sept 2025 dan mematok harga \$12–\$15/member/bulan dengan *free guest*), berikut pemetaan fitur inti Gather yang menjadi standar requirement PlayWorks sekaligus celah nilai jual kita (hadir dengan paket *Free Tier* ringan dan arsitektur hemat biaya):

| Kategori Fitur (Standar Gather) | Implementasi di PlayWorks |
| :--- | :--- |
| **Proximity Audio & Video** | Koneksi otomatis saat avatar berdekatan (*Euclidean radius*) dengan volume *attenuation* halus + garis koneksi putus-putus kuning. |
| **Private Areas (Meeting Rooms)** | Zona terisolasi (garis putus-putus biru) seperti *Ruang Sprint & Rapat Alpha/Beta*. Dilengkapi **Kunci Ruangan (`Room Lock`)**, **Ketuk Pintu (`Knock`)**, dan *Max Occupancy*. |
| **Quiet Mode / Focus** | Memperkecil radius proximity menjadi 1 tile (atau mute otomatis) agar karyawan bisa *deep work* tanpa terganggu suara sekitar. |
| **Spotlight / Megaphone Tile** | Tile panggung khusus untuk *All-Hands* / *Townhall* — avatar yang berdiri di atasnya menyiarkan suara & video ke seluruh lantai (termasuk menembus *Private Area*). |
| **Claim & Personalize Desk** | Karyawan bisa mengklaim meja permanen di *Engineering Pods*, kembali cepat ke meja (`Ctrl/⌘ + D`), dan menaruh dekorasi meja kecil. |
| **Social Interaction (`Wave`, `Ring`, `Follow`)** | Melambaikan tangan (*Wave*), memanggil/dering (*Ring* `📞`), *Follow/Ikuti* (auto-walk lintas lantai), *Chat* (Office Global, Nearby/Zone, DM 1-on-1). |
| **Screen Share & Collaboration** | Berbagi layar via LiveKit + preview *Floating PiP* (Top-Center, bisa *expand/pin*) + **Whiteboard Kolaboratif** & **Interactive Objects** (embed link/dokumen/papan pengumuman). |
| **Mapmaker (In-App Editor)** | Mulai dari **Basic Layout Template**, lalu Admin/Mapmaker dapat menggambar lantai/dinding, menaruh furnitur, melukis *Tile Effects* (`Impassable`, `Private Zone`, `Desk`, `Portal`, `Spotlight`, `Collectible`). |
| **Space Access & Guest Check-In** | 4 lapis keamanan ala Gather: *Public Link*, **Space Password**, **Guest Check-In** (tamu memilih ingin bertemu siapa → karyawan *Accept/Decline* → pass 24 jam), dan **Email Domain Whitelist** (paket berbayar). |
| **Roles & Permissions** | 4 role: `Owner/Admin`, `Mapmaker`, `Member (Karyawan)`, dan `Guest (Tamu)` dengan *toggle permission* yang bisa diatur Admin. |

---

## 2. Arsitektur Tech Stack Ultra-Ringan

Untuk menjaga aplikasi tetap **sangat ringan** (cepat dibuka di laptop standar, hemat RAM server, dan murah di-hosting), kita menghindari *game engine* & *framework* berat (seperti Phaser 3 yang >1.2 MB, Excalidraw >2 MB, atau kombinasi Redis + Postgres + Socket.IO yang boros memori):

```mermaid
flowchart TB
    subgraph Client["Frontend Ultra-Ringan (Vite + React + Tailwind v4)"]
        Canvas["Custom HTML5 Canvas 2D Engine (<30 KB, 60 FPS, pixelArt)"]
        HUD["HUD Overlay + Admin Dashboard (Zustand ~1 KB)"]
        WB["Lightweight Canvas/SVG Whiteboard"]
        LKClient["livekit-client SDK (Selective Subscribe)"]
    end

    subgraph Server["Single Monolith Backend (~60 MB RAM - Node.js/Bun + TS)"]
        API["Hono HTTP API (Auth Google/Guest, Admin, Plan Gating, Map JSON)"]
        WS["Native WebSocket ('ws') - State Sync, Chat, Lock, Whiteboard"]
        Mem["In-Memory Spatial Grid & Presence Store (Redis-ready Interface)"]
        DB[("SQLite / LibSQL + Drizzle ORM (Migrasi 1-baris ke Postgres)")]
    end

    SFU["LiveKit Server SFU (Single Go Binary / 1 Container)"]

    HUD <--> Canvas
    HUD <--> API
    Canvas <--> WS
    WB <--> WS
    LKClient <--> SFU
    API --> SFU
    API <--> DB
    WS <--> Mem
    WS <--> DB
```

### Mengapa Stack Ini Jauh Lebih Ringan?
| Komponen | Pilihan Ringan | Keunggulan Dibanding Stack Berat |
| :--- | :--- | :--- |
| **2D World & Mapmaker** | **Custom HTML5 Canvas 2D** (`imageSmoothingEnabled = false`) | **< 30 KB** (vs Phaser 3 ~1.2 MB). Nol konflik WebGL dengan video WebRTC, sangat hemat baterai, dan kode renderer bisa langsung dipakai ulang untuk **In-App Mapmaker**! |
| **Frontend UI & State** | **React 19 + Vite + Tailwind CSS v4 + Zustand** | *Tree-shaken* minimal, *hot reload* instan, performa render HUD tinggi untuk daftar 50+ user online. |
| **Backend API & Realtime** | **Hono + Native `ws` (TypeScript)** | Hono (~14 KB) & `ws` jauh lebih hemat RAM dan latensi dibanding Express + Socket.IO; 1 proses ringan cukup melayani ratusan user serentak. |
| **Database & ORM** | **SQLite (`better-sqlite3` / LibSQL) + Drizzle ORM** | **Nol RAM container database tambahan** saat awal/MVP, query mikrodetik. Karena pakai **Drizzle ORM**, saat trafik besar cukup ganti adapter ke PostgreSQL tanpa ubah logika aplikasi. |
| **Presence & Room State** | **In-Memory Store** (dengan *interface* siap Redis) | Tidak wajib menjalankan Redis di awal; jika nanti *scale* ke multi-server, tinggal aktifkan adapter Redis. |
| **Whiteboard Kolaboratif** | **Custom Lightweight Canvas/SVG Board** via `ws` | Ukuran < 15 KB (vs Excalidraw/tldraw multi-MB), tetap mendukung pen, kotak, panah, *sticky note*, teks, dan hapus sinkron real-time. |
| **Audio/Video/Screen** | **LiveKit SFU** | Binary Go yang sangat efisien; fitur *selective track subscription* memastikan klien hanya menerima *stream* orang di zona/radius yang sama. |

> [!TIP]
> **Total footprint deployment awal hanya 2 proses**: `playworks-server` (API + WS + Static Frontend, ~60 MB RAM) dan `livekit-server` (~50–100 MB RAM). Bisa berjalan lancar bahkan di VPS 1–2 GB RAM!

---

## 3. Desain Sistem SaaS: Admin Dashboard & Package Berbayar (Feature Gating)

Agar sistem siap dikomersialkan di masa depan tanpa *refactor* besar, arsitektur **Multi-Tenant Workspace** dan **Entitlement / Plan Engine** dibangun sejak awal.

### A. Dashboard Pembuat Room (`/dashboard`)
Pembuat room (login Google) memiliki panel manajemen khusus dengan menu:
1. **Overview & Statistik Ruangan**:
   - Jumlah karyawan terdaftar vs kuota paket (mis. `12 / 15 Karyawan`), jumlah online saat ini, status paket aktif, dan link undangan cepat.
2. **Manajemen Karyawan & Role (`Members & Guests`)**:
   - Atur batas maksimal karyawan aktif/terdaftar sesuai kuota paket.
   - Undang karyawan via *Invite Link* atau email, ubah role (`Admin`, `Mapmaker`, `Member`, `Guest`), nonaktifkan/kick user, dan atur **Desk Assignment**.
   - Log & manajemen **Guest Pass** (daftar tamu aktif/expired, tombol *Revoke*).
3. **Pengaturan Akses & Keamanan Ruangan (`Space Access`)**:
   - Toggle **Izinkan Guest (Tanpa Login)** on/off.
   - Toggle **Guest Check-In** (tamu harus izin ke karyawan di dalam sebelum masuk).
   - **Space Password** untuk tamu.
   - **Email Domain Whitelist** (mis. hanya `@perusahaan.com` — terkunci di paket berbayar).
   - **Role Permissions Matrix** (checklist siapa yang boleh edit map, kunci ruangan, broadcast spotlight, klaim meja).
4. **Pengaturan Tata Ruang & Kustomisasi (`Map & Zones`)**:
   - Pilih **Basic Layout** bawaan atau buka **In-App Mapmaker** untuk mengedit layout, menambah/menghapus zona privat, mengatur nama lantai, dan mengaktifkan/menonaktifkan gamifikasi (`Koleksi`).
5. **Paket & Tagihan (`Plan & Quota` — Siap Payment Gateway)**:
   - Menampilkan pemakaian kuota real-time (Seats, Floors, Private Rooms, Mapmaker, Guests) + tombol upgrade paket (disiapkan integrasi Midtrans / Xendit / Stripe di fase monetisasi).

### B. Skema Package / Tier Berbayar (Database-Driven Feature Gating)
Setiap `workspace` terikat pada `plan_id` yang dibaca oleh **Entitlement Guard** di backend (API & WebSocket) dan frontend (badge lock/upgrade):

| Batasan / Fitur (*Entitlement Key*) | **Free / Starter** | **Pro / Team** (Berbayar) | **Business / Enterprise** |
| :--- | :---: | :---: | :---: |
| `max_members` (Karyawan terdaftar) | 10 orang | 50 orang | Unlimited / Custom |
| `max_concurrent_users` (Online serentak) | 10 orang | 50 orang | 200+ orang |
| `max_guests_concurrent` (Tamu tanpa login) | 3 tamu | 15 tamu | Unlimited |
| `max_floors` (Jumlah Lantai / Peta) | 1 lantai (Basic) | 3 lantai (Lt. 1, Lt. 2, Eksterior) | Unlimited |
| `max_private_zones` (Ruang Rapat Privat) | 2 zona | 10 zona | Unlimited |
| `mapmaker_level` (Kustomisasi Peta) | Basic (Edit Nama Zona & Desk) | Full Mapmaker (Furnitur, Zona, Dinding) | Full + Custom Asset Upload |
| `gamification_custom` (Koleksi Custom) | Preset bawaan | Custom posisi & item koleksi | Custom + Leaderboard/Badge |
| `video_quality` & `screen_share` | 480p • 1 screen share/zona | 720p/1080p • Multi screen share | 1080p HD • Multi screen + Recording* |
| `security_domain_whitelist` | ❌ | ✅ | ✅ + SSO |
| `guest_checkin_approval` | ❌ | ✅ | ✅ |
| `custom_branding` (Logo & Warna Kantor) | ❌ | ✅ (Logo Kantor) | ✅ (White-label + Custom Domain) |

> [!NOTE]
> Semua batasan di atas disimpan sebagai JSON/kolom pada tabel `plans` dan dicek lewat satu fungsi terpusat `checkEntitlement(workspaceId, featureKey)`. Saat *development* lokal, Admin dapat menguji semua paket atau memakai *override* fitur tanpa hambatan.

---

## 4. Rincian Lengkap 7 Modul Fitur yang Akan Didevelop

### Modul 1: Multi-Tenant Auth, Workspace Entry & Avatar Customizer
- **Google OAuth 2.0**: Wajib untuk *Room Creator / Admin* (membuat kantor & akses Dashboard), opsional untuk karyawan (menyimpan avatar, meja permanen, koleksi).
- **Guest Mode (Tanpa Login)**: Tamu/karyawan dapat langsung masuk lewat link `/room/:slug` cukup dengan mengisi nama & pilih avatar (jika diizinkan Admin di pengaturan ruangan).
- **Avatar Customizer Pixel-Art**: Kustomisasi warna kulit, gaya rambut, aksesori topi (termasuk topi jerami seperti referensi), dan warna pakaian dengan preview 4 arah.
- **Pre-Join Device Check**: Pilih kamera/mikrofon & tes suara sebelum masuk peta.

### Modul 2: Pixel-Art Asset Pipeline & Custom Canvas 2D Engine
- **Built-in Pixel-Art Generator (32×32 px)**: Script generator tileset & spritesheet tajam tanpa aset eksternal (lantai kayu, jalan batu, keramik utility, dinding kayu, jendela, meja komputer 40-seat, kursi warna, sofa lounge, meja rapat, printer, papan tulis, tangga, tanaman, emblem spawn, dan karakter 4-arah *idle/walk/sit*).
- **Basic Layout Bawaan (Default Template)**: Persis seperti desain referensi Anda:
  - *Engineering & Product Pods* (kiri atas), *Ruang Sprint & Rapat Alpha/Beta* (kanan atas, Private Zone), *Breakout Lounge* (kiri bawah), *Copy/Utility Area* (kanan bawah), *Jalan Batu Tengah*, *Spawn Emblem*, *Tangga Lt. 2*, dan *Pintu Keluar Eksterior*.
- **Engine Pergerakan Ringan**: `WASD`/Arrow, *Click-to-Move* (*A\* Pathfinding* ringan), *Y-Sorting*, interaksi duduk di kursi (`E`/klik), *Smooth Camera Follow + Zoom*, serta perpindahan antar lantai/portal.

### Modul 3: Customizable Mapmaker (In-App Room Builder)
- Mode **Edit Kantor** langsung di atas Canvas 2D yang sama (khusus role `Admin` / `Mapmaker`, dikontrol oleh `mapmaker_level` paket):
  1. **Floor & Wall Brush**: Lukis ulang lantai (kayu, batu, keramik, rumput) dan dinding pembatas.
  2. **Object Picker**: Tambah/geser/hapus furnitur (meja kerja, kursi, sofa, meja rapat, whiteboard, printer, tanaman, dekorasi, papan pengumuman).
  3. **Zone & Tile Painter**: Gambar ulang area **Private Zone** (atur nama ruangan, max occupancy, izinkan kunci ruangan), **Claimable Desk Area**, **Spotlight Tile**, **Portal / Tangga**, dan **Spawn Point**.
  4. **Gamification Editor**: Tempatkan atau aktifkan/nonaktifkan item **Koleksi** (`0/N`) dan pesan papan pengumuman.
  5. **Publish & Live Sync**: Perubahan peta disimpan sebagai JSON ringkas ke DB dan langsung ter-update ke semua user di ruangan.

### Modul 4: Real-Time Presence, Spatial Mechanics & Sosial
- Sinkronisasi posisi `(x, y, dir, action, zoneId)` via native `ws` (15–20 Hz) dengan interpolasi mulus.
- **Status Kehadiran**: `Available`, `Busy`, `Focus (Quiet Mode)`, `Away` (auto-idle), dan *Custom Status* (mis. `DEPLOY ARTAKUY`).
- **Kunci Ruangan (`Room Lock`) & Ketuk Pintu (`Knock`)**: Mengunci *Private Zone* + popup *Izinkan/Tolak* saat ada yang mengetuk.
- **Interaksi Sosial**: *Wave* (animasi lambaian), *Ring/Panggil* (`📞`), *Follow/Ikuti* (auto-walk lintas zona), *Claim Desk* (`Ctrl+D` kembali ke meja), *Bulletin Board*, dan sistem *Koleksi*.
- **Chat Multi-Scope**: *Office Global*, *Nearby/Zone*, dan *Direct Message (DM 1-on-1)*.

### Modul 5: LiveKit SFU (Spatial Audio, Video & Screen Share)
- Penerbitan token LiveKit per `workspace + floor` dengan validasi kuota paket (`max_concurrent_users`, `video_quality`).
- **Selective Subscription Engine**: Otomatis subscribe/unsubscribe audio & video berdasarkan aturan **Private Zone** vs **Proximity Radius** vs **Spotlight Tile** (serta *Quiet Mode*).
- **Spatial Attenuation**: Volume suara menyesuaikan jarak di area terbuka; visual garis kuning putus-putus antar avatar yang terhubung.
- **Screen Share + Top-Center Floating PiP**: Preview layar yang dibagikan di bagian atas tengah layar (bisa *drag*, *pin*, *fullscreen*).

### Modul 6: HUD Overlay (Dark Emerald Glassmorphism) & Whiteboard Ringan
- **Top-Left User & Room Card**: Nama user, zona aktif, tipe zona (`Suara Privat Zona`), progres `Koleksi`, dropdown status + custom status, toggle `Kunci Ruangan`, tombol `▲ Naik Lt. 2` & `Keluar ke Jl Bunga Widella II`.
- **Right Sidebar (`Warga Terhubung`)**: Status sinkronisasi, filter/pencarian, daftar user dengan avatar mini, custom status, lokasi zona, status mic, serta aksi `📞`, `💬`, `Ikuti`.
- **Top-Right Quick Toolbar**: Speaker global, tombol Invite, badge counter jumlah online (emas), tombol **Minimap**, tombol **Edit Map** (khusus Admin/Mapmaker), tombol **Dashboard**, dan toggle sidebar.
- **Bottom-Right Control Dock**: `Mic Mati`, `Kolaborasi` (buka Whiteboard ringan per ruangan), `Kamera`, `Bagikan Layar`.

### Modul 7: Dashboard Pembuat Room & SaaS Entitlement Engine
- Halaman `/dashboard` terpisah dengan tema senada (*Dark Emerald*):
  - Daftar Workspace yang dimiliki/diikuti + tombol **Buat Kantor Baru** (pilih Basic Layout).
  - Pengaturan kapasitas karyawan, manajemen member & role, Guest Check-In & Security, Desk Manager, dan panel **Plan & Kuota**.
  - Enforcement batas paket secara *real-time* di server (menolak join jika penuh, membatasi lantai/zona, menandai fitur Pro di UI).

---

## 5. Struktur Data Ringkas (Database Schema)

```mermaid
erDiagram
    PLANS ||--o{ WORKSPACES : "governs limits"
    USERS ||--o{ WORKSPACE_MEMBERS : "joins"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "has"
    WORKSPACES ||--o{ FLOORS : "contains"
    WORKSPACES ||--o{ GUEST_PASSES : "issues"
    FLOORS ||--o{ DESK_CLAIMS : "assigns"
    USERS ||--o{ USER_COLLECTIBLES : "finds"

    PLANS {
        string id PK
        string name
        int max_members
        int max_concurrent_users
        int max_floors
        int max_private_zones
        string mapmaker_level
        json features_json
    }
    WORKSPACES {
        string id PK
        string slug UK
        string name
        string owner_id FK
        string plan_id FK
        int custom_seat_limit
        boolean allow_guest
        boolean guest_checkin_enabled
        string space_password_hash
        json allowed_domains_json
    }
    FLOORS {
        string id PK
        string workspace_id FK
        int floor_index
        string name
        json map_data_json
    }
```

---

## 6. Roadmap Eksekusi Bertahap (4 Fase)

### Fase 1 — Fondasi Ringan, Auth, Dashboard Dasar & Basic Layout Engine
- Setup monorepo ringan (`apps/web`, `apps/server`, `packages/shared`) + `docker-compose.yml` khusus **LiveKit Server**.
- Database SQLite + Drizzle ORM lengkap dengan skema `plans`, `users`, `workspaces`, `workspace_members`, `floors`.
- **Google OAuth + Guest Mode** + **Plan/Entitlement Guard**.
- **Dashboard Pembuat Room (`/dashboard`)**: Buat kantor (otomatis terisi Basic Layout), atur batas karyawan, kelola member/role, pengaturan Guest & Password.
- **Pixel-Art Asset Generator (32×32)** + **Custom Canvas 2D Engine** menampilkan Basic Layout Lantai 1 (sesuai referensi) & navigasi avatar (`WASD`, *Click-to-Move*, duduk, zona).

### Fase 2 — HUD Lengkap & Real-Time Multiplayer (`ws`)
- Implementasi penuh HUD **Dark Emerald Glassmorphism** (Top-Left Card, Right Sidebar `Warga Terhubung`, Top-Right Toolbar + Minimap, Bottom-Right Dock).
- Native WebSocket server untuk sinkronisasi posisi, status/custom status, *Quiet Mode*, `Ikuti` (A* follow), `Panggil/Ring`, *Wave*, Chat (Global/Nearby/DM), `Kunci Ruangan` + *Ketuk Pintu*, dan *Claim Desk*.
- Multi-floor (`Naik Lt. 2` & `Keluar ke Jl Bunga Widella II`) yang menghormati batas `max_floors` paket.

### Fase 3 — LiveKit SFU (Spatial Audio/Video/Screen) & Whiteboard Ringan
- Integrasi **LiveKit SFU** dengan *Selective Subscription* (Private Zone isolation + Proximity attenuation + Spotlight Tile).
- Visual garis putus-putus kuning koneksi audio & indikator bicara.
- **Screen Share** + **Top-Center Floating PiP Preview** (drag/pin/expand).
- **Whiteboard Kolaboratif Ringan** (tombol `Kolaborasi` & klik objek papan tulis di ruang rapat) + **Sistem Koleksi (`0/12`)** & Papan Pengumuman.

### Fase 4 — In-App Custom Mapmaker & Kesiapan Monetisasi Paket
- Bangun **In-App Mapmaker** (Brush lantai/dinding, Object Picker furnitur, Zone & Tile Painter, Gamification editor) langsung di atas Canvas 2D engine dengan pembatasan sesuai `mapmaker_level` paket.
- **Guest Check-In Flow** (tamu pilih anggota → notifikasi *Accept/Decline* → pass 24 jam) & **Email Domain Whitelist**.
- Halaman perbandingan paket & hook kesiapan integrasi Payment Gateway (Midtrans/Xendit/Stripe) + *stress test* & optimasi performa.
