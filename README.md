# Custom Box

[![AI-assisted, human-guided](https://img.shields.io/badge/AI--assisted-human--guided-8e44ec)](#how-this-was-made)
[![Built with Claude Code](https://img.shields.io/badge/built%20with-Claude%20Code-d97757)](https://claude.com/claude-code)
![Tauri 2](https://img.shields.io/badge/Tauri-2-24c8db)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6)
![Platform: Linux](https://img.shields.io/badge/platform-Linux-2fb344)
[![License: MIT](https://img.shields.io/badge/license-MIT-6b7078)](LICENSE)

Parametric storage boxes for 3D printing. Set the size, pick a wall pattern, add handles, watch the box change as you go, and export an STL that is ready to slice.

It makes open boxes, without lids, for organising drawers, shelves and cupboards at home.

<p align="center">
  <img src="example/custom-box.png" alt="The Custom Box window: parameters on the left, and on the right a 3D preview of an orange box with scalloped walls, a rounded bead around both edges and a hand opening in two sides" width="820">
</p>

## What it can make

<p align="center">
  <img src="example/boxes.png" alt="Three boxes: a honeycomb basket with handles, a low fluted tray with cut corners, and a tall bin with slots" width="820">
</p>
<p align="center">
  <sub>The parameters of all four boxes on this page are in <a href="example/"><code>example/</code></a>; open them in the app to start from one.</sub>
</p>

- **Exact outside size**: width, length and height are the total size, so a box fits the drawer you measured. The usable inside is shown next to it.
- **Beads around the edges**: a rounded tube, 1 to 4 mm thick, around the top and bottom edge. It stiffens the box and is nicer to hold than a bare wall.
- **Patterned walls**: ribs, waves, scallops, flutes and zigzag. They run right into the beads, and the inside always stays smooth.
- **Open walls**: honeycomb or slots, for a lighter box that lets air in.
- **Handles**: a rounded opening in two opposite sides, with the same rim as the edges. Honeycomb and slots leave room for it.
- **Corners**: rounded with any radius, or cut off at 45°.
- **Made for printing**: beads have a 45° underside and wall openings have pointed tops, so they need no supports. The app warns when a box is too big for the printer or a handle has a long bridge.
- **Live 3D preview** of exactly the mesh that is exported, with coloured axes in the corner; click one to look from that side.
- **Parameters as JSON**: save a box and open it later to change it. The last box is also kept between launches, and undo and redo cover every change.

It is a desktop app built with [Tauri 2](https://tauri.app), TypeScript, [Vite](https://vite.dev), [three.js](https://threejs.org) and [Manifold](https://github.com/elalish/manifold), a sibling of [Kreskit](https://github.com/Szymon423/Kreskit) and [Storage Labels Designer](https://github.com/Szymon423/Storage-Labels-Designer).

## How this was made

Custom Box is vibe-coded, and this page does not hide it. The code was written by an AI assistant ([Claude Code](https://claude.com/claude-code)) and directed by a human: Szymon decided what the boxes should look like and how the app should work, tried the stages in the real app, and sent back what to change, add or throw out. The plan and its decisions are in [PLAN.md](PLAN.md).

What that means if you use it:

- It is a personal tool that works for its author, not a reviewed or audited product.
- The geometry has an automatic check: `npm run check:geometry` builds about 4900 different boxes and verifies that each STL is closed and has the right size. The interface has no automated tests.
- It has only been built and run on Linux (Fedora, Wayland). Windows and macOS should work, since Tauri supports them, but nobody has tried.
- The size warnings are for a Bambu Lab X2D (256 × 256 × 260 mm). For another printer, change `PRINTER` in [`src/model.ts`](src/model.ts).

Bug reports are welcome.

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org) and npm
- [Rust](https://rustup.rs)
- The Tauri system dependencies for your platform; see the [Tauri prerequisites](https://tauri.app/start/prerequisites/)

### Run in development

```sh
npm install
npm run tauri dev
```

### Build a release

```sh
npm run tauri build
```

The binary ends up in `src-tauri/target/release/` and the packages in `src-tauri/target/release/bundle/`. On Fedora, install the RPM:

```sh
sudo dnf install src-tauri/target/release/bundle/rpm/*.rpm
```

Custom Box then appears in the application menu and starts with `custom-box` from a terminal.

## Using it

1. **Set the size** in the panel on the left, with the sliders or by typing. The coloured dots match the axes in the preview.
2. **Shape it**: corners, wall thickness, wall type, handles and edge finish. Click a section's heading to fold it away.
3. **Turn the preview** by dragging, zoom with the wheel, and move it by dragging with the right button.
4. **Export STL…** and open the file in your slicer. It is in millimetres and stands upright on the bed.
5. **Save…** the parameters as JSON if you want to make the same box again, or a slightly different one.

If a combination cannot be built, the app says why and what would fit, and keeps showing the last good box.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Ctrl+O` | Open box parameters (JSON) |
| `Ctrl+S` | Save box parameters (JSON) |
| `Ctrl+E` | Export the STL |
| `Ctrl+Z` | Undo |
| `Ctrl+Shift+Z` / `Ctrl+Y` | Redo |
| `Ctrl+0` | Reset the view |
| Arrow up / down in a number field | Change it by one step |

## Project layout

```
index.html        App shell
src/              Frontend (TypeScript)
  main.ts         Wires the UI, shortcuts and file actions together
  model.ts        Parameters, limits, errors and warnings, JSON format
  profile.ts      Cross-section of the wall with its beads
  outline.ts      The box seen from above
  relief.ts       Ribs, waves, scallops, flutes and zigzag
  openings.ts     Honeycomb and slots
  handle.ts       Hand openings with their rims
  geometry.ts     Puts it all together into one closed mesh
  stl.ts          Binary STL
  preview.ts      3D preview (three.js)
  gizmo.ts        The axes in the corner of the preview
  panel.ts        Parameter panel
  store.ts        Parameters with undo/redo
src-tauri/        Rust shell: window, plugins, bundling config, icons
scripts/          The geometry check
example/          Four boxes as JSON, and the pictures on this page
```

## License

Custom Box is released under the [MIT License](LICENSE): use it, change it and share it freely, with no warranty. The boxes you make with it are yours.
