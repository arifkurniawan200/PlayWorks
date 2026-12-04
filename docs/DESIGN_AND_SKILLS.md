# PlayWorks — Audit UI/UX, Konsep Unik, 3 Desain Utama & Daftar Skills

Dokumen ini merangkum seluruh **11 Agent Skills** yang dikumpulkan di [`.agents/skills/`](../.agents/skills/), hasil audit UI/UX terhadap referensi visual awal, 5 fitur pembeda PlayWorks, serta 3 desain UI target yang menjadi acuan implementasi.

---

## 1. Inventaris 11 Agent Skills (`.agents/skills/`)

| Skill | Sumber GitHub | Peran di PlayWorks |
| :--- | :--- | :--- |
| **`hono`** | `mikkelkrogsholm/dev-skills` | Backend HTTP API ultra-ringan (Auth, Admin Dashboard, Entitlement Guard, Map JSON). |
| **`drizzle`** | `mikkelkrogsholm/dev-skills` | Schema-as-code & query builder SQLite yang siap migrasi 1-baris ke PostgreSQL. |
| **`tailwindcss`** | `mikkelkrogsholm/dev-skills` | Styling HUD *Obsidian-Emerald* & Dashboard menggunakan Tailwind CSS v4 (`@theme`, `@utility`). |
| **`frontend-design`** | `anthropics/skills` | Arah estetika UI yang tajam, konsisten, dan bebas tampilan generik. |
| **`ui-ux-pro-max`** | `nextlevelbuilder/ui-ux-pro-max-skill` | Hierarki visual, rasio kontras WCAG, ukuran klik ≥ 44px, dan *anti-clutter*. |
| **`ui-design`** | `omer-metin/skills-for-antigravity` | Presisi tata letak ala Apple/Figma/Linear, *breathing room*, dan kontrol kontekstual. |
| **`game-ui-design`** | `omer-metin/skills-for-antigravity` | Filosofi HUD game: area dunia 2D tetap lega (~85%+), *diegetic UI*, & *radial menu*. |
| **`pixel-art-sprites`** | `omer-metin/skills-for-antigravity` | Generator tileset kantor 32×32 px & spritesheet karakter 4-arah (*idle/walk/sit*). |
| **`websocket-realtime`** | `omer-metin/skills-for-antigravity` | Arsitektur native `ws` untuk posisi, status, chat/DM, `Kunci Ruangan`, `Ikuti`, & whiteboard. |
| **`authentication-oauth`** | `omer-metin/skills-for-antigravity` | Google OAuth 2.0 (`arctic` PKCE), HttpOnly JWT session, Guest Pass, & scrypt password. |
| **`livekit-spatial-sfu`** | Disarikan dari `livekit/livekit`, `livekit/node-sdks`, `livekit/client-sdk-js` | Token v2, `autoSubscribe: false` *selective subscription*, *Private Zone isolation*, & PiP Screen Share. |

---

## 2. Audit UI/UX & Konsep Unik PlayWorks

1. **Floating-Island HUD (~85%+ Peta Terbuka)**: Memadatkan kartu status kiri atas menjadi 1 *slim pill*, memusatkan kontrol media & aksi ke *Bottom-Center Dock*, serta menyatukan `⌘K` Command Palette + timer fokus di *Top-Center Dynamic Island*.
2. **Co-Working Pomodoro & Flow Aura (`Fokus 25m`)**: Cincin aura amber hangat + *countdown* langsung di atas avatar & sinkronisasi **Ikut Fokus** antar rekan satu tim.
3. **Suasana Kantor Hidup (*Living Lighting & Lo-Fi Ambient*)**: Sinar jendela miring + suhu cahaya mengikuti waktu lokal + suara ambient *Lo-Fi* prosedural via WebAudio (0 KB file audio).
4. **In-World Radial Emote Wheel (`Space`) & Pixel Confetti**: Menu radial melingkar di sekitar avatar (*Hai*, *Kopi*, *Sip*, *Yay!* dengan ledakan confetti).
5. **Live Office Heartbeat di Admin Dashboard**: Mini-floorplan 2D real-time yang memantau titik kehadiran dan kepadatan tiap zona langsung dari Dashboard pembuat room.

---

## 3. 3 Desain UI Utama PlayWorks

### Design 1 — Floating-Island 2D Virtual Office & Co-Focus World
![Design 1 — Floating-Island Virtual Office HUD](./assets/design-1-office-hud.jpg)

### Design 2 — Command Center Admin Dashboard (`Live Office Heartbeat` + SaaS Packages)
![Design 2 — Command Center Admin Dashboard](./assets/design-2-admin-dashboard.jpg)

### Design 3 — PlayWorks Studio (Figma-Grade In-App Mapmaker)
![Design 3 — PlayWorks Studio In-App Mapmaker](./assets/design-3-studio-mapmaker.jpg)
