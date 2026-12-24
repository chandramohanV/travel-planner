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
| `GET /api/places?q=` | | `{ places: { name, region, country, timeZone }[] }`, looked up at Open-Meteo |
| `GET /api/export?format=text` or `json` | | A download with every trip, stop, transport and instruction |

## Rules worth knowing

- **Access:** one middleware protects everything under `/api` except `/api/session`. A new route is closed by default. Every query is limited by trip, so an id from another trip is `not_found`.
- **Sign-in:** the passcode is the Worker secret `OWNER_PASSCODE`. It is long and random, so it is compared in constant time and not stretched. Sessions are random tokens in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie. D1 holds only their SHA-256 hash. Ten wrong attempts in 15 minutes from one address are refused.
- **Other sites:** requests that change data are refused when their `Origin` is another site.
- **Moving a stop** never touches transport. Transport between stops that are no longer neighbours, or that leaves on another day than the stop ends, stays and is shown as "no longer fits".
- **Text** is only ever rendered as text. A strict Content-Security-Policy backs that up.
