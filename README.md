# Magical Athlete

Online multiplayer web adaptation of **Magical Athlete** (2025 CMYK edition by Takashi Ishida & Richard Garfield), built with the same TypeScript npm-workspaces monorepo stack (`shared`, `server`, `client`) as **Flip 7** and **UNO Show 'Em No Mercy**.

## Features

- **All 36 Official CMYK Racers** (`shared/src/racers.ts`) — Alchemist through Twin with exact abilities, bio text, and rules priority (`Racetrack Spaces → Current Player → Other Players clockwise`) plus infinite-loop protection.
- **Double-Sided 31-Space Racetrack** (`shared/src/tracks.ts`) — Alternating **Mild Mile** and **Wild Wilds** (forward/backward arrows, trip rocks, bronze star chips), plus configurable 4-race schedules.
- **Official Snake Draft & Variants** — 2–6 players, escalating 4-race championship scoring (`Gold: 3 → 4 → 4 → 5`, `Silver: 1 → 2 → 2 → 3`), official **2-Player Double Racer (`ABBAABBA`)**, and **3-Player Double Racer** variant.
- **Real-Time Multiplayer & Smart Bots** — Express + Socket.io authoritative server (`0.0.0.0:3001`), 4-letter room codes, `REJOIN_ROOM` session persistence, 45s AFK turn timer, docked Chaos Feed + Table Chat, and WebRTC mesh voice chat.
- **CMYK Pop-Art Stadium UI** — React 18 + Vite + Tailwind CSS tabletop interface with 31-space oval stadium board, tactile die rolls, searchable 36-Racer Codex, procedural Web Audio SFX, and `localStorage` player profiles.

## Project Structure

- `shared/` (`@magical-athlete/shared`) — Pure TypeScript game engine, all 36 racers, tracks, and Vitest unit tests.
- `server/` (`@magical-athlete/server`) — Express + Socket.io authoritative room server, bot AI, WebRTC voice signaling, and Vitest tests.
- `client/` (`@magical-athlete/client`) — React 18 + Vite + Tailwind CSS web client.
- `docs/reference/magical-athlete.pdf` — Official CMYK Magical Athlete rulebook reference.

## Quick Start

```bash
npm install
npm run play
```

Open `http://localhost:3001` in your browser.

### Development & Verification

```bash
npm run dev:server   # Socket.io + Express backend on :3001
npm run dev:client   # Vite dev server on :5173 (proxies /socket.io & /api)
npm run typecheck    # Strict TypeScript check across all 3 workspaces
npm test             # Vitest suites for shared & server
npm run build        # Production build (shared + server + client)
```

## Deployment

Production configs are included for single-port deployment (`PORT=3001`, `/api/health`):
- `Dockerfile` & `.dockerignore`
- `render.yaml` (Render)
- `fly.toml` (Fly.io, `sin` region)
- `.env.example`
