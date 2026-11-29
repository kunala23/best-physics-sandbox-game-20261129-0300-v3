# Tumbang! Physics Sandbox

[![make.fun](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kunala23/best-physics-sandbox-game-20261129-0300-v3/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/kunala23/best-physics-sandbox-game-20261129-0300-v3/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

An original 2D canvas physics sandbox, built for the [make.fun "Make the best physics sandbox game" bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300). Bangun, lempar, ledakkan, runtuhkan — build, throw, blow up, knock down.

## The game

A hand-written Verlet particle engine (no physics library): particles with position + previous position, distance constraints solved by relaxation, segment and circle collision, constraints that snap under strain, and radial bomb blasts as velocity kicks.

**Three levels:**

1. **Menara Runtuh** — a tower of crates on a stone pedestal with two gold blocks ★ on top. You get 3 bombs and 5 balls. Knock both gold blocks off to win.
2. **Jembatan** — a chasm to cross. Build a bridge from a 26-part budget (beams, planks, ropes, crates, balls, wheels), then send the motor cart across. Beams under strain glow orange, then red, then snap — triangles beat squares.
3. **Bebas** — free play: a pinned-roof crate house, a rope swing with a ball, and loose balls to throw around.

**Feel:** strain glow on over-stressed beams, dust and fire particles on impacts and breaks, screen shake on blasts, synthesized WebAudio sound effects (thud, snap, boom, win — no audio files), a grab-spring mouse, undo, pause, level switching, and a live HUD (goal, score, budget / bombs / balls).

## Controls

| Key | Tool |
| --- | --- |
| 1 | Pegang — drag any object with a spring |
| 2 | Balok — drag to place a beam |
| 3 | Papan — drag to place a plank |
| 4 | Tali — drag to place a rope |
| 5 | Kotak — click to place a crate |
| 6 | Bola — drag to throw a ball |
| 7 | Bom — click to place a bomb |
| 8 | Roda — click to place a wheel |
| 9 | Hapus — click an object to remove it |

`U` undo, `Space` pause, `M` mute, `R` send the cart (level 2).

## Play it

```sh
node serve.ts
# open http://localhost:8080
```

Static files only — `game/index.html` opens in desktop Chrome with no network request and no build step.

## Layout

```
game/
  index.html          page + toolbar + HUD
  style.css           page styling
  src/
    config.js         all tunable numbers
    random.js         seeded RNG
    audio.js          synthesized WebAudio SFX
    physics.js        Verlet engine: particles, constraints, collisions, blasts
    parts.js          factories: beams, planks, boxes, balls, wheels, ropes, bombs, anchors
    world.js          the three levels, cart motor, win checks, budgets
    input.js          mouse grab-spring, drag-to-place, keyboard shortcuts
    render.js         canvas drawing: materials, strain glow, effects, shake
    shots.js          the four scripted ?shot= scenes
    main.js           boot, game loop, HUD, toolbar wiring
main.ts               entry program: copies game/ + screenshots/, writes dossier.json
serve.ts              dev static server
shots.json            the four screenshots and their scenes
screenshots/          4 renders of the game's own code
vendor/makefun-game.ts  kit library, unchanged
```

## License

MIT — see [LICENSE](LICENSE).

---
Built for make.fun — referral code `t1ajmem7`.
