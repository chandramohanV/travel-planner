# Travel planner

A phone-first web app for planning trips. A trip has one or more destinations, and each destination holds the instructions you need there.

**Status:** phase 0 (design) is in this repository. There is no app code yet. Phase 1 comes next.

## See the design

Open `design/index.html` in a browser. Nothing needs installing. It shows every screen, and the main buttons work. Dragging stops, opening tickets, searching and attaching files are only drawn. The design needs an internet connection only to load its fonts.

The prototype shows how the app should look and behave. It does not save anything, and its trips are made up.

## Read these first

| File | What it holds |
|---|---|
| `docs/spec.md` | What the app does, the rules it follows and the data it keeps |
| `docs/phases.md` | The phases, what is in each one and how to tell it is done |
| `docs/design.md` | Colours, type, components, and which screen belongs to which phase |
| `docs/decisions.md` | What is decided, and what still needs an answer |
| `CLAUDE.md` | Instructions Claude Code reads by itself when you open this folder |

## Put it in Git

```bash
git init -b main
git add .
git commit -m "Phase 0: design, spec and phases"
git remote add origin <your repository URL>
git push -u origin main
```

A private repository is the safer choice.

## Start phase 1

Open the folder in Visual Studio Code, start Claude Code and paste:

> Read CLAUDE.md and everything in docs. Then open the "Confirm before phase 1" list in docs/decisions.md and ask me those questions. After that, write a plan for phase 1 only and wait for my approval before you write any code.
