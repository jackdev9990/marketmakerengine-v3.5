# Exocharts keyboard grammar

Read from his store. His hotkey map is the one self-describing part of it: every entry
carries the key, a human name and the action id, so this is the reference tool stating its
own keyboard contract rather than something inferred from screenshots.

The last column is matched on the whole CHORD, read out of our own keymap table in
`web/lib/shortcuts.js`. Modifiers count, and his Ctrl and Cmd entries are one binding stated
twice for the two platforms. "yes" means the same chord does something in ours - not
necessarily the same something, so read this as a coverage map, not a parity proof.

Coverage: **43 of 45** of his chart chords do something in ours. The two with no binding at all are `D` (Dynamic Profile tool) and `E` (Linear regression tool) - both drawing tools we have not built, not missing keyboard wiring.

## Chart  (45 actions)

| Key | What he calls it | Action id | We bind the key |
|---|---|---|---|
| `B` | Brush Profile tool | `` | yes |
| `Escape` | Cancel | `cancelDrawing` | yes |
| `Ctrl+C` | Copy Tool | `copyTool` | yes |
| `Cmd+C` | Copy Tool | `copyTool` | yes |
| `Delete` | Delete drawing tool | `deleteTrendLine` | yes |
| `Alt+H` | Draw Horizontal Line | `` | yes |
| `/` | Drawing Tools Tree | `` | yes |
| `D` | Dynamic Profile tool | `` | - |
| `F` | Fibonacci tool | `` | yes |
| `H` | Horizontal Ray | `` | yes |
| `L` | Line tool | `` | yes |
| `E` | Linear regression tool | `` | - |
| `Home` | Lock price scale | `` | yes |
| `V` | Lock to the last candle | `` | yes |
| `G` | MagnetMode | `` | yes |
| `Ctrl+F` | Maximize/Restore chart window | `maximizeRestoreChart` | yes |
| `M` | Measure Profile tool | `` | yes |
| `ArrowDown` | Move Chart down | `handlePanDown` | yes |
| `ArrowLeft` | Move Chart left | `handlePanLeft` | yes |
| `ArrowRight` | Move Chart right | `handlePanRight` | yes |
| `ArrowUp` | Move Chart up | `handlePanUp` | yes |
| `S` | Open Settings | `` | yes |
| `P` | Open Templates | `` | yes |
| `Ctrl+V` | Paste Tool | `pasteTool` | yes |
| `Cmd+V` | Paste Tool | `pasteTool` | yes |
| `O` | Position Long/Short | `` | yes |
| `R` | Rectangle tool | `` | yes |
| `Ctrl+Shift+Z` | Redo | `redoTool` | yes |
| `Cmd+Shift+Z` | Redo | `redoTool` | yes |
| `Ctrl+Y` | Redo | `redoTool` | yes |
| `Cmd+Y` | Redo | `redoTool` | yes |
| `End` | Reset Chart | `resetChart` | yes |
| `*` | Select Period | `` | yes |
| `Enter` | Select symbol | `` | yes |
| `T` | Text Tool | `` | yes |
| `-` | Tick multiplier - | `` | yes |
| `+` | Tick multiplier + | `` | yes |
| `C` | Toggle mouse wheel function | `` | yes |
| `]` | Top options next combo | `generateTopConfig` | yes |
| `[` | Top options previous combo | `generateTopConfig` | yes |
| `Ctrl+Z` | Undo | `undoTool` | yes |
| `Cmd+Z` | Undo | `undoTool` | yes |
| `W` | VWAP  tool | `` | yes |
| `PageUp` | Zoom-In Chart | `handleZoomIn` | yes |
| `PageDown` | Zoom-Out Chart | `handleZoomOut` | yes |

## DOM  (15 actions)

These drive a live order ladder. Several place or pull real orders, so they are recorded
as reference and are deliberately NOT something to implement by copying.

| Key | What he calls it | Action id |
|---|---|---|
| `ArrowLeft` | Center DOM | `` |
| `ArrowRight` | Clear all Trades | `` |
| `Shift+ArrowUp` | Clear Running Bid-Ask Profile above ask | `` |
| `Shift+ArrowDown` | Clear Running Bid-Ask Profile below Bid | `` |
| `Shift+ArrowUp` | Clear Running Delta Profile above ask | `` |
| `Shift+ArrowDown` | Clear Running Delta Profile below Bid | `` |
| `ArrowUp` | Clear trades above ask | `` |
| `ArrowDown` | Clear trades below Bid | `` |
| `S` | Open Settings | `` |
| `P` | Open Templates | `` |
| `*` | Select Period | `` |
| `Enter` | Select symbol | `` |
| `-` | Tick multiplier - | `` |
| `+` | Tick multiplier + | `` |
| `Shift+ArrowLeft` | Toggle Auto-Center | `` |
