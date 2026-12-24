# Instructions for Claude Code

This is a travel planner: trips, destinations, and the instructions to remember at each destination.

## Before you start

1. Read `docs/spec.md`, `docs/phases.md`, `docs/design.md` and `docs/decisions.md`.
2. Look at the screens in `design/`. They are the approved look. `docs/design.md` says which screen belongs to which phase.

## How to work

- Work on one phase at a time. Write a plan for it and wait for the owner's approval before you write code.
- Build only what the current phase lists. The screens show the finished app, so leave out the parts that belong to a later phase. Do not show them as disabled buttons.
- A phase is finished only when every line under "Done when" in `docs/phases.md` has been checked. Say how each one was checked.
- When a decision changes, update `docs/decisions.md` in the same commit.
- If the spec and a screen disagree, follow the spec and tell the owner.

## Rules that must always hold

- A trip is always a list of stops, even when there is only one. The number of stops changes what is shown, never how it is stored.
- Adding, removing or moving a stop never loses an instruction. Ask before deleting a stop that has instructions.
- Stop dates are calculated from the trip's start date and the nights of each stop. Do not store them.
- Access is checked on the server for every request. Hiding a button is not access control.
- A guest link opens one trip only. A closed link returns no trip data at all.
- Accept a map link only if it uses `https` and its host is on the allowed list in `docs/spec.md`.
- Treat everything typed by the owner or a guest as plain text. Never render it as HTML.
- Keep keys and secrets out of Git.

## The design folder

`design/` is a reference, not a base for the app. `design/support.js` is a small script that only makes the prototype clickable. Do not import it or copy the inline styles. Turn the values in `docs/design.md` into the app's own styles and components.
