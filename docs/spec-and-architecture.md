# My Wardrobe — Reference Analysis, Product Specification & Architecture

## 1. Reference Analysis

Source analysed: Uploaded screen-recording reel (`WhatsApp_Video_2026-12-29_at_9.03.43_PM.mp4`, 123.5s, 478x850, 30fps) corresponding to `https://www.instagram.com/reel/DhfWqvVRlUs/`. Key frames were extracted at 1-2s intervals and inspected in full-resolution zoomed contact sheets.

### 1.1 Purpose & Target Audience
- **Core concept:** A personal AI wardrobe and daily outfit stylist web app ("AI picks. You look sharp." / Tamil subtitle: "அலமாரியிலிருந்து ஆடை தேர்ந்தெடுக்கும் AI" — AI that selects outfits from your own closet).
- **Audience:** Individuals and households who already own clothes they forget to pair, want weather- and schedule-aware daily picks without shopping pressure, and value keeping their wardrobe private with their own AI account/key (or keyless built-in rules).

### 1.2 Visual Identity (Sampled from Reference)
- **Ground:** Warm stone paper `#EEECEA` (rgb 238, 236, 234).
- **Surface:** Subtle linen surface `#E3E0DA` and crisp white `#FFFFFF` inputs/cards with `1px` ink hairline `rgba(27, 46, 68, 0.14)`.
- **Ink & Primary Action:** Deep navy ink `#1B2E44`.
- **Muted Text:** Slate `#4F5D6D` (≥ 4.5:1 contrast on `#EEECEA`).
- **Typography:** High-contrast narrow editorial serif display (`Instrument Serif`) for page titles (*"Monday, dressed"*, *"Add clothes"*, *"Stylist"*, *"Connect your AI"*, *"Hello, ..."*), paired with clean humanist sans-serif (`Instrument Sans`) for controls, body copy, and forms.
- **Shape & Controls:** Crisp rectangular buttons (`2px` radius), minimal underlined inline text links (*"See it on me"*, *"Undo"*, *"Ask for something different"*, *"Clear"*), flat garment cutouts floating directly on the paper ground.
- **Navigation:** Persistent minimalist bottom tab bar (`Today` | `Closet` | `Stylist` | `You`) with a crisp `2px` deep-navy top active bar.

### 1.3 Reference-Visible Features vs Additional Improvements

| Area | Directly Visible in Reference | Additional Production Enhancements |
|---|---|---|
| **Multi-profile switcher** | `Hello, <name>` screen with photo, piece count, style summary, `Add another profile`, companion characters | Full authenticated household accounts (`scrypt` + HttpOnly cookies) + instant Demo Workspace seed |
| **Onboarding** | 2-step flow: `Let's set up your profile` (name, Menswear/Womenswear/Both, 8 style chips, town, expandable sizes) + `Connect your AI` (ChatGPT, Gemini, OpenRouter, Claude + `Skip for now`) | Encrypted server-side API key storage (AES-256-GCM) with live connection test; zero keys in client bundle |
| **Today** | `<Weekday>, dressed` → `<Weekday>, sorted`; weather line; stylist rationale; missing-items hint; `Wear this` (confetti + `Looking sharp!` overlay → `Wearing this today` + `Undo`); `Another outfit`; `See it on me`; tap piece to pin/keep; occasion checkbox (`Filming today`); `Ask for something different`; asymmetric floating garment collage | Live Open-Meteo geocoding + forecast API (graceful offline fallback); multiple occasion chips synced with `.ics` calendar hints; wear-history logging |
| **Closet / Add clothes** | `Add clothes` with `Take photos`, `Choose photos`, paste picture/shop URL + `Add from link`, `Type it in without a photo`, processing queue (`Reading the photo...` / `Cutting out photo X of Y`) | Searchable/filterable full closet grid (category, color, style, laundry status), garment detail edit drawer, client-side edge-flood background cutout + dominant color extraction, SSRF-safe server image URL importer, wear counts |
| **Stylist Chat** | `Stylist` header + `Clear`; user bubbles right; assistant text + missing items; 3-piece outfit strip cards with `Use this today`, `See it on me`, `I like this`/`Liked`, `Not for me`; sticky composer (`Too formal? Filming at 3?` + `Send`) | SQLite message persistence; quick mood chips; intelligent keyless NLP stylist engine + live BYO-AI provider proxy when connected |
| **Try-On Modal** | `First, a photo of you` guard modal; studio try-on preview with `Made by AI, so the fit and small details may differ.`, `Save`, `Close` | Real AI image generation hook when compatible provider key is connected, plus honest studio layered try-on preview canvas with real PNG download |
| **You (Profile & Settings)** | Two-column layout: Profile, Your sizes (Shirt, T-shirt, Trousers, Shoes, Jacket, Fit notes), Your photo (+ adult consent checkbox), Your day (area, morning alert time, device alerts), Calendar (`.ics` link), Your AI (4 providers), What I know about you (learned choices + reset + `Remember this`), Shopping (shops + 4 budget caps), Delete profile | Data export JSON endpoint, wardrobe gap shopping recommendations using budget caps, sign out, confirmation dialog on destructive delete |
| **Public Site** | Not shown in reel (reel shows local Mac web app) | Public editorial landing page (`/`) compliant with Taste Skill 2.5 (`data-type="software"`, `triptych` outfit-collage hero, `letters-assemble` scroll moment, real interactive `app-frame`, privacy/BYO-AI architecture, FAQ) |

*Branding note:* No creator photo, personal name, or proprietary illustration from the reel is copied. My Wardrobe is an original brand name with original studio-generated garment cutouts, original demo portraits, and original companion illustrations.

---

## 2. Architecture

### 2.1 Technology Stack
- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router v7, Framer Motion, Lucide React icons.
- **Backend:** Node.js v24 + Express 5 REST API.
- **Database:** Built-in `node:sqlite` (`DatabaseSync`) — zero native binary build issues, WAL mode, foreign keys enabled, persisted to `server/data/dayrack.sqlite`.
- **Security:** `scrypt` password hashing with per-user random salt; opaque signed session tokens in `HttpOnly`, `SameSite=Lax` cookies; AES-256-GCM encryption for stored BYO-AI API keys; SSRF guard blocking private/loopback/link-local IP ranges for `.ics` and image URL imports; magic-byte MIME check on uploads; strict parameterized SQL; rate limiting on auth routes; Helmet security headers.
- **External Integrations (all optional / graceful fallback):**
  - Open-Meteo Geocoding + Forecast API (keyless live weather).
  - User-supplied `.ics` private calendar feed (parsed server-side locally; raw event names never sent to AI).
  - User-supplied AI API keys for OpenAI, Gemini, OpenRouter, or Anthropic Claude.

### 2.2 Database Schema (SQLite)
1. `users` (`id`, `email`, `password_hash`, `is_demo`, `created_at`)
2. `sessions` (`token_hash`, `user_id`, `expires_at`, `created_at`)
3. `profiles` (`id`, `user_id`, `name`, `wear_type`, `styles_json`, `town`, `latitude`, `longitude`, `photo_path`, `photo_consent`, `size_shirt`, `size_tshirt`, `size_trousers`, `size_shoes`, `size_jacket`, `fit_notes`, `morning_alert_time`, `morning_alert_enabled`, `calendar_url_enc`, `calendar_last_sync`, `calendar_events_json`, `fav_shops`, `budget_shirt`, `budget_trousers`, `budget_shoes`, `budget_jacket`, `currency`, `learned_likes_json`, `learned_dislikes_json`, `created_at`, `updated_at`)
4. `memories` (`id`, `profile_id`, `note`, `source`, `created_at`)
5. `ai_connections` (`id`, `profile_id`, `provider`, `api_key_enc`, `key_hint`, `model`, `status`, `last_tested_at`, `created_at`)
6. `garments` (`id`, `profile_id`, `name`, `category`, `sub_category`, `color`, `secondary_color`, `brand`, `style_tags_json`, `seasons_json`, `formality`, `warmth`, `rain_safe`, `status`, `image_path`, `wear_count`, `last_worn_at`, `notes`, `source_url`, `created_at`)
7. `daily_outfits` (`id`, `profile_id`, `outfit_date`, `garment_ids_json`, `pinned_ids_json`, `occasions_json`, `weather_summary`, `weather_temp_min`, `weather_temp_max`, `weather_is_wet`, `rationale`, `missing_items_json`, `status`, `feedback`, `created_at`, `updated_at`)
8. `stylist_messages` (`id`, `profile_id`, `role`, `content`, `outfits_json`, `missing_items_json`, `created_at`)
9. `tryon_renders` (`id`, `profile_id`, `garment_ids_json`, `mode`, `image_path`, `created_at`)
10. `wear_history` (`id`, `profile_id`, `outfit_date`, `garment_ids_json`, `occasion`, `created_at`)

### 2.3 API Endpoints (`/api/*`)
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/demo`, `POST /auth/logout`, `GET /auth/me`
- **Profiles:** `GET /profiles`, `POST /profiles`, `GET /profiles/:id`, `PATCH /profiles/:id`, `DELETE /profiles/:id`, `POST /profiles/:id/photo`, `DELETE /profiles/:id/photo`, `POST /profiles/:id/memory`, `DELETE /profiles/:id/memory/:memId`, `POST /profiles/:id/memory/reset`
- **Wardrobe:** `GET /profiles/:id/garments`, `POST /profiles/:id/garments`, `POST /profiles/:id/garments/from-url`, `PATCH /profiles/:id/garments/:gid`, `DELETE /profiles/:id/garments/:gid`
- **Outfits:** `GET /profiles/:id/today`, `POST /profiles/:id/today/regenerate`, `POST /profiles/:id/today/pin`, `POST /profiles/:id/today/occasions`, `POST /profiles/:id/today/wear`, `POST /profiles/:id/today/undo`, `POST /profiles/:id/outfits/feedback`, `POST /profiles/:id/tryon`, `GET /profiles/:id/history`
- **Stylist:** `GET /profiles/:id/stylist`, `POST /profiles/:id/stylist`, `DELETE /profiles/:id/stylist`
- **Integrations:** `GET /profiles/:id/weather`, `GET /profiles/:id/ai`, `POST /profiles/:id/ai`, `POST /profiles/:id/ai/:provider/test`, `DELETE /profiles/:id/ai/:provider`, `POST /profiles/:id/calendar`, `POST /profiles/:id/calendar/sync`, `DELETE /profiles/:id/calendar`
- **Export:** `GET /profiles/:id/export`

### 2.4 Taste Skill 2.5 Plan (Public Landing Page `/`)
- Kind: `software` (`site-kind: software`, `data-type="software"`)
- Deal: palette `brand` (`#eeecea` / `#e3e0da` / `#1b2e44` — sampled directly from the uploaded reference); pairing `instrument-serif` (`Instrument Serif` + `Instrument Sans`, matching the reference editorial serif); hero `triptych` (`--has ui`); moment `letters-assemble`; parts `nav-mega`, `footer-dark`, `close-word`, `space`, `tonal`, `stack`.
- Voice card: `Register 11 (product as hero) + 2 (technical-dry)` — short plain sentences, zero hype/slop, category named in h1, concrete facts in hero and features.
- Screen plan:
  1. `hero` (`triptych`, 1H): Headline left ("AI wardrobe and daily outfit stylist"), live cycling garment-collage triptych center (3 outfits cycling every 2.8s with pause disc), primary CTA right ("Open My Wardrobe").
  2. `app-frame` (1H): Full interactive live-HTML preview frame of the My Wardrobe workspace (Today | Closet | Stylist | You) showing real garments and interactive tabs.
  3. `features` (1H): 2x2 editorial feature grid showing real UI slices (weather-aware daily pick, pin-to-keep regeneration, photo upload & cutout queue, style memory).
  4. `how-it-works` (`letters-assemble` dealt moment, 1H): Type moment statement ("Dress from what you own") + 3 plain mechanism steps & BYO-AI hub diagram.
  5. `privacy-ai` (1H): Split layout covering private local `.ics` calendar cues, encrypted BYO-AI connections (OpenAI, Gemini, OpenRouter, Claude), and zero-key built-in fallback.
  6. `faq` (1H): Open editorial FAQ answering real buyer questions (cost, privacy, AI keys, try-on realism, household profiles).
  7. `footer.closing` (`close-word` + `footer-dark`, 1H): Large wordmark "My Wardrobe", CTA button, structured columns & legal links.

---

## 3. Implementation Stages
1. Generate cohesive studio flat-lay garment cutouts + original demo portraits + companion illustrations; remove white backgrounds cleanly into transparent PNGs.
2. Scaffold `server/` (Express 5, `node:sqlite`, security/crypto/SSRF, weather, `.ics`, smart stylist engine, AI proxy, seed data, full REST API).
3. Write & run automated backend tests (`node --test`).
4. Scaffold `web/` (React 19, Vite, Tailwind CSS v4, Framer Motion, Taste Skill tokens & CSS).
5. Build complete frontend: Landing Page, Auth, Profile Switcher, 2-step Onboarding, Today, Closet & Add Clothes, Stylist Chat, You/Settings, Try-On Modal, Garment Drawer, AI Connect Modal, Confetti Celebration.
6. Run production build, start server, execute end-to-end verification (Playwright/Chrome screenshots across desktop & mobile, console/network audit, route/form/API tests, Taste Skill `copy-lint`, `consistency`, `check.mjs`, `perf.mjs`, `gate.mjs`).
7. Deliver `.env.example`, `Dockerfile`, and comprehensive `README.md`.
