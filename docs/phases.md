# Phases

Finish one phase before starting the next. Tick a line only after checking it.

## Phase 0: design

- [x] Screens for a trip with one destination and with several
- [x] Screens for sharing one trip and for the end of a shared trip
- [x] Google Maps links in the design
- [x] The filled-in trip page after each phase
- [x] Spec, phases, design values and decisions written down
- [x] Questions to confirm before phase 1 decided, see "Decided while building" in `decisions.md`

## Phase 1: core planner

**Goal:** replace the notes app for planning a trip.

**In:** owner sign-in, trips, stops, transport between stops, instructions, moments, "Must know", Google Maps links, moving stops, export.

**Done when:**

- [x] A one-stop trip and a four-stop trip can both be entered on a phone and are still there after a reload
- [x] The same trips appear on a second device after signing in
- [x] Someone who is not signed in gets no trip data from the server
- [x] Adding a second stop to a one-stop trip keeps every instruction
- [x] Moving a stop or changing its nights updates all later dates, including across a month end
- [x] A Google Maps link opens the right place, and a link to another site is refused with a clear message
- [x] The export holds every trip, stop, transport and instruction

## Phase 2: on the road

**Goal:** be useful while travelling.

**In:** Today screen, ticking off, local times, emergency number, reading without a connection, installing the app on the home screen.

**Done when:**

- [x] In airplane mode, a trip opened before shows every instruction
- [x] Ticks made without a connection are saved when the connection returns
- [x] The right "next" item shows after crossing a time zone
- [x] On a moving day, both the current and the next stop's "Must know" items show

## Phase 3: share one trip

**Goal:** let someone view or edit one trip until it ends.

**In:** a link per person, view or edit, closing at the end of the trip, stopping one person, "Added by".

**Done when:**

- [x] A guest can open the shared trip and gets nothing from any other trip, also when calling the server directly
- [x] The server refuses a change made through a "Can view" link
- [x] After the last day, the link shows that the trip has ended and the server sends no trip data
- [x] Stopping one person leaves the other links working
- [x] The owner still has the whole trip, including what guests added

## Phase 4: faster planning and extras

**Goal:** less retyping.

**In:** reusable instruction lists, copying a trip, search, a map of all stops, reminders, photo and file attachments.

**Done when:**

- [x] A new trip made from a saved list needs no retyping of the usual items
- [x] Search finds any instruction by a word in it
- [x] The map shows every stop that has a location
- [x] A reminder arrives at the right local time
- [x] A guest can open an attachment only while their link is open

## Phase 5: only if you miss it

**Goal:** add only what real trips show is needed.

**In:** one at a time, either AI suggestions or import from booking emails.

**Done when:** agree on this before starting, together with a limit on the running cost.

**Chosen:** import from booking emails, by pasting the text. The owner asked for all phases to be built without stopping, so it was built before this agreement. At most 20 imports a day keeps it inside Cloudflare's free allowance (`docs/architecture.md`), so the running cost is zero.

- [ ] The owner agrees with this choice and the limit
