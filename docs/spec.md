# Product spec

## Purpose

Keep everything you need to know for a trip in one place, sorted by where you are and when you need it. Adding an instruction must be as quick as writing a note.

The owner uses it on a phone while travelling and on a phone or laptop while planning.

## What it does

### Trips and stops

- A trip has a name, a start date and one or more stops.
- A stop has a name, a number of nights (1 or more), an optional place to stay and a list of instructions.
- Changing the nights or the order of stops recalculates the dates of every stop.
- If a move changes the dates around booked transport, show which booking no longer fits. Never clear it silently.
- **One stop:** the trip opens straight on that stop. No route, stop tabs or stop numbers.
- **Several stops:** the trip opens on the route, with the transport between stops.
- Adding a second stop to a one-stop trip reveals the route and leaves existing instructions untouched.
- Stops can be moved by dragging and also with "Move up" and "Move down", so that dragging is never the only way.

### Instructions

- Only the text is required. Everything else is optional.
- Each instruction belongs to one moment: before you go, on arrival, during your stay, or before you leave. The default is on arrival.
- It can have a detail line, a date and time, a Google Maps link and a "Must know" flag.
- It can have photos and PDF files (phase 4). In a list a picture is shown small beside the instruction, whole and never cropped, not as its file name, and tapping it opens the pictures full screen, where each can be saved. A PDF is shown by its name. Decided by the owner.
- Within a moment, instructions with a time come first, in time order. The rest keep the order they were added in.

### Google Maps links

- The owner pastes a link copied from Google Maps. It shows as a Map button that opens in a new tab or in the Google Maps app.
- Accept `https` links only, on these hosts:
  - `maps.app.goo.gl`
  - `goo.gl`, only when the path starts with `/maps`
  - `maps.google.com`
  - `google.com` and `www.google.com`, only when the path starts with `/maps`
- Google also uses country addresses such as `www.google.nl/maps`. List the ones to accept explicitly. Do not accept every host that starts with `google.`.
- For any other link, keep the instruction and say: "This is not a Google Maps link. Copy the link from Google Maps and paste it again."
- Opening a Google Maps link needs no key and has no cost. The map inside the page (phase 4) needs a Google Maps Embed API key.
- Maps need a connection. The instruction text must stay readable without one.

### Speaking instead of typing (phase 4)

- On a computer, every free-text field has a microphone button: search, destination, trip name, instruction and detail, place to stay and its note, transport note, list names, a guest's name, the text of a booking email and the emergency number. Guests have it too.
- Passcode, links, dates, times and numbers such as nights have none. Phones have none, because their keyboard has its own, and nor do browsers without speech recognition.
- What was typed is never lost. Words go in at the cursor; a search and the emergency number are replaced. In a field with several lines, each dictation starts on a new line. What does not fit is cut off, with a message; a booking email is never cut, and saying it is too long is left to its check. The emergency number takes only what sounds like a telephone number.

### Today (phase 2)

- Opens by itself during a trip. Shows what to do now, what is next, and the "Must know" items of the current stop.
- On a moving day, it also shows the "Must know" items of the next stop.
- Times are local to the stop they belong to.
- A trip that was opened before can be read without a connection. Say clearly when a trip is saved on the phone.

### Sharing (phase 3)

- The owner creates one link per person, for one trip, as "Can view" or "Can edit".
- A guest sees everything in that trip and nothing else. No account is needed.
- A guest who can edit may add and change stops and instructions. A guest can never delete the trip, share it or see other links.
- All links close at midnight at the end of the trip's last day, in the time zone of the last stop.
- If the trip's dates change while the links are open, the closing time moves with them. A closed link never opens again; the owner creates a new one.
- The owner can stop sharing with one person at any time.
- After closing, the guest sees only that the trip has ended. The server sends no trip data, and the guest's saved offline copy is removed the next time the app connects.
- The owner keeps the whole trip, including what guests added.
- **Known limit:** anyone who receives a forwarded link can open it until it closes. Copies or screenshots a guest made cannot be taken back.

### Import from a booking email (phase 5)

- The owner pastes the text of a booking email into a trip that is not finished, and chooses "Find bookings". The app has no access to any mailbox. Guests do not get this.
- An AI model at Cloudflare reads the text, after card and passport numbers are removed. The email is not stored.
- The app shows up to 5 suggestions. Nothing is saved until the owner adds one; each can also be ignored.
- The owner chooses the stop when it is not clear, can fill in an unsure date and time, and is warned about a date outside the trip.
- Adding transport where there already is transport asks first.
- Finding bookings needs a connection. At most 20 emails a day. The pasted text stays on screen when something fails.

## Data

Names are a proposal. The relations are not.

**Trip**

| Field | Notes |
|---|---|
| id | |
| name | |
| startDate | A date without a time |
| createdAt, updatedAt | |

**Stop**

| Field | Notes |
|---|---|
| id, tripId | |
| position | Order in the trip |
| name | |
| nights | 1 or more |
| timeZone | For example `Europe/Rome` |
| stayName, stayNote, stayMapUrl | Optional |

**Transport** to the next stop

| Field | Notes |
|---|---|
| id, fromStopId, toStopId | |
| mode | Train, plane, car, bus, boat, other |
| departsAt | Optional, local to the stop it leaves from |
| booked | Yes or no |
| note, ticketUrl | Optional |

**Instruction**

| Field | Notes |
|---|---|
| id, stopId | |
| text | Required |
| detail | Optional |
| moment | before, arrival, stay, leaving |
| at | Optional, local to the stop |
| mustKnow | Yes or no |
| mapUrl | Optional |
| position | |
| done | Phase 2 |
| addedBy | Phase 3, the guest's name |

**Share link** (phase 3)

| Field | Notes |
|---|---|
| id, tripId | |
| guestName | |
| role | view or edit |
| tokenHash | Store the hash, never the token itself |
| stoppedAt | Set when the owner stops sharing |

Calculated, not stored: the dates of each stop, the last day of the trip, whether a trip is upcoming, current or finished, and when links close.

## What it does not do

- Book travel, compare prices or track expenses
- Store passport, identity card or payment card numbers. Do not add fields for them.
- Social features

## Quality

- Built for a phone 390 px wide, and usable from 320 px up to a laptop
- Touch targets of at least 44 by 44 px, text contrast of at least 4.5 to 1
- Everything works with a keyboard and a screen reader
- Everything can be exported to a file the owner can open without this app
