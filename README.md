# Travel planner

A phone-first web app for planning trips. A trip has one or more destinations, and each destination holds the instructions you need there.

**Status:** phase 1, the core planner, phase 2, on the road, phase 3, sharing one trip, and phase 5, import from booking emails, are built. Phase 4 is still to be merged. `docs/phases.md` shows what each phase holds.

## See the design

Open `design/index.html` in a browser. Nothing needs installing. It shows every screen, and the main buttons work. Dragging stops, opening tickets, searching and attaching files are only drawn. The design needs an internet connection only to load its fonts.

The prototype shows how the app should look and behave. It does not save anything, and its trips are made up.

## Read these first

| File | What it holds |
|---|---|
| `docs/spec.md` | What the app does, the rules it follows and the data it keeps |
| `docs/phases.md` | The phases, what is in each one and how to tell it is done |
| `docs/architecture.md` | How the code is organised, the API and its rules |
| `docs/design.md` | Colours, type, components, and which screen belongs to which phase |
| `docs/decisions.md` | What is decided, and what still needs an answer |
| `CLAUDE.md` | Instructions Claude Code reads by itself when you open this folder |

## Run it on your computer

Needs Node.js 22 or newer.

```bash
npm ci
cp .dev.vars.example .dev.vars   # then choose a local passcode in it, 16 characters or more
npm run db:local
npm run dev
```

Checks: `npm run typecheck`, `npm run lint`, `npm test` and `npm run test:e2e`.

## Put it live

```bash
npx wrangler secret put OWNER_PASSCODE   # once, and again to change it
npm run deploy
```

`npm run deploy` builds the app, updates the database and publishes to Cloudflare.
