# My Wardrobe — Personal AI Wardrobe & Daily Outfit Stylist

A full-stack personal wardrobe, weather-aware daily outfit planner, and conversational stylist built from the reference reel workflow. Features an editorial stone-paper UI (`#EEECEA` / `#1B2E44` / `Instrument Serif` + `Instrument Sans`), real SQLite persistence, multi-profile households, client-side background cutout processing, live Open-Meteo weather, private local `.ics` calendar cue parsing, and optional AES-256-GCM encrypted bring-your-own AI keys.

## Features

- **Editorial Landing Page (`/`)**: Cycling outfit triptych hero with pause control, live workspace preview frame, 2×2 feature overview, scroll-driven `letters-assemble` statement, BYO-AI privacy table, FAQ, and dark editorial footer.
- **Authentication & Household Profiles (`/auth`, `/profiles`, `/onboarding`)**: Salted `scrypt` password hashing, HttpOnly signed session cookies, instant demo workspace with 2 profiles (Arjun & Meera), 17 seeded garments, and a 2-step onboarding flow.
- **Today (`/app`)**: `<Weekday>, dressed` → `<Weekday>, sorted`. Live Open-Meteo weather summary, outfit rationale, missing-item hints, tap-to-pin/keep pieces before regenerating, occasion checkboxes, confetti `"Looking sharp!"` celebration overlay, `Undo`, and `"See it on me"` studio preview modal with PNG export.
- **Closet & Add Clothes (`/app/closet`)**: Multi-photo upload & camera capture with in-browser edge-flood background removal and dominant colour detection, SSRF-safe image/shop URL importer, manual entry, live processing queue, search/category/status filtering, and edit drawer with laundry toggle and wear counts.
- **Stylist Chat (`/app/stylist`)**: Persistent conversational thread with quick mood chips, 3-piece outfit strip cards, `Use this today`, `See it on me`, `I like this` / `Not for me` preference learning, and optional live enrichment via OpenAI, Gemini, OpenRouter, or Claude.
- **You (`/app/you`)**: Two-column editorial settings for profile, sizes & fit notes, consenting portrait upload, area & morning alerts (with browser notifications), private `.ics` calendar sync, encrypted BYO-AI keys (`Connect`, `Test`, `Disconnect`), learned taste memory (`Remember this`, delete, reset), shopping budgets & computed wardrobe gap suggestions, JSON export, and profile deletion.

## Stack

- **Frontend**: React 19, Vite, Tailwind CSS v4, React Router v7, Framer Motion, Lucide React
- **Backend**: Node.js 24, Express 5, Helmet, CORS, Cookie Parser, Zod
- **Database**: Built-in `node:sqlite` (`server/data/dayrack.sqlite`)

## Local Development

```bash
# 1. Install dependencies
npm run install:all

# 2. Configure environment (optional — sensible local defaults exist)
cp .env.example .env

# 3. Run backend (port 4000) and frontend (port 5173) in two terminals
npm run dev:server
npm run dev:web
```

Open `http://localhost:5173` and click **Open workspace** for the instant demo household, or create your own account.

## Production Build & Run

```bash
npm run build
npm start
```

The Express server automatically serves `web/dist` and `/api/*` on `http://localhost:4000`.

## Running Tests

```bash
npm test
```

## Docker Deployment

```bash
docker build -t dayrack .
docker run -p 4000:4000 -e DAYRACK_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))") -v dayrack_data:/app/server/data -v dayrack_uploads:/app/server/uploads dayrack
```

## Project Documentation

See [spec-and-architecture.md](docs/spec-and-architecture.md) for the full Phase 1 reel analysis, reference vs enhancement breakdown, database schema, and API documentation.
