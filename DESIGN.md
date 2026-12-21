# DESIGN.md — Sistem Monitoring Pengajian & Rapot Ponpes BIG

## Identity & Purpose
- **Product:** Sistem Monitoring Pengajian & Rapot Pondok Pesantren Bina Indonesia Gemilang (Ponpes BIG)
- **Audience:** Pengurus (Admin), Wali Pamong, dan Guru/Pengajar pondok yang sebagian besar menginput dari HP di sela jadwal ngaji, serta mencetak rapot PDF rapi dari desktop/HP.
- **Visual Language:** Buku Induk Pesantren Modern — kertas krem hangat (`#f6f5f0`), garis tipis tenang, header bertopi garis hijau zamrud (`#0f6a3b`), dan aksen kuning arsir khas lembar Pantau Makna (`#f2c900`).
- **Dial:** `ENERGY 2 / RHYTHM 2 / MOTION 1`

## Verified Color Palette (WCAG AA checked via `contrast-check.py`)
- **Canvas (Warm Parchment):** `#f6f5f0`
- **Surface (Ledger White):** `#ffffff`
- **Surface Subtle:** `#eceae2`
- **Ink Primary:** `#18221d` (14.97:1 on `#f6f5f0`, 16.34:1 on `#ffffff`, 13.56:1 on `#eceae2`)
- **Ink Muted:** `#4a5750` (6.94:1 on `#f6f5f0`, 7.58:1 on `#ffffff`, 6.29:1 on `#eceae2`)
- **Border Structural:** `#737f78` (3.82:1 on `#f6f5f0`, 4.17:1 on `#ffffff` — non-text UI boundary PASS)
- **Border Soft:** `#cfd4ce` (decorative divider)
- **Core Brand (Ponpes Emerald):** `#0f6a3b` (6.68:1 with `#ffffff`), hover `#0b522d` (9.30:1 with `#ffffff`), deep `#1d3b2c` (12.25:1 with `#ffffff`)
- **Brand Tint:** `#e6f4ec` with `#0b522d` text (8.20:1)
- **Deliberate Accent (Pantau Makna Yellow):** `#f2c900` with `#18221d` text (10.21:1), soft tint `#fff8cc` with `#18221d` text (15.21:1)
- **Semantic Danger:** `#912018` text on `#fef3f2` (7.97:1)
- **Semantic Warning:** `#8a4b00` text on `#fff4e5` (6.26:1)
- **Semantic Info:** `#1e3a8a` text on `#eef2ff` (9.26:1)

## Typography (`next/font/google`)
- **Headings:** `Lora` (editorial serif matching the authoritative pesantren ledger / buku induk identity)
- **UI & Body:** `Plus Jakarta Sans` (clean humanist sans, highly legible at mobile tap sizes and dense tables)
- **Code/Ranges:** system monospace only inside range-expression inputs (`1-124 !60,61,62`)

## Layout & Spacing
- **Top Ledger Stripe:** 4px solid `#0f6a3b` across the header (identity motif repeated softly on active tabs and primary section headings).
- **Breakpoints:**
  - Mobile (`< 640px`): single-column reflow, fixed compact bottom nav (5 items, `>= 48px` height, safe-area inset + matching `padding-bottom` on `<main>`).
  - Tablet (`640px–1024px`): 2-column reflow grids and top nav.
  - Desktop (`>= 1024px`): max-width `1280px` centered ledger container, multi-column operational layouts.
- **Tap Targets:** Minimum `44px` height on all interactive buttons, inputs, status toggles, and links.
- **Radii:** `--radius-sm: 6px` (inputs, chips, grid cells), `--radius-md: 10px` (panels, cards, dialogs). No uniform pill-everything styling.
- **Elevation:** Flat surfaces with crisp hairline borders; subtle shadow only on open dialogs, sticky action bar, and toast notifications.

## Motion
- Dial `MOTION 1`: subtle hover/active color shifts and 150ms fade/slide on dialogs and toasts only; strictly disabled under `prefers-reduced-motion: reduce`. Zero endless pulses or decorative loops.

## Icons & Copy
- Minimal custom inline SVG icons (stroke 1.75, 20px) tied directly to pesantren actions (book, checklist, students, clock, print, settings). No decorative emoji in UI chrome (`🙏` appears solely inside the generated WhatsApp report text per pondok convention).
- Zero em-dash characters (`—`) anywhere in UI copy.
