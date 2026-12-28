# Custom Box

A desktop app that generates printable STL boxes (body only, no lid) for organising a home: parameters on the left, live 3D preview on the right. "Custom Box" is a working name; the identifier `dev.custombox.app` is a placeholder.

The owner is Szymon (GitHub `Szymon423`). The repository is public: https://github.com/Szymon423/Custom-Box. The app is modelled on `../36-Kreskit` and `../37-Storage-Labels-Designer`: same stack, conventions and way of working. When unsure how something was done, look there. The plan, decisions and stage status are in `PLAN.md`; keep it current.

## Stack

Tauri 2 (`src-tauri/`), vanilla TypeScript + Vite with no UI framework, three.js for the preview, manifold-3d (WASM) for solids.

## Commands

```sh
npm install
npm run tauri dev        # run the app
npm run build            # type-check + frontend build
npm run check:geometry   # build ~4900 boxes and check their STL (about 40 s, up to 12 processes)
(cd src-tauri && cargo check)
```

Install or update on Fedora (after a rebuild with the same version use `reinstall`):

```sh
npm run tauri build -- --bundles rpm
sudo dnf install "./src-tauri/target/release/bundle/rpm/Custom Box-0.1.0-1.x86_64.rpm"
```

The icon source is `src-tauri/app-icon.svg`. After changing it run `npx tauri icon src-tauri/app-icon.svg`, delete `src-tauri/icons/android` and `ios`, and copy it to `public/icon.svg`.

## Layout

```
src/model.ts      Parameters, inside size, errors and warnings, printer size, JSON format
src/profile.ts    The wall's cross-section with its beads
src/outline.ts    The shape from above, at any offset
src/relief.ts     Ribs, waves and similar patterns around the outline
src/openings.ts   Honeycomb and slots
src/handle.ts     Hand openings with their rims, bent onto the wall
src/geometry.ts   Sweeps the cross-section around the outline into a closed mesh
src/stl.ts        Mesh -> binary STL
src/shading.ts    Normals for the preview
src/preview.ts    three.js view, draws only on change
src/gizmo.ts      The axes in the corner of the preview; click one to look from there
src/panel.ts      Parameter panel, built from field lists
src/store.ts      Parameters with undo/redo
src/files.ts      Save dialog with a download fallback in a browser, and opening JSON
src/main.ts       Wires everything together
scripts/check-geometry.ts   Geometry checks
```

## Rules

- Everything is in millimetres, z up, the box standing on z = 0.
- The preview shows the same mesh that is exported. Never add a screen-only shape.
- The outside size includes the beads: it is what has to fit in the drawer.
- Every change goes through the store; one gesture is one undo step.
- After a geometry change run `npm run check:geometry`, and extend it for new parameters.
- `src-tauri/src/main.rs` turns off WebKitGTK's DMABUF renderer on NVIDIA. Do not remove it.
- Imports in files used by `scripts/` need the `.ts` extension, since Node runs them directly.
- When a feature or shortcut changes, update `README.md`. Its pictures, `example/custom-box.png` and `example/boxes.png`, are renders of the JSON files next to them; redo them when the look changes.
- Generated STL files are git-ignored. Never commit them.
- Code and UI text in English, no semicolons, single quotes, 2 spaces. Reply in the language Szymon wrote in.
- Ask before adding a dependency or widening Tauri permissions. Commit only when asked.
- You cannot click in the app window: say what is untested and what Szymon should try.
