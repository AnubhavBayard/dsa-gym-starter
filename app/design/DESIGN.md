# Design System: DSA Gym

The design system of the app, written by the final designer after a three-way design tournament, reference research on real learning sites (`references.md`) and two critic gates (2026-11-21). In the app: tokens are `client/src/styles/tokens.css`, shared components `client/src/ui/` with `ui.css`, the frame `client/src/shell/` with `shell.css`, each page `client/src/pages/<page>/`. Mentions of `build.js`, `app.css`, `shots/` and `tools/` below refer to the static mock the design was drawn in, which is not in this repo.

## 1. Visual Theme & Atmosphere
A dark training room: charcoal floor, chalk on the hands, and colour only where the data is.
Density 7 (a daily tool: 13px body, 36px rows). Variance 3 (panels on one grid, nothing floats at rest). Motion 3 (state changes only).
Each screen is read from its shape in three seconds: a calendar, a heat map, a ring, a diff. Words are labels. Anything long is folded.
The window is a desktop app: fixed rail and top bar, panes with grips, in-app dialog / popover / toast / tooltip, shortcuts in tooltips, no browser dialog and no native `title` tooltip.

## 2. Color Palette & Roles
Colour has one meaning each. Nothing is decoration. `app.css` holds no colour literal (asserted in `build.js`).
- **Gym Floor** (#0d0d0e): window, rail, gutters. **Mat** (#151516): panels. **Raised** (#1c1c1e): controls, chips. **Hover** (#232326).
- **Well** (#0e0e0f): editor, code blocks, test io, the notes canvas. **Terminal** (#09090a). **Float** (#222225): tooltip, toast, popover, dialog, one fill for all four.
- **Line** (#2a2a2d): structure. **Line Strong** (#3d3d42): outlines of things you can press.
- **Chalk Ink** (#f1efea) 15.9:1, **Ink 2** (#b9b7b1) 9.1:1, **Ink 3** (#96948f) 6.0:1 on Mat, 6.4:1 on Well, 5.2:1 on Float (computed, tools/colour.js). Line numbers use Ink 3.
- **Chalk, the one accent** (#f4f1ea, ink #0b0c0e): the primary button, the selected thing, the focus ring, "today". Never a data value: 11.6 OKLab delta E from the brightest ramp step.
- **Progress ramp, blue** (#265085 #2d6fbe #4092e7 #6ab7fe #b0dafe; zero = #202023 with a 1px Line): mastery, activity, levels solved, scores, the solved glyph.
- **Mistakes ramp, rose** (#7c3253 #b14576 #e2629a #f6a0c1): mistakes per week only. Its own hue: 12.5 delta E from wrong-answer red at the nearest step.
- Both ramps: `validate_palette.js --ordinal --mode dark --surface #151516` gives ALL CHECKS PASS. Ink on a cell: white on steps 1-2, #0b0c0e from step 3 (lowest pair 5.09:1).
- **Never practised**: diagonal hatch (#2e2e32) with a 1px line. **Practised at zero**: the flat zero cell. They never look alike.
- **Reserved status** (only on a verdict or status, always icon + word, on its own dark tint):
  Accepted / fixed #52d88c. Wrong / active mistake / error / destructive confirm #ff7455. Runtime error #d592f2. Compile error #2fae9d.
  Amber #f1bf4e means time and nothing else: time limit, stale, point cost. "Unsaved" and a "fading" mistake are neutral ink (dot or down arrow + word).
- **Dashed outline** means "nothing here yet": an empty slot, a ghost example, a locked block. Never a real object.
- Banned: gradients as fills, glows, a second accent, status hues on headline figures or as icon decoration, navy or slate neutrals, pure black.

## 3. Typography Rules
- **UI:** Archivo (variable, 400-700). npm `@fontsource-variable/archivo` 5.3.0. Its digits are tabular.
- **Mono:** JetBrains Mono. npm `@fontsource-variable/jetbrains-mono` 5.3.0. Code, file paths, mistake tags, test names, the terminal.
- **Ligatures are off everywhere** (`font-variant-ligatures: none`, `"liga" 0, "calt" 0`; Monaco `fontLigatures: false`; no xterm ligature addon). He must see `<=` and `==` as typed.
- **Icons:** `lucide-react` 1.77.0, 1.75 stroke, 16px (13px in chips). Names are on each mock icon as `data-lucide`.
- Scale (tokens): 11 meta (floor) / 12 label / 13 body / 14 emphasis / 15 view title / 18 object title and tile number / 24 headline figure. Weights 400, 500, 600.
- Sentence case everywhere. No uppercase tracked labels. `font-variant-numeric: tabular-nums` on every number (`.num`).

## 4. Component Stylings
- **Shell:** left rail 72px (mark, five views as icon + label links, Reset and Settings at the foot). Top bar 48px (view title, view chips, view actions, the timer always last). Coach dock on the right of every view.
- **Timer:** one chip, one place. On Practice: the counter (`m:ss`, then `h:mm:ss`); after 24 h "opened n d ago". On other views: the open problem's name, a link back to it, with the counter while under 24 h; after that only the name (the tooltip has the start time). No problem open: a dashed slot with a grey dash.
- **Coach dock:** open = header (name, state pill, Resume, Restart, Collapse), Hint / Review / New problem, the terminal (`.xterm`), Auto-review switch. Width clamp(360px, 29vw, 440px) by default; its divider follows the pointer from 360px up to where the main view keeps 648px, and the terminal is resized once, when the drag ends. Dragged more than half way into the main view's floor, the main view closes and the coach has the whole window (rail stays); dragged more than half way into its own floor, the dock collapses to its rail; either way the earlier width comes back. The header has Maximise / Restore next to Collapse, and going to a view brings the main view back. The terminal is one session: it never resets on a view change.
  Collapsed = a 44px rail that never vanishes: open button, vertical "Coach" tab with the state mark, Hint / Review / New icons.
  State is a shape and a word, never colour or motion alone: Idle = grey dot. Busy = turning loader glyph + verb (Reviewing, Writing a problem). Unavailable = red ring + a block with Restart. The state is in the tab's tooltip and accessible name.
- **New problem:** one flow. A popover hung from the dock's New problem button (Ctrl+N) on every view: Coach's choice (default) | I'll pick, topic chips weakest first with their mastery cell and the caption "the number is mastery", All 26, level Auto / 1-5. No second button in a view's top bar.
- **View error:** a view that fails shows one error block in its place (what failed, the message in mono, Retry, Reset saved view state). The rail, the top bar and the coach dock stay. Never an empty window.
- **Buttons:** 30px, radius 6. Primary = chalk fill, one per screen. Default = raised with a strong line. Ghost. Danger = red outline on its tint. 1px press. Keycaps sit inside the button. Every icon-only button has the in-app tooltip, which is also its accessible name.
- **Chip** (a fact, 22px), **verdict** (status: icon + word on its tint), **pill** (the coach state). Selected chip = chalk fill; focus = chalk ring. They never look alike.
- **Problem status glyph**, the same in every view, shape first, always round (a square outline reads as a checkbox): new = dashed ring, attempted = bottom third filled, solved = filled, studied = hatched. In tables it is followed by the word.
- **Level:** five rising bars, neutral; in tables and lists the digit follows the bars. **Times seen:** `×n` in mono = the total from `gym stats`, the same on Learnings and on dashboard chips, and lists run in its order.
- **Score cell:** a 48px track that starts at the same x in every row, then the number in its own right-aligned slot.
- **Heat cell:** radius 3, 2-3px gap, fixed size (calendar 14px, never scaled). The number is printed in the cell wherever it fits. Each heat map has a stepped legend with the numbers inside the steps. Hover and focus show a tooltip with the exact value. Today has a chalk outline.
- **Progress map (signature):** the five taxonomy groups in order as numbered stages. Each stage ring fills with the practised share, the path is solid up to the last practised stage and dashed after. One tile per topic, 62px: mastery number, `solved/problems`, stale clock, the name on up to two lines (never clipped). Group order never changes; group heads keep one height so tile rows align.
- **Topic detail:** pinned beside the map; under 1250px of view width it sits below as two columns (figures | the topic's problems). Problems are listed weakest first. "Solved" is always out of the problems of the topic. Solved-by-level cells carry L1-L5 labels. Never a floating card.
- **Calendar:** Monday weeks, 26 columns, 52 when the view is 1500px or wider. A Submissions | Accepted toggle recolours the one grid. Legend under the grid.
- **Streak:** "n days in a row" counts days with any submission (as `gym stats` does). Week dots: filled = practised, a check inside = an Accepted that day, chalk ring = today.
- **Topic x level matrix:** numbers in cells; a never-tried topic is one thin hatched track, not five hatched cells.
- **Console:** a tinted verdict band (icon, verdict, "2 of 12 passed", Show failing test with its -5 cost), named test chips with check or cross, three panes with a line diff (expected lines tinted green, printed lines tinted red, a mark at each line end). Never taller than 38% of the work column. Shrinks to its bar: verdict + one mark per test.
- **Statement constraints:** symbols only = a one-line code chip; a constraint with words = a prose line.
- **Approach tab:** open nudges as rows, locked ones as numbered discs with one lock; the lock icon belongs to the Solution block, not the tab.
- **Notes graph:** left-to-right tree, `notes/` as the root, topic = file node, heading = pill, saved problem = square node with glyph and level. The Questions pill shows solved / saved. Curved neutral links. The path from the root to the open node is chalk, 2px. Fold knob on the pill: ring with a minus when open, a disc with the hidden count when folded. Marks on a pill say it holds prose or code. Fit to view on open, fold and resize: 90% to 140%, centred; under 90% it pans. Zoom, Depth and key hints live in the footer strip, never over nodes.
- **Note panel:** breadcrumb, title, Edit (E), add branch, move, delete, rendered markdown, file path, Ask the coach. Editor: title field, toolbar with Link a problem, a Write | Preview toggle (Ctrl+P, never stacked), markdown source, Unsaved mark, Cancel Esc, Save Ctrl+Enter. Editing dims the graph off the lit path and never touches the dock.
- **Code:** never wraps and never clips: horizontal scroll with a faded right edge, in code blocks and in the markdown source. Prose lines in the source wrap.
- **Folds:** `details` with a chevron and a count. **Tables:** 12px grey sentence-case headers, 36px rows, 1px rules, numbers right-aligned, no bands.
- **Floating layers** (the only shadows): tooltip, toast (bottom centre, closes after 8 s, waits while hovered; an error toast is red-tinted and stays), popover, dialog.
- **Honest states:** zero prints as 0, missing as a grey dash. Loading = flat grey bars at the final size. Error = inside the block that failed, with the last good time and Retry. The empty gym draws every grid as ghost cells and puts one primary button above them. Empty notes: one dashed example labelled "Example, not saved" and one button.

## 5. Layout Principles
- Grid: `rail | top bar + view | dock`. The view is a container (`container: view`); components adapt to the view width, not the window.
- View width measured: 837px (1280 window, dock open), 950 (1440 open), 1164 (1280 collapsed), 1324 (1440 collapsed), 1804 (1920 collapsed). No horizontal scroll at any of them. The launch state is dock open: every view is checked there.
- Panels: radius 8, 1px line, 12px gaps, 16px padding. Radius tokens: 8 panel / 6 control / 5 chip / 3 cell / 2 bar / pill.
- Dashboard order: headline strip, progress map + topic detail, activity + work on next, topic x level + mistakes x weeks, score sheet (folded). All four heat maps are on the page without a click.
- Practice: problem panel (at most 470px) | editor over console. The problem panel has a Hide button and hides to a 38px rail (one button, its name); its divider hides it when dragged under 110px and shows it again; the console's divider shuts it to its bar when dragged down to it. Hidden panes stay mounted. Under 540px of work width the keycaps hide and test chips flow beside the Tests tab.
- Notes: graph | note panel (42%, drag to resize). Under 900px of view width the note is a bottom sheet at about 38% of the height, so the fitted graph still shows every topic.
- Learnings fits one screen: three focus cards, mistakes list (each with its 12-week strip), concepts by status, folds (closed at every width, with a count). From 1300px of view width it is three columns that reach the bottom of the window.
- Dashboard on an empty gym (no submission): ghost tiles are 42px and the two matrices come before the empty calendar, so the data that exists (mistakes) is on the first screen.
- Mistakes matrix keeps its tag column next to its cells at every width. Weeks start on Monday in the calendar and in the matrix.

## 6. Motion & Interaction
- 120ms for hover and press, 220ms for folds and the switch, `cubic-bezier(0.2, 0.7, 0.2, 1)`. Transform and opacity only.
- One loop: the loader glyph turns while the coach works. Nothing else moves by itself.
- Feedback: buttons press 1px, tiles lift 1px, rows tint. On the first Accepted of a day, today's dot gains its check in 300ms.
- `prefers-reduced-motion`: no animation, no transition (the busy loader stays a different shape from the idle dot).
- Keyboard: every control is a `button`, a link with `href` or an input, with a visible 2px chalk focus ring. Shortcuts: Ctrl+1..5 views, Ctrl+J coach, Ctrl+Enter run, Ctrl+Shift+Enter submit, Ctrl+N new problem, / search. Notes: Space fold, Enter open, E edit, Tab add branch, Del delete, N new topic, F fit, Ctrl+P preview.

## 7. Data Rules
- Every figure comes from `gym stats` (`shared/stats.ts`). `build.js` asserts: calendar days equal the submission log (86 = 86), each mistakes row has all = older + 12 weeks, topic x level cells sum to solved per topic, solved by level sums to solved, a topic's solved equals its solved problems.
- New aggregates the builder adds to `shared/stats.ts`: the mistakes x weeks matrix (with `older`), solved / total per level, accepted per day, problems per topic, and `avgScoreSolved` = mean score of the solved problems (86.54, shown 87, in the rich fixture).
- Mastery fades with time (half-life in `stats.ts`). A stale tile shows its clock and `solved/problems`, so "Strings 6, 3/3" reads as "solved, long ago", not as weak.
- Bins. Mastery: never / 0 / 1-19 / 20-39 / 40-59 / 60-79 / 80-100. Counts (calendar, levels): 0 / 1 / 2 / 3 / 4+ on the top four steps. Mistakes a week: 1 / 2 / 3 / 4+.
- Learnings: counts, last seen and status come from `gym stats`; the fix and "what happened" text come from `learnings.md`, joined by tag (asserted). A repeated mistake shows `×n` and the first sentence of its fix; a one-off is a quiet row that opens. A focus card shows the headline (the text before a colon), two lines at most; the detail is in the tooltip and goes to the coach with Practise.
- Word guard (rule 2 of the brief) is part of the design: Learnings at most 110 words painted, at most 30 in sentences on Dashboard, Learnings, Notes and Problems.
- The Practice mock is a scenario (p0001 at its first Wrong answer, a real judge run in `fixtures/`), not a state of a fixture gym.

## 8. Anti-Patterns (Banned)
- No emoji, no mascots, no flames, no confetti, no invented numbers, no filler copy.
- No browser `prompt`, `confirm`, `alert` or `title` tooltip. No floating card over data. No control that sits on top of a graph node.
- No icon-only status, no red against green told apart by colour alone, no status hue used as a ramp step or as decoration.
- No accent on chrome: the active rail item is a neutral fill.
- No group of topics split across rows or reordered to fill space. No heat cell that scales with the window. No clipped tile name.
- No wrapped or clipped code, no ligatures. No sentence where a chip, a glyph or a fold can say it. No unlabelled number.
- No gradient fills, no glow, no glass, no shadow on a panel at rest, no hero heading, no text under 11px.
