# Changelog

CombGrid is in 0.x: a minor version (0.2 → 0.3) may change options or behavior, and this file says what to check. Dates are Korea time.

## 0.4.3 (2027-01-01)

### Check when upgrading

- When all columns have a width and the user has resized one, only the last column takes the space left in the table (before, all columns grew in proportion). If the user has also sized the last column, the space stays empty.
- After the filters change, the table starts at the first row again.

### Added

- `addRowFilter(keeps)`: filter rows by a condition outside the table, together with the header filters and the search. It returns a function that removes the filter. Adding or removing it shows the result from the first row of the first page, like a header filter; `refresh()` keeps the page and the scroll position.
- `getFilteredRows()`, `getRowKey(row)`, `canPickRows()`, `isCellEditing()`, `closeEditor(commit?)`.
- `placePopup(popup, anchor, align)` is exported: place your own popup next to a button, inside the screen.
- `CHANGELOG.md` is in the npm package.

### Fixed

- Resizing a column when all columns have a width: the column stays where you drop it. Before, it jumped to another width.
- Resizing keeps the exact width when your CSS gives header cells `box-sizing: border-box`. Before, the column lost its padding on every drag.
- Date filters treat `2026-12-15T10:00` like `2026-12-15 10:00`. Before, a filter with a time also matched earlier times of the same day.
- After filtering a long table you could land at the end of the result.
- Edit mode: when the invalid cells are in rows hidden by a filter or the search, saving now says so. If some invalid rows are visible, it goes to the first of those.
- Edit mode: when asked whether to discard changes, *Keep editing* has the focus, so Enter does not discard them.

## 0.4.2 (2026-12-29)

### Check when upgrading

- Tables that scroll with the page (no `height`, or the user chose *Whole page*) draw only the visible rows when they have more than 2,000. The browser's find (Ctrl+F) and print then see only those rows; use the grid's search and Excel export. `virtual: false` draws every row as before.
- With `0` in `paging.pageSizes`, the pager is hidden while all rows are shown, including the total count. Users go back to pages in the settings window. Tables without a `'settings'` toolbar button keep the pager.
- Freezing rows no longer stops at the end of a merged group. A merged cell that crosses the frozen line is shown as two cells.
- The column settings now have a *Merge* checkbox for text columns, also with `columnFormat: false`. Hide it with `columnMerge: false`.
- Merged columns (`mergeSame`) now nest from left to right: a merged cell also ends where a visible merged column before it ends. Tables that merged several columns without `mergeBy` show smaller groups. The Excel file is the same, and `ExportLayout.columns[].mergeBy` now includes those columns.
- The texts `rowFreezeNeedsInner` and `pageScrollTooMany` are gone.
- With a mouse, date cells open the grid's own calendar instead of the browser's. Touch screens still use the device's.
- Date editors and searchable select editors now fill the cell at every row height, and opening an editor no longer makes compact rows taller.

### Added

- **Calendar** for date cells in the colors of the table: click the title to choose a month, then a year; *Today* and *Clear* buttons; arrow keys, PageUp/PageDown, Enter and Esc. It follows what you type. Saturdays and Sundays have their own colors (`--cg-saturday`, `--cg-sunday`).
- **`editor: 'datetime'`**: a date with an optional time (`2026-12-28 09:30`). Changing only the date keeps the time.
- Date filters have a calendar button: pick the first and last day, or *This month*, *Last month*, *This year*. Typing a range still works.
- *Whole page* scrolling works with any number of rows, with one scrollbar. The 2,000-row limit and its note are gone.
- **Merge equal values per column**: users turn merging on or off for each text column in the settings window (*Columns* → *Options*), saved as `ColumnSetting.merge`. Columns the user turns on also split where `mergeBy` changes: their own `mergeBy` (it may now be given without `mergeSame`), or else the one other columns use. Number columns, columns with `render` and tree tables are offered only where you set `mergeSame`.
- `columnMerge: false` hides every merge setting and shows merging as you defined it. Column option `mergeable: false` does that for one column, which then stays merged (or not) even when the user turns merging off for the whole table.
- *Freeze rows* works with whole-page scrolling too, up to half of the screen. Turning it on no longer changes where the table scrolls.
- *Show rows: All at once / In pages* in the settings window, for tables with `0` in `paging.pageSizes` (texts `viewPageMode`, `pageModeScroll`, `pageModePages`).

### Fixed

- A merged group much longer than the screen looked empty where it starts, because its text was centered below the visible part. Groups longer than half of the visible rows area now start their text at the top, also in columns with `valign: 'middle'`. Short groups keep their alignment.
- With whole-page scrolling, moving up with the arrow keys could leave the cell hidden under the floating header.
- With whole-page scrolling, selecting rows by dragging past the edge of the screen did not scroll.
- The line count in the column settings said "Default (Show all)" for text columns that show at most 3 lines. It now shows the count in effect, without the word "Default". The text `linesAll` is shorter ("All").
- *Freeze rows* did nothing when the first rows shared one long merged cell.
- With several grids on a page, removing one grid closed the filter list, calendar or *Go to row* box that was open in another.
- Two grids on a page with the same `settingsId` overwrite each other's saved settings. The console now warns about it.

## 0.4.1 (2026-12-28)

### Check when upgrading

- Clicking a cell that is already selected no longer opens its editor. Double-click, press Enter or F2, or just start typing. (Edit mode opens cells with one click.)
- The red `*` of `required` columns is now before the title, and a little larger. It is an element (`.cg-required-mark`), no longer `.cg-required::after`.
- The option `rowEditMenu` moved to edit mode: `plugins: [edit({ rowEdit: true, onSave })]` from `comb-grid/edit`. The texts `rowAdd`, `rowDuplicate` and `rowRemove` moved with it.

### Added

- **Edit mode** (`comb-grid/edit`, loaded separately): a toolbar button turns editing on and off. While it is on, one click edits a cell, a row above the toolbar shows the whole value in a long input next to the buttons, and *Save* hands over all changes at once. Optional: adding rows and columns. See *Edit mode* in the README.
- Confirmation windows open in the middle of wide screens. On phones they still come up from the bottom.
- Toolbar buttons can show their names next to the icons: *Toolbar text* in the settings window, or `defaultAppearance: { toolbarLabel: 'always' }`. The default is still icons only.
- Users can drag the toolbar buttons and the search box into another order in the settings window (*Appearance* → *Toolbar buttons*). `defaultAppearance: { toolOrder }` sets the starting order.
- Tables with the `'excel'` button also offer *CSV* in *Toolbar buttons*, off at first. Tables with `excel.onExport` offer it only if you list `'csv'`.
- `getChangeList()`: the changed rows only, with the old and new value of each cell.
- `onRowsRemove(rows)`: called right after rows are removed, to delete them on the server at once. Return `false` to put them back.
- `acceptChanges(keys)`: marks only those rows as saved.
- Values with line breaks open in an editor with several lines, in cells and on cards. Alt+Enter adds a line there, and in any text cell in edit mode.
- Plugins may have `update(next, grid)`, called when a new object with the same name is passed.
- `defaultMerge: false` starts with `mergeSame` columns not merged; users turn on *Merge equal values* in the settings window. The default is still merged.
- `paging: { pageSizes: [0, 20, 50, 100] }`: `0` puts **All** in the rows-per-page list (local paging only). With more than 200 rows, card view still splits them into pages.
- Column option `summaryText: false` leaves numbers written as text (`'1,000'`) out of totals and averages. They are still counted in by default.

### Fixed

- Line breaks in a cell value were drawn as spaces. Cells and cards now show the lines, up to the column's line limit, so rows with such values become taller.
- A cell value with line breaks lost them when its editor was opened and closed.
- While editing a cell, clicking another cell in the same row could need a second click.
- The blue border of a cell being edited looked doubled at the bottom. The editor now fills the cell.
- Choosing *Scrolling: Whole page* in the settings window froze the page on tables with many rows, and the saved choice froze it again on every visit. Tables with `height`/`maxHeight` and more than 2,000 rows now always scroll inside the table, and the settings window says why.
- *Freeze rows* did nothing on tables with 200 or more rows (virtual scrolling), without saying why. Frozen rows now stay on top there too, and can be selected and edited as before.
- Going to a row by number, or moving up with the arrow keys, could leave that row hidden under the frozen rows.
- The **Columns** button showed the column key (such as `_check`) for checkbox, radio and button columns without a title, and the message after hiding one had no name. They now read *Selection* and *Actions* (texts `selectionColumn`, `buttonColumn`), or the column's `label`.
- The row-freeze handle covered the first column when the space to the left of the table was a little narrower than the handle. It now shrinks to fit outside the table (down to 10px of space).

## 0.4.0 (2026-12-28)

### Check when upgrading

- Text columns without a line count now show at most 3 lines. The full text appears when the mouse rests on the cell. Choose *Show all* for the column to see every line.
- The **Columns** button no longer opens the settings window (`columnMap: false` brings that back).
- Checkbox columns give a value back in the form it came: `'Y'` becomes `'N'`, `1` becomes `0`. Before, an edit always wrote `true` or `false`.
- Number and money columns also format numbers sent as text (`'9000'` → `9,000`). Codes that start with 0 and numbers over 15 digits stay as they are.
- The settings window has five sections: Columns, Appearance, Text, View, My presets. The freeze handles are larger (18, 24, 30 px).
- Corners are 4 px by default. `--cg-radius` still wins.
- Headers are now centered by default. Before, a header followed the alignment of its cells. `headerAlign: 'cell'` on the grid brings that back.
- When cards sit several per line, ↑↓ now move by line and ←→ move to the next card.
- The attached toolbar is 6 px taller when it shows the search box. In Korean, the *Appearance* section of the settings window is now called 스타일.

### Added

- **Pivot** (`comb-grid/pivot`): `pivot()` turns rows into a grouped table with subtotals, totals, percentages and "top N + others"; `pivotCell()` finds the source rows behind a number; `swapPivot()` swaps rows and columns; `pivotDate()` groups dates by year, quarter or month; `pivotFilters()` shows the rows behind a number as column filters in a list grid. `PivotLevels` (`comb-grid/pivot/levels`) adds level buttons and lets the user go into a group by its name. Options may still change.
- **Freeze from the header menu**: `freezeMenu: true`.
- **Trees**: `expandToLevel(level)` opens a tree to one depth, and `getExpandedLevel()` tells the depth.
- **Bars and sparklines in cells**: column option `bar`, column type `spark`.
- `toolbar: ['expand']`: a button that opens or closes every tree row.
- `isLast`: rows that stay at the bottom whatever the sort.
- **Slicers** (`comb-grid/slicer`): boxes of buttons that filter one or more grids. `SlicerSet` holds the rows and the selection, `Slicer` is one box. `debugSlicer()` in `comb-grid/debug` records changes. React and Vue components are in `comb-grid/slicer/react` and `comb-grid/slicer/vue`. Options may still change.
- **Picking rows by their number** (`rowPick`, on by default where row numbers are shown): click, drag, Shift and Ctrl on the numbers. A button bar and a right-click menu copy the picked rows, strike them out, color them or save only them to Excel. Add your own items with `rowMenu`, or add, duplicate and remove with `rowEditMenu: true`. New: `getPickedRows()`, `setPickedRows()`, `getRowColors()`, `setRowColor()`, `rowPickChange`. `markChange` also carries `color`.
- **Go to a row number** (`rowGo`, on by default where row numbers are shown): press Ctrl+G, right-click a row number or use the toolbar button (`'goRow'`), type a number and press Enter. It also opens the page the row is on. `goToRow(no)`.
- **Keeping rows on top** (`rowKeep`, on by default): double-click a row number, or drag it to the header, to keep that row under the header while scrolling. `getKeptRows()`, `setKeptRows()`, `rowKeepChange`.
- **Search box** in the toolbar: `search: true`. Finds every word in the visible columns and remembers recent searches. `getSearch()`, `setSearch()`, `searchChange`, column option `searchable`.
- **Hiding the toolbar** (`toolbarStyle: 'none'`, or *Appearance* → *Toolbar look* → *Hidden*): the buttons move into a ☰ menu above the row numbers, with the same icons, and the search box opens under it. An orange dot shows that a filter or a search is on. *Settings* is also at the end of the header ⋮ menu. The ↔ freeze handle is hidden too; users freeze with the pin in the header or in the settings. Phones and narrow screens still show the toolbar.
- **Freezing on the right**: column option `pinRight`, `setPinRight()`, `getPinnedRight()`, `pinRightChange`.
- **Pin in the header** (`headPin`, on by default): hover a header and press the pin to freeze up to that column.
- **Columns button**: opens a small map of the table under the header. Press a column to go to it, drag to reorder, ✕ to hide. `toggleColumnMap()`, `columnMap: false` for the settings window as before.
- **Header menu (⋮)**: sort and *Hide column* (with *Undo* in the message). The line counts are folded into one item. `headMenu: (column) => [...]` adds your own items. `setColumnVisible(key, visible)`.
- **Per-column format**: users set bold, italic, text color, alignment, thousands separator and the total for each column. Column options `bold`, `italic`, `color`; `columnFormat: false` turns it off.
- **Link columns**: `link: (row) => url`, `linkNewTab`.
- **Dragging the scroll bar of a large grid** (`virtual`): while you drag far, a label beside the bar shows the row (`4,983 / 10,000`) and light stripes stand in for the rows. When you stop, the rows are drawn and slide in from the direction you came, for 0.1 to 0.3 seconds depending on the distance. There is no slide when the system asks for less motion.
- New looks: vertical lines (`gridLines: 'inner' | 'ticks'`), corners (`radius`), sort icons (`sortIcon`), row number style (`rowMark`), separate font, size and weight for the header and the rows, font size in px (9–20).
- Cards show the column title before a value when the column has no `label`. Users can turn it off (`cardLabel`); `label: ''` never shows a name.
- `plugins` passed later through `setOptions()` are installed too. A plugin with the same name is installed only once.
- `render` receives `locale`.
- Middle-click on a card opens `rowHref` in a new tab, as it already did in the table.

### Fixed

- Clicking ⋮ again closes its menu. Before, the menu opened again.
- Pivot: `min` and `max` mixed text such as "TBD" with numbers. Text now counts only when a cell has no numbers (dates, for example).
- Pivot level buttons: with a screen that applies options later (React), new rows did not open to the chosen level.
- Large grids (`virtual`) with rows of different heights: dragging the scroll bar far could leave the grid blank until the wheel was turned, the last row could not be reached, and clearing a filter could show nothing. Each drawn row's height is now remembered and the row you are looking at stays in place.
- Large grids went back to the top when a column was resized or sorted, or the settings changed. They keep the place, as small grids do.
- Card view drew every row at once, about 3 seconds for 10,000 rows. It now draws 100 cards and adds more while scrolling. Grids with row groups still draw all cards.
- Ctrl+C with some text selected inside one cell copied the whole cell. It now copies the selected text.
- A header group name went out of sight when its columns were scrolled sideways. It now stays in the middle of the visible part.
- Long text without spaces stretched a column beyond its set width.
- The full text of a cut cell was itself cut when very long, and appeared far below the text of a tall merged cell.
- On phones the toolbar buttons took two lines. They now fit on one.
- `settings: false` still wrote the view settings (font size, theme, saved looks) to `localStorage`. Nothing is written now, and the settings window says that changes last until the page is closed. To keep only the view settings, give `appearanceStore`.
- `validate()` skipped the required check on an existing row once all its editable cells were emptied, so the row could be saved blank. Now only rows that have not been filled in yet are skipped.
- `setPage()` with a page that does not exist reported the requested number in `pageChange`. It now reports the page the grid moves to. With server paging this needs `total`.
- `addChildRow()` wrote the parent key as text when `rowKey` is a function that returns a number.
- Editing the `rowKey` cell lost what the grid remembers by key: the active cell, the selection, cell errors, open tree rows and images being uploaded. They now follow the new key, and `cellEditEnd` is sent for that edit too.
- `focusCell()`, `validate()` and `setErrors()` could not reach a cell on another page (local paging) or inside a closed tree row. The grid now moves to that page, which sends `pageChange`, and opens the parents.
- After undo and redo, red cells did not match the values: a fixed cell could stay red and a wrong one could stay unmarked.
- `destroy()` left open windows and header menus on the page, and an open window kept blocking it.
- `resetSettings()` changed the page size, sort, row groups or tree view without sending `pageChange`, `sortChange`, `groupChange` or `treeViewChange`.
- Pasting: a cell that begins with a quotation mark but is not a quoted cell swallowed the cells after it.
- Copying a row did not quote cells that contain line breaks, so they pasted as several rows.
- Excel: dates in January and February 1900 were a day late, and dates that do not exist (2026-02-31) became another day. They are now correct, or kept as text. The number of frozen columns no longer counts the checkbox column, merged cells in a `readOnly` grid stay merged, and totals show the same decimals as on screen.
- *Select all* and Shift selection were slow with many thousands of rows.
- Saved filters that use *all except* were not restored.
- Changing only `rowClassName` or `isSelectable` did not redraw the rows.
- `Date` values were shown as `Fri Dec 25 2026 00:00:00 GMT+0900` and failed the check of the date editor. They are now shown as `2026-12-25`, with the time if there is one.
- Pasting thousands of new rows was slow.
- A grid inside a site's `<dialog>`: the filter list and the header menu opened behind the dialog and could not be used, and copying on `http` pages did nothing. Esc in those lists now closes only the list, not the dialog.
- Pressing the mouse inside a window and releasing it outside, as when selecting text, closed the window.
- Excel: a sheet name that begins or ends with `'` made a file that Excel could not open. Text like `_x0041_` was read by Excel as `A`. A `Date` that is not valid was saved as `Invalid Date`; the cell is now empty.
- `Date` values are also `2026-12-25` when copied, edited, filtered, summed up (`min`, `max`) and used as row group names. The total row follows the date style that the user picked, and totals of `20261225` are dates, not numbers.
- Sorting: `NaN` and invalid dates broke the order of the other rows, numbers sent as text were sorted as text in number columns, and a date column was sorted wrongly after a cell was edited. Number range filters no longer let `NaN` through.
- Checkbox columns: a value sent as `'Y'` or `1` needed two clicks to turn off.
- `refresh()` and `setRows()` did not redraw a row that was changed in place, or a cell whose function reads something outside the row. A tree did not show rows added to the same array.
- Changing the texts did not update the words inside rows and on the freeze handle, and replaced the loading mark.
- `getErrors()` left out errors on other pages, in closed tree rows and in rows hidden by a filter. Errors now come in screen order.
- Editing the `rowKey` cell also moves the strikethrough to the new key and sends `markChange`.
- With scrolling inside the grid, the total row lost its place after a redraw, and so did the toolbar after switching from cards to the table. The row count for screen readers left out the header and total rows.
- A column kept a new width when the drag was cancelled or ended where it began.
- The card detail window did not show tree totals the way the card does.
- React: removing a prop, and web component: removing an attribute, kept the old value. Vue: an empty string for a text option was read as `true`.

## 0.3.0 (2026-12-24)

### Check when upgrading

- **`setAppearance()` now changes only that table.** Each table keeps its own look. To set a look for all of a user's tables, save it with `savePreset()` and make it the default with `setDefaultPreset()`. `setOwnAppearance()` and `isOwnAppearance()` remain only as old names. Settings saved by 0.2.0 are carried over and look the same.
- The freeze handle (❄) is 18 px instead of 12 px, and the strip above the header grew with it. `defaultAppearance: { handleSize: 'small' }` brings the old size back.
- The toolbar is now attached to the table and shows icons only (names on hover). `defaultAppearance: { toolbarStyle: 'buttons' }` brings the old buttons with text back. Touch screens and narrow tables still show text.
- The *View settings* button and window are now called *Settings* (Korean: 설정, Chinese: 设置). To keep the old name, set `texts: { toolbarSettings, settingsTitle }`.
- **Settings → Columns has a new layout.** Checkboxes, the ⋮⋮ grip and 📌 are gone, so update any user guide that shows them. Saved column settings are read as before.
- The npm package is minified and about a third smaller. Import only from the documented entry points (`comb-grid`, `comb-grid/react`, …), because the other files in `dist/` are gone, including `dist/comb-grid.iife.js` (use `dist/comb-grid.iife.min.js`). Readable files, source maps and the source are in `comb-grid@debug`.

### Added

- **Settings per table**: every item starts with *Default (…)*, which shows the value in use. Named presets carry a look to other tables, and one preset (★) can be the user's default. Column width and line count, *Reset* next to each section title, *Reset all* for the whole table, and a search box in the settings window.
- **New column settings**: visible columns are a numbered list with header groups as merged cells. Drag a column or a whole group, hide with the eye button, bring hidden columns back from the box below, and drag a line to set where freezing ends. Arrow keys and ▲ ▼ buttons work too.
- **Move to other groups**: with this checked in Settings → Columns, users can drop a column or an inner group onto another header group. Saved per user and used in Excel as well. `columnRegroup: false` turns it off.
- **Row groups with subtotals**: `groupBy: 'kind'` (up to 3 columns) gathers rows under title rows that fold and show the row count and the column totals. `groupable: true` on a column lets users group by it from the header ⋮ menu; their choice is saved. Works with paging, large tables, cards and Excel (outline). Off unless you set it.
- **Row numbers**: `rowNumbers: true`, or users turn them on in Settings → Columns. Off by default.
- **Toolbar look and buttons**: users pick an attached toolbar or small icons (`toolbarStyle`) and which buttons show (`tools`). `toolbarStart` puts a title or your own buttons on the left (JSX in React, `#toolbar-start` slot in Vue).
- **One-line view**: `toolbar` item `'oneLine'`, `setOneLine()`, `maxFitWidth`. Text that is cut off shows in full on hover or tap.
- **Image columns**: `type: 'image'` with thumbnails, a viewer, and upload by picking, dropping or pasting files. `onUpload` / `upload` and `imageError` events, `isUploading()`.
- **Loading state**: `loading`, `setLoading()`, `isLoading()`, `<comb-grid loading>`.
- **Page numbers with an ellipsis**: `paging: { style: 'ellipsis' }` shows `1 … 5 6 7 … 55`.
- **Font sizes** 18 and 20 px, and *Site size*. **Minimum row height** (`rowHeight`); text is centered in the taller row, also when the grid default is `valign: 'top'`. **Freeze handle size** (`handleSize`).
- `filter: 'select'` columns use the column's `options` for the checklist, also when the column is not editable.
- Editors show the description of each option, since the type files now keep their comments.
- Releases are built and published by GitHub Actions with npm provenance.
- Debug mode records most events, slow drawing, uploads, loading times and changes to the look. Cell values and file names appear only with `values: true`.
- `comb-grid/list`: an entry point reserved for upcoming list features. It has no features yet.

### Fixed

- Tree totals (`treeSum`) were missing from Excel, CSV and copied text, and sorting used the hidden original value instead of the total on screen.
- Filter row: typing Korean slowly could break the text into pieces ("ㄴ나날"), because the header was drawn again while a letter was being composed.
- The summary row and pasting failed with a very large number of rows (over about 100,000).
- The freeze handle (❄) went off the screen once the page was scrolled, so columns could be frozen only from the top of the table. It now stays above the floating header.
- Sums of very small numbers such as 0.0000003 came out as 0, and such numbers passed the decimal places check.
- React: with `paging: { mode: 'local' }`, the grid went back to page 1 and cleared undo whenever the parent rendered again with the same `rows`.
- `<comb-grid>`: `rows` or `columns` given inside `options` were lost when the element was attached later, or came back when an attribute changed.
- New rows whose key is empty are told apart, so editing or removing one no longer affects the others. Duplicate keys are reported once in the console.
- `httpSettingsStore` used as `appearanceStore` dropped the look read from the server.
- `httpSettingsStore`: saving while settings were still loading could let the older value overwrite the browser copy.
- *Cancel* and *Close* buttons in dialogs had the browser's default look.
- The frozen-row marker line started too low and ran past the last frozen row.
- The settings window showed the font size as *Default (Normal)* even when the grid was following the site's own size.
- With the debug plugin attached, the card detail window did not open.
- The *Total* label could not be read in the dark header theme.
- Fit-to-content used the length of the raw value for columns that draw something else, such as links.
- The right border of the last column in a header group was missing.
- Checkbox columns could shrink to 16 px in wide tables.
- Turning `columnSelect` on or off after creation did not update the header menu.
- The rows-per-page label wrapped onto two lines on phones.

## 0.2.0 (2026-12-22)

### Check when upgrading

- The stylesheet moved from `src/comb-grid.css` to `dist/comb-grid.css`. `import 'comb-grid/comb-grid.css'` works as before; only direct file paths need the change.
- `setRows()` no longer resets what counts as "changed". Use `setRows(rows, { reset: true })`, `rowsVersion` or `acceptChanges()` when the rows were freshly loaded.
- Grid buttons are protected from the page's own `button { }` rules. If you styled them with a single class such as `.cg-btn`, use the `--cg-*` variables or a stronger selector.

### Added

- Vue 3 component `comb-grid/vue`.
- Debug mode `comb-grid/debug`.
- Cell events: `cellDblClick`, `rowDblClick`, `cellEditStart`, `cellEditEnd`, `cellChange`, `cellKeyDown`, `cellCopy`, `columnResize`.
- Checklist filters can keep everything except the unchecked values (`{ except }`).

### Fixed

- Changing one attribute of `<comb-grid>` reset options given through `.options`.
- The freeze handle overlapped the header's resize handle.
- Settings changed just before leaving the page could be lost.

## 0.1.0 (2026-12-20)

- First release.
