# Architecture

React, TypeScript and Vite for the app. One Cloudflare Worker serves the app and its API. Cloudflare D1 stores the data.

| Folder | Holds |
|---|---|
| `shared/` | The data model, input schemas and pure rules (dates, map links). Used by both sides. |
| `worker/` | The API: `index.ts` wires routes, everything else is plain functions that receive what they need |
| `app/` | The React app |
| `migrations/` | D1 migrations, numbered, never edited after they are deployed |
| `test/` | Vitest tests of shared rules and of the API in the Workers runtime |
| `e2e/` | Playwright tests on a 390 px phone |

## API

JSON in and out. Every change to a trip returns the whole changed `Trip`, so the app never has to guess what changed.
Errors are `{ "error": { "code": string, "message": string, "field"?: string } }`. The message is written for the person using the app.
Codes: `not_signed_in` 401, `wrong_passcode` 401, `too_many_attempts` 429, `not_allowed` 403, `not_found` 404, `invalid` 400, `needs_confirmation` 409.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/session` | | `{ signedIn: boolean }` |
| `POST /api/session` | `{ passcode }` | 204 and the session cookie |
| `DELETE /api/session` | | 204 |
| `GET /api/trips` | | `{ trips: Trip[] }`, ordered by start date |
| `POST /api/trips` | `NewTrip` | 201 `Trip` |
| `GET /api/trips/:tripId` | | `Trip` |
| `PATCH /api/trips/:tripId` | `TripChanges` | `Trip` |
| `DELETE /api/trips/:tripId` | | 204 |
| `POST /api/trips/:tripId/stops` | `NewStop`, added at the end | 201 `Trip` |
| `PATCH /api/trips/:tripId/stops/:stopId` | `StopChanges` | `Trip` |
| `DELETE /api/trips/:tripId/stops/:stopId?confirm=true` | | `Trip`. Without `confirm`, `needs_confirmation` if the stop has instructions or transport. The last stop cannot be deleted (`invalid`). |
| `PUT /api/trips/:tripId/stop-order` | `{ stopIds }`, exactly the trip's stops | `Trip` |
| `PUT /api/trips/:tripId/transports/:fromStopId/:toStopId` | `TransportInput` | `Trip`. Creates or replaces. |
| `DELETE /api/trips/:tripId/transports/:fromStopId/:toStopId` | | `Trip` |
| `POST /api/trips/:tripId/stops/:stopId/instructions` | `NewInstruction` (defaults: arrival, not must-know) | 201 `Trip` |
| `PATCH /api/trips/:tripId/instructions/:instructionId` | `InstructionChanges` | `Trip` |
| `DELETE /api/trips/:tripId/instructions/:instructionId` | | `Trip` |
| `PUT /api/trips/:tripId/instructions/:instructionId/done` | `{ done, changedAt }`, `changedAt` an ISO time in UTC | `Trip`. An older change than the stored one is ignored. |
| `GET /api/places?q=` | | `{ places: { name, region, country, timeZone }[] }`, looked up at Open-Meteo |
| `GET /api/export?format=text` or `json` | | A download with every trip, stop, transport and instruction |

## Rules worth knowing

- **Access:** one middleware protects everything under `/api` except `/api/session`. A new route is closed by default. Every query is limited by trip, so an id from another trip is `not_found`.
- **Sign-in:** the passcode is the Worker secret `OWNER_PASSCODE`. It is long and random, so it is compared in constant time and not stretched. Sessions are random tokens in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie. D1 holds only their SHA-256 hash. Ten wrong attempts in 15 minutes from one address are refused.
- **Other sites:** requests that change data are refused when their `Origin` is another site.
- **Moving a stop** never touches transport. Transport between stops that are no longer neighbours, or that leaves on another day than the stop ends, stays and is shown as "no longer fits".
- **Text** is only ever rendered as text. A strict Content-Security-Policy backs that up.

## Today

`shared/today.ts` works out the screen from the trips and the current instant, so it also works without a connection.

- **Current trip:** from the first day of the first stop, in that stop's time zone, through the last day in the last stop's. Of two overlapping trips, the one that started last.
- **Current stop:** the first stop you have not left behind. On a moving day that is the one you leave, and the next stop is shown with it.
- **The day's list,** unticked only, in this order:
  1. At the current stop: "on arrival" items without a time (arrival day only), items with a time today (in time order), "before you leave" items without a time (leaving day only). All of these drop off once the transport to the next stop has departed.
  2. Today's transport from the current stop. It drops off once it has departed.
  3. On a moving day, the next stop's "on arrival" items without a time, then its items with a time today.
- An instruction with a time drops off 60 minutes after it. Times are compared as instants, each in its own stop's time zone.
- **Now** is the first item of that list, together with the ones right after it that have the same time (or, like it, none). **Next** is the rest.
- **Must know:** every "Must know" item of the current stop, ticked or not, and on a moving day of the next stop too.

A local time that occurs twice (clocks go back) means the first one; one that does not exist (clocks go forward) moves on by the skipped hour.

## Without a connection

- **The app:** `app/serviceWorkerPlugin.ts` writes `sw.js` at build time with every built file, versioned by their content. It keeps all of them or none, answers page requests from that copy and never touches `/api`. A new version takes over once every tab of the app is closed, so an open form keeps its files and its typed text.
- **The trips:** each list from the server is stored in IndexedDB and is shown when the server cannot be reached. "Saved on this phone" appears only once both the trips and the app are stored.
- **Ticks:** every tick is stored first and then sent, one per instruction, oldest first, by one tab at a time. It leaves the queue when the server accepts it or says the instruction is gone; anything else (no connection, 401, 429, a server error) keeps it. Waiting ticks show on top of the server's data and are tried again on reconnect, on return to the app and with growing pauses while it is on screen.
- **Signing out** removes the stored trips and ticks in every tab, after asking when ticks are unsent. An ended session removes nothing.
- **Known limit:** a phone that stays offline keeps showing its copy, also after the passcode was changed elsewhere.
- **Emergency number:** it is a `tel:` link only when the text is one number; anything else is shown as typed.
