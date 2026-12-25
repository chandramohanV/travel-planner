# Design

The one strong idea: every destination is a yellow station signboard. Everything around it stays quiet.

## Colours

| Name | Value | Used for |
|---|---|---|
| Board yellow | `#F7C600` | Destination boards, the selected choice, the Today header |
| Ink | `#1B1D22` | Text, the border inside a board, the route line |
| Action blue | `#1B4B8F` | Buttons and links |
| Alert red | `#A8261C` | "Must know", "Not booked yet", "Stop sharing" |
| Grey text | `#565C66` | Second lines |
| Field border | `#7C848F` | Borders of inputs |
| Line | `#D3D9DE` | Dividers |
| Ground | `#F1F4F6` | Page background |
| White | `#FFFFFF` | Inputs, bottom bars, cards |

Use ink on yellow, never white on yellow. Red always comes with a word or an icon, never as colour alone.

## Type

- **Barlow Condensed 700** for destination names and page titles
- **Barlow 400, 500, 600 and 700** for everything else

Host both fonts with the app, so they also load without a connection.

| Use | Size |
|---|---|
| Destination, only stop | 72 px |
| Destination, own page | 64 px |
| Destination in the route | 38 px |
| Page title | 40 px |
| Section heading | 18 px, 700 |
| Body | 17 px |
| Second line | 15 px |

## Components

- **Destination board:** yellow, 6 px corners, an ink border 2 px thick set 4 px inside the edge
- **Route:** boards joined by a 5 px ink line, with the transport between them
- **Instruction row:** text, second line, optional Map button on the right, divider below
- **Main button:** blue, full width, 52 px high, 10 px corners
- **Bottom bar:** Trips, New trip, Today. Leave Today out until phase 2.

## Writing

Short, plain sentences in sentence case. A button says what it does: "Create trip", "Save instruction". An error says what happened and how to fix it.

## Screens

Later parts stay out of the app until their phase.

| Screen | File in `design/` | Phase | Leave out until later |
|---|---|---|---|
| Trips | `Main.html` | 1 | "Things still to do" (2) |
| New trip | `NewTrip.html` | 1 | |
| Trip with several stops | `Route.html` | 1 | Share (3) |
| One stop | `Rome.html` | 1 | Tick boxes (2) |
| Add an instruction | `AddInstruction.html` | 1 | Reminder and attachment (4) |
| Trip with one destination | `Lisbon.html` | 1 | Tick boxes (2), Share (3) |
| Today | `Today.html` | 2 | |
| Share one trip | `Share.html` | 3 | |
| What a guest sees | `Guest.html` | 3 | |
| Closed link | `LinkClosed.html` | 3 | |
| Finished trip | `Saved.html` | 1 | Link status and "Including what Anna added" (3) |
| Filled-in trip per phase | `Final1.html` to `Final5.html` | 1 to 5 | |
| Filled-in single destination | `FinalSingle.html` | 4 | |

- **Microphone button** (computers only): 44 px wide beside the field, yellow while listening, with "Listening" and the words heard so far underneath

Built differently from the drawings in phase 4:

- "Search all trips" is on the Trips screen as well as "Search this trip" on a trip.
- An instruction shows the names of its PDFs, so that each opens with one tap, instead of "File attached". Its pictures are shown small beside it (see "Pictures").
- The map shows the stops only, so a one-stop trip has one marker. It has zoom buttons, and names are in the route below rather than on the map.
- "Copy trip", "Saved lists" and a stop's lists are screens that were not drawn.

Built differently from the drawings in phase 3:

- The closed page gives no closing date, because the spec says a guest sees only that the trip has ended.
- Share uses labelled fields for the name and the role, shows a new link once with "Copy link" and "Share link", and asks before it stops sharing.
- The guest page also shows the place to stay, transport, "Add a stop" and, during the trip, the way to Today. With several stops the main button names the stop it adds to.

Built differently from the drawings in phase 5 ("Found in your booking email" in `Final5.html`):

- The card is not on the trip page: "Add from a booking email" (below the route, or below the instructions of a one-stop trip) opens its own screen to paste the text.
- "Found in your booking email" is one heading above the cards, as an email can give up to 5 of them.
- A card also shows the detail, and where needed "Which stop?", a date and time field, a warning about the date or about transport already there.

### Pictures

The owner chose "A. Beside the item" from three drawings.

- **In a list:** one landscape box at the right edge of the instruction, the same on every row: 96 × 72 px on phones and 120 × 88 px on computers, white, with 4 px padding, a 1 px border and the control radius. The picture is shown whole and centred, never cropped. It shows the first picture, with "+3" over the corner when there are three more, and opens them all. No file name. The "Map" link then moves under the text, beside the PDFs and "Reminder set".
- **Opened:** full screen on a dark ground: the instruction as title, "1 of 4", close, the whole picture, previous and next (not with one picture) and "Save".
- **Editing:** the phone-size box (96 × 72 px) on every screen, named "Picture 1", "Picture 2", with "Saved" or "Added when you save" (dashed blue outline), and an icon button to remove each. PDFs have a paperclip centred in the same column and keep their name, which opens them.
- A picture that cannot be shown, or any picture without a connection, is a plain tile with a picture icon and "Photo".

Not drawn yet: sign-in, export, editing a stop or transport, deleting, empty lists, errors, and the laptop layout. Phase 1 needs them. Follow the same components.

## Inspiration

| App | Borrowed or avoided |
|---|---|
| Stippl | Borrowed: change the nights or move a stop, and the route adjusts |
| Polarsteps | Borrowed: each stop has an arrival date, nights and its own notes |
| TripIt | Borrowed: notes placed at the moment you need them |
| Tripsy | Borrowed: loose timing, an exact hour is optional |
| Wanderlog | Avoided: reading offline only in the paid version, as a 2026 review found |
| Wanderlog | Avoided: activities, stay and transport kept apart, as one reviewer complained |

This comes from store listings, help pages and reviews, not from using the apps.
