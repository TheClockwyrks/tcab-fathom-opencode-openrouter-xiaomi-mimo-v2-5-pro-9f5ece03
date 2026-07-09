# Fathom

A bioluminescent deep-sea maze chase that runs entirely in the browser.

## What is Fathom?

You are a small glowing forager threading the flooded corridors of a pitch-dark
trench, grazing drifting plankton while three very different predators hunt you.
The trench is dark: you only know what your own light has touched or what a
sonar pulse has revealed.

Fathom's defining idea is **hunting in the dark**. The maze begins unseen and is
uncovered as you explore or ping it; the predators stay hidden between glimpses;
and each predator hunts by a different sense — one tracks your **light**, one
tracks **sound**, one hunts only in the flash of its own **flare**.

## Install & Build

```bash
npm ci
npm run build
```

The static build lands in `dist/`. Serve it with any static file server.

## Development

```bash
npm run dev
```

## Controls

| Key | Action |
| --- | --- |
| Arrow keys / WASD | Move |
| Space | Sonar pulse (reveals around corners) |
| Shift | Ink cloud (blinds sight-based predators) |
| Esc / P | Pause |

## The Three Predators

- **The Lure** (amber) — Hunts your light. Go dim or use ink to evade.
- **The Listener** (violet) — Hunts sound. Juke it at corners — it overshoots
  when moving fast.
- **The Flarefish** (orange) — Hunts in its flare. Stay out of the light when
  it charges.

## Sensing

- **Passive light** reveals tiles in direct line of sight (3–5 tiles).
- **Sonar pulse** floods through corridors, bending around corners, but alerts
  the Listener.
- **Brightness** widens your vision but makes you visible to the Lure from
  farther away.

## Tech Stack

- TypeScript + Vite
- Canvas 2D rendering
- Provided sprite art (see `assets/`)
- No runtime dependencies, no backend
