# CombGrid

**0.x — early release.** Options and the saved-settings format may still change before 1.0; changes are noted in the [changelog](https://github.com/soltaek/comb-grid/blob/main/CHANGELOG.md).

A data grid for React, Vue 3 and plain web pages with per-user column personalization. Home page: [combgrid.com](https://combgrid.com)

- An administrator (or your code) decides which columns a screen offers; each user picks, orders and resizes the columns they want, and the choice is saved. Double-click (or double-tap) a column edge to fit it to its content (`maxFitWidth`, default 600px); `saveColumns: 'width'` keeps only the widths.
- Sorting on the server, within the current page, or off.
- One TypeScript core with no framework; React and Vue 3 components and a `<comb-grid>` web component on top.
- Cell editing and pasting from Excel, trees, row groups and a small pivot table. A spreadsheet mode is planned.

Like cells in a honeycomb, it starts as a grid of cells and grows from there.

## Plain JavaScript

```js
import { CombGrid } from 'comb-grid'
import 'comb-grid/comb-grid.css'

const grid = new CombGrid(document.querySelector('#list'), {
  rowKey: 'id',
  columns: [
    { key: 'title', title: 'Title', hideable: false, sortable: true },
    { key: 'writer', title: 'Writer', width: 100 },
    { key: 'date', title: 'Date', width: 100, sortable: true, firstDirection: 'DESC' },
  ],
  rows: [],
  sortMode: 'server',
  settingsId: 'my-app.board.list', // saved in localStorage by default; use a different name for every grid
})
grid.on('sortChange', ({ sort }) => load(sort))
grid.setRows(rows)
grid.openColumnChooser()
```

## One script file / web component

No build tools and no modules? Use the single-file bundle:

```html
<link rel="stylesheet" href="comb-grid/dist/comb-grid.css">
<script src="comb-grid/dist/comb-grid.iife.min.js"></script>  <!-- window.CombGrid, <comb-grid> -->

<comb-grid id="list" row-key="id" sort-mode="page" card-view="600"></comb-grid>
<script>
  list.columns = [{ key: 'title', title: 'Title' }]
  list.rows = [{ id: 1, title: 'Hello' }]
  list.addEventListener('rowclick', (e) => console.log(e.detail.row))
</script>
```

With a bundler, import the element from `comb-grid/element` and call `defineCombGridElement()`. Events are the core event names in lower case (`rowclick`, `rowschange`, `selectionchange`, ...). `list.grid` is the core instance.

## React

```tsx
import { CombGrid } from 'comb-grid/react'

<CombGrid rowKey="id" columns={columns} rows={rows} sortMode="server" sort={sort}
  onSortChange={setSort} settingsId="my-app.board.list"
  gridRef={(g) => (gridRef.current = g)} />
```

A column's `cell(row)` may return JSX; it is rendered into the cell with a portal.

When you handle `onRowsChange`, pass the array you receive back as `rows` (a mapped copy also works, but resets undo). When you load new data, change `rowsVersion` (any value, such as a query id) so that `getChanges()` starts over: `<CombGrid rows={rows} rowsVersion={queryId} />`.

## Vue 3

**Experimental** (since 0.2.0): covered by tests, not yet used in a real app. Please report problems.

```vue
<script setup>
import { ref } from 'vue'
import { CombGrid } from 'comb-grid/vue'
import 'comb-grid/comb-grid.css'
const rows = ref([])
</script>

<template>
  <CombGrid :columns="columns" v-model:rows="rows" row-key="id" settings-id="my-app.board.list"
    :read-only="false" @row-click="open">
    <template #cell-status="{ row }"><StatusBadge :value="row.status" /></template>
  </CombGrid>
</template>
```

- Options other than `columns` and `rows` are plain attributes (`row-key` → `rowKey`). An attribute with no value (`read-only`) means `true`.
- Events use the option names: `@rows-change` = `onRowsChange`, `@row-click` = `onRowClick`, and so on.
- `v-model:rows` gives you the edited rows back. Reactive proxies are unwrapped before they reach the grid.
- Slot `#cell-<column key>` renders Vue content into that column's cells.
- The core instance: a template ref's `getGrid()`, or `:grid-ref="(g) => …"`.
- Only the values that changed are passed on when the parent re-renders, so a new event handler on every render does not redraw the grid.

You can also use the core directly (`new CombGrid(div, options)` in `onMounted`, `destroy()` in `onUnmounted`) or `<comb-grid>` (set `isCustomElement` for the tag).

Angular: use `<comb-grid>` with `CUSTOM_ELEMENTS_SCHEMA`.

## Debug mode

A separate plugin for tracking down problems. It is not in the main bundle, so production builds stay the same size.

```js
import { debug } from 'comb-grid/debug'
new CombGrid(el, { ..., plugins: [debug()] })   // debug({ enabled, name, values, maskKeys, limit })
```

Without a bundler, add `dist/comb-grid.debug.iife.js` after the main script and use `plugins: [CombGridDebug.debug()]`.

To step through the grid's own code, install the readable build: `npm i comb-grid@debug`. It has the same features and the same imports, but its files are not minified and come with source maps and the TypeScript source. The normal package is minified. Go back with `npm i comb-grid@latest`.

- Every action prints one console line (`[CombGrid list] rowsChange edit · 3행`; debug messages are in Korean for now), including decisions made inside the grid: change tracking reset because `rows` was a new array, edit commits (old/new value types), paste input shape, empty or duplicate row keys.
- An error inside the grid (or anywhere on the page) is printed with the last actions (100 by default).
- Image uploads (start, done with elapsed time, failure, rejection), images that fail to load, and renders slower than 50 ms are logged too. File names and URLs are hidden unless `values: true`.
- Console commands: `CombGridDebug.on()` / `off()` / `dump(name?)` / `copy(name?)` (state and log as text for a bug report) / `list()`.
- On a deployed page, `localStorage['cg-debug'] = '1'` and reload turns it on; `'0'` forces it off.
- Cell values are never printed unless `values: true` (only with test data). `maskKeys: true` hides row keys.

## Row selection (checkbox / radio)

```js
columns: [
  { key: 'sel', title: 'Select', type: 'check' }, // many rows; header = select all; Shift+click = range
  // or { key: 'pick', title: '', type: 'radio' } for one row
  ...
],
isSelectable: (row) => row.mine,
onSelectionChange: (keys, rows) => { ... },
```

Clicking a selection cell never fires `rowClick`. Selection columns stay first and are not part of the user's column settings. Use `selected` for controlled selection, `getSelectedRows()` to read it, `keepSelection: true` to keep choices across server pages.

## More options

- **Search box**: `search: true` adds a box to the toolbar that keeps the rows containing every word, in the visible columns (`searchable: false` leaves a column out). It works together with the filters. The last 10 searches are kept in this browser under `settingsId` (`search: { recent: 'name' }` for another name, `false` for none). With `filterMode: 'server'` the grid does not search: Enter fires `searchChange`. `getSearch()`, `setSearch(text)`.
- **Freeze from the header**: hovering a header shows a pin that freezes the columns up to that one (`headPin: false` hides it). `pinRight: true` on a column keeps it in view at the right edge, for example a total. With `freezeMenu: true` users pin and unpin on the right from the ⋮ menu. `setPinRight(key, on)`, `getPinnedRight()`, `pinRightChange`.
- **Columns button** (`toolbar: ['columns']`): opens a small map of the table under the header. Press a column to go to it, drag to reorder, ✕ to hide, *+ name* to bring one back. `columnMap: false` opens the settings window instead. `toggleColumnMap()`, `setColumnVisible(key, visible)`.
- **Header menu (⋮)**: sorting, hiding, copying, freezing and line count. `headMenu: (column) => [{ label, checked, run(column) }]` adds your own items at the end; it is called each time the menu opens.
- **Links**: `link: (row) => url` on a column shows its text as a link (`linkNewTab: true` for a new tab). Rows that return `undefined` show plain text.
- **Freeze columns**: users drag the small ↔ handle above the first header to a column edge; the columns to its left stay put while scrolling sideways. Saved per user. `defaultFreeze`, `freezable: false`. `freezeMenu: true` also puts "Freeze up to this column" and "Unfreeze columns" in the ⋮ menu of each header.
- **Striped rows and colors**: rows alternate background by default (`striped: false` to turn off), `colors: { background, header, odd, even, hover, selected }` (or CSS variables).
- **Row numbers**: `rowNumbers: true` adds a narrow numbered column at the left, like a code editor. Numbers follow the order on screen and continue across pages. They are not data: copying, Excel, sorting and column settings ignore them. Users can turn them on or off in Settings → Columns. Color: `--cg-num-bg`.
- **Fixed header**: give `height` or `maxHeight`; the grid scrolls inside and the header stays.
- **Keyboard**: arrow keys, Home/End, PageUp/PageDown, Enter (row click, or edit on editable cells), Space (select).
- **Sorting**: `sortMode: 'server' | 'page' | 'client' | 'none'`, `multiSort` (Shift+click), `isPinned` rows stay on top.
- **Cell actions**: column `action: 'name'` + grid `actions: { name: fn }`.
- **Card view (phones)**: `cardView: 600` draws cards instead of a table when the grid is narrower than 600px. Place columns with `card: 'title' | 'lead' | 'meta' | 'hidden'`. On an editable grid, tapping a card opens an edit sheet; on a grid with no row click (`onRowClick`, `rowHref`), it opens a read-only **detail sheet** listing every column with its name (`cardDetail: false` turns it off); `cardInline: true` (default for checkboxes) edits a short value right on the card. While narrow, a **Table view / Card view** button above the grid lets users see the same table as on a PC; the choice is saved as `view` in user settings (`getView()`, `setView()`, `viewChange` event). Grids that save no settings can pass `defaultView` and remember `onViewChange` themselves.
- **Card view on wide screens (user's choice)**: under *View* in the settings window, users can turn on *Show the Card view button on wide screens too* (off by default, only on grids with `cardView`). The wide-screen choice is saved separately (`wideView`, `getWideView()`, `setWideView()`), so cards on a PC don't change the phone, and vice versa. Wide cards are laid out several per row (`--cg-card-min`, default 320px). Tapping a card on a read-only grid opens a **quick view panel** on the right (the cards narrow to one column; tap again, × or Esc closes); on phones it is the bottom detail sheet.
- **Buttons per row state**: a button's `visible(row)` hides it for that row (table and cards), `disabled(row)` greys it out.
- **Virtual scrolling**: with `height`/`maxHeight` and 200+ rows (`virtual`), only the visible rows are drawn. Tables that scroll with the page do the same from 2,001 rows (counted before filtering, on one page with `paging`); up to 2,000 they draw every row, so the browser's find and print see them all. Keyboard, ranges, copy, frozen columns and rows, and editing still work across the whole list. `virtual: false` turns it off.
- **Theme**: colors are CSS variables, set on the grid's container or `:root`. `--cg-accent` alone derives stripes, hover, current and selected row colors. Others: `--cg-bg`, `--cg-head-bg`, `--cg-head-color`, `--cg-text`, `--cg-muted`, `--cg-border`, `--cg-line`, `--cg-line-v`, `--cg-radius`, `--cg-hover-bg`, `--cg-selected-bg`, `--cg-range-bg`, `--cg-error`, `--cg-error-bg`, `--cg-added`, `--cg-modified`, `--cg-freeze`, `--cg-primary`, `--cg-cell-padding`.
- **Buttons and your page's CSS** (since 0.2.0): the grid's own buttons ignore page-wide rules such as `button { … }`, `button:hover` or `.content button { … }`. Rules with an id (`#app button`) still win. To restyle them on purpose, use the `--cg-*` variables, or a selector stronger than four classes. Buttons you render yourself inside cells or dialogs are left alone.
- **Accessibility**: checked with axe-core; virtual rows carry `aria-rowindex`, paste and validation results are announced through a live region.

## Data grid: editing and Excel paste

Mark columns `editable` and users edit in place (for a grid with an on/off edit mode and a Save button, see [Edit mode](#edit-mode-comb-gridedit)): double-click, Enter, F2 or just start typing (a tap on phones). Enter commits and moves down, Tab moves right, Esc cancels.

```js
const grid = new CombGrid(el, {
  rowKey: 'id', rows,
  createRow: () => ({ id: crypto.randomUUID() }),  // rows added by paste / addRow (unique id, or null: the grid tells them apart internally)
  onRowsChange: (rows, reason) => save(rows),       // edits produce a new array
  columns: [
    { key: 'item', title: 'Item', editable: true, required: true, maxLength: 100 },   // required → red * before the title
    { key: 'qty', title: 'Qty', editable: true, editor: 'number', validate: (v) => (v <= 0 ? 'must be > 0' : null) },
    { key: 'price', title: 'Price', editable: true, editor: 'money' },             // always 1,234 · integer by default · accepts "1,200원"
    { key: 'rate', title: 'Rate', editable: true, editor: 'number', decimals: 2 },  // comma: false turns off the thousands separator
    { key: 'due', title: 'Due', editable: true, editor: 'date', pasteAliases: ['Due date'] },
    { key: 'seen', title: 'Seen at', editable: true, editor: 'datetime' },        // '2026-12-28 09:30' (seconds are kept, the time may be left out)
    { key: 'state', title: 'State', editable: true, editor: 'select', options: ['OPEN', 'DONE'] },
  ],
})
grid.validate()      // marks invalid cells, returns [{ rowKey, colKey, message }]
grid.getChanges()    // { added, modified, removed } rows since load / acceptChanges()
grid.getChangeList() // the same with keys, and old and new values per cell
grid.setRows(data, { reset: true })   // newly loaded: start change tracking over
```

Change tracking starts from the first rows and is reset only by `acceptChanges()`, `setRows(rows, { reset: true })` or a new `rowsVersion`. Passing a different array alone keeps it, so edits survive a host that maps the rows it gets from `onRowsChange`. On a grid created empty, the first rows passed in become the base.

Copy a range in Excel, click a cell and press Ctrl+V: cells fill from there and missing rows are created. If the copied range includes the header row, columns are matched by name (`title`, `label`, `pasteAliases`). Values are converted to the column's `editor` type; cells that do not fit stay as typed and are marked red. Ranges (Shift+arrows, drag), Ctrl+C/X, Delete and Ctrl+Z/Y work too. Use `setValue(row, text)` when one spreadsheet cell maps to several fields.

Date cells open a calendar with the button in the cell or Alt+↓ (`'datetime'` adds a time field). Typing still works, also `20261228` or `2026.12.28`, and the calendar follows what is typed. On touch screens the device's own date picker opens instead. Colors: `--cg-sunday`, `--cg-saturday`; names of months and days follow the locale.

Pasting 100+ lines (`pastePreview`) first shows which Excel column goes where and the first rows, with Paste / Cancel. Server-side row errors after saving: `grid.setErrors([{ rowKey, colKey, message }])`. Date cells have a calendar button (Alt+↓); select lists longer than 10 become type-to-search.

### Saving edits

Save each edit as it happens, or everything at once from your own button (since 0.4.1):

```js
// 1. as it happens: when a cell editor closes, on paste, on clear …
new CombGrid(el, {
  rowKey: 'id', rows, columns,
  onCellChange: async (changes) => {        // [{ rowKey, row, column, oldValue, value }]
    await api.update(changes.map((c) => ({ id: c.rowKey, field: c.column.key, value: c.value })))
    grid.acceptChanges(changes.map((c) => c.rowKey))   // only these rows are saved
  },
  onRowsRemove: (rows) => api.remove(rows.filter((r) => !r.isNew).map((r) => r.rowKey)),
})

// 2. all at once
const { added, modified, removed } = grid.getChangeList()
// added, removed: [{ rowKey, row }] · modified: [{ rowKey, oldRow, row, cells: [{ key, oldValue, value }] }]
await api.save({ added, modified, removed })
grid.acceptChanges()
```

- `onRowsRemove(rows)` gets `[{ rowKey, row, isNew }]` right after rows are removed. Return `false`, throw or reject when the server refused: the rows go back where they were, and a message is shown. Otherwise they count as deleted: undo does not bring them back and `getChangeList()` leaves them out. Without the option, removed rows wait in `getChangeList().removed`.
- `acceptChanges(keys)` marks only those rows as saved. A row whose key itself was edited is listed as the old key removed and the new key added.

### Edit mode (`comb-grid/edit`)

For grids that are mostly read, loaded separately (since 0.4.1). The toolbar gets an **Edit mode** button. While it is off, nothing can be changed. While it is on, one click opens a cell with its text selected, and edits are collected until **Save**. A separate row above the toolbar holds a long input that shows and edits the current cell, and the buttons *Add row*, *Add column*, *Save* and *Cancel*. When the page scrolls, this row stays on screen with the header.

```js
import { edit, editOf } from 'comb-grid/edit'

const grid = new CombGrid(el, {
  rowKey: 'id', rows, columns,             // columns decide what can be edited, with `editable`
  plugins: [edit({
    onSave: async (changes) => {           // the shape of getChangeList()
      const res = await api.save(changes)
      return res.errors                    // nothing = saved · [{ rowKey, colKey, message }] or false = not saved
    },
    rowEdit: true,                         // Add row, and add / duplicate / delete in the row number menu
    columnAdd: true,                       // users may add, rename and delete their own columns
    addedColumns: saved,                   // the list you stored: [{ key, title, type, after }]
  })],
})
editOf(grid).start()                       // isOn, start, stop, save, cancel, hasChanges, addColumn …
```

- **Save** checks the changed rows first; an invalid cell stops it and gets the focus. Cells are locked while `onSave` runs. If it throws, a message is shown, the error goes to the console and the edits stay. Edit mode stays on after saving.
- **Cancel** asks, then puts back the rows as they were when edit mode was turned on or last saved. Turning edit mode off with unsaved changes asks: save, discard or keep editing.
- Deleted rows also wait for Save; `onRowsRemove` is not called. `onRowsChange` still fires for each edit, with the reason `'cancel'` when Cancel puts the rows back.
- In the current row (and rows picked by number), cells that can be edited look like inputs: white with a thin border (`--cg-edit-cell-border`). On a cell that cannot be edited, the long input turns gray and shows a lock.
- A click that opens a cell does not fire `onRowClick` or `onCellClick`. Drag and Shift+click still select a range. Row numbers are always shown.
- In the long input, Enter saves the cell and moves on, Alt+Enter starts a new line, Esc cancels. Icons at its right end do the same with the mouse: new line (shown for text cells), and while typing, undo this cell and apply to this cell. It takes no formulas. Phones have no long input: use the card's edit sheet.
- **Add row** goes below the cell or the picked rows, whichever was clicked last, else at the end. The row number menu (right-click) adds above or below, duplicates and deletes. `createRow` makes the row.
- Pointing at **Add row** or **Add column** draws a line where the new one will go and names the place. After adding, the table scrolls there and highlights it for a moment.
- **Add column** and the header ⋮ menu (to the left or right of that column) ask for a name, a type (`text`, `number`, `date`, `checkbox`) and a position (right or left of the current column, first, last). Double-click the header of an added column to rename it. Columns you define cannot be renamed or deleted.
- Values of added columns are stored in the row under the column's `key` (`col1`, `col2` …). Deleting a column leaves those values in the rows, so your server decides whether to drop them. When the columns changed, `onSave` gets the whole list as `changes.columns`; `onAddedColumnsChange(list, reason)` tells you right away. Ctrl+Z undoes rows and values, not columns.
- Passing the same `addedColumns` again (a re-render) keeps what the user added; passing it with a new `rowsVersion` replaces it. In React and Vue, `plugins: [edit({ ... })]` may be created on every render.
- Script tag: `comb-grid.edit.iife.js` after the grid's own file, then `CombGridEdit.edit({ ... })`. Wording: `texts: { mode: 'Edit' }`.

### Cell events (since 0.2.0)

| Option | Event (`grid.on`) | When |
|---|---|---|
| `onCellDblClick(e)` / `onRowDblClick(row, rowKey, event)` | `cellDblClick` / `rowDblClick` | double-click on a cell that is not editable (on editable cells a double-click starts editing) |
| `onCellEditStart(e)` / `onCellEditEnd(e)` | `cellEditStart` / `cellEditEnd` | a cell editor opens / closes (`e.cancelled` when not committed) |
| `onCellChange(changes, reason)` | `cellChange` | cell values changed by one action (edit, paste, clear, fill, undo, redo): `[{ rowKey, row, column, oldValue, value }]`. New and removed rows come only through `rowsChange` |
| `onCellKeyDown(event, cell)` | `cellKeyDown` | a key on a cell (outside the editor). Call `event.preventDefault()` and the grid does not handle the key |
| `onCellCopy(e)` | `cellCopy` | Ctrl+C / Ctrl+X and quick copies. Change `e.text` to copy other text, `e.cancel()` to copy nothing (a cancelled cut clears nothing). `e.cut` is true for cut |
| `onColumnResize(key, width)` | `columnResize` | a column width was dragged or fitted (`width` null = default) |

```js
// a pick-list popup: double-click a row = OK
new CombGrid(el, { rowKey: 'id', rows, columns, select: 'row', onRowDblClick: (row) => choose(row) })
```

Examples: `examples/plain.html` (list), `examples/datagrid.html` (editing), `examples/edit-mode.html` (edit mode with Save / Cancel), `examples/element.html` (single script / web component), `examples/react.html` (React, build with `npm run example:react`).

## Column types and button columns

A column type is a bundle of column defaults (and how to draw the cell). Register it once, then write only `type` in each column — this also works for column definitions stored as JSON.

```js
CombGrid.defineColumnType('link', { width: 200, render: ({ row, column }) => makeLink(row[column.key]) })
// columns: { key: 'url', title: '구매 링크', type: 'link', editable: true }   — values written on the column win
```

Per-grid types go in the `columnTypes` option. A type may build on another (`{ type: 'button', buttons: [...] }`).

The built-in `button` type draws buttons in each row:

```js
{ key: '_act', title: '', type: 'button', buttons: [
  { name: 'copy', text: '복사' },
  { name: 'toggle', text: (row) => (row.off ? '되살리기' : '빼기') },
  { name: 'remove', text: '삭제', tone: 'danger', confirm: '이 줄을 지울까요?', disabled: (row) => row.done },
] }
// actions: { copy: ({ row, rowKey }) => ..., toggle: ... }   — `remove` is built in (removeRows)
```

Pressing a button runs `actions[name]` (or the built-in `remove`) after the optional confirm dialog, and fires `buttonClick` / `onButtonClick` (`buttonclick` on the web component). Button columns are not sortable, hideable, resizable, copied or pasted. Keyboard: on a button cell, Enter/Space presses the button, ←→ picks among several. On cards they sit in a row at the bottom (`card: 'actions'`). See `examples/buttons.html`.

### Image columns

```js
{ key: 'photo', title: 'Photo', type: 'image', editable: true, image: {
  width: 56, height: 40,          // fixed box in the table (default 40 x 40), so rows never jump
  fit: 'cover',                   // or 'contain'
  max: 1,                         // 2 or more: the cell value is an array
  maxSize: 5 * 1024 * 1024,
  upload: async (file, { rowKey, signal }) => {
    const body = new FormData()
    body.append('file', file)
    const response = await fetch('/api/files', { method: 'POST', body, signal })
    if (!response.ok) throw new Error('Upload failed')   // the message is shown to the user
    return response.json()        // { url, thumb?, name?, ... } or a URL string
  },
} }
```

- **Value**: a URL string, `{ url, thumb?, name? }` or an array of them. Extra fields such as an id are kept. Only `http(s)`, `blob:`, `data:image/` and relative URLs are loaded.
- **View**: images load lazily; a broken image shows an icon (`imageOff` in `setIcons`) and fires `imageError`. Pressing an image opens it large; `zoom: false` makes it act like any other cell (row click). `cellClick` fires first, and `event.preventDefault()` keeps the viewer closed.
- **Editing**: press an empty cell, drop files on it, or paste a screenshot. Files are uploaded **as soon as they are chosen**, and the returned value goes into the row, so `getChanges()` and undo work as usual. A failed upload stays in the cell with a retry. Without `upload`, images can only be removed.
- **Saving**: `validate()` also returns cells that are still uploading or failed; `isUploading()` tells whether anything is in progress. Progress is reported by `onUpload` / the `upload` event.
- The grid never deletes uploaded files. If the user leaves without saving, the file stays on the server, so clean up unused files there. The server must also check type, size and permission itself.
- Copy, Excel, filter and sort use file names. Pasting text never changes an image. On cards the first image column sits on the left (`card: 'image'`, width `--cg-card-image-width`). See `examples/images.html`.

### Bars and sparklines in cells

```js
{ key: 'amount', title: 'Amount', editor: 'money', bar: true },                       // a pale bar behind the number
{ key: 'trend', title: 'Trend', type: 'spark', spark: { labels: ['Jan', 'Feb', …] } }, // value: an array of numbers
```

- **`bar`**: the length shows the size, starting at 0; negative numbers go left in red. The longest bar is the largest value among all rows the grid holds, so filtering does not change the lengths. With server paging give `bar: { max }`, otherwise the scale changes from page to page. Table view only.
- **`type: 'spark'`**: a small line (`shape: 'bar'` for columns). `null` breaks the line. Each row has its own scale, so compare shapes, not heights; set `max` to compare heights. The scale includes 0 — use `zero: false` for values such as temperature. `width` and `height` set the size (100 x 24). Hovering shows the values with `labels`.
- Copy, Excel and filter use the numbers as text. Colors: `--cg-bar`, `--cg-bar-negative`, `--cg-spark`, `--cg-spark-last`, or `color` on the column.

See `examples/cell-charts.html`.

## Alignment, header groups and merged cells

```js
new CombGrid(el, {
  headerAlign: 'center', valign: 'top',            // grid defaults (a column value wins)
  columns: [
    { key: 'no', title: 'Order no.', mergeSame: true },                    // same values one under another → one cell (rowspan)
    { key: 'name', title: 'Customer', mergeSame: true, mergeBy: 'no' },    // …only inside the same order no.
    { key: 'price', title: 'Price', editor: 'money', headerAlign: 'right' },
    { key: 'city', title: 'City', group: 'Ship to' },                      // neighbours with the same group get one header cell above (colspan)
    { key: 'zip', title: 'Zip', group: 'Ship to', valign: 'bottom' },
  ],
})
```

- `align` / `headerAlign` (left·center·right) and `valign` / `headerValign` (top·middle·bottom), on a column or as grid defaults. When a user picks a minimum row height, a grid default of `valign: 'top'` becomes `middle` (a column's own `valign` stays). Order: column → grid → type default (numbers and money right). Headers are centered unless `headerAlign` is given; `headerAlign: 'cell'` makes them follow their cells.
- `group`: header groups, one level (`'A'`) or two (`['A', 'B']`, outer first). Ungrouped headers span all header rows. Columns move only inside their own group unless `groupMove: 'free'`.
- `mergeSame`: display only — editable columns are not merged; empty values are not merged; merges are recomputed after sorting. Merged columns nest from left to right: a cell also ends where a visible merged column before it ends, so the same item of two customers stays two cells. Moving or hiding columns recomputes this. Use `mergeBy` to split by a column that is hidden, not merged, or further right. Keyboard ↑↓ treats a merged cell as one cell. Users can turn merging off in the settings window; `defaultMerge: false` starts with it off and lets them turn it on.
- Users can also merge a text column you did not mark, or turn one off, in Settings → Columns. A column turned on by the user is split by its own `mergeBy` (allowed without `mergeSame`), or else by the `mergeBy` other columns use, so equal values of different orders do not become one cell. Not offered for number columns, columns with `render`, and tree tables unless you set `mergeSame`. Turn it off with `columnMerge: false` (table) or `mergeable: false` (column).
- Free cell merging (colspan/rowspan from a function) is left for the spreadsheet add-on.
- Drag a header to move the column (`columnMove`, default on; off with `saveColumns: 'width'`; `movable: false` per column). Dropping it left of the freeze line freezes it too, dragging a frozen column out unfreezes it (the freeze count goes up or down by one). Esc cancels. The order is saved in the user settings; `columnMove` / `onColumnMove` report it.
- Resizing a column moves only its right edge: columns on its left keep their width (a width-less column on the left is fixed at its current width when you let go). When all columns have a width, the columns also keep the width you see, and only the last column takes the space left in the table.

See `examples/layout.html`.

## Personal settings (the settings window)

CombGrid is built around **each user shaping the grid for themselves**. `toolbar: true` draws a **Settings** button above the grid (or pick items: `toolbar: ['filter', 'oneLine', 'expand', 'settings', 'excel', 'csv', 'columns']`). `'expand'` opens or closes every tree row.

**Toolbar.** The toolbar is attached to the top of the table and shows icons; the name appears on hover or keyboard focus. Users can switch to small icons above the table, or hide the toolbar, choose which buttons show, and drag them and the search box into another order (*Appearance* → *Toolbar buttons*; `defaultAppearance: { toolOrder: ['settings', 'search', 'filter'] }` sets the starting order). On narrow screens the search box stays first, on its own line. They can always add the filter, one-line, columns and go-to-row buttons (the last one where row numbers are shown). Excel and CSV are offered only if you list them, except that listing `'excel'` also offers CSV, off at first (not with `excel.onExport`, where your server makes the file). **Settings** cannot be removed. Removing a filter button that you listed also hides the filter row and clears the filters. Narrow tables and touch screens show buttons with text.

- `defaultAppearance: { toolbarStyle: 'bar' | 'icons' | 'none' | 'buttons' }` sets the starting look (`'bar'` by default). `'none'` hides the toolbar: its buttons are in the ☰ menu above the row numbers, so turn row numbers on with it, and *Settings* is also in the header ⋮ menu. The ↔ freeze handle is hidden too (the pin in the header still freezes). Phones and narrow screens still show the toolbar. Users can pick `'buttons'` only where you set it.
- `defaultAppearance: { toolbarLabel: 'always' }` shows the names next to the icons (`'hover'` by default, since 0.4.1). Users switch it under *Appearance* → *Toolbar text*. Where the names would wrap onto a second line, only the icons show.
- `toolbarStart` fills the left side: a title (string) or your own element with buttons. React takes JSX, Vue the `#toolbar-start` slot.

**Every table keeps its own settings.** For each item the grid uses the first value it finds:

1. what the user picked for this table
2. the user's own default (the ★ preset, see below)
3. the developer's value (`defaultAppearance: { density: 'compact', fitMax: 400 }`, `theme`, `striped`, …)
4. the grid default

So every item starts with **Default (…)**, which shows the value it currently resolves to. Picking *Default* follows the steps below it; picking a value keeps that value even if it equals today's default.

The window works like a phone's settings app: a list of sections on the left, the chosen section on the right (on phones, a list screen and a section screen with *‹ All settings*). Only what applies to that grid is shown:

- **My presets**: save the look of this table under a name, then click the name on any other table to give it that look. Applying copies the values, so changing the preset later does not touch tables that already use it, and *Undo* puts the table back. Star (★) one preset to make it the user's default for every table and item left on *Default*. Presets hold the look only: no columns, widths or rows per page. What is done here is saved at once, without **Save**.
- **Columns** (opens first), **Appearance** (theme, colors, lines, corners, sort icons, toolbar), **Text** (fonts, sizes, row height, long text, values), **View** (scrolling, freezing, totals, pages, cards, input). Less used items are folded under *More*.
- *My presets* also holds *Move my settings* and *Reset all* (clears this table's columns, widths and look; filters, sort and strike-outs stay)

Every change previews on the grid right away. **Save** and **Cancel** sit in a footer that never scrolls away: Save keeps everything, Cancel (or Esc, or a click outside) puts everything back as it was when the window opened. *Reset*, next to the section title, resets only the open section. Sections that differ from the defaults get a dot in the list, and *Find a setting* searches every section. `openSettings('look')` opens a given section (`'preset' | 'columns' | 'look' | 'text' | 'page' | 'action' | 'more'`; the older `'view'`, `'paging'`, `'table'` and `'card'` still work).

- **Columns**: order, show/hide, width, line count and freezing. The visible columns are a numbered list, with header groups drawn as merged cells just like the table header. Drag a column, or a group name to move the whole group (mouse: anywhere on the row; touch: the number or the group name; keyboard: ↑ ↓ on either). The eye button hides a column or a whole group; hidden columns wait in a box below, and clicking one puts it back at the end of its group. *Options* opens the width box (empty = the developer's width, shown as `Default 120`), a *Fit* button, the line count (text columns only) and ▲ ▼ buttons; *All default widths* clears every width. Widths are per user and per table. A column with `resizable: false` keeps its width. Tick *Freeze left columns* to get a line that can be dragged to where the frozen part ends. A search box appears above 15 columns. *Header* picks the topmost header row to show: *Groups* (all rows), *Subgroups* (with two levels) or *Columns* (column names only). The table behind the window previews every change; **Cancel** (or Esc) restores it and **Save** keeps it.
  By default a column moves only inside its own header group, both here and in the table header. `groupMove: 'free'` lets it go anywhere; it still belongs to its group, so the group name shows again above it in the new place.
  *Move to other groups* (off each time the window opens) lets the user drop a column, or a whole inner group, onto another group. The new group is saved per user (`ColumnSetting.group`), used by the table header and Excel, and undone by *Reset*. Groups are matched by name: if a saved name is no longer in `columns` (renamed, or shown in another language), the column goes back to its own group. `columnRegroup: false` turns this off.
  Users can also format each column: bold, italic, text color, alignment, thousands separator and what the total row shows. The starting look comes from the column options `bold`, `italic`, `color`, `align`, `comma` and `summary`. `columnFormat: false` turns this off and shows every column as you defined it.
  *Merge equal values* can be turned on or off for each text column (`ColumnSetting.merge`). `columnMerge: false` hides all merge settings; the column option `mergeable: false` fixes one column as `mergeSame` says. See *Alignment, header groups and merged cells*.
- **Appearance**: theme, per-item colors (header, second row, hover, current row, selected row — only colors that suit the theme are offered), stripes, "always show sort icons", "highlight current row", **merge same values** (cells merged with `mergeSame` show one value per row, on screen and in Excel; `setMerge()`) and tree or flat.
- **Text**: font, size (the site's size, or 9–20 px) and bold, separately for the header and the rows (only fonts installed on this PC are offered), row height (3 steps), minimum row height in px (`defaultAppearance: { rowHeight: 40 }`, 20–200; rows still grow with wrapped text), one-line view and long text (next paragraph).

**One-line view** (`toolbar` item `'oneLine'`, or `setOneLine(true)`) widens the columns whose text does not fit on one line, up to a maximum width (`maxFitWidth`, 600 by default; users can pick 300–800, and a column's own `maxFitWidth` wins). Turning it off brings the original widths back. Text columns without a line count show at most 3 lines. Text that still does not fit wraps, or is cut with … if the user (or `defaultAppearance: { cellText: 'clip' }`) chose so. Cut text shows in full when the mouse rests on the cell or a finger taps it. Hovering the header of a cut column shows a small button that steps through 1, 2 and 3 lines (`setColumnLines(key, 0–3)`, 0 = show all); the ⋮ menu and the column list offer the same. `noClip: true` on a column keeps it from being cut by the long-text setting.

Users can also pick: page numbers in blocks, around the current page, or first · last with … between (`paging: { style: 'block' | 'slide' | 'ellipsis' }`); freeze handle size (18 · 24 · 30 px, `handleSize: 'small' | 'normal' | 'large'`, never below 20 px on touch screens); vertical lines (`gridLines: 'all' | 'inner' | 'ticks' | 'rows'`) and line strength; corners (`radius: 0 | 4 | 8`); sort icon shape (`sortIcon: 'arrow' | 'tri' | 'both'`); row number style (`rowMark: 'plain' | 'check' | 'box'`); column names on cards (`cardLabel`); empty values as blank, `-` or *(none)*; date format (2026-12-20 · 2026.12.20 · 2026/12/20 · 26.12.20 — display only, copy and Excel keep the value); negative numbers in red; header bold and wrapping; where Enter goes after editing (down · right · stay); pager above or below; whether to ask before actions like delete (a button with `confirmAlways: true` always asks); card width on wide screens; and whether to show the total row. **Move my settings** shows this table's look as text to copy into another PC's or a colleague's settings window (works on plain-http sites too).

*Appearance* also offers a **sort icon color** (text color by default, six more, or any color from the browser's color picker; `defaultAppearance` takes every name in `SORT_COLORS`; saved as `sortColor`, CSS variable `--cg-sort-color`). With *always show sort icons* on, the mark works like a traffic light: both dim when unsorted, only the top or bottom lit when sorted.

Themes: `basic` (default), `gray`, `nature`, `warm`, `navy` (dark header), `vivid`. Give only `--cg-accent` and the stripe, hover, current-row and selected colors are mixed from it automatically. `examples/theme.html` lets you pick colors, preview them and copy the CSS variables or a `themes` entry. Developers pick a starting theme with `theme: 'nature'`, add company themes with `themes: [...]`, keep separate presets by screen type with `appearanceGroup: 'input'`, or hide everything about the look with `appearanceSettings: false`. Until a user picks a theme, your own CSS variables stay in charge.

On phones, bottom sheets (card edit/detail, confirm) have a **grab handle**: drag it down to close (a short drag snaps back).

A table's look is saved with its other settings (`settingsId`, `settings`). Presets are shared by the user's tables and stored in `localStorage`; pass `appearanceStore` (for example the same `httpSettingsStore`) to keep them on the server too — the local copy is used for an instant first paint, then the server copy wins if it differs. From code: `setAppearance({ density: 'compact' })` changes this table (`undefined` = back to *Default*), and `getPresets`, `savePreset`, `applyPreset`, `renamePreset`, `removePreset` and `setDefaultPreset` manage presets.

**Upgrading from 0.2.0**: settings saved by 0.2.0 keep looking the same. The look shared by all tables becomes a starred preset, and a table that had *This table only* on keeps its own values. `setAppearance()` now changes one table instead of all of them; to change the default for all tables, save a preset and call `setDefaultPreset(id)`.

## Paging, export and header filters

- **Paging** `paging: true | { mode: 'local' | 'server', style: 'block' | 'slide' | 'ellipsis', blockSize, pageSizes, pageSize, total, page, limit: { count, pages }, onLimit }`. `block` shows 10 pages at a time (« ‹ 1 … 10 › »). In `server` mode the grid only draws the pager and fires `pageChange` / `onPageChange(page, pageSize)`. `limit` stops counting at e.g. "1,000+" and asks users to narrow the search — **enforce the same limits on the server**; the screen value is only a hint. Rows per page is saved per user. With `0` (all rows) in `pageSizes`, the settings window offers *Show rows: All at once / In pages*, and the pager is hidden while all rows are shown (it stays if the toolbar has no `'settings'` button).
- **Excel / CSV** `toolbar: ['excel', 'csv']`, `excel: { fileName, sheetName, rows, onExport }`. The `.xlsx` is written without any library and keeps what the user sees: chosen columns, order, widths, header groups, merged cells, frozen panes, number/date formats and the summary row. CSV starts with a BOM and guards against formula injection (`= + - @`). For data the browser does not hold (server paging), `onExport(layout)` hands you the layout so the server can build the same file. Rule of thumb: let the grid write the file for simple screens; use `onExport` for server paging, permissions, personal data or a download log.
- **Loading** `loading: true` (or `setLoading(true)`, `<comb-grid loading>`): gray placeholder rows while there are no rows yet, or the current rows dimmed with a spinner. It appears after 0.25 s, so quick loads do not flicker, and the empty text waits until loading ends. Clicks are not blocked. `isLoading()` tells the state.
- **Header filters** `toolbar: ['filter']` adds a filter row (column option `filter: true | 'text' | 'number' | 'date' | 'select'`). Text matches every word; numbers and dates take `10~20`, `>=100`, `2025-01~03`; date columns also have a calendar button to pick the first and last day, or this month, last month or this year; select columns open a checklist of the column's `options` (labels), or of the values in the loaded rows when there are none, so give `options` with server paging (`{ values }` = keep these; when a column has more than 500 distinct values the list is cut and unchecking gives `{ except }` = drop these, so values outside the list stay). `filterMode: 'server'` only reports `filterChange` — apply the **same rules and an allow-list of columns** on the server.
- **Your own filter** `const off = grid.addRowFilter((row) => row.region === picked)` narrows the rows by a condition outside the table (a map, your own panel) on top of the header filters and the search; sorting, paging, sums and Excel follow. Call `grid.refresh()` when the condition changes and `off()` to remove it. Adding or removing the filter shows the result from the first row of the first page, like a header filter; `refresh()` keeps the page and the scroll position. It also works on the received rows with `filterMode: 'server'` (with server paging the page stays and no reload is asked for); pinned rows always stay. `getFilteredRows()` returns every matching row, before paging.

## Scrolling, freezing and merged cells

- **Floating header** (default on): when the page scrolls past the header, the real header (sorting, resizing, filters still work) sticks to the top. `stickyTop: 56` or a function for sites with a fixed top bar.
- **Floating horizontal scrollbar** (default on): a wide table's scrollbar stays at the bottom of the window. `height: 'fill'` fits the table to the rest of the window instead.
- **Total row position**: users pick *Total row: Pinned to the bottom* (default) or *At the end of the table* under Settings → View (`summaryPosition`). Pinned keeps the total rows at the bottom of an inner-scrolling table, and on page-scrolling tables floats them at the bottom of the screen (above the floating scrollbar) until the table's end comes into view. Excel output is the same either way.
- **Freeze rows**: off by default — users turn on *Freeze rows* under Settings → View, then drag the ↕ handle on the left edge down (`freezeRows` in settings). A merged cell that crosses the frozen line is shown as two cells, split at the line. It works both when the table scrolls inside and when it scrolls with the page (up to half of the screen). Users pick *Scroll area: Whole page / Inside the table* themselves (`scrollMode`); the default follows your `height`/`maxHeight`. `defaultFreezeRows` turns row freezing on by default. Column freezing stays on by default (*Freeze columns*).
- **Merged cell text** follows the scroll inside long merged blocks, both in inner-scroll tables and when the page scrolls (it stays under the floating header and stops at the end of the block).

## Selection, copying and marks

- `select: 'none' | 'row' | 'rows' | 'cell' | 'cells'`. `rows` works like a file explorer (click = only this row, Ctrl+click = add/remove, Shift+click = range); `row` follows the arrow keys; `cell` disables range dragging; `cells` is the Excel-like range (the default without the option).
- `rowHref: (row) => url` makes rows behave like links: Ctrl/⌘+click (except in `rows` / `cells`, where Ctrl+click adds to the selection) or middle-click opens a new tab.
- **Quick copy**: Alt+click copies a cell, Alt+Shift+click a row, Alt+double-click selects a cell's text. Double-click and **hold** (mouse only; on phones use the system long-press copy): at 700 ms the whole cell text is selected, at 1300 ms it is copied. *Why 700 and 1300? Both are primes. The author's first program printed primes, and 13 felt just right.* Ctrl+Space selects the column, Shift+Space the row.
- Excel keys: Ctrl+arrows, Ctrl+Shift+arrows, Ctrl+D / Ctrl+R (fill), Ctrl+Enter (fill the range), Ctrl+; (today).
- **Picking rows by number** (`rowPick`, on by default in grids with `rowNumbers`): click, drag, Shift+click or Ctrl+click the row numbers. A small button bar and a right-click menu then copy, strike out, color or export those rows. This is separate from checkbox selection. `rowMenu: (rows, keys) => [{ label, run(rows, keys) }]` adds items; [edit mode](#edit-mode-comb-gridedit) adds *add*, *duplicate* and *delete* with `rowEdit: true`. `getPickedRows()`, `setPickedRows(keys)`, `rowPickChange`. Colors: `setRowColor(keys, 'yellow' | 'green' | 'red' | null)`, `getRowColors()`, saved per user like the strikethrough.
- **Go to a row number** (`rowGo`, on by default with `rowNumbers`): Ctrl+G, the right-click menu of the row numbers, or a toolbar button (`toolbar: ['goRow']`). Numbers on other pages work too. `goToRow(no)` does the same from code.
- **Keeping rows on top** (`rowKeep`, on by default with `rowPick`): double-click a row number, or drag it up to the header, and the row stays under the header while the rest scrolls, up to half of the table height. Kept rows are not saved, and their cells cannot be edited there. Not available in trees, row groups and cards. `getKeptRows()`, `setKeptRows(keys)`, `rowKeepChange`.
- **Strikethrough** (Ctrl+5, as in Excel): users strike out rows they have finished. Saved per user by row key, so it survives paging and sorting (`marks: false` to turn off, `markChange` / `onMarkChange` to store it in your own database).
- **Summary row**: column `summary: 'sum' | 'avg' | 'count' | 'min' | 'max' | fn`, extra `summaryRows`, and `rangeSummary` shows count / sum / average of the selected cells.

## Tree (parent–child rows)

Keep your rows flat and give each row its parent's key. Rows whose parent is missing (another page, deleted) or that form a loop show as top-level rows, so bad data never hides a row.

```js
new CombGrid(el, {
  rowKey: 'id',
  rows: [
    { id: 'k', name: 'Keyboard', qty: 10, amount: 350000 },
    { id: 'ks', name: 'Keyboard skin', qty: 7, amount: 35000, parentId: 'k' },
  ],
  tree: { parentKey: 'parentId', column: 'name' },   // parentKey: field name or (row) => key
  columns: [
    { key: 'name', title: 'Item' },
    { key: 'amount', title: 'Amount', editor: 'money', treeSum: 'all' }, // parent shows own + children
  ],
})
```

- **▸ / ▾** in the tree column (or ← → on the keyboard, like a file explorer) collapses and expands. `expandRow(key)`, `expandAll()`, `collapseAll()`, `isExpanded(key)`, `treeToggle` event. Collapsed rows still count in the summary row and the Excel file.
- **Sorting** happens among siblings only, so children stay under their parent. A **filter** that matches a child keeps its ancestors visible. **Local paging** pages by top-level rows; children stay on their parent's page.
- **Tree or flat**: users switch with *Show as tree* in the settings window (saved per table). The flat view keeps each row in its own place (sort by number and options sit at their own numbers) and shows `↳ parent` before child rows (`parentLabel`). To drive it from your own buttons pass `tree.view` and listen to `onTreeViewChange`; `tree.defaultView` only sets the start.
- **Totals**: `treeSum: 'all'` (own value + all descendants) or `'children'` (descendants only) on a column. That cell is read-only on rows that have children, because it shows a total. Sorting, copying and Excel use the total you see.
- **Editing**: `addChildRow(parentKey, row?)` inserts after the parent's last descendant and expands it. `removeRows(keys)` removes descendants too unless `{ keepChildren: true }`; `getDescendantKeys(key)` lets you ask first. The built-in **remove** button asks *This row only / Remove all / Cancel* when the row has children. Rows added by pasting past the end are top-level rows.
- **Cards** indent child cards and show a *▾ n* button on parents. **Excel** groups child rows with the sheet outline (the [–] / [+] at the left) and indents the tree column.

## Pivot (`comb-grid/pivot`)

*Early version: options may still change.* `pivot()` groups rows into a summary table and returns ordinary grid options, so sorting, freezing, Excel and personal settings work as usual.

```js
import { pivot, pivotCell, pivotDate, pivotFilters, swapPivot } from 'comb-grid/pivot'

const shape = {
  rows: ['region', { key: 'store', title: 'Store', top: 10 }],   // outer → inner; the 10 largest stores, the rest as "Others"
  columns: ['year'],
  values: [{ key: 'amount', title: 'Amount' }],                   // sum by default; also count, avg, min, max
}
const result = pivot(sales, shape)
new CombGrid(el, { ...result, sortMode: 'client' })
```

- **Totals** are calculated from the source rows, so averages and counts are right in subtotals too. Turn them off with `rowTotal: false` and `grandTotal: false`.
- **`percent`** on a value (`'total'`, `'column'` or `'row'`) shows shares instead of numbers. **`swapPivot(shape)`** swaps rows and columns.
- **From a number to its rows**: set `pressable: true`, and in `onCellClick` call `pivotCell(result.rows, row, column.key)`. It returns the conditions to send to a server and `match(row)` to filter rows you already have.
- **As filters in a list grid**: `pivotFilters(cell, rows, columns)` turns those conditions into column filters, so the user sees what was picked and can narrow it down. When `exact` is false the filters alone let more rows through (text filters are "contains"), so filter the rows with `cell.match` too.

  ```js
  const { filters, exact } = pivotFilters(cell, sales, list.options.columns)
  list.setRows(exact ? sales : sales.filter(cell.match))
  list.setFilters(filters)
  ```

- **Levels** (`comb-grid/pivot/levels`): `new PivotLevels(barElement, { grid, rows: sales, pivot: shape })` adds one button per item in `rows`. A button opens the table to that level at once. Pressing a group name shows only what is inside it, with the way back above the table. Totals and percentages then count only what is shown. `onNumber(cell)` gives the conditions behind a number, including the groups the user went into. Call `update({ rows, pivot })` when the data or the shape changes, and `destroy()` when you remove the bar.
- **Dates**: `pivotDate('day', 'year')`, also `'quarter'` and `'month'`, groups a date column by that unit.
- The server may group the rows first. Sums, minimums and maximums stay correct; averages and counts need the source rows.
- At most 60 column groups are drawn (`maxColumns`); `pivotInfo(result.rows)` tells how many were left out.

See `examples/pivot.html`.

## Row groups and subtotals

```js
new CombGrid(el, {
  rowKey: 'id', rows,
  groupBy: ['kind', 'maker'],          // or 'kind'; up to 3 levels
  groupCollapsed: false,               // start folded
  columns: [
    { key: 'kind', title: 'Kind', groupable: true },   // users may group by it (header ⋮ menu)
    { key: 'maker', title: 'Maker', groupable: true },
    { key: 'qty', title: 'Qty', editor: 'number', summary: 'sum' }, // also gives the subtotal
  ],
})
```

- Each group gets a **title row** with its value, row count and the totals of every column that has `summary`. Click it to fold; folded rows still count in totals and in the Excel file. Hiding the summary row also hides the subtotals.
- **Order**: groups follow the current sort (the first row of a group decides its place). Pinned rows stay above the groups.
- **Users' choice**: `groupable` columns get *Group by this column*, *Expand all groups* and *Collapse all groups* in the ⋮ menu. The columns are saved per user; which groups are folded is not.
- **Paging**: local pages count the rows you see, a folded group counting as one, and a group that continues on the next page shows its title again. With `paging: { mode: 'server' }` only the rows of the loaded page are grouped, so counts and subtotals are for that page.
- **Excel** has title rows with subtotals and the sheet outline, without filter buttons. **CSV** has the rows only, in group order. For server-made files `onExport(layout)` receives `layout.groupBy`.
- `getGroupBy()`, `setGroupBy(keys)` (`[]` = no groups), `toggleGroup(path, expanded?)`, `expandAll()`, `collapseAll()`, `getRowGroups()`; events `groupChange` / `onGroupChange` and `groupToggle`.
- Not used together with a tree. Row freezing pauses while rows are grouped.

## Slicers

*Early version: options may still change.* Boxes of buttons that filter one or more grids, like slicers in Excel. The current selection is always visible, and each value shows how many rows it would give.

```js
import { Slicer, SlicerSet } from 'comb-grid/slicer'

const set = new SlicerSet(sales, {
  fields: [
    { key: 'region', title: 'Region' },
    { key: 'year', title: 'Year', value: (row) => row.date.slice(0, 4) },
  ],
})
set.connect((rows) => grid.setOptions({ rows }))          // connect as many grids, totals or charts as you like
new Slicer(document.querySelector('#region'), { set, field: 'region', columns: 2 })
new Slicer(document.querySelector('#year'), { set, field: 'year' })
```

- Values of one field are combined with *or*, fields with *and*. A count applies the other fields only, so the values you did not pick still show their own count.
- Click picks one value and a second click clears it. *Select multiple*, or Ctrl/Cmd+click, adds values, and Shift+click picks a range.
- `Slicer` options: `columns`, `maxHeight`, `search` (shown from 13 values), `showCount`, `hideEmpty`, `multiple`, `title`. On a narrow screen a box becomes one line that scrolls sideways.
- `set.setRows(rows)` replaces the data and keeps the selection. `getState()` / `setState()` save and restore it as JSON. `set.clear()` clears everything.
- React and Vue: `comb-grid/slicer/react` and `comb-grid/slicer/vue` have a `Slicer` component and `useSlicerSet(rows, { fields })`, which returns `{ set, rows }`. Give `rows` to your grids. When the source array changes, the selection stays. To use a `SlicerSet` you made yourself, call `useSlicerRows(set)`.

  ```tsx
  const { set, rows } = useSlicerSet(sales, { fields: [{ key: 'region', title: 'Region' }] })
  return <><Slicer set={set} field="region" columns={2} /><CombGrid rowKey="id" rows={rows} columns={columns} /></>
  ```
- Header filters still work, inside the rows the slicers let through. Call `destroy()` when you remove a box.
- With the script file, load `comb-grid.slicer.iife.js` after `comb-grid.iife.min.js` and use `CombGridSlicer`. For debug records, call `debugSlicer(set)` from `comb-grid/debug`.

See `examples/slicer.html`.

## Languages

Each language is **one file** holding everything for that language: screen texts and input messages, theme/color/font names, the `Intl` code used for number format and sorting, the default Excel font, and the yes/no words accepted when pasting. Korean (`ko`, default), English (`en`) and Simplified Chinese (`zh`) are built in.

```js
CombGrid.setLocale('en')          // every grid on the page redraws in English ('en-US' finds 'en'; 'auto' = browser language)
CombGrid.addLocale({ code: 'ja', name: '日本語', intl: 'ja-JP', texts: { empty: 'データがありません。' } })  // missing entries fall back to English
new CombGrid(el, { locale: 'en', texts: { empty: 'Nothing yet' } })  // one grid only (texts on top of the language file)
```

Users can pick the language under **General** in the settings window; the choice applies to all tables and is saved with their presets (server too, with `appearanceStore`). Hide it with `localePicker: false`. If your site has its own language switcher, let it own the language:

```js
CombGrid.linkLocale(i18n.language, (code) => i18n.changeLanguage(code))  // picker in the settings window asks your site
i18n.on('languageChanged', (code) => CombGrid.setLocale(code))           // your switcher drives every grid
```

Adding a language is a single file in `src/i18n/` (copy `en.ts`); the type check reports anything missing.

## Icons

Built-in icons (toolbar, tree arrow, pager, freeze handle, column grip, view switch, close) are line icons in the shape of [Lucide](https://lucide.dev) (ISC, notice in LICENSE), bundled as a few inline SVGs — no icon package is needed. Swap any of them page-wide, either inner SVG content (24×24, stroked with `currentColor`) or a whole `<svg>`:

```js
CombGrid.setIcons({ filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>', close: '<svg viewBox="0 0 16 16">…</svg>' })
```

Names: `columns`, `settings`, `filter`, `download`, `chevronRight`, `chevronLeft`, `chevronsLeft`, `chevronsRight`, `expandAll`, `collapseAll`, `close`, `grip`, `moreVertical`, `snowflake`, `cards`, `table`, `hide`. Buttons keep their text or accessible names; icons are `aria-hidden`.

## Plugins

Features that don't belong in a general-purpose grid plug in from outside: `new CombGrid(el, { ..., plugins: [myPlugin] })`, where a plugin is `{ name, install(grid, host) }` and `install` may return a cleanup function (called on `destroy()`, in reverse order). The same name attaches once; when a new object with that name comes through `setOptions()`, the attached plugin's optional `update(next, grid)` is called so it can take new callbacks. Check with `grid.hasPlugin(name)`. Spreadsheet features (formulas and the like) will live in their own entry point this way, so grids that don't use them never load that code.

## User manual

[`docs/manual/ko.md`](https://github.com/soltaek/comb-grid/blob/main/docs/manual/ko.md) is a manual for the people who use the screens (Korean first; English later), also as a [Word file](https://github.com/soltaek/comb-grid/blob/main/docs/manual/ko.docx). It is MIT like the code: copy it into your product's help or project deliverables and delete the sections (marked ☐ with the option that turns them on) your screens do not use.

## Settings storage

`settings: 'local'` (default), `false`, `httpSettingsStore({ url: (id) => `/api/user-config/grid:${id}` })` (GET/PUT JSON, cached in the browser), or your own `{ load(id), save(id, settings) }` (may return promises). The merge rules live in the core, so every store behaves the same: new columns appear next to their neighbour in the definition (hidden unless `newVisible`) and are flagged "new" until the user opens the settings window, removed columns are dropped, `hideable: false` columns always show.

## Contributing

Contributions go to the **`potluck`** branch — everyone brings something to share.

- Please open pull requests against `potluck`, not `main`. (If you pick `main` by mistake, we'll just move it.)
- Pull requests to `potluck` are welcome and merged generously. Being merged into `potluck` does not mean the change goes into a release as-is: we pick what fits, sometimes only part of it, and bring it into the next version.
- Every contribution is credited, even a one-line fix — through your commit, a `Co-authored-by` line when we adapt it, and the changelog.
- Bug reports and ideas are welcome in Issues.

Branches: `main` is the released version, `develop` is where the next version is built, `potluck` is where contributions arrive.

## License

MIT
