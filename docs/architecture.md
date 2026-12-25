# Architecture

React, TypeScript and Vite for the app. One Cloudflare Worker serves the app and its API. Cloudflare D1 stores the data and a private R2 bucket (binding `FILES`) the attachments.

| Folder | Holds |
|---|---|
| `shared/` | The data model, input schemas and pure rules (dates, map links). Used by both sides. |
| `worker/` | The API: `index.ts` wires routes, everything else is plain functions that receive what they need |
| `app/` | The React app |
| `scripts/` | `vapid-keys.mjs` prints a new pair of Web Push keys |
| `migrations/` | D1 migrations, numbered, never edited after they are deployed |
| `test/` | Vitest tests of shared rules and of the API in the Workers runtime |
| `e2e/` | Playwright tests on a 390 px phone |

## API

JSON in and out. Every change to a trip returns the whole changed `Trip`, so the app never has to guess what changed.
Errors are `{ "error": { "code": string, "message": string, "field"?: string } }`. The message is written for the person using the app.
Codes: `import_failed` 502, `not_signed_in` 401, `wrong_passcode` 401, `too_many_attempts` 429, `not_allowed` 403, `not_found` 404, `invalid` 400, `needs_confirmation` 409, `link_closed` 410.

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
| `GET /api/trips/:tripId/share-links` | | `{ links: ShareLink[] }`, owner only |
| `POST /api/trips/:tripId/share-links` | `{ guestName, role }` | 201 `{ link, token }`, owner only. The token is never shown again. |
| `DELETE /api/trips/:tripId/share-links/:linkId` | | 204, stops sharing with that person |
| `GET /api/guest` | | `GuestView`: `{ guestName, role, closesAt, trip }`, guests only |
| `POST /api/trips/:tripId/booking-suggestions` | `{ emailText }`, at most 15,000 characters | `{ suggestions }` (`shared/bookingImport.ts`), owner only. Saves nothing. |
| `GET /api/export?format=text` or `json` | | A download with every trip, stop, transport and instruction, and every saved list (`{ trips, lists }`). Files are listed by name only. |
| `POST /api/trips/:tripId/copy` | `{ startDate, name? }` | 201 `Trip`, owner only |
| `GET /api/lists` | | `{ lists: InstructionList[] }` (`shared/lists.ts`), by name, owner only |
| `POST /api/lists` | `{ name, items }`; an item is `{ text, detail?, moment?, mustKnow?, mapUrl? }` | 201 `InstructionList`, owner only |
| `PUT /api/lists/:listId` | `{ name, items }`, replaces both | `InstructionList`, owner only |
| `DELETE /api/lists/:listId` | | 204, owner only |
| `POST /api/trips/:tripId/stops/:stopId/lists/:listId` | | 201 `Trip`, the items added after the stop's own, owner only |
| `POST /api/trips/:tripId/instructions/:instructionId/attachments?name=` | The file itself as the body | 201 `Trip` |
| `GET /api/trips/:tripId/attachments/:attachmentId` | | The file |
| `DELETE /api/trips/:tripId/attachments/:attachmentId` | | `Trip` |
| `PUT /api/trips/:tripId/attachments/:attachmentId/preview` | A JPEG as the body, at most 100 KB | `Trip`. Only for a picture that has no preview yet. |
| `GET /api/trips/:tripId/attachments/:attachmentId/preview` | | The preview, `image/jpeg`; 404 when there is none |
| `PUT /api/trips/:tripId/instructions/:instructionId/reminder` | `{ kind, at? }`: `none`, `arrival`, `day_before` or `at`; `at` (local) only for `at` | `Trip`, owner only |
| `GET /api/reminders/config` | | `{ enabled: true, publicKey }` or `{ enabled: false, publicKey: null, message }`, owner only |
| `POST /api/reminders/subscriptions` | `PushSubscription.toJSON()` | 204, owner only |
| `DELETE /api/reminders/subscriptions` | `{ endpoint }` | 204, owner only |
| `GET /api/reminders/due?since=` | | `{ reminders: DueReminder[] }` (`shared/reminders.ts`), newest first, owner only. `since` is an ISO time in UTC. |

## Rules worth knowing

- **Access:** one middleware protects everything under `/api` except `/api/session`. A new route is closed by default. Every query is limited by trip, so an id from another trip is `not_found`.
- **Sign-in:** the passcode is the Worker secret `OWNER_PASSCODE`. It is long and random, so it is compared in constant time and not stretched. Sessions are random tokens in an `HttpOnly`, `Secure`, `SameSite=Strict` cookie. D1 holds only their SHA-256 hash. Ten wrong attempts in 15 minutes from one address are refused.
- **Other sites:** requests that change data are refused when their `Origin` is another site.
- **Moving a stop** never touches transport. Transport between stops that are no longer neighbours, or that leaves on another day than the stop ends, stays and is shown as "no longer fits".
- **Text** is only ever rendered as text. A strict Content-Security-Policy backs that up.

## Place lookup

The app looks places up itself, from the owner's or guest's browser (`app/src/places/`), not through the server: Photon refuses requests from Cloudflare. The three hosts are allowed in `connect-src` of `app/public/_headers`, and no request carries a cookie, guest token or referrer.

- **Asked:** 2 to 100 characters, after a pause in typing. Photon (OpenStreetMap: parks, hotels, sights) and Open-Meteo (towns) side by side; one may fail. Photon is also asked for the longest word alone.
- **Answer:** at most 6 places `{ name, region, country, timeZone, latitude, longitude }`, the best match first: ordered by the typed words they hold, duplicates removed, and Photon's time zones asked from Open-Meteo in one call. Latitude and longitude are both numbers or both null.
- **Failure:** no matches are shown, and it is not reported as nothing found. The typed name can always be used as it is.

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

## Guest links

The app opens a link as `/g#<token>`, so the token is never part of a URL sent to the server, and sends it as `Authorization: Guest <token>`. Only its hash is stored.

- **Who:** a request with that header is a guest's, even with the owner's cookie. The link and its role are read on every request.
- **What:** guests reach only the routes listed in `worker/auth/guest.ts` (`GUEST_ROUTES`); a new route is closed to them until listed. "Can view" reads the trip. "Can edit" also adds and changes stops and instructions, ticks, reorders stops, adds and changes transport and adds files (see Attachments). Lists, copying and reminders are the owner's. It deletes only instructions added through that same link (`isMine` in answers to a guest). It never changes the trip's name or start date, or deletes the trip, a stop or transport. Another trip is `not_found`, like one that does not exist.
- **Closing:** at midnight after the last day, on the last stop's clocks. It is judged on every guest request and on the trip as it is before every change, then stored, so changing dates never reopens a link.
- **Closed:** `link_closed` with no trip data: "This trip has ended." after closing, "This link no longer works." when stopped, unknown or the trip is deleted.
- **Guessing:** unknown tokens count towards a limit of ten in 15 minutes per address. A known token is never blocked by it.
- **Limits:** a link makes at most 120 changes in 10 minutes; reading the trip is free. A stop holds at most 200 instructions.
- **Added by:** the server records the guest's name on the stops and instructions they add.

### In the app

- `/g#<token>` stores the token and then changes the address to `/g/<key>`, where the key is the first 16 characters of the token's SHA-256. Without storage the address is left as it was.
- Every link has its own IndexedDB database, tick queue and tab channel. A guest tab sends the token and no cookie; the owner's tab is unaffected.
- On `link_closed` the database is emptied and only the reason is kept, so nothing late can write the trip back.
- A guest without a connection sees the saved copy until the closing time has passed on the device.

## Without a connection

- **The app:** `app/serviceWorkerPlugin.ts` writes `sw.js` at build time with every built file, versioned by their content. It keeps all of them or none, answers page requests from that copy and never touches `/api`. A new version takes over once every tab of the app is closed, so an open form keeps its files and its typed text.
- **The trips:** each list from the server is stored in IndexedDB and is shown when the server cannot be reached. "Saved on this phone" appears only once both the trips and the app are stored.
- **Ticks:** every tick is stored first and then sent, one per instruction, oldest first, by one tab at a time. It leaves the queue when the server accepts it or says the instruction is gone; anything else (no connection, 401, 429, a server error) keeps it. Waiting ticks show on top of the server's data and are tried again on reconnect, on return to the app and with growing pauses while it is on screen.
- **Signing out** removes the stored trips and ticks in every tab, after asking when ticks are unsent. An ended session removes nothing.
- **Known limit:** a phone that stays offline keeps showing its copy, also after the passcode was changed elsewhere.
- **Emergency number:** it is a `tel:` link only when the text is one number; anything else is shown as typed.

## Lists, copies and locations

- `NewTrip` stops take `listIds` (up to 10): the items of those lists become the stop's instructions.
- A list is added whole or not at all; a stop still holds at most 200 instructions. At most 100 lists.
- A copy shifts every date and local time by the same number of days. Nothing is ticked, booked or shared; ticket links and attachments are left out; reminders are kept and shifted.
- A stop's `latitude` and `longitude` are set together or cleared together (both `null`). Changing the name does not touch them.

## Fields added to a Trip

The server always sends them; trips saved on a phone by an older app version lack them, so their types are optional.

- `Stop.latitude`, `Stop.longitude`
- `Instruction.attachments`: `{ id, name, contentType, size, hasPreview?, isMine? }[]`, oldest first. The JSON export leaves out `hasPreview`.
- `Instruction.reminder`: `{ kind, at }`, for the owner only

## Attachments

- **Accepted:** PDF, JPEG, PNG, WebP and HEIC, decided by the first bytes of the content. At most 10 MB (counted while reading), 10 per instruction, 100 MB stored per guest link and 5 GB together. Limits and types: `shared/attachments.ts`.
- **Storage:** R2 bucket `travel-planner-files`, random keys. Names are plain text in D1. A preview is a second object, under `attachments.preview_key`; the keys never leave the server.
- **Previews:** after a picture is uploaded, the browser sends a JPEG of the whole picture, scaled to fit within 360 × 264 and never enlarged, so that lists do not load whole photos. Migration 0007 forgot the earlier, square-cropped previews: those pictures show from their original. Best effort: a browser that cannot read the picture (HEIC in Chrome) sends none. Its bytes count in the per-link and total limits. An "edit" guest adds one only to a file of their own link. Without a preview, lists show the file itself, loaded when it comes near the screen.
- **Serving:** through the Worker, checked like every request: `Content-Disposition: inline` with the name as in RFC 5987, a CSP that allows nothing (sandboxed too, except for PDFs), `nosniff`, `no-store`. A guest has to fetch with the `Authorization` header and show a blob URL.
- **Guests:** "can view" opens files; "can edit" also adds them and deletes the ones added through the same link. A guest cannot delete their instruction once someone else added a file to it.
- **Removal:** deleting a file, instruction, stop or trip removes the objects, previews included, after the rows. A daily job removes objects older than a day that no row points at, as a file or a preview, up to 1,000 per run, continuing where it stopped.

## Reminders

- **Instant:** "arrival" is 09:00 on the arrival day; "day_before" 18:00 the day before the instruction's `at`, or before arrival without one; "at" the chosen time. All on the stop's clocks.
- **Stored:** `remind_at_utc` is recalculated by `reminderStatements` in the same batch as every write that can move it (the `preview` argument of `writeToTrip`). A new route that moves dates, zones, order, `at` or a reminder must pass it.
- **Sending:** every minute due reminders are claimed in one statement (at most 50), then each subscribed browser gets one push without payload. Ticked instructions and reminders more than 12 hours late are skipped. A moved reminder is sent again. A reminder set, moved or copied to a moment already past is never sent.
- **Failures:** 404 and 410 remove the subscription. If no browser accepted and at least one failed or refused for another reason, the claim is given back and tried again for up to 12 hours.
- **Service worker:** on a push, fetch `GET /api/reminders/due` (session cookie) and always show a notification. It lists unticked reminders claimed in the last 15 minutes, or after `since` (at most 12 hours back). Use `instructionId` as the notification tag, so that each reminder is shown once.
- **Subscriptions:** only `https` endpoints of `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com`, `web.push.apple.com` and `*.push.apple.com`; redirects are not followed; the newest 20 are kept.
- **Setup:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (secret) and `VAPID_SUBJECT` (the app's https address). Without all three, reminders are off and `config` says so.

## Booking import

The owner pastes the text of a booking email. The app saves a chosen suggestion with the instruction or transport route.

- **Model:** `@cf/zai-org/glm-4.7-flash` through the `AI` binding ([model](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/), [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), checked 24 December 2026).
- **Cost:** 5,500 neurons per million input tokens, 36,400 per million output tokens, 10,000 neurons free a day. Worst case is one token per byte: 15,000 characters of 3 bytes (45,000), 50 stop names cut to 60 characters (9,200) and 1,500 for the prompt make at most 56,000 input tokens, and output is capped at 2,000. 20 imports: 1,120,000 input tokens (6,160 neurons) and 40,000 output tokens (1,456 neurons), together 7,616.
- **Limit:** 20 a UTC day, counted in D1 before the call. A failed call counts too.
- **Privacy:** card numbers and numbers after a passport or identity document label are replaced before the call (`shared/redact.ts`). The email is not stored or logged.
- **Trust:** the email goes in as delimited data. The answer is validated, links are removed, and the server picks the stop from the place name and date; `null` means the owner chooses. Transport is suggested only from a stop to the next one; any other journey becomes an instruction.
- **Local runs:** the binding is not connected (`remoteBindings: false`), so importing answers `import_failed`.
