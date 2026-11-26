# STRIKE OPS — 3D Tactical Web FPS

A zero-dependency Counter-Strike–inspired 3D tactical first-person shooter running in WebGL2 with procedural Canvas2D textures and synthesized Web Audio.

## Features
- **Game Modes:** Bomb Defusal (`CT` vs `T`, 3v3 / 5v5, buy phase, economy, MR5/MR8/MR13), Team Deathmatch, and Aim Practice.
- **Tactical Arena (`de_sandstorm`):** T Spawn, Mid & penetrable Mid Double Doors, Short A Catwalk, A Long, Bombsite A, enclosed B Tunnels, Bombsite B, CT Spawn, and a 25-node AI waypoint graph.
- **Arsenal & Mechanics:** `AK-47`, `M4A1-S`, `AWP` (2-stage scope), `MP9`, `P90`, `Desert Eagle`, `USP-S`, `Glock-18`, `Knife` (slash + backstab), `HE`, `Flashbang`, `Smoke` (occludes AI line-of-sight), `Kevlar + Helmet`, `Defuse Kit`, and `C4` plant/defuse.
- **Tactical HUD:** Live minimap radar with zone callouts, killfeed, dynamic crosshair, hitmarkers, Buy Menu (`B` / `F1` Auto-Buy), and `Tab` scoreboard.

## Quick Start
### Option 1 — Local HTTP Server (Recommended)
Run `play.bat` on Windows, or start the Python server:
```bash
python serve.py
```

### Option 2 — Open Directly
Open `index.html` directly in a modern WebGL2-capable browser (Chrome, Edge, Firefox).

## Controls
- **Move / Jump:** `W A S D` / `Space`
- **Silent Walk / Crouch:** `Shift` / `Ctrl` or `C`
- **Fire / Scope or Heavy Knife:** `Left Click` / `Right Click`
- **Reload / Inspect / Drop:** `R` / `F` / `G`
- **Weapons / Quick-Switch:** `1`–`5` / `Q`
- **Buy Menu / Auto-Buy:** `B` / `F1`
- **Plant / Defuse C4:** Hold `E`
- **Scoreboard / Pause:** Hold `Tab` / `P` or `Esc`
