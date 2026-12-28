# Custom Box: plan

## Decisions (2026-12-28)

- Body only, no lid. Sizes are outside sizes, beads included; the inside size is only shown.
- "Finish" means a rounded bead, like a 2 mm tube wrapped around the top and bottom edge, for stiffness and grip.
- Printer: Bambu Lab X2D, 256 × 256 × 260 mm with one nozzle, 235.5 × 256 × 256 mm with both.
- The bead is centred on the outer wall face and keeps the inside flush. Its underside is sloped at 45° by default.

- Limits from Szymon's testing: bead 1 to 4 mm, wall at least 1.6 mm.
- Only straight sides and a rectangle with optional cut corners. Flared, bulged and stepped sides, the hexagon, the oval and sizing by the inside were built, tried and removed at Szymon's request; do not bring them back unasked.
- Parameters are saved as JSON with `app`, `version` and `params`. Bump the version on a format change and keep opening old files. Opening uses the page's own file picker, so the app needs no permission to read files.
- Ribs, waves, scallops, flutes and zigzag stand out of the wall on the outside only; the inside stays smooth. They run into the beads and never fade out before them. A bead moves outwards when the pattern is deeper than the bead.
- Handles: a rounded rectangular opening in two opposite sides, with a rim as thick as the beads.
- Openings (honeycomb, slots) have pointed tops, stay 3 mm clear of edges and corners, and leave room around handles. At most 4000 of them.

## Stages

1. **Skeleton** (done, tested by Szymon): window, panel, preview, rounded box with beads, STL export, undo, last box remembered.
2. **Shapes** (done, tested by Szymon): rectangle with rounded or cut corners. Reduced to this on request.
3. **Wall types and handles** (done): ribs, waves, scallops, flutes, zigzag, honeycomb, slots; hand openings with a rim.
4. **Comfort** (done): saving and opening parameters as JSON, folding panel sections.

## Optional to-do

Nothing here is needed now (Szymon, 2026-12-28). Do not start on it unasked.

- Presets for common boxes.
- Dividers inside the box.
- A finger cut-out in the edge.
- A foot for stacking boxes.
- A flat field for a 70 × 35 mm label from project 37.
- Rebuilding in a Web Worker: big boxes with hundreds of small openings take 0.3 to 0.5 s.
