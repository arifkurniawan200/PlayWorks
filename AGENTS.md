# AGENTS.md — PlayWorks Engineering Guide

Panduan cepat bagi developer maupun AI coding agent yang bekerja di repositori **PlayWorks**.

## Arsitektur Monorepo
- `packages/shared` (`@playworks/shared`) — Single source of truth untuk kontrak API (`api.ts`), skema paket SaaS & kuota (`plans.ts`), format peta JSON (`map.ts`), template `Basic Layout` (`basicLayout.ts`), dan protokol WebSocket (`ws.ts`).
- `apps/server` (`@playworks/server`) — Monolith ringan berbasis **Hono** + native **`ws`** + **SQLite (`@libsql/client`, zero node-gyp)** + **Drizzle ORM** + **Arctic** (Google OAuth 2.0) + **`livekit-server-sdk` v2**.
- `apps/web` (`@playworks/web`) — **React 19** + **Vite** + **Tailwind CSS v4** + **Zustand** + **Custom HTML5 Canvas 2D Pixel-Art Engine** (`src/engine/*`) + **LiveKit Client SDK** (lazy-loaded).

## Perintah Penting
```bash
npm run dev          # Jalankan server (:8787) + web (:5173) secara paralel
npm run typecheck    # Typecheck seluruh workspace (shared, server, web)
npm run build        # Build produksi frontend (apps/web/dist)
npm run livekit      # Jalankan LiveKit SFU dev server via Docker Compose
npm run db:generate --workspace @playworks/server  # Generate migrasi Drizzle SQL
```

## Konvensi Wajib
1. **Ringan & Tanpa Bloat**: Jangan menambahkan game engine berat (Phaser/Pixi), UI kit raksasa, atau database/broker tambahan tanpa alasan kuat. `livekit-client` harus tetap di-*lazy-load* (`import('livekit-client')`).
2. **Kontrak Terpusat**: Setiap perubahan DTO HTTP, tipe peta, batas paket SaaS, atau pesan WebSocket dimulai dari `packages/shared/src/`.
3. **Entitlement Guard**: Seluruh pembatasan paket (`maxMembers`, `maxFloors`, `maxPrivateZones`, `guestCheckinApproval`, `domainWhitelist`, dll.) wajib divalidasi di server melalui `apps/server/src/entitlements.ts`.
4. **Skills & Referensi**: Baca skill yang relevan di `.agents/skills/<nama>/SKILL.md` serta blueprint lengkap di `docs/PLAN.md` dan `docs/DESIGN_AND_SKILLS.md` sebelum melakukan perubahan besar.
