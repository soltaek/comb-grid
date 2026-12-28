import { applyFormat, formatOf } from './core/columnFormat.js'
import { cellValue, groupOf, isTableColumn, normalizeSettings, resolveColumns, toColumnSettings } from './core/columns.js'
import { boolLike, boolOf, checkValue, convertText, displayText, formatValue, isBlank, isDateColumn, isNumeric, optionLabel, parseTsv, planPaste, toTsv, valueText, type EditTexts } from './core/edit.js'
import { Emitter } from './core/emitter.js'
import { loadSettings, noSettingsStore, pickStore } from './core/settings.js'
import { allState, isSelectColumn, rangeSelect, selectionModeOf, toggleAll, toggleKey } from './core/selection.js'
import { isSortable, nextSort, sortRows, sortValueOf } from './core/sort.js'
import { formatSummary, numberOf, summarize, sumOf, summaryNumberOf } from './core/summary.js'
import type { PagerModel } from './view/Pager.js'
import { buildExportTable, exportLayoutOf, toCsv, type ExportLayout, type ExportRowGroup, type ExportTable } from './core/export.js'
import { toXlsx } from './core/xlsx.js'
import { groupPath, groupRuns, moveItem, moveRun } from './core/columnOrder.js'
import { buildTreeIndex, descendantKeys, flattenTree, withAncestors, type TreeIndex } from './core/tree.js'
import { arrangeGroups, groupedRows, groupMarks, groupRows, MAX_ROW_GROUPS, rowGroupKey, unitOfRow, type GroupedPage, type RowGroup } from './core/rowGroup.js'
import { appearanceVars, FONT_SIZES, fontSizePx, normalizeAppearance, PRESET_LIMIT, saveAppearance, subscribeAppearance, THEMES, type Appearance, type AppearancePreset, type PickableTool, type SharedAppearance, type TableAppearance } from './core/appearance.js'
import { layerAppearance, patchTableAppearance, presetName, presetsOf, sharedFrom, tableFromValues } from './core/layers.js'
import { searchRows } from './core/search.js'
import type { SearchView } from './view/SearchBox.js'
import { activeFilters, filterKindOf, filterOptionsOf, filterRows, isFilterActive, type ColumnFilter, type FilterKind, type GridFilters } from './core/filter.js'
import type {
  ActivateEvent, AddedColumn, AddedColumnsReason, AddedColumnType, CellAddress, CellChange, CellError, AnyRow, CopyEvent, ColumnSetting, CombGridColumn, CombGridEvents, CombGridOptions, CombGridTexts, GridSettings, PasteResult, ResolvedColumn,
  EditSaveResult, GridView, GridViewSet, PagingOptions, PagingStyle, RowChanges, RowGroupInfo, RowsChangeReason, SelectionMode, SettingsStore, RowColor, SortItem, ToolbarItem, TreeView } from './core/types.js'
import type { HeaderMenuItem } from './view/HeaderMenu.js'
import { colorName, MARK_LIMIT, ROW_COLORS, type KeptRow } from './view/RowPicker.js'
import { openPastePreview } from './view/PastePreview.js'
import { insertAdded, newColumnKey, normalizeAdded } from './core/addedColumns.js'
import { defineColumnType, expandColumns } from './core/columnTypes.js'
import { BUTTON_TYPE } from './view/buttons.js'
import { imageText, isImageColumn } from './core/images.js'
import { barOptionsOf, barScaleOf, sparkText, type BarScale } from './core/cellCharts.js'
import { SPARK_TYPE } from './view/cellCharts.js'
import { ImageCells } from './view/ImageCells.js'
import { IMAGE_TYPE } from './view/images.js'
import { openColumnForm } from './view/ColumnForm.js'
import { openChoice, openConfirm } from './view/ConfirmDialog.js'
import { openSettingsDialog, type SettingsTab, type SettingsTarget } from './view/SettingsDialog.js'
import { TableView, type EditButton, type EditButtonView, type RowGroupView, type TreeViewState, type View } from './view/TableView.js'
import { addLocale, applyUserLocale, currentLocale, formatNumber, getLocale, getLocales, ko, linkLocale, localePickable, onLocaleChange, pickLocale, setLocale } from './i18n/index.js'
import { setIcons } from './icons.js'

/** 화면 문구 기본값 = 한국어 언어 파일(i18n/ko.ts). 언어는 CombGrid.setLocale·옵션 locale로 */
export const DEFAULT_TEXTS: CombGridTexts = ko.texts

const UNDO_LIMIT = 100
/** 사용자가 고른 페이지 스크롤로 한 번에 그릴 수 있는 행 수. 페이지 스크롤은 모든 행을 그리므로 훨씬 많으면 화면이 멈춘다 */
const PAGE_SCROLL_LIMIT = 2000
/** 이보다 많은 행을 카드로 볼 때는 '전체'를 골라도 쪽으로 나눈다 */
const CARD_LIMIT = 200
/** 빈 키 행의 임시 키를 담는 자리. 심볼이라 {...row} 복사에는 따라가고 JSON·Object.keys에는 안 나온다 */
const TEMP_KEY = Symbol('comb-grid.tempKey')
const isEmptyKey = (raw: unknown) => raw === null || raw === undefined || raw === ''

const cellId = (rowKey: string, colKey: string) => `${rowKey}\u0000${colKey}`

/** 두 번 넘게 나온 키 */
const repeated = (keys: string[]) => {
  const _seen = new Set<string>()
  return new Set(keys.filter((k) => _seen.has(k) || !_seen.add(k)))
}

/** 표 설정에 보기 설정만 바꿔 넣기 (남은 것이 없으면 null) */
function withAppearance(settings: GridSettings | null, appearance: TableAppearance | undefined): GridSettings | null {
  const { appearance: _old, ...rest } = settings ?? { v: 1 as const }
  const _next: GridSettings = { ...rest, v: 1, ...(appearance ? { appearance } : {}) }
  return Object.keys(_next).length > 1 ? _next : null
}

/** 겹치지 않는 세팅 id: p1, p2 … */
function newPresetId(presets: AppearancePreset[]): string {
  for (let i = presets.length + 1; ; i++) if (!presets.some((p) => p.id === `p${i}`)) return `p${i}`
}

/** 화면에 쓸 컬럼 → 저장할 모양 (사용자가 정한 너비·줄 수·옮긴 묶음·표시만) */
function settingOf<R>(resolved: ResolvedColumn<R>): ColumnSetting {
  return {
    key: resolved.column.key,
    visible: resolved.visible,
    ...(resolved.ownWidth !== undefined ? { width: resolved.ownWidth } : {}),
    ...(resolved.lines !== undefined ? { lines: resolved.lines } : {}),
    ...(resolved.group ? { group: resolved.group } : {}),
    ...(resolved.pinRight !== undefined ? { pinRight: resolved.pinRight } : {}),
    ...resolved.format,
  }
}

let gridSeq = 0

// 기본 제공 컬럼 타입
defineColumnType('button', BUTTON_TYPE)
defineColumnType('image', IMAGE_TYPE)
defineColumnType('spark', SPARK_TYPE)

/**
 * CombGrid 본체: 옵션 → 모델(컬럼 합치기·정렬) → 그리기.
 *
 *   const grid = new CombGrid(document.querySelector('#list'), { columns, rows, rowKey: 'id' })
 *   grid.on('sortChange', ({ sort }) => ...)
 *   grid.setRows(rows)
 */
export class CombGrid<R = AnyRow> {
  /** 앱 전체에서 쓸 컬럼 타입 등록: CombGrid.defineColumnType('link', { render, width }) → 컬럼 { type: 'link' } */
  static defineColumnType = defineColumnType
  /** 페이지 언어 바꾸기: CombGrid.setLocale('en') → 떠 있는 모든 표가 바로 그 언어로 ('en-US'도 'en'으로 찾음) */
  static setLocale = setLocale
  /** 언어 파일 등록: CombGrid.addLocale({ code: 'ja', name: '日本語', texts: { … } }) — 빠진 칸은 영어 */
  static addLocale = addLocale
  /** 등록된 언어 목록 (ko·en·zh 기본) */
  static getLocales = getLocales
  /** 지금 페이지 언어 코드 */
  static getLocale = currentLocale
  /** 사이트 언어에 연동: CombGrid.linkLocale(siteLang, (code) => site.changeLanguage(code)). 이후 사이트에서 바꿀 때 CombGrid.setLocale */
  static linkLocale = linkLocale
  /** 아이콘 바꾸기 (페이지 전체): CombGrid.setIcons({ filter: '<svg …>' }) — 이름은 icons.ts IconName */
  static setIcons = setIcons

  private options: CombGridOptions<R>
  /** 펼치기 전 컬럼 정의 (같은 배열이면 펼친 결과도 같은 배열: 표 전체를 다시 그리지 않게) */
  private sourceColumns: CombGridColumn<R>[] = []
  private store: SettingsStore
  private settings: GridSettings | null = null
  private ownSort: SortItem[]
  /** 거르기 값 (호스트가 filters를 쥐지 않을 때) */
  private ownFilters: GridFilters = {}
  private searchText = ''
  /** local 거르기 뒤 행 (정렬·쪽 나누기 전) */
  private filteredRows: R[] = []
  private view: View<R>
  /** saveColumns: 'width'일 때 이 화면에서 고른 보기 (설정에 저장 안 함) */
  private currentView: GridView | undefined
  private currentWideView: GridView | undefined
  private events = new Emitter<CombGridEvents<R>>()
  /** 열어 둔 창(설정·붙여넣기 미리보기·묻기)을 취소로 닫는 함수: 그리드를 없앨 때 부른다 */
  private readonly openWindows = new Set<() => void>()
  /** 이미지 칸: 크게 보기·올리기 */
  private readonly images = new ImageCells<R>({
    windows: this.openWindows,
    texts: () => this.texts,
    findRow: (rowKey) => (this.options.rows ?? []).find((r) => this.rowKeyOf(r) === rowKey),
    canEdit: (row, column) => this.canEdit(row, column),
    rowLabel: (row) => this.rowLabelOf(row),
    write: (rowKey, column, value) => this.writeImage(rowKey, column, value),
    render: () => this.render(),
    toast: (message) => this.view.showToast(message),
    focus: () => this.view.focusActive(),
    notify: (event) => {
      this.events.emit('upload', event)
      this.options.onUpload?.(event)
    },
    imageError: (rowKey, column, url) => this.events.emit('imageError', { rowKey, column, url }),
  })
  private isDestroyed = false
  /** 설정을 읽는 동안 바뀐 것이 있으면 늦게 온 설정으로 덮지 않는다 */
  private isSettingsTouched = false
  /** 제어형이 아닐 때의 선택 (행 키) */
  private ownSelected: string[]
  /** Shift 범위 선택의 시작 행 */
  private anchorKey: string | null = null
  /** 지금 화면에 그린 행 (정렬 뒤 순서) */
  private displayedRows: R[] = []
  /** displayedRows에 모은 행까지 넣은 것 (원래 자리). 합계, 전체 선택, 복사는 이것을 센다 */
  private arrangedRows: R[] = []
  /** 머리글 밑에 모아 둔 행 (키 → 행, 모은 순서). 서버가 페이지를 나누는 표에서도 남게 행을 쥐고 있는다 */
  private kept = new Map<string, R>()
  /** 지금 모아 두기를 쓸 수 있는 보기인지 */
  private isKeeping = false
  /** 트리 보기일 때 이 쪽 행 모두 (접힌 자식 포함, 트리 순서): 합계·엑셀은 접어도 그대로 */
  private treePageRows: R[] | null = null
  /** 쪽 넘김: 지금 쪽 (1부터, server에서 호스트가 page를 쥐면 그 값을 씀) */
  private currentPage = 1
  /** local 쪽 넘김: 나누기 전 전체 행 수 */
  private localTotal = 0
  /** local 쪽 넘김: 나누기 전 행 (트리면 맨 위 행만, 행 묶음은 grouped를 본다) */
  private pagedRows: R[] = []
  private readonly radioName = `cg-radio-${++gridSeq}`
  private activeCell: CellAddress | null = null
  /** 범위 선택 시작 칸 */
  private cellAnchor: CellAddress | null = null
  /** 칸 오류: cellId → 문구 */
  private errors = new Map<string, string>()
  /** 마지막 편집에서 바뀐 행 키 (옛 키 → 새 키) */
  private movedKeys = new Map<string, string>()
  /** 바뀐 행 비교 기준 (처음 rows, acceptChanges 때) */
  private baseline = new Map<string, R>()
  private undoStack: R[][] = []
  private redoStack: R[][] = []
  /** 편집 모드에서 편집 중일 때: 시작할 때의 행과 칸 오류, 그 뒤 바뀐 행 키 (처음 키 → 지금 키). [취소]가 이것으로 돌아간다 */
  private editSession: { rows: R[]; errors: Map<string, string>; moved: Map<string, string>; added: AddedColumn[] } | null = null
  private isSavingEdit = false
  /** 그리드가 마지막으로 낸 rows (호스트가 그대로 돌려주면 되돌리기 기록을 지우지 않는다) */
  private lastEmitted: R[] | null = null
  /** setRows(rows, { reset: true })가 setOptions에 넘기는 표시 */
  private pendingReset = false
  /** 마지막 rows 받기의 판단: load = 새로 불러옴, first = 처음 들어온 행, keep = 다른 배열이지만 기준 유지, same = 그리드가 낸 배열 그대로 */
  protected rowsDecision: 'load' | 'first' | 'keep' | 'same' | null = null
  private newSeq = 0
  /** 빈 키 행 → 임시 키 (호스트가 준 행 객체는 고치지 않는다) */
  private tempKeys = new WeakMap<object, string>()
  private isDuplicateWarned = false
  /** 호스트가 마지막으로 넘긴 addedColumns (같은 값을 또 넘기면 사용자가 더한 것을 둔다) */
  private givenAdded = '[]'
  private formatted: { base: CombGridColumn<R>[]; sig: string; columns: CombGridColumn<R>[] } | null = null

  constructor(host: HTMLElement, options: CombGridOptions<R>) {
    if (!host) throw new Error('CombGrid: host element is required')
    this.options = { ...options, addedColumns: normalizeAdded(options.addedColumns) }
    this.givenAdded = JSON.stringify(options.addedColumns ?? [])
    this.options.columns = this.expand(options.columns)
    this.store = pickStore(options.settings)
    this.ownSort = options.defaultSort ? [...options.defaultSort] : []
    this.ownSelected = options.defaultSelected ? [...options.defaultSelected] : []
    this.claimTempKeys(this.options.rows ?? [])
    this.resetBaseline()
    this.view = new TableView<R>(host, {
      headerClick: (column, event) => this.handleHeaderClick(column, event),
      cellClick: (row, rowKey, column, event) => this.handleCellClick(row, rowKey, column, event),
      buttonPress: (row, rowKey, column, name, event) => void this.handleButtonPress(row, rowKey, column, name, event),
      resizeEnd: (column, width, others) => this.handleResizeEnd(column, width, others),
      columnMove: (key, beforeKey, freeze) => this.moveColumn(key, beforeKey, freeze),
      groupMove: (firstKey, beforeKey, level) => this.moveGroup(firstKey, beforeKey, level),
      columnTexts: (column, limit) => (this.options.rows ?? []).slice(0, limit).map((row) => this.copyTextOf(row, column)),
      select: (row, rowKey, event) => this.handleSelect(row, rowKey, event),
      rowAux: (rowKey) => this.handleRowAux(rowKey),
      selectAll: () => this.handleSelectAll(),
      freezeChange: (count) => this.setFreeze(count),
      freezeRowsChange: (count) => this.setFreezeRows(count),
      pinRight: (key, on) => this.setPinRight(key, on),
      viewChange: (view, wide) => (wide ? this.setWideView(view) : this.setView(view)),
      sortTo: (sort) => {
        this.changeSort(sort.length ? sort : [...(this.options.defaultSort ?? [])])
        // 정렬을 호스트가 쥐고 있고 바꾸지 않았으면 고르기도 지금 정렬로 되돌린다
        if (this.options.sort !== undefined) this.render()
      },
      pageTo: (page) => this.setPage(page),
      pageSizeTo: (size) => this.setPageSize(size),
      pageLimit: () => this.pagingOptions()?.onLimit?.(),
      toolbarPress: (item) => {
        if (item === 'columns') { if (this.options.columnMap === false || !this.toggleColumnMap()) this.openSettings('columns') } else if (item === 'settings') this.openSettings()
        else if (item === 'excel') void this.exportExcel()
        else if (item === 'csv') void this.exportCsv()
        else if (item === 'filter') this.toggleFilterRow()
        else if (item === 'goRow') this.view.openGoRow(true)
        else if (item === 'addRow') this.addRowHere()
        else if (item === 'addColumn') void this.askNewColumn()
        else if (item === 'oneLine') this.setOneLine(!this.isOneLine())
        else if (item === 'expand') this.treeOpenState() ? this.collapseAll() : this.expandAll()
      },
      editPress: (name) => void this.handleEditButton(name),
      columnLines: (key, lines) => this.setColumnLines(key, lines),
      filterChange: (key, filter) => this.setFilter(key, filter),
      filterClear: () => this.clearFilters(),
      searchChange: (text) => this.setSearch(text),
      filterOptions: (key) => {
        const _column = this.findColumn(key)
        // 값 목록: 다른 칸 거르기만 건 행에서 모은다 (이 칸에서 뺀 값도 다시 고를 수 있게)
        if (!_column) return []
        const _others = { ...this.getFilters() }
        delete _others[key]
        const _base = this.narrowRows(this.options.rows ?? [], _others)
        return filterOptionsOf(_column, _base)
      },
      rendered: () => {
        this.events.emit('render', { grid: this })
        this.options.onRender?.()
      },
      activate: (cell, anchor) => this.handleActivate(cell, anchor),
      imagePress: (row, rowKey, column, event) => this.handleImagePress(row, rowKey, column, event),
      imageFiles: (rowKey, column, files) => this.images.addFiles(rowKey, column, files),
      edit: (cell, text) => this.editCell(cell, text),
      editRow: (rowKey, changes) => this.editRow(rowKey, changes),
      refresh: () => this.render(),
      clear: () => this.clearRange(),
      paste: (text) => this.pasteFromUser(text),
      copy: () => this.getCopyText(),
      copyFilter: (text, cut) => this.handleCopyEvent(text, cut),
      dblClick: (row, rowKey, column, event) => this.handleDblClick(row, rowKey, column, event),
      keyDown: (event, cell) => this.handleKeyDown(event, cell),
      editStart: (cell) => this.emitEditEvent(cell, null),
      editEnd: (cell, cancelled) => this.emitEditEvent(cell, cancelled),
      fill: (direction) => this.fillRange(direction),
      strike: () => this.toggleStrike(),
      rowPickChange: (keys) => this.events.emit('rowPickChange', { keys }),
      rowKeep: (keys, at) => {
        const _now = this.getKeptRows()
        const _keep = (list: string[]) => list.filter((k) => !keys.includes(k))
        this.setKeptRows([..._keep(_now.slice(0, at)), ...keys, ..._keep(_now.slice(at))])
      },
      rowUnkeep: (keys) => this.setKeptRows(this.getKeptRows().filter((k) => !keys.includes(k))),
      rowStrike: (keys, on) => this.toggleStrike(keys, on),
      rowColor: (keys, color) => this.setRowColor(keys, color),
      rowsCopyText: (keys, withTitle) => {
        const _columns = this.getVisibleDataColumns().filter((c) => c.type !== 'button')
        return toTsv([...(withTitle ? [_columns.map((c) => c.title)] : []), ...this.rowsOf(keys).map((r) => _columns.map((c) => this.copyTextOf(r, c)))])
      },
      rowMenu: (keys, isAll) => this.rowMenuItems(keys, isAll),
      goRange: () => this.goRange(),
      goToRow: (no) => { this.goToRow(no) },
      columnHide: (key) => { const _column = this.findColumn(key); if (_column) this.hideWithUndo(_column) },
      headItems: (column) => [...this.columnEditItems(column), ...(this.options.headMenu?.(column) ?? []).map((item) => ({ label: item.label, checked: item.checked, run: () => item.run(column) }))],
      treeToggle: (rowKey, expanded) => this.expandRow(rowKey, expanded),
      groupToggle: (path) => this.toggleGroup(path),
      groupColumn: (key, on) => this.setGroupBy(on ? [...this.getGroupBy(), key] : this.getGroupBy().filter((k) => k !== key)),
      groupAll: (open) => (open ? this.expandAll() : this.collapseAll()),
      fillText: (text) => this.fillRangeText(text),
      cellCopyText: (row, column) => this.copyTextOf(row, column),
      cellNumber: (row, column) => this.treeSumOf(row, column) ?? summaryNumberOf(column, row),
      columnCopyText: (column, withTitle) => [...(withTitle ? [column.title] : []), ...this.arrangedRows.map((r) => this.copyTextOf(r, column).replace(/\r?\n/g, ' '))].join('\n'),
      rowCopyText: (row) => toTsv([this.getVisibleDataColumns().filter((c) => c.type !== 'button').map((c) => this.copyTextOf(row, c))]),
      undo: () => this.undo(),
      redo: () => this.redo(),
    })
    this.loadInitialSettings()
    const _appearance = subscribeAppearance(this.options.appearanceGroup ?? '', (value) => {
      this.sharedAppearance = value
      if (this.isDestroyed) return
      applyUserLocale(value.locale)
      this.render()
    }, this.appearanceStore())
    this.sharedAppearance = _appearance.value
    // 사용자가 설정 창에서 고른 언어 (사이트가 주인이면 안 씀)
    applyUserLocale(_appearance.value.locale)
    this.unsubscribeAppearance = _appearance.unsubscribe
    // 페이지 언어가 바뀌면 다시 그림
    this.unsubscribeLocale = onLocaleChange(() => { if (!this.isDestroyed) this.render() })
    this.render()
    // 플러그인: 첫 그림 뒤에 붙임 (본체는 플러그인 코드를 모른다)
    this.installPlugins(host)
  }

  /** 아직 안 붙은 플러그인을 붙인다. 같은 이름은 한 번만 (다시 그릴 때마다 새로 만들어 넘겨도 처음 것이 남는다) */
  private installPlugins(host: HTMLElement): void {
    this.pluginHost = host
    for (const plugin of this.options.plugins ?? []) {
      if (!plugin || this.plugins.has(plugin.name)) continue
      this.plugins.set(plugin.name, null)
      const _dispose = plugin.install(this, host)
      if (typeof _dispose === 'function') this.plugins.set(plugin.name, _dispose)
    }
  }

  /** 플러그인에 넘기는 자리. 만드는 중(첫 그림 전)에는 null */
  private pluginHost: HTMLElement | null = null

  /** 붙은 플러그인 이름 → 떼기 함수 */
  private readonly plugins = new Map<string, (() => void) | null>()

  /** 이 이름의 플러그인이 붙었는지 */
  hasPlugin(name: string): boolean {
    return this.plugins.has(name)
  }

  // ------------------------------------------------------------------ 보기 설정

  /** 사용자의 기본값과 세팅 목록 (그 사용자의 모든 그리드가 같이 씀, appearanceGroup이면 그 묶음) */
  private sharedAppearance: SharedAppearance = { v: 1 }
  private unsubscribeAppearance: (() => void) | null = null

  /** 보기 설정 저장소: 안 주었으면 표 설정을 저장하지 않는 표는 보기 설정도 저장하지 않는다 */
  private appearanceStore(): SettingsStore | undefined {
    return this.options.appearanceStore ?? (this.store === noSettingsStore ? noSettingsStore : undefined)
  }

  /** 사용자의 기본 보기 설정 바꾸기 */
  private saveShared(value: SharedAppearance): void {
    this.sharedAppearance = saveAppearance(this.options.appearanceGroup ?? '', value, this.appearanceStore() !== noSettingsStore)
  }
  private unsubscribeLocale: (() => void) | null = null
  /** 겹친 결과 (셋 중 하나가 바뀔 때만 다시 만듦) */
  private layered: { table: unknown; shared: unknown; developer: unknown; value: Appearance } | null = null

  /** 지금 쓰는 보기 설정: 항목마다 이 표에서 고른 값 → 사용자의 기본값 → 개발자가 정한 값 */
  private get appearance(): Appearance {
    const _table = this.settings?.appearance
    const _developer = this.options.defaultAppearance
    const _last = this.layered
    if (_last && _last.table === _table && _last.shared === this.sharedAppearance && _last.developer === _developer) return _last.value
    const _value = layerAppearance(_developer, this.sharedAppearance, _table)
    this.layered = { table: _table, shared: this.sharedAppearance, developer: _developer, value: _value }
    return _value
  }

  getAppearance(): Appearance {
    return this.appearance
  }

  /**
   * 이 표의 보기 설정 바꾸기 (바꿀 항목만). 값이 undefined인 항목은 "기본"(사용자의 기본값을 따름), null이면 모든 항목을 기본으로.
   * 이 표 설정에만 저장한다. settingsId가 없는 표는 화면을 닫을 때까지만 남는다
   */
  setAppearance(patch: Partial<Appearance> | null): void {
    this.setTableAppearance(patch === null ? undefined : patchTableAppearance(this.settings?.appearance, patch))
  }

  /** @deprecated 보기 설정은 이제 늘 표마다 따로다. 이 표에서 고른 값이 있는지 */
  isOwnAppearance(): boolean {
    return !!this.settings?.appearance
  }

  /** @deprecated 켜면 지금 모양을 이 표에 굳히고, 끄면 이 표에서 고른 값을 모두 지운다 (setAppearance(null)과 같음) */
  setOwnAppearance(on: boolean): void {
    if (on !== this.isOwnAppearance()) this.setTableAppearance(on ? tableFromValues(this.currentLook()) : undefined)
  }

  private setTableAppearance(appearance: TableAppearance | undefined): void {
    const _wasReachable = !this.isToolbarGone()
    this.saveSettings(withAppearance(this.settings, appearance))
    // 사용자가 필터 단추를 빼면 필터 줄도 숨는다: 걸린 필터를 남기면 왜 행이 빠졌는지 알 수 없으므로 같이 푼다
    if (this.appearance.tools?.filter === false && this.listedTools().includes('filter')) this.clearFilters()
    // 검색 칸을 숨길 때도 같다
    if (this.searchText && !this.hasSearch()) this.setSearch('')
    this.render()
    // 툴바를 숨기고 행 번호도 끄면 ☰가 없다: 걸린 필터와 검색을 풀고 필터 줄도 닫는다 (풀 길이 없으므로)
    if (_wasReachable && this.isToolbarGone()) {
      if (this.listedTools().includes('filter') || this.toolbarItems().includes('filter')) {
        this.clearFilters()
        if (this.isFilterRowShown()) this.toggleFilterRow(false)
      }
      this.setSearch('')
    }
  }

  /** 툴바도 ☰도 없는 모양인지 */
  private isToolbarGone(): boolean {
    return this.view.isToolbarHidden() && !(this.appearance.rowNumbers ?? this.options.rowNumbers)
  }

  // ------------------------------------------------------------------ 내 세팅 (이름을 붙여 저장한 보기 설정)

  /** 저장한 세팅 목록. star = 기본값으로 쓰는 세팅의 id */
  getPresets(): { presets: AppearancePreset[]; star?: string } {
    return structuredClone(presetsOf(this.sharedAppearance, this.texts.presetMine))
  }

  private savePresets(presets: AppearancePreset[], star: string | undefined): void {
    this.saveShared(sharedFrom(presets, star, this.sharedAppearance.locale))
    this.render()
  }

  /** 지금 이 표의 모양 (개발자가 정한 값을 따르는 항목은 뺌) */
  private currentLook(): Appearance {
    return layerAppearance(undefined, this.sharedAppearance, this.settings?.appearance)
  }

  /** 지금 이 표의 모양을 세팅으로 저장. id를 주면 그 세팅에 덮어쓴다. 저장한 세팅의 id를 돌려준다(목록이 꽉 찼으면 null) */
  savePreset(name: string, id?: string): string | null {
    const { presets: _presets, star: _star } = this.getPresets()
    const _index = id === undefined ? -1 : _presets.findIndex((p) => p.id === id)
    const _name = presetName(name, _presets, this.texts.presetDefaultName.replace('{n}', String(_presets.length + 1)), id)
    if (_index >= 0) _presets[_index] = { ..._presets[_index], name: _name, values: this.currentLook() }
    else {
      if (_presets.length >= PRESET_LIMIT) return null
      _presets.push({ id: newPresetId(_presets), name: _name, values: this.currentLook() })
    }
    this.savePresets(_presets, _star)
    return _presets[_index >= 0 ? _index : _presets.length - 1].id
  }

  /** 세팅을 이 표에 적용 (값을 복사). 이 표에서 따로 고른 값은 모두 바뀐다 */
  applyPreset(id: string): void {
    const _preset = this.getPresets().presets.find((p) => p.id === id)
    if (_preset) this.setTableAppearance(tableFromValues(_preset.values))
  }

  renamePreset(id: string, name: string): void {
    const { presets: _presets, star: _star } = this.getPresets()
    const _preset = _presets.find((p) => p.id === id)
    if (!_preset) return
    _preset.name = presetName(name, _presets, _preset.name, id)
    this.savePresets(_presets, _star)
  }

  /** 세팅 지우기. 이미 적용한 표는 그대로. 기본값으로 쓰던 세팅이면 기본값은 개발자가 정한 값으로 돌아간다 */
  removePreset(id: string): void {
    const { presets: _presets, star: _star } = this.getPresets()
    this.savePresets(_presets.filter((p) => p.id !== id), _star === id ? undefined : _star)
  }

  /** 기본값으로 쓸 세팅 고르기 (null = 쓰지 않음) */
  setDefaultPreset(id: string | null): void {
    const { presets: _presets } = this.getPresets()
    this.savePresets(_presets, id ?? undefined)
  }

  // ------------------------------------------------------------------ 공개 API

  on<K extends keyof CombGridEvents<R>>(name: K, listener: (payload: CombGridEvents<R>[K]) => void): () => void {
    return this.events.on(name, listener)
  }

  /** 옵션 일부를 바꾸고 다시 그린다 */
  setOptions(patch: Partial<CombGridOptions<R>>): void {
    const _storeChanged = 'settings' in patch && patch.settings !== this.options.settings
    const _idChanged = 'settingsId' in patch && patch.settingsId !== this.options.settingsId
    // 같은 columns 배열을 다시 넘기면(React가 다시 그릴 때) 펼친 배열을 그대로 둔다: 새 배열이면 표 전체를 다시 그려 포커스를 잃는다
    const _source = patch.columns ?? this.sourceColumns
    const _columnsChanged = _source !== this.sourceColumns || ('columnTypes' in patch && patch.columnTypes !== this.options.columnTypes)
    const _expanded = this.options.columns
    const _load = this.pendingReset || ('rowsVersion' in patch && !Object.is(patch.rowsVersion, this.options.rowsVersion))
    this.pendingReset = false
    // 부모가 다시 그리며 같은 배열을 또 넘긴 것 (React): 새 검색 결과가 아니므로 보던 페이지와 되돌리기 기록을 둔다
    const _again = 'rows' in patch && patch.rows === this.options.rows && !this.pendingRows
    if (this.pendingRows) this.forgetRows()
    this.pendingRows = false
    const _added = this.takeAdded(patch, _load)
    this.options = { ...this.options, ...patch, addedColumns: _added ?? this.options.addedColumns }
    if (_added && this.editSession) this.editSession.added = _added
    this.options.columns = _columnsChanged || _added ? this.expand(_source) : _expanded
    if (!this.options.editMode) this.editSession = null
    this.rowsDecision = null
    if ('rows' in patch || _load) {
      this.claimTempKeys(this.options.rows ?? [])
      this.pruneSelection()
      const _same = 'rows' in patch && patch.rows === this.lastEmitted
      // 호스트가 다른 행을 넘기면 되돌리기 기록은 뜻이 없다
      if (_load || (!_same && !_again)) {
        this.undoStack = []
        this.redoStack = []
        // local 쪽 넘김: 새 검색 결과면 1쪽부터
        if (this.pagingOptions()?.mode === 'local') this.currentPage = 1
      }
      // 비교 기준은 새로 불러왔다고 알렸을 때만 새로 잡는다 (가공한 새 배열로 돌려줘도 바뀐 행이 남게).
      // 아무 행도 없고 편집한 적도 없으면 처음 들어온 행이 기준 (빈 표로 만든 뒤 불러온 행이 "추가"로 잡히지 않게)
      const _first = !_load && this.baseline.size === 0 && this.lastEmitted === null
      if (_load || _first) {
        this.resetBaseline()
        if (this.editSession) this.editSession = { rows: this.options.rows ?? [], errors: new Map(), moved: new Map(), added: this.getAddedColumns() }
      }
      if (_load) this.images.clear()
      this.rowsDecision = _load ? 'load' : _first ? 'first' : _same ? 'same' : 'keep'
      this.pruneErrors()
    }
    if (_storeChanged) this.store = pickStore(this.options.settings)
    if (_storeChanged || _idChanged) {
      this.settings = null
      this.isSettingsTouched = false
      this.loadInitialSettings()
    }
    this.render()
    if (patch.plugins && this.pluginHost) this.installPlugins(this.pluginHost)
  }

  /** reset: 새로 불러옴 (바뀐 행 비교 기준·되돌리기를 새로 잡는다). 없으면 기준은 그대로 */
  setRows(rows: R[], options?: { reset?: boolean }): void {
    this.pendingReset = options?.reset === true
    this.pendingRows = true
    this.setOptions({ rows })
  }

  /** setRows로 넘긴 행인지: 같은 배열이어도(안을 고친 배열) 새로 넘긴 것으로 본다 */
  private pendingRows = false

  /** 목록을 불러오는 중 표시 켜고 끄기 (행은 건드리지 않는다) */
  setLoading(on: boolean): void {
    if (on !== !!this.options.loading) this.setOptions({ loading: on })
  }

  isLoading(): boolean {
    return !!this.options.loading
  }

  setColumns(columns: CombGridColumn<R>[]): void {
    this.setOptions({ columns })
  }

  /** 지금 정렬 (제어형이면 넘겨받은 값) */
  getSort(): SortItem[] {
    return [...(this.options.sort ?? this.ownSort)]
  }

  /** 정렬 바꾸기 (제어형이 아닐 때). 이벤트는 내지 않는다 */
  setSort(sort: SortItem[]): void {
    this.ownSort = [...sort]
    if (this.options.rememberSort) this.saveSettings({ ...(this.settings ?? { v: 1 }), sort: this.ownSort })
    this.render()
  }

  /** 활성 셀 (키보드 위치) */
  getActiveCell(): CellAddress | null {
    return this.activeCell ? { ...this.activeCell } : null
  }

  /** 왼쪽 고정 컬럼 수 (사용자 설정, 없으면 defaultFreeze) */
  getFreeze(): number {
    return this.settings?.freeze ?? this.options.defaultFreeze ?? 0
  }

  /** 고정 컬럼 수 바꾸기: 사용자 설정에 저장하고 freezeChange를 낸다 (얼음 아이콘이 부른다) */
  setFreeze(count: number): void {
    const _count = Math.max(0, Math.floor(count))
    if (_count === this.getFreeze()) return
    this.saveSettings({ ...(this.settings ?? { v: 1 }), freeze: _count })
    this.events.emit('freezeChange', { count: _count })
    this.options.onFreezeChange?.(_count)
    this.render()
  }

  /** 오른쪽 고정한 컬럼 키 (사용자 설정, 없으면 컬럼의 pinRight). 숨긴 컬럼도 들어 있다 */
  getPinnedRight(): string[] {
    return this.getColumns().filter((r) => !isSelectColumn(r.column) && (r.pinRight ?? r.column.pinRight)).map((r) => r.column.key)
  }

  /** 오른쪽 고정하거나 푼다: 사용자 설정에 저장하고 pinRightChange를 낸다. key가 null이면 모든 컬럼 */
  setPinRight(key: string | null, on: boolean): void {
    const _before = this.getPinnedRight()
    this.setColumnSettings(this.getColumns().map((resolved) => {
      const _setting = settingOf(resolved)
      if (key !== null && _setting.key !== key) return _setting
      if (on === !!resolved.column.pinRight) delete _setting.pinRight
      else _setting.pinRight = on
      return _setting
    }))
    const _keys = this.getPinnedRight()
    if (_keys.join('\n') !== _before.join('\n')) this.events.emit('pinRightChange', { keys: _keys })
  }

  /** 위에 고정한 행 수 (사용자 설정, 없으면 defaultFreezeRows) */
  getFreezeRows(): number {
    return this.settings?.freezeRows ?? this.options.defaultFreezeRows ?? 0
  }

  /** 고정 행 수 바꾸기: 사용자 설정에 저장하고 freezeRowsChange를 낸다 (왼쪽 행 손잡이가 부른다) */
  setFreezeRows(count: number): void {
    const _count = Math.max(0, Math.floor(count))
    if (_count === this.getFreezeRows()) return
    this.saveSettings({ ...(this.settings ?? { v: 1 }), freezeRows: _count })
    this.events.emit('freezeRowsChange', { count: _count })
    this.options.onFreezeRowsChange?.(_count)
    this.render()
  }

  /**
   * 좁은 화면(cardView 폭 아래)에서 볼 모양 (사용자 설정, 없으면 defaultView, 그것도 없으면 card).
   * saveColumns: 'width'면 설정의 보기는 읽지 않는다 — 보기는 호스트가 defaultView·onViewChange로 맡는다
   * (여러 표가 보기 하나를 같이 쓸 때 표마다 남은 옛 값이 이기지 않게)
   */
  getView(): GridView {
    const _saved = this.currentView ?? (this.options.saveColumns === 'width' ? undefined : this.settings?.view)
    if (this.viewSet) return this.pickView(_saved, this.viewSet.narrow)
    const _view = _saved ?? this.options.defaultView ?? 'card'
    return _view === 'table' ? 'table' : 'card'
  }

  /** 고를 수 있는 보기 묶음 (없으면 카드 ↔ 표만) */
  private viewSet: GridViewSet<R> | null = null

  /** 고를 수 있는 보기를 정한다 (`comb-grid/list`가 부른다). null이면 카드 ↔ 표로 돌아간다 */
  setViews(set: GridViewSet<R> | null): void {
    this.viewSet = set
    this.render()
  }

  /** 지금 고를 수 있는 보기. 묶음이 없거나 바꿀 수 없게 했으면 빈 배열 */
  getViews(): GridView[] {
    return this.viewSet?.switchable ? this.viewSet.views(this.options.columns) : []
  }

  /** 저장한 보기를 지금도 고를 수 있으면 그것, 아니면 처음 보기 */
  private pickView(saved: GridView | undefined, first: GridView): GridView {
    return saved && this.getViews().includes(saved) ? saved : first
  }

  /**
   * 정렬·필터·페이지를 알림 없이 바꾼다 (`comb-grid/list`가 보던 자리로 되돌릴 때 부른다).
   * 호스트가 쥔 값(sort·filters·paging.page)은 그대로 둔다. 되돌린 값은 getSort()·getFilters()·getPage()로 읽는다
   */
  restorePlace(place: { sort?: SortItem[]; filters?: GridFilters; page?: number }): void {
    if (place.sort) this.ownSort = [...place.sort]
    if (place.filters) this.ownFilters = activeFilters(place.filters)
    if (place.page) this.currentPage = Math.max(1, Math.floor(place.page))
    this.render()
  }

  /** 플러그인이 디버그 기록에 한 줄 남긴다 */
  note(kind: string, text: string, rowKey?: string): void {
    this.events.emit('note', { kind, text, ...(rowKey === undefined ? {} : { rowKey }) })
  }

  /** 좁은 화면의 보기 바꾸기: 사용자 설정에 저장하고 viewChange를 낸다 ([표로 보기] 단추가 부른다) */
  setView(view: GridView): void {
    if (view === this.getView() || !this.isViewAllowed(view)) return
    if (this.options.saveColumns === 'width') this.currentView = view
    else this.saveSettings({ ...(this.settings ?? { v: 1 }), view })
    this.events.emit('viewChange', { view })
    this.options.onViewChange?.(view)
    this.render()
  }

  /**
   * 넓은 화면에서 볼 모양: 사용자가 보기 설정에서 "넓은 화면에서도 카드 단추"를 켰을 때만 카드가 될 수 있다.
   * 좁은 화면 선택(getView)과 따로 저장 → PC에서 카드로 바꿔도 휴대폰은 그대로
   */
  getWideView(): GridView {
    const _saved = this.currentWideView ?? (this.options.saveColumns === 'width' ? undefined : this.settings?.wideView)
    if (this.viewSet) return this.pickView(_saved, this.viewSet.wide)
    return this.appearance.viewSwitch && _saved === 'card' ? 'card' : 'table'
  }

  /** 지금 이 그리드에서 고를 수 있는 보기인지 */
  private isViewAllowed(view: GridView): boolean {
    return this.viewSet ? this.getViews().includes(view) : view === 'card' || view === 'table'
  }

  /** 넓은 화면의 보기 바꾸기 (넓은 화면 [카드로 보기]/[표로 보기] 단추가 부른다). viewChange 이벤트에 wide: true */
  setWideView(view: GridView): void {
    if (view === this.getWideView() || !this.isViewAllowed(view)) return
    if (this.options.saveColumns === 'width') this.currentWideView = view
    else this.saveSettings({ ...(this.settings ?? { v: 1 }), wideView: view })
    this.events.emit('viewChange', { view, wide: true })
    this.render()
  }

  /** 선택된 행 키 (지금 rows에 없는 키도 있을 수 있다: keepSelection·제어형) */
  getSelected(): string[] {
    return [...this.selectedKeys]
  }

  /** 선택된 행 중 지금 rows에 있는 행 (rows 순서) */
  getSelectedRows(): R[] {
    const _keys = new Set(this.selectedKeys)
    return (this.options.rows ?? []).filter((r) => _keys.has(this.rowKeyOf(r)))
  }

  /** 선택 바꾸기 (제어형이 아닐 때). setSort처럼 이벤트는 내지 않는다 */
  setSelected(keys: string[]): void {
    this.ownSelected = this.selectionMode === 'single' ? keys.slice(0, 1) : [...keys]
    this.render()
  }

  clearSelection(): void {
    this.setSelected([])
  }

  /** 합치기 규칙을 거친 컬럼 (보이는 것·숨긴 것 모두, 화면 순서) */
  getColumns(): ResolvedColumn<R>[] {
    const _resolved = resolveColumns(this.options.columns, this.settings, this.options.saveColumns)
    const _grouped: ResolvedColumn<R>[] = this.options.columnRegroup === false ? _resolved.map(({ group: _group, ...rest }) => rest) : _resolved
    const _byKey = new Map(this.formattedColumns().map((c) => [c.key, c]))
    return _grouped.map((r) => {
      const _column = _byKey.get(r.column.key)
      return _column && _column !== r.column ? { ...r, column: _column } : r
    })
  }

  /** 사용자가 바꾼 표시를 덮은 컬럼 모두 (정의 순서). 바뀐 것이 없으면 전과 같은 배열을 준다: 그려 둔 행을 다시 쓸지 이 배열로 가린다 */
  private formattedColumns(): CombGridColumn<R>[] {
    const _base = this.options.columns
    const _formats = this.options.columnFormat === false ? [] : (this.settings?.columns ?? []).flatMap((s) => {
      const _format = formatOf(s)
      return _format ? [{ key: s.key, format: _format }] : []
    })
    if (!_formats.length) return _base
    const _names = { avg: this.texts.rangeAvg, count: this.texts.rangeCount }
    const _sig = JSON.stringify([_formats, _names])
    if (this.formatted?.base !== _base || this.formatted.sig !== _sig) {
      const _byKey = new Map(_formats.map((f) => [f.key, f.format]))
      this.formatted = { base: _base, sig: _sig, columns: _base.map((c) => applyFormat(c, _byKey.get(c.key), _names)) }
    }
    return this.formatted.columns
  }

  getSettings(): GridSettings | null {
    return this.settings ? structuredClone(this.settings) : null
  }

  /**
   * ③ 사용자 컬럼 설정을 바꾸고 저장한다 (컬럼 고르기 창이 부른다).
   * null이면 기본으로 되돌린다.
   */
  setColumnSettings(columns: ColumnSetting[] | null): void {
    // 칸 말고 다른 설정(정렬·고정·보기·쪽 넘김 등)은 그대로 둔다
    const { columns: _old, ...rest } = this.settings ?? { v: 1 as const }
    const _base: GridSettings = { ...rest, v: 1 }
    if (columns) {
      // 정의에 없는 키·hideable:false 숨김은 합치기 규칙으로 정리한 뒤 저장
      const _resolved = resolveColumns(this.options.columns, normalizeSettings({ v: 1, columns }))
      _base.columns = toColumnSettings(_resolved)
    }
    this.saveSettings(Object.keys(_base).length > 1 ? _base : null)
    this.render()
  }

  // ------------------------------------------------------------------ 사용자 표시

  /** 취소선 그은 행 키 */
  getStruck(): string[] {
    return [...(this.settings?.marks?.strike ?? [])]
  }

  /**
   * 취소선 긋기·지우기 (Ctrl+5). keys가 없으면: 행 선택 방식이고 고른 행이 있으면 그 행들, 아니면 칸 범위의 행들.
   * 모두 그어져 있으면 지우고, 아니면 모두 긋는다. on을 주면 그대로
   */
  toggleStrike(keys?: string[], on?: boolean): void {
    if (this.options.marks === false) return
    const _select = this.options.select
    const _keys = keys ?? ((_select === 'row' || _select === 'rows') && this.selectedKeys.length
      ? [...this.selectedKeys]
      : this.getRangeCells().rows.map((r) => this.rowKeyOf(r)))
    if (!_keys.length) return
    const _now = new Set(this.settings?.marks?.strike ?? [])
    const _on = on ?? !_keys.every((k) => _now.has(k))
    for (const key of _keys) {
      _now.delete(key)
      if (_on) _now.add(key) // 다시 넣어 가장 최근으로 (500개 넘으면 오래된 것부터 빠짐)
    }
    this.view.showToast((_on ? this.texts.struck : this.texts.unstruck).replace('{n}', String(_keys.length)))
    this.saveMarks([..._now].slice(-500), this.getRowColors())
    this.render()
  }

  /** 행 키 → 칠한 색 */
  getRowColors(): Record<string, RowColor> {
    return { ...this.settings?.marks?.color }
  }

  /** 행에 색을 칠하거나(null이면) 지운다. 취소선과 같은 자리에 저장한다 */
  setRowColor(keys: string[], color: RowColor | null): void {
    if (this.options.marks === false || !keys.length) return
    const _now = new Map(Object.entries(this.getRowColors()))
    for (const key of keys) {
      _now.delete(key)
      if (color) _now.set(key, color) // 다시 넣어 가장 최근으로
    }
    this.saveMarks(this.getStruck(), Object.fromEntries([..._now].slice(-500)))
    this.render()
  }

  private saveMarks(strike: string[], color: Record<string, RowColor>): void {
    const { marks: _old, ...rest } = this.settings ?? { v: 1 as const }
    const _marks = { ...(strike.length ? { strike } : {}), ...(Object.keys(color).length ? { color } : {}) }
    const _next: GridSettings = { ...rest, v: 1, ...(Object.keys(_marks).length ? { marks: _marks } : {}) }
    this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
    this.events.emit('markChange', { strike: [...strike], color: { ...color } })
    this.options.onMarkChange?.([...strike], { ...color })
  }

  // ------------------------------------------------------------------ 행 번호로 고르기, 모아 두기

  /** 행 번호로 고른 행 키 (화면 순서) */
  getPickedRows(): string[] {
    return this.view.getPicked()
  }

  /** 행 번호로 고른 행을 바꾼다. 지금 화면의 목록에 없는 행은 빠진다 */
  setPickedRows(keys: string[]): void {
    this.view.setPicked(keys)
  }

  /** 모아 둔 행 키 (모은 순서) */
  getKeptRows(): string[] {
    return [...this.kept.keys()]
  }

  /** 모아 둘 행을 통째로 바꾼다 (빈 배열이면 모두 뺀다). 행 번호를 끈 표에서는 원래 자리에 그대로 보인다 */
  setKeptRows(keys: string[]): void {
    const _rows = new Map((this.options.rows ?? []).map((r) => [this.rowKeyOf(r), r]))
    const _next = new Map<string, R>()
    for (const key of keys) {
      const _row = this.kept.get(key) ?? _rows.get(key)
      if (_row !== undefined) _next.set(key, _row)
    }
    this.kept = _next
    this.render()
    this.events.emit('rowKeepChange', { keys: this.getKeptRows() })
  }

  private isRowPickable(): boolean {
    return this.options.rowPick !== false && !!(this.appearance.rowNumbers ?? this.options.rowNumbers)
  }

  /**
   * 모은 행을 목록에서 뺀다. 번호는 원래 자리의 번호 그대로 두어서 목록의 번호가 건너뛴다.
   * 필터나 페이지 때문에 지금 목록에 없는 행도 머리글 밑에는 남는다
   */
  private takeKeptRows(canKeep: boolean, numbering: { offset: number } | null): { kept: KeptRow<R>[]; numbers: number[] | null } {
    this.arrangedRows = this.displayedRows
    if (!canKeep || !numbering || !this.kept.size) return { kept: [], numbers: null }
    const _found = new Map<string, number>()
    const _list: R[] = []
    const _numbers: number[] = []
    this.arrangedRows.forEach((row, i) => {
      const _key = this.rowKeyOf(row)
      if (this.kept.has(_key)) {
        _found.set(_key, numbering.offset + i + 1)
        this.kept.set(_key, row)
      } else {
        _list.push(row)
        _numbers.push(numbering.offset + i + 1)
      }
    })
    if (_found.size < this.kept.size) {
      const _paging = this.pagingOptions()
      const _rows = new Map((this.options.rows ?? []).map((r) => [this.rowKeyOf(r), r]))
      const _pages = _paging?.mode === 'local' ? new Map(this.pagedRows.map((r, i) => [this.rowKeyOf(r), i + 1])) : null
      for (const key of [...this.kept.keys()]) {
        if (_found.has(key)) continue
        const _row = _rows.get(key)
        if (_row !== undefined) this.kept.set(key, _row)
        else if (_paging?.mode !== 'server' && this.options.filterMode !== 'server') { this.kept.delete(key); continue } // 지운 행. 서버가 나누거나 거르는 표면 다른 페이지의 행일 수 있다
        const _number = _pages?.get(key)
        if (_number) _found.set(key, _number)
      }
    }
    if (_list.length < this.arrangedRows.length) this.displayedRows = _list
    return {
      kept: [...this.kept].map(([key, row]) => ({ key, row, number: _found.has(key) ? String(_found.get(key)) : '–' })),
      numbers: _list.length < this.arrangedRows.length ? _numbers : null,
    }
  }

  /** 고른 행이 합친 칸(mergeSame)으로 묶여 있으면 그 묶음의 모든 행 키 */
  private sameGroupKeys(keys: string[]): string[] {
    const _column = this.isMerged() ? this.getVisibleDataColumns().find((c) => c.mergeSame) : undefined
    if (!_column) return keys
    const _by = _column.mergeBy === undefined ? [] : Array.isArray(_column.mergeBy) ? _column.mergeBy : [_column.mergeBy]
    const _columns = [_column, ..._by.flatMap((key) => this.getColumns().find((c) => c.column.key === key)?.column ?? [])]
    const _groupOf = (row: R) => (cellValue(_column, row) === '' ? '' : JSON.stringify(_columns.map((c) => String(cellValue(c, row) ?? ''))))
    const _picked = new Set(keys)
    const _groups = new Set([...this.kept.values(), ...this.arrangedRows].filter((r) => _picked.has(this.rowKeyOf(r))).map(_groupOf))
    return this.arrangedRows.filter((r) => _picked.has(this.rowKeyOf(r)) || _groups.has(_groupOf(r))).map(this.rowKeyOf)
  }

  /** 키 순서대로 행 (모은 행까지) */
  private rowsOf(keys: string[]): R[] {
    const _rows = new Map([...this.arrangedRows.map((r): [string, R] => [this.rowKeyOf(r), r]), ...this.kept])
    return keys.flatMap((k) => _rows.get(k) ?? [])
  }

  /** 고른 행 바로 아래에 새 행 하나나 고른 행의 복사본을 넣는다 (되돌리기 한 번에). 복사본은 키만 새로 받는다 */
  private addRowsBelow(keys: string[], isCopy: boolean): R[] {
    const _rows = [...(this.options.rows ?? [])]
    const _picked = new Set(keys)
    const _at = _rows.reduce((last, r, i) => (_picked.has(this.rowKeyOf(r)) ? i + 1 : last), 0) || _rows.length
    const _used = new Set(_rows.map(this.rowKeyOf))
    const _new: R[] = []
    for (const _source of isCopy ? this.rowsOf(keys) : [null]) {
      const _blank = this.tryBuildNewRow(_used)
      if (!_blank) throw new Error('CombGrid: createRow option is required when rowKey is a function')
      const _keyField = this.options.rowKey as keyof R
      const _row = _source ? { ..._source, [_keyField]: _blank[_keyField] } : _blank
      _used.add(this.rowKeyOf(_row))
      _new.push(_row)
    }
    _rows.splice(_at, 0, ..._new)
    for (const _row of _new) this.openGroupsOf(_row)
    this.commitRows(_rows, 'add')
    return _new
  }

  /** 툴바의 [행 추가]: 고른 행(없으면 지금 칸의 행) 아래, 둘 다 없으면 맨 끝. 새 행의 첫 고칠 칸으로 옮긴다 */
  private addRowHere(): void {
    this.view.closeEditor(true)
    const _picked = this.getPickedRows()
    const [_row] = this.addRowsBelow(_picked.length ? _picked : this.activeCell ? [this.activeCell.rowKey] : [], false)
    if (!this.filteredRows.includes(_row)) { this.view.showToast(this.texts.rowAddedHidden); return }
    const _column = this.getVisibleDataColumns().find((c) => this.canEdit(_row, c))
    if (_column) this.focusCell({ rowKey: this.rowKeyOf(_row), colKey: _column.key })
  }

  private get canAddRow(): boolean {
    return this.hasEdit && (!!this.options.createRow || typeof this.options.rowKey === 'string')
  }

  /** 행 번호 오른쪽 클릭 메뉴 */
  private rowMenuItems(keys: string[], isAll: boolean): HeaderMenuItem[] {
    const _texts = this.texts
    const _items: HeaderMenuItem[] = []
    const _part = (items: HeaderMenuItem[]) => {
      if (_items.length && items.length) items[0].separated = true
      _items.push(...items)
    }
    const _inKeep = keys.filter((k) => this.kept.has(k))
    const _fresh = keys.filter((k) => !this.kept.has(k))
    if (this.isKeeping) {
      _part([
        ...(isAll || !_fresh.length ? [] : [{ label: _texts.rowKeep, run: () => this.view.keepRows(_fresh) }]),
        ...(isAll || !_inKeep.length ? [] : [{ label: _texts.rowUnkeep, run: () => this.view.unkeepRows(_inKeep) }]),
        ...(!this.kept.size ? [] : [{ label: _texts.rowUnkeepAll.replace('{n}', this.kept.size.toLocaleString()), run: () => this.view.unkeepRows(this.getKeptRows()) }]),
      ])
    }
    _part([
      { label: _texts.rowCopy, run: () => this.view.copyRows(keys, false) },
      { label: _texts.rowCopyTitle, run: () => this.view.copyRows(keys, true) },
      // 엑셀은 개발자가 툴바에 넣은 표에서만
      ...(this.listedTools().includes('excel') ? [{ label: _texts.rowExcel, run: () => void this.exportExcel({ rows: this.rowsOf(keys) }) }] : []),
    ])
    const _same = isAll ? keys : this.sameGroupKeys(keys)
    const _checked = new Set(this.selectedKeys)
    const _checkable = this.rowsOf(keys).filter(this.isSelectable).map(this.rowKeyOf)
    const _isChecked = _checkable.every((k) => _checked.has(k))
    _part([
      ...(_same.length <= keys.length ? [] : [{ label: _texts.rowSameGroup, run: () => this.setPickedRows([...new Set([...keys, ..._same])]) }]),
      ...(this.selectionMode !== 'multi' || !_checkable.length ? [] : [{
        label: _isChecked ? _texts.rowUncheck : _texts.rowCheck,
        run: () => { const _drop = new Set(_checkable); this.setSelected(_isChecked ? this.selectedKeys.filter((k) => !_drop.has(k)) : [...new Set([...this.selectedKeys, ..._checkable])]) },
      }]),
    ])
    if (this.options.marks !== false && keys.length <= MARK_LIMIT) {
      const _struck = new Set(this.getStruck())
      const _isStruck = keys.every((k) => _struck.has(k))
      _part([
        { label: _isStruck ? _texts.rowStrikeRemove : _texts.rowStrikeAdd, run: () => this.toggleStrike(keys, !_isStruck) },
        {
          label: _texts.rowPaint, run: () => {}, colors: [
            ...ROW_COLORS.map((color) => ({ color: color as string, label: colorName(color, _texts), run: () => this.setRowColor(keys, color) })),
            { color: '', label: _texts.rowColorClear, run: () => this.setRowColor(keys, null) },
          ],
        },
      ])
    }
    if (this.isRowFreezable() && !isAll) {
      const _picked = new Set(keys)
      const _last = this.displayedRows.reduce((last, r, i) => (_picked.has(this.rowKeyOf(r)) ? i + 1 : last), 0)
      _part([
        ...(!_last ? [] : [{ label: _texts.rowFreezeHere, run: () => this.setFreezeRows(_last) }]),
        ...(!this.getFreezeRows() ? [] : [{ label: _texts.rowFreezeNone, run: () => this.setFreezeRows(0) }]),
      ])
    }
    if (this.options.rowEditMenu && !this.isLocked && !isAll) {
      _part([
        { label: _texts.rowAdd, run: () => this.addRowsBelow(keys, false) },
        ...(typeof this.options.rowKey !== 'string' ? [] : [{ label: _texts.rowDuplicate, run: () => this.addRowsBelow(keys, true) }]),
        { label: _texts.rowRemove.replace('{n}', keys.length.toLocaleString()), run: () => this.removeRows(keys) },
      ])
    }
    if (this.goRange()) _part([{ label: `${_texts.rowGo} (Ctrl+G)`, run: () => this.view.openGoRow() }])
    _part((this.options.rowMenu?.(this.rowsOf(keys), keys) ?? []).map((item) => ({ label: item.label, run: () => item.run(this.rowsOf(keys), keys) })))
    return _items
  }

  // ------------------------------------------------------------------ 같은 값 합치기 켜고 끄기

  /** 같은 값을 한 칸으로 합쳐 보이는지 (mergeSame 칸, 사용자가 정한 것이 없으면 defaultMerge) */
  isMerged(): boolean {
    return this.settings?.merge ?? this.options.defaultMerge ?? true
  }

  /** 같은 값 합치기 켜고 끄기 (이 표 설정에 저장). 끄면 화면·엑셀 모두 칸마다 값 */
  setMerge(on: boolean): void {
    if (on === this.isMerged()) return
    const { merge: _old, ...rest } = this.settings ?? { v: 1 as const }
    const _next: GridSettings = on === (this.options.defaultMerge ?? true) ? { ...rest, v: 1 } : { ...rest, v: 1, merge: on }
    this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
    this.render()
  }

  /** 붙여 넣은 설정 글을 이 표에 적용 (이상한 값은 normalizeAppearance가 버림). 설정 글이 아니면 false */
  private applyCopiedAppearance(text: string): boolean {
    let _raw: unknown
    try {
      _raw = JSON.parse(text)
    } catch {
      return false
    }
    if (!_raw || typeof _raw !== 'object' || (_raw as { v?: unknown }).v !== 1) return false
    this.setTableAppearance(tableFromValues(normalizeAppearance(_raw)))
    return true
  }

  /** 합계 줄을 보이는지 (사용자가 표마다 끌 수 있음) */
  isSummaryShown(): boolean {
    return this.settings?.summary !== false
  }

  /** 합계 줄 보이기·숨기기 (이 표 설정에 저장). 화면에서만 — 엑셀 합계는 그대로 */
  setSummaryShown(on: boolean): void {
    if (on === this.isSummaryShown()) return
    const { summary: _old, ...rest } = this.settings ?? { v: 1 as const }
    const _next: GridSettings = on ? { ...rest, v: 1 } : { ...rest, v: 1, summary: false }
    this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
    this.render()
  }

  /** 합계 줄이 있는 표인지 (칸 summary 또는 summaryRows) */
  private hasSummary(): boolean {
    return this.formattedColumns().some((c) => c.summary) || !!this.options.summaryRows?.length
  }

  /** 합치는 칸(mergeSame)이 있는지 (보기 탭에 켜기를 보일지) */
  private hasMergeColumns(): boolean {
    return this.options.columns.some((c) => c.mergeSame && !(this.hasEdit && c.editable))
  }

  // ------------------------------------------------------------------ 트리 (부모-자식 행)

  /** 처음과 다르게 누른 행 키 (처음 펼침이면 접은 행, 처음 접힘이면 편 행). 저장 안 함 */
  private treeToggled = new Set<string>()
  /** 처음 펼침 여부 (expandAll·collapseAll이 바꿈) */
  private treeOpenDefault: boolean | null = null
  /** 지금 rows로 만든 트리 색인 (rows가 같으면 다시 안 만듦) */
  private treeCache: { rows: R[]; parentKey: unknown; index: TreeIndex<R> } | null = null

  /** 트리를 쓰는지 */
  isTree(): boolean {
    return !!this.options.tree
  }

  /** 트리 보기 모양 (tree / flat). 트리가 아니면 flat */
  getTreeView(): TreeView {
    if (!this.options.tree) return 'flat'
    return this.options.tree.view ?? this.settings?.treeView ?? this.options.tree.defaultView ?? 'tree'
  }

  /** 트리 보기 모양 바꾸기 (사용자 설정에 저장) */
  setTreeView(view: TreeView): void {
    if (!this.options.tree || view === this.getTreeView()) return
    // 호스트가 정하는 보기(tree.view)면 알리기만 (호스트가 바꿔 다시 넘긴다)
    if (!this.options.tree.view) {
      const { treeView: _old, ...rest } = this.settings ?? { v: 1 as const }
      const _next: GridSettings = view === (this.options.tree.defaultView ?? 'tree') ? { ...rest, v: 1 } : { ...rest, v: 1, treeView: view }
      this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
    }
    this.events.emit('treeViewChange', { view })
    this.options.onTreeViewChange?.(view)
    this.render()
  }

  private treeParentOf = (row: R): string | null | undefined => {
    const _parentKey = this.options.tree?.parentKey
    if (!_parentKey) return null
    const _value = typeof _parentKey === 'function' ? _parentKey(row) : (row as Record<string, unknown>)[_parentKey]
    return _value === null || _value === undefined ? null : String(_value)
  }

  /** 지금 rows의 트리 색인 */
  private treeIndex(): TreeIndex<R> {
    const _rows = this.options.rows ?? []
    const _parentKey = this.options.tree?.parentKey
    if (this.treeCache?.rows !== _rows || this.treeCache.parentKey !== _parentKey) this.treeCache = { rows: _rows, parentKey: _parentKey, index: buildTreeIndex(_rows, this.rowKeyOf, this.treeParentOf) }
    return this.treeCache.index
  }

  /** 화면에 넘길 트리 상태 (트리 아님 = null) */
  private treeState(): TreeViewState<R> | null {
    const _tree = this.options.tree
    if (!_tree) return null
    const _index = this.treeIndex()
    const _flat = this.getTreeView() === 'flat'
    const _column = _tree.column ?? this.options.columns.find((c) => (c.type ?? 'data') === 'data')?.key ?? ''
    const _columnDef = this.findColumn(_column)
    const _labelOf = (parent: R, row: R): string => {
      if (_tree.parentLabel) return _tree.parentLabel(parent, row)
      if (!_columnDef) return ''
      return this.copyTextOf(parent, _columnDef)
    }
    return {
      column: _column,
      flat: _flat,
      levelOf: (key) => (_flat ? 0 : _index.level.get(key) ?? 0),
      childCount: (key) => (_flat ? 0 : _index.children.get(key)?.length ?? 0),
      expanded: (key) => this.isExpanded(key),
      parentLabel: (row, key) => {
        if (!_flat) return ''
        const _p = _index.parent.get(key)
        const _parent = _p === undefined ? undefined : _index.byKey.get(_p)
        return _parent === undefined ? '' : _labelOf(_parent, row)
      },
      sumOf: this.treeSumOf,
    }
  }

  /** 트리 합계 칸이 보이는 값: 자식이 있는 행의 treeSum 칸만, 아니면 undefined. 화면·정렬·복사·저장이 같은 값을 쓴다 */
  private treeSumOf = (row: R, column: CombGridColumn<R>): number | undefined => {
    if (!column.treeSum || !this.options.tree || this.getTreeView() === 'flat') return undefined
    const _index = this.treeIndex()
    const _key = this.rowKeyOf(row)
    if (!_index.children.has(_key)) return undefined
    const _numbers = descendantKeys(_index, this.rowKeyOf, _key).map((k) => numberOf(column, _index.byKey.get(k)!) ?? 0)
    if (column.treeSum === 'all') _numbers.push(numberOf(column, row) ?? 0)
    return sumOf(_numbers)
  }

  /** 지금 정렬대로 (고정 행은 위, isLast 행은 아래). 트리 합계 칸은 보이는 합계로 비교한다 */
  private sortedRows(list: R[], sort: SortItem[]): R[] {
    return sortRows(list, sort, this.options.columns, this.options.isPinned, this.options.isLast, (column, row) => this.treeSumOf(row, column) ?? sortValueOf(column, row))
  }

  /** 행이 펼쳐져 있는지 (자식이 없으면 true) */
  isExpanded(rowKey: string): boolean {
    const _open = this.treeOpenDefault ?? this.options.tree?.expanded !== false
    return _open !== this.treeToggled.has(rowKey)
  }

  /** 행 펼치기·접기 (expanded를 안 주면 뒤집기) */
  expandRow(rowKey: string, expanded = !this.isExpanded(rowKey)): void {
    if (!this.options.tree || expanded === this.isExpanded(rowKey)) return
    if (this.treeToggled.has(rowKey)) this.treeToggled.delete(rowKey)
    else this.treeToggled.add(rowKey)
    this.events.emit('treeToggle', { rowKey, expanded })
    this.render()
  }

  /** 모두 펼치기 (트리·행 묶음) */
  expandAll(): void {
    this.openEvery(true)
  }

  /** 모두 접기 (트리는 맨 위 행만, 행 묶음은 맨 바깥 제목만 보임) */
  collapseAll(): void {
    this.openEvery(false)
  }

  /** 트리를 그 깊이까지만 펼치기 (0 = 맨 위 행만, 1 = 그 자식까지). 트리로 볼 때만 */
  expandToLevel(level: number): void {
    if (!this.options.tree) return
    const { children: _children, level: _levels } = this.treeIndex()
    this.treeOpenDefault = false
    this.treeToggled = new Set([..._children.keys()].filter((key) => _levels.get(key)! < level))
    this.render()
  }

  /** 지금 고르게 펼친 깊이 (expandToLevel의 값). 행마다 다르게 펼쳤거나 트리로 보지 않으면 null */
  getExpandedLevel(): number | null {
    if (!this.isTree() || this.getTreeView() === 'flat') return null
    const _index = this.treeIndex()
    let _open = -1
    let _closed = Infinity
    const _walk = (list: R[], depth: number) => {
      for (const _row of list) {
        const _key = this.rowKeyOf(_row)
        const _kids = _index.children.get(_key)
        if (!_kids) continue
        if (this.isExpanded(_key)) {
          _open = Math.max(_open, depth)
          _walk(_kids, depth + 1)
        } else _closed = Math.min(_closed, depth)
      }
    }
    _walk(_index.roots, 0)
    if (_closed === Infinity) return _open + 1
    return _closed > _open ? _closed : null
  }

  private openEvery(open: boolean): void {
    if (this.options.tree) {
      this.treeOpenDefault = open
      this.treeToggled.clear()
    } else {
      this.groupOpen = { ...this.groupOpen, all: open, toggled: new Set() }
    }
    this.render()
  }

  // ------------------------------------------------------------------ 행 묶음 (같은 값끼리 제목 아래로)

  /** 접고 펼친 상태. by = 이 상태가 가리키는 묶는 컬럼 (바뀌면 처음부터), toggled = 처음과 다르게 누른 묶음 키. 저장 안 함 */
  private groupOpen: { by: string; all: boolean | null; toggled: Set<string> } = { by: '', all: null, toggled: new Set() }
  /** 마지막으로 그린 묶음 (묶지 않으면 null) */
  private grouped: { columns: CombGridColumn<R>[]; pinned: R[]; groups: RowGroup<R>[]; page: GroupedPage<R> } | null = null

  /** 행을 묶는 컬럼 키 (바깥 → 안쪽): 사용자 설정, 없으면 옵션 groupBy */
  getGroupBy(): string[] {
    const _option = this.options.groupBy
    return [...(this.settings?.groupBy ?? (_option === undefined ? [] : Array.isArray(_option) ? _option : [_option]))]
  }

  /** 묶는 컬럼 바꾸기: 이 표 설정에 저장한다 ([] = 묶지 않음). 앞의 3개까지 */
  setGroupBy(keys: string | string[]): void {
    const _keys = [...new Set(Array.isArray(keys) ? keys : [keys])].slice(0, MAX_ROW_GROUPS)
    if (_keys.join('\n') === this.getGroupBy().join('\n')) return
    if (this.pagingOptions()?.mode === 'local') this.currentPage = 1
    this.changeSettings({ ...(this.settings ?? { v: 1 }), groupBy: _keys })
  }

  /** 묶는 컬럼이 before와 달라졌으면 알린다 */
  private emitGroupChange(before: string[]): void {
    const _keys = this.getGroupBy()
    if (_keys.join('\n') === before.join('\n')) return
    this.events.emit('groupChange', { groupBy: _keys })
    this.options.onGroupChange?.(_keys)
  }

  /** 묶음 접기·펼치기. path = 바깥부터의 값 글자 (한 단계면 글자 하나), expanded를 안 주면 뒤집기 */
  toggleGroup(path: string | string[], expanded?: boolean): void {
    const _path = Array.isArray(path) ? path : [path]
    const _key = rowGroupKey(_path)
    const _open = this.isGroupOpen(_key)
    if (!this.grouped || expanded === _open) return
    if (!this.groupOpen.toggled.delete(_key)) this.groupOpen.toggled.add(_key)
    this.events.emit('groupToggle', { path: [..._path], expanded: !_open })
    this.render()
  }

  /**
   * 칸 막대 눈금 찾기. 거르거나 쪽을 넘겨도 같은 값이 같은 길이로 보이게 가진 행 전부로 정한다.
   * 한 번 그리는 동안은 컬럼마다 한 번만 센다
   */
  private barScales(): (column: CombGridColumn<R>) => BarScale | null {
    const _found = new Map<string, BarScale | null>()
    return (column) => {
      let _scale = _found.get(column.key)
      if (_scale === undefined) {
        const _options = barOptionsOf(column) ?? {}
        const _isFixed = _options.min !== undefined && _options.max !== undefined
        _scale = barScaleOf(_isFixed ? [] : (this.options.rows ?? []).map((r) => this.treeSumOf(r, column) ?? numberOf(column, r)), _options)
        _found.set(column.key, _scale)
      }
      return _scale
    }
  }

  /** 지금 쪽이 모두 펼쳐졌는지 (접힌 줄이 하나라도 있으면 false). 트리 보기가 아니거나 자식 있는 행이 없으면 null */
  private treeOpenState(): boolean | null {
    if (!this.treePageRows || !this.treeIndex().children.size) return null
    return this.displayedRows.length === this.treePageRows.length
  }

  /** 지금 묶음 목록 (화면 순서, 안쪽 묶음은 children에). 묶지 않으면 빈 배열 */
  getRowGroups(): RowGroupInfo<R>[] {
    const _infoOf = (group: RowGroup<R>): RowGroupInfo<R> => ({ path: [...group.path], column: this.grouped!.columns[group.level].key, rows: [...group.rows], expanded: this.isGroupOpen(group.key), children: group.children.map(_infoOf) })
    return this.grouped?.groups.map(_infoOf) ?? []
  }

  private isGroupOpen(key: string): boolean {
    return (this.groupOpen.all ?? !this.options.groupCollapsed) !== this.groupOpen.toggled.has(key)
  }

  /** 실제로 묶는 컬럼 정의 (트리·없는 컬럼·값이 없는 컬럼은 뺌) */
  private rowGroupColumns(): CombGridColumn<R>[] {
    if (this.isTree()) return []
    const _columns = this.getGroupBy().slice(0, MAX_ROW_GROUPS)
      .map((key) => this.findColumn(key))
      .filter((c): c is CombGridColumn<R> => !!c && !isSelectColumn(c) && c.type !== 'button' && !isImageColumn(c))
    const _by = _columns.map((c) => c.key).join('\n')
    if (_by !== this.groupOpen.by) this.groupOpen = { by: _by, all: null, toggled: new Set() }
    return _columns
  }

  /** 이 행이 접은 묶음 안이면 그 묶음을 펼친다 (다시 그리기는 부른 쪽에서) */
  private openGroupsOf(row: R): void {
    if (this.options.isPinned?.(row)) return
    const _path = this.rowGroupColumns().map((c) => this.copyTextOf(row, c).trim())
    _path.forEach((_text, i) => {
      const _part = _path.slice(0, i + 1)
      const _key = rowGroupKey(_part)
      if (this.isGroupOpen(_key)) return
      if (!this.groupOpen.toggled.delete(_key)) this.groupOpen.toggled.add(_key)
      this.events.emit('groupToggle', { path: _part, expanded: true })
    })
  }

  /** 상단 고정 행은 묶지 않고 따로 */
  private splitGroups(rows: R[], columns: CombGridColumn<R>[]): { pinned: R[]; groups: RowGroup<R>[] } {
    const _isPinned = this.options.isPinned
    const _pinned = _isPinned ? rows.filter((r) => _isPinned(r)) : []
    const _rest = _isPinned && _pinned.length ? rows.filter((r) => !_isPinned(r)) : rows
    return { pinned: _pinned, groups: groupRows(_rest, columns.map((c) => (row: R) => this.copyTextOf(row, c).trim())) }
  }

  /** 묶음 이름: 화면에 보이는 값 (날짜 모양 설정대로), 빈 값은 "없음" */
  private groupLabel(group: RowGroup<R>, column: CombGridColumn<R>): string {
    const _text = group.path[group.level]
    if (_text === '') return this.texts.emptyNone
    const _value = cellValue(column, group.rows[0])
    if (typeof _value === 'boolean') return _text
    const _date = this.appearance.dateFormat
    return displayText(column as CombGridColumn<AnyRow>, _value, { empty: '', date: _date === 'iso' ? undefined : _date }) || _text
  }

  /** 묶음 합계: summary가 있는 보이는 컬럼 키 → 값·글자. 묶음 전체로 계산한다 (페이지에 걸쳐 있거나 접었어도) */
  private groupSums(group: RowGroup<R>, columns: CombGridColumn<R>[]): { values: Record<string, unknown>; texts: Record<string, string> } {
    const _values: Record<string, unknown> = {}
    const _texts: Record<string, string> = {}
    for (const _column of columns) {
      if (!_column.summary) continue
      _values[_column.key] = summarize(_column, group.rows)
      _texts[_column.key] = formatSummary(_column, _values[_column.key], typeof _column.summary === 'string' ? _column.summary : 'custom')
    }
    return { values: _values, texts: _texts }
  }

  /** 화면에 보일 합계 글자: 날짜 컬럼은 칸과 같은 날짜 모양으로 (엑셀에는 원래 모양 그대로) */
  private shownSummary(column: CombGridColumn<R>, text: string): string {
    const _date = this.appearance.dateFormat
    if (!_date || _date === 'iso' || column.summaryFormat || !isDateColumn(column)) return text
    return displayText(column as CombGridColumn<AnyRow>, text, { empty: '', date: _date })
  }

  /** 화면에 그릴 제목 줄. 합계는 그 줄을 그릴 때 계산한다 (묶음이 많은 표를 스크롤로 볼 때) */
  private groupViews(): RowGroupView[] | null {
    const _grouped = this.grouped
    if (!_grouped) return null
    const _columns = this.isSummaryShown() ? this.getVisibleDataColumns() : []
    return _grouped.page.marks.map(({ group, before, collapsed }) => {
      const _column = _grouped.columns[group.level]
      let _sums: Record<string, string> | null = null
      return {
        key: group.key,
        path: group.path,
        level: group.level,
        before,
        expanded: !collapsed,
        name: _column.title,
        label: this.groupLabel(group, _column),
        count: this.texts.groupCount.replace('{n}', formatNumber(group.rows.length)),
        sums: () => {
          if (_sums) return _sums
          _sums = this.groupSums(group, _columns).texts
          for (const c of _columns) if (_sums[c.key]) _sums[c.key] = this.shownSummary(c, _sums[c.key])
          return _sums
        },
      }
    })
  }

  /** 저장할 제목 줄과 묶은 순서의 행 (묶지 않으면 행 그대로) */
  private exportGroups(rows: R[], visible: CombGridColumn<R>[]): { rows: R[]; rowGroups?: ExportRowGroup[] } {
    const _columns = this.grouped?.columns
    if (!_columns) return { rows }
    const { pinned: _pinned, groups: _groups } = this.splitGroups(rows, _columns)
    return {
      rows: [..._pinned, ...groupedRows(_groups)],
      rowGroups: groupMarks(_groups, _pinned.length).map(({ group, before }) => ({
        before,
        level: group.level,
        label: `${_columns[group.level].title}: ${this.groupLabel(group, _columns[group.level])} (${this.texts.groupCount.replace('{n}', formatNumber(group.rows.length))})`,
        ...this.groupSums(group, visible),
      })),
    }
  }

  /** 부모 행 키 (맨 위 행·트리 아님 = null) */
  getParentKey(rowKey: string): string | null {
    if (!this.options.tree) return null
    return this.treeIndex().parent.get(rowKey) ?? null
  }

  /** 자손 행 키 (자기 빼고). 부모를 지우기 전에 "옵션 n개도 지울까요?"를 물을 때 */
  getDescendantKeys(rowKey: string): string[] {
    if (!this.options.tree) return []
    return descendantKeys(this.treeIndex(), this.rowKeyOf, rowKey)
  }

  /**
   * 자식 행 추가: 부모의 마지막 자손 뒤에 넣고 부모를 펼친다. 추가한 행의 키를 돌려준다.
   * parentKey가 필드 이름이면 새 행에 부모 키를 채운다(함수면 row에 직접 넣어 준다)
   */
  addChildRow(parentRowKey: string, row?: R): string {
    const _rows = [...(this.options.rows ?? [])]
    const _parentKey = this.options.tree?.parentKey
    let _row = row ?? this.buildNewRow(_rows)
    if (typeof _parentKey === 'string') {
      // 부모 키 칸에는 부모 행의 원래 값(숫자면 숫자)을 넣는다
      const _parent = _rows.find((r) => this.rowKeyOf(r) === parentRowKey)
      const _raw = _parent ? this.rawKeyOf(_parent) : parentRowKey
      // 부모도 아직 키가 없으면 임시 키로 잇는다
      _row = { ..._row, [_parentKey]: isEmptyKey(_raw) ? parentRowKey : _raw } as R
    }
    const _index = this.treeIndex()
    const _after = [parentRowKey, ...descendantKeys(_index, this.rowKeyOf, parentRowKey)]
    const _last = Math.max(-1, ..._after.map((k) => _rows.findIndex((r) => this.rowKeyOf(r) === k)))
    _rows.splice(_last < 0 ? _rows.length : _last + 1, 0, _row)
    if (!this.isExpanded(parentRowKey)) {
      if (this.treeToggled.has(parentRowKey)) this.treeToggled.delete(parentRowKey)
      else this.treeToggled.add(parentRowKey)
    }
    this.commitRows(_rows, 'add')
    return this.rowKeyOf(_row)
  }

  /** 칸 탭 미리 보기 전 설정 (undefined = 미리 보기 아님) */
  private previewBase: GridSettings | null | undefined = undefined

  /** 칸 설정 + 고정 칸 수 + 묶음 머리글 줄을 합친 설정 (저장 전) */
  private composeColumnSettings(base: GridSettings | null, columns: ColumnSetting[] | null, extra: { freeze?: number; headerRows?: number } = {}): GridSettings {
    const { columns: _old, ...rest } = base ?? { v: 1 as const }
    const _next: GridSettings = { ...rest, v: 1 }
    if (columns) _next.columns = toColumnSettings(resolveColumns(this.options.columns, normalizeSettings({ v: 1, columns })))
    // 기본으로 되돌리면서 고정 수도 기본이면 지운다 (개발자가 기본을 바꾸면 따라가게)
    if (!columns && extra.freeze === (this.options.defaultFreeze ?? 0)) delete _next.freeze
    else if (extra.freeze !== undefined) _next.freeze = extra.freeze
    if (extra.headerRows !== undefined) {
      delete _next.groupHeader
      if (extra.headerRows >= this.groupDepth() + 1) delete _next.headerRows
      else _next.headerRows = extra.headerRows
    }
    return _next
  }

  /** 고르기 창에서 바꾸는 중: 저장하지 않고 표만 바꿔 보임 */
  private previewColumnSettings(columns: ColumnSetting[] | null, extra: { freeze?: number; headerRows?: number }): void {
    if (this.previewBase === undefined) this.previewBase = this.settings
    this.settings = this.composeColumnSettings(this.previewBase, columns, extra)
    this.render()
  }

  private cancelColumnPreview(): void {
    if (this.previewBase === undefined) return
    this.settings = this.previewBase
    this.previewBase = undefined
    this.render()
  }

  /** 고르기 창 적용: 칸·고정·묶음 머리글을 한 번에 저장 */
  private applyColumnSettings(columns: ColumnSetting[] | null, extra: { freeze?: number; headerRows?: number } = {}): void {
    const _base = this.previewBase !== undefined ? this.previewBase : this.settings
    this.previewBase = undefined
    const _oldFreeze = _base?.freeze ?? this.options.defaultFreeze ?? 0
    const _next = this.composeColumnSettings(_base, columns, extra)
    this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
    if (extra.freeze !== undefined && extra.freeze !== _oldFreeze) {
      this.events.emit('freezeChange', { count: extra.freeze })
      this.options.onFreezeChange?.(extra.freeze)
    }
    this.render()
  }

  /** 사용자 설정을 지우고 기본으로 */
  resetSettings(): void {
    const _sort = JSON.stringify(this.getSort())
    this.ownSort = this.options.defaultSort ? [...this.options.defaultSort] : []
    this.changeSettings(null)
    if (JSON.stringify(this.getSort()) === _sort) return
    this.events.emit('sortChange', { sort: this.getSort() })
    this.options.onSortChange?.(this.getSort())
  }

  /** 설정 창에서 표에만 저장하는 항목: 쪽 크기·트리·합치기·합계 (이 표에 없는 것은 빠짐) */
  private settingsTableTarget(): NonNullable<SettingsTarget<R>['table']> {
    const _paging = this.pagingOptions()
    const _sizes = _paging && _paging.pageSizes.length > 1 ? _paging.pageSizes : undefined
    const _hasTree = this.isTree() && !this.options.tree?.view
    const _hasMerge = this.hasMergeColumns()
    const _hasSummary = this.hasSummary()
    return {
      sizes: _sizes,
      get: () => {
        const _s = this.settings
        const _size = _s?.pageSize !== undefined && _sizes?.includes(_s.pageSize) ? _s.pageSize : undefined
        return {
          ...(_sizes ? { pageSize: { own: _size, base: _paging!.pageSize ?? _sizes[0] } } : {}),
          ...(_hasTree ? { tree: { own: _s?.treeView === undefined ? undefined : _s.treeView === 'tree', base: (this.options.tree!.defaultView ?? 'tree') === 'tree' } } : {}),
          ...(_hasMerge ? { merge: { own: _s?.merge, base: this.options.defaultMerge ?? true } } : {}),
          ...(_hasSummary ? { summary: { own: _s?.summary, base: true } } : {}),
        }
      },
      set: (patch) => {
        const _next: Partial<GridSettings> = {}
        if ('pageSize' in patch) _next.pageSize = patch.pageSize
        if ('tree' in patch) _next.treeView = patch.tree === undefined ? undefined : patch.tree ? 'tree' : 'flat'
        if ('merge' in patch) _next.merge = patch.merge
        if ('summary' in patch) _next.summary = patch.summary
        this.changeSettings({ ...(this.settings ?? { v: 1 }), ..._next, v: 1 })
      },
    }
  }

  /** 설정을 통째로 바꿔 저장하고, 쪽 크기·트리 보기가 달라졌으면 알린다. 값이 undefined인 항목은 지운다 */
  private changeSettings(settings: GridSettings | null): void {
    const _pageSize = this.getPageSize()
    const _tree = this.getTreeView()
    const _groupBy = this.getGroupBy()
    const _next = Object.fromEntries(Object.entries(settings ?? {}).filter(([, value]) => value !== undefined)) as unknown as GridSettings
    this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
    this.emitGroupChange(_groupBy)
    if (this.options.tree && this.getTreeView() !== _tree) {
      this.events.emit('treeViewChange', { view: this.getTreeView() })
      this.options.onTreeViewChange?.(this.getTreeView())
    }
    if (this.getPageSize() !== _pageSize) {
      this.currentPage = 1
      this.emitPageChange()
    }
    this.render()
  }

  /** 이 표의 설정을 모두 처음으로. 취소선·필터·정렬은 설정이 아니라 자료를 보던 상태라 남긴다 */
  private resetAllSettings(): void {
    const { marks, filters, sort } = this.settings ?? { v: 1 as const }
    this.changeSettings({ v: 1, marks, filters, sort })
  }

  /** 설정 창 취소: 연 때의 이 표 설정으로 (바뀐 것만 저장) */
  private revertSettings(snapshot: { settings: GridSettings | null; page: number; tree: TreeView; version: number; filters: GridFilters }): void {
    if (this.isDestroyed) return
    const _pageSize = this.getPageSize()
    const _groupBy = this.getGroupBy()
    this.setFilters(snapshot.filters)
    if (this.settings !== snapshot.settings || this.settingsVersion !== snapshot.version) this.saveSettings(snapshot.settings)
    this.emitGroupChange(_groupBy)
    if (this.options.tree && this.getTreeView() !== snapshot.tree) {
      this.events.emit('treeViewChange', { view: snapshot.tree })
      this.options.onTreeViewChange?.(snapshot.tree)
    }
    if (this.getPageSize() !== _pageSize || this.currentPage !== snapshot.page) {
      this.currentPage = snapshot.page
      this.emitPageChange()
    }
    this.render()
  }

  /** 이 컬럼이 내용에 딱 맞는 너비 px (글자 크기 "보통" 기준). 지금 안 보이는 컬럼이면 null */
  private fitWidthOf(key: string): number | null {
    const _width = this.view.fitWidth(key)
    return _width === null ? null : Math.round(_width / this.fontScale())
  }

  /** 컬럼의 보일 줄 수: 1~3 = 그만큼만 보이고 …, 0 = 모두, undefined = "긴 글자" 설정대로. 이 표 설정에 저장 */
  setColumnLines(key: string, lines: number | undefined): void {
    this.setColumnSettings(this.getColumns().map((resolved) => {
      const _setting = settingOf(resolved)
      if (_setting.key === key) _setting.lines = lines
      return _setting
    }))
  }

  /** 한 줄로 보기가 켜졌는지 */
  isOneLine(): boolean {
    return !!this.appearance.oneLine
  }

  /** 한 줄로 보기: 글자가 한 줄에 들어가게 모자란 컬럼을 최대 폭까지 늘린다. 끄면 원래 폭으로 (이 표 설정에 저장) */
  setOneLine(on: boolean): void {
    if (on === this.isOneLine()) return
    this.setAppearance({ oneLine: undefined })
    if (on !== this.isOneLine()) this.setAppearance({ oneLine: on })
  }

  /** 컬럼 고르기 창 열기. 적용하면 설정을 저장하고 다시 그린다 */
  openColumnChooser(): { close(): void } {
    return this.openSettings('columns', true)
  }

  /** 컬럼을 숨기거나 보이고 저장한다. 왼쪽에 고정한 컬럼이면 고정 수도 같이 바꾼다. 마지막 하나와 숨길 수 없는 컬럼(hideable: false)은 숨기지 않는다 */
  setColumnVisible(key: string, visible: boolean): void {
    const _shown = () => this.getColumns().filter((r) => r.visible && isTableColumn(r.column))
    const _before = _shown()
    const _at = _before.findIndex((r) => r.column.key === key)
    if (visible ? _at >= 0 : _at < 0 || _before.length < 2 || _before[_at].column.hideable === false) return
    const _freeze = this.getFreeze()
    this.setColumnSettings(this.orderItems().map((item) => (item.key === key ? { ...item.setting, visible } : item.setting)))
    if (!visible && _at < _freeze) this.setFreeze(_freeze - 1)
    else if (visible && _shown().findIndex((r) => r.column.key === key) < _freeze) this.setFreeze(_freeze + 1)
  }

  /** 머리글 메뉴로 숨기기: 잠깐 되돌릴 수 있게 알린다 */
  private hideWithUndo(column: CombGridColumn<R>): void {
    const _freeze = this.getFreeze()
    this.setColumnVisible(column.key, false)
    this.view.showToast(this.texts.hiddenColumn.replace('{name}', () => this.namedColumn(column).title), {
      label: this.texts.toastUndo,
      run: () => {
        this.setColumnVisible(column.key, true)
        this.setFreeze(_freeze)
      },
    })
  }

  /** 컬럼을 줄여 보이는 작은 표를 열거나 닫는다 (툴바의 [컬럼] 버튼). 카드 보기면 열지 않고 false */
  toggleColumnMap(): boolean {
    const _before = this.settings
    const _part = (settings: GridSettings | null) => JSON.stringify([settings?.columns ?? null, settings?.freeze ?? null])
    const _items = (visible: boolean) => this.getColumns().filter((r) => r.visible === visible && isTableColumn(r.column)).map((r) => ({
      key: r.column.key,
      name: this.namedColumn(r.column).title,
      group: groupOf(r)[0] ?? '',
      width: typeof r.width === 'number' ? r.width : undefined,
      canHide: r.column.hideable !== false && !isSelectColumn(r.column),
      column: r.column as CombGridColumn<any>,
    }))
    const _result = this.view.toggleColumnMap({
      texts: () => this.texts,
      shown: () => _items(true),
      hidden: () => _items(false),
      sample: (column) => {
        if (!this.arrangedRows.length || (column.type ?? 'data') !== 'data') return ''
        return isNumeric(column) ? formatValue(column, cellValue(column, this.arrangedRows[0])) : this.copyTextOf(this.arrangedRows[0], column)
      },
      freeze: () => this.getFreeze(),
      show: (key, on) => this.setColumnVisible(key, on),
      move: (key, beforeKey, freeze) => this.moveColumn(key, beforeKey, freeze),
      moveGroup: (firstKey, beforeKey) => this.moveGroup(firstKey, beforeKey),
      isFree: this.options.groupMove === 'free',
      isChanged: () => _part(this.settings) !== _part(_before),
      undo: () => {
        const { columns: _columns, freeze: _freeze, ...rest } = this.settings ?? { v: 1 as const }
        const _next: GridSettings = { ...rest, v: 1, ...(_before?.columns ? { columns: _before.columns } : {}), ...(_before?.freeze === undefined ? {} : { freeze: _before.freeze }) }
        this.saveSettings(Object.keys(_next).length > 1 ? _next : null)
        this.note('컬럼 창', '창을 열기 전으로 되돌림')
        this.render()
      },
      more: () => this.openSettings('columns'),
      closed: () => {
        if (this.isDestroyed) return
        this.note('컬럼 창', _part(this.settings) === _part(_before) ? '닫음 · 바꾼 것 없음' : '닫음 · 컬럼이나 고정을 바꿈')
        this.markColumnsSeen()
      },
    })
    if (_result === 'opened') this.note('컬럼 창', `엶 · 보이는 컬럼 ${_items(true).length}개, 숨긴 컬럼 ${_items(false).length}개`)
    return _result !== null
  }

  /**
   * 보기 설정 창 열기 (칸·보기·쪽 탭). start = 처음 탭 (기본 칸).
   * onlyColumns = 칸 탭만 (컬럼 고르기 창)
   */
  openSettings(start: SettingsTab = 'columns', onlyColumns = false): { close(): void } {
    const _paging = this.pagingOptions()
    // 취소하면 되돌릴 값 (바꾸면 바로 보이고, 저장해야 남는다)
    const _snapshot = { settings: this.settings, page: this.currentPage, tree: this.getTreeView(), version: this.settingsVersion, filters: this.getFilters() }
    const _showView = !onlyColumns && this.options.appearanceSettings !== false
    /** 세팅을 적용하기 전 이 표의 보기 설정과, 그때 창을 취소하면 돌아갈 보기 설정 (되돌리기용) */
    let _beforePreset: { appearance: TableAppearance | undefined; saved: TableAppearance | undefined } | null = null
    /** 세팅 적용·되돌리기는 바로 저장된다: 창을 취소해도 남게 되돌릴 값도 같이 바꾼다 */
    const _commitAppearance = (appearance: TableAppearance | undefined) => { _snapshot.settings = withAppearance(_snapshot.settings, appearance) }
    // 언어를 고르면: 표들이 다시 그려진 뒤 이 창을 새 언어로 다시 연다 (보기 탭)
    let _handle: { close(): void } | null = null
    let _offLocale: (() => void) | null = null
    const _cancel = () => _handle?.close()
    this.openWindows.add(_cancel)
    const _language = this.options.localePicker !== false && !this.options.locale && localePickable()
      ? {
          current: currentLocale(),
          choices: getLocales().map((l) => ({ code: l.code, name: l.name })),
          pick: (code: string) => {
            _offLocale?.()
            _offLocale = onLocaleChange(() => {
              _offLocale?.()
              _offLocale = null
              _handle?.close()
              if (!this.isDestroyed) this.openSettings('more')
            })
            pickLocale(code, (c) => {
              this.saveShared({ ...this.sharedAppearance, locale: c })
            })
          },
        }
      : undefined
    _handle = openSettingsDialog<R>({
      texts: this.store === noSettingsStore ? { ...this.texts, saveHint: this.texts.saveHintMemory } : this.texts,
      start,
      columns: {
        // 선택 컬럼(체크·라디오)은 개인 설정 대상이 아니다
        // 머리글이 빈 컬럼(단추 줄)은 창에서 이름이 보이게
        definitions: this.options.columns.filter((c) => !isSelectColumn(c)).map(this.namedColumn),
        current: this.getColumns().filter((r) => !isSelectColumn(r.column)).map((r) => ({ ...r, column: this.namedColumn(r.column) })),
        texts: this.texts,
        groupMove: this.options.groupMove,
        regroup: this.options.columnRegroup !== false && this.options.saveColumns !== 'width' && this.groupDepth() > 0,
        freeze: this.isFreezable() ? { count: this.getFreeze(), offset: this.getColumns().filter((r) => r.visible && isSelectColumn(r.column)).length, default: this.options.defaultFreeze } : undefined,
        headerRows: this.groupDepth() > 0 ? { value: this.getHeaderRows(), max: this.groupDepth() + 1 } : undefined,
        fit: this.options.resizable === false ? undefined : (key) => this.fitWidthOf(key),
        clip: () => this.appearance.cellText === 'clip',
        // 서버 페이징이면 지금 페이지만 더한 값이 전체 합계로 읽히므로, 개발자가 합계를 정한 컬럼만 고른다
        format: this.options.columnFormat === false ? undefined : { align: this.options.align, locale: this.options.locale, hasSummary: (column) => !!column.summary || _paging?.mode !== 'server' },
        preview: (columns, extra) => this.previewColumnSettings(columns, extra),
        cancelPreview: () => this.cancelColumnPreview(),
        apply: (columns, extra) => this.applyColumnSettings(columns, extra),
      },
      appearance: _showView
        ? {
            state: () => ({ table: this.settings?.appearance, shared: this.sharedAppearance, base: layerAppearance(this.options.defaultAppearance, this.sharedAppearance, undefined), now: this.appearance, uncolored: layerAppearance(this.options.defaultAppearance, this.sharedAppearance, this.settings?.appearance && { ...this.settings.appearance, colors: undefined }) }),
            themes: this.options.themes ?? THEMES,
            developerTheme: this.options.theme,
            freezable: this.options.freezable !== false,
            innerScrollByDefault: this.isInnerScrollByDefault(),
            pageScrollLimit: () => (this.isPageScrollOff() ? PAGE_SCROLL_LIMIT : 0),
            hasSummary: this.hasSummary(),
            rowFreezeByDefault: (this.options.defaultFreezeRows ?? 0) > 0,
            cardView: !!this.options.cardView || !!this.viewSet,
            // 보기 단추가 늘 나오는 그리드에는 "넓은 화면에서도 카드 단추" 줄이 필요 없다
            hasViews: !!this.viewSet,
            tools: () => this.pickableTools(),
            listedTools: [...(this.options.search ? ['search' as const] : []), ...this.listedTools()],
            hasToolbar: this.listedTools().length > 0 || !!this.options.toolbarStart || !!this.options.search,
            fallback: {
              striped: this.options.striped !== false,
              rowNumbers: !!this.options.rowNumbers,
              sortAlways: (this.sortIndicator ?? this.options.sortIndicator) === 'always',
              floatingHeader: this.settings?.floatingHeader ?? this.options.floatingHeader ?? true,
              pagingStyle: _paging?.style ?? 'block',
              fitMax: this.options.maxFitWidth ?? 600,
            },
            siteFontSize: this.view.siteFontSize(),
            change: (patch) => this.setAppearance(patch),
            paging: _paging ? { blockSize: _paging.blockSize ?? 10 } : undefined,
            editable: this.options.columns.some((c) => !!c.editable),
            hasConfirm: this.options.columns.some((c) => c.buttons?.some((b) => b.confirm && !b.confirmAlways)),
            mine: {
              text: () => JSON.stringify(this.currentLook()),
              apply: (text: string) => this.applyCopiedAppearance(text),
            },
            ...(_language ? { language: _language } : {}),
          }
        : undefined,
      presets: _showView
        ? {
            get: () => this.getPresets(),
            isFull: () => this.getPresets().presets.length >= PRESET_LIMIT,
            apply: (id) => {
              _beforePreset = { appearance: this.settings?.appearance, saved: _snapshot.settings?.appearance }
              this.applyPreset(id)
              _commitAppearance(this.settings?.appearance)
            },
            undo: () => {
              if (!_beforePreset) return
              this.setTableAppearance(_beforePreset.appearance)
              _commitAppearance(_beforePreset.saved)
              _beforePreset = null
            },
            save: (name, id) => void this.savePreset(name, id),
            rename: (id, name) => this.renamePreset(id, name),
            remove: (id) => this.removePreset(id),
            setDefault: (id) => this.setDefaultPreset(id),
          }
        : undefined,
      resetAll: onlyColumns ? undefined : () => this.resetAllSettings(),
      table: onlyColumns ? undefined : this.settingsTableTarget(),
      revert: () => this.revertSettings(_snapshot),
      closed: () => {
        this.openWindows.delete(_cancel)
        _offLocale?.()
        _offLocale = null
        this.markColumnsSeen()
      },
    })
    return _handle
  }

  /**
   * 합계 행 (화면 글자로): 칸 summary가 하나라도 있으면 지금 보이는 행(상단 고정 행 뺌)으로 계산한 행,
   * 그 아래에 호스트가 준 summaryRows. 보이는 칸 키 → 글자
   */
  private buildSummaryRows(): { label: string; cells: Record<string, string> }[] {
    const _columns = this.getVisibleDataColumns()
    const _result: { label: string; cells: Record<string, string> }[] = []
    if (_columns.some((c) => c.summary)) {
      const _isPinned = this.options.isPinned
      const _shown = this.treePageRows ?? this.grouped?.page.pageRows ?? this.arrangedRows
      const _rows = _isPinned ? _shown.filter((r) => !_isPinned(r)) : _shown
      const _cells: Record<string, string> = {}
      for (const _column of _columns) {
        if (!_column.summary) continue
        _cells[_column.key] = this.shownSummary(_column, formatSummary(_column, summarize(_column, _rows), typeof _column.summary === 'string' ? _column.summary : 'custom'))
      }
      _result.push({ label: this.texts.summaryLabel, cells: _cells })
    }
    for (const _row of this.options.summaryRows ?? []) {
      const _cells: Record<string, string> = {}
      for (const _column of _columns) if (_row.values[_column.key] !== undefined) _cells[_column.key] = this.shownSummary(_column, formatSummary(_column, _row.values[_column.key]))
      _result.push({ label: _row.label, cells: _cells })
    }
    return _result
  }

  // ------------------------------------------------------------------ 떠 있는 머리글

  /** 떠 있는 머리글: 사용자 선택 → 옵션 → 켬 */
  getFloatingHeader(): boolean {
    return this.appearance.floatingHeader ?? this.settings?.floatingHeader ?? this.options.floatingHeader ?? true
  }

  /** 사용자 선택으로 저장 (이 표의 보기 설정) */
  setFloatingHeader(on: boolean): void {
    this.setAppearance({ floatingHeader: on })
  }

  /** 칸 고정을 쓰는지: 개발자가 켰고 사용자가 끄지 않았으면 (기본 씀) */
  private isFreezable(): boolean {
    return this.options.freezable !== false && this.appearance.freezable !== false
  }

  /** 오른쪽 고정을 쓰는지. 왼쪽 고정과 따로 끌 수 있고, 꺼도 고정한 컬럼은 기억한다 */
  private isRightFreezable(): boolean {
    return this.options.freezable !== false && this.appearance.rightFreeze !== false
  }

  /** 행 고정을 쓰는지: 개발자가 켰고 사용자가 켰으면 (기본 안 씀, 개발자가 defaultFreezeRows를 주면 씀) */
  private isRowFreezable(): boolean {
    return this.options.freezable !== false && (this.appearance.rowFreeze ?? (this.options.defaultFreezeRows ?? 0) > 0)
  }

  /** 개발자가 표 안 스크롤로 정했는지 (height·maxHeight) */
  private isInnerScrollByDefault(): boolean {
    return this.options.height !== undefined || this.options.maxHeight !== undefined
  }

  /**
   * 행이 많아 사용자가 페이지 스크롤을 고를 수 없는지. 저장해 둔 선택도 따르지 않는다.
   * 거르기 전의 행 수로 정한다: 거른 결과로 정하면 거를 때마다 스크롤 방식이 바뀐다
   */
  private isPageScrollOff(): boolean {
    if (!this.isInnerScrollByDefault() || this.options.virtual === false) return false
    const _count = this.options.rows?.length ?? 0
    return (this.pagingOptions()?.mode === 'local' ? Math.min(_count, this.pageLength()) : _count) > PAGE_SCROLL_LIMIT
  }

  /** 사용자 스크롤 선택을 넣은 높이: 표 안이면 개발자 높이(없으면 화면에 맞춤), 페이지면 높이 없음 */
  private effectiveHeight(): { height?: number | string | 'fill'; maxHeight?: number | string } {
    const _mode = this.appearance.scrollMode
    if (_mode === 'page' && !this.isPageScrollOff()) return {}
    if (_mode === 'inner' && !this.isInnerScrollByDefault()) return { height: 'fill' }
    return { height: this.options.height, maxHeight: this.options.maxHeight }
  }

  // ------------------------------------------------------------------ 머리글 거르기

  /** 거르기 방식: 지정이 없으면 서버 쪽 넘김·서버 정렬(sortMode: 'server'를 직접 준 경우)이면 server */
  private filterModeOf(): 'local' | 'server' {
    if (this.options.filterMode) return this.options.filterMode
    return this.pagingOptions()?.mode === 'server' || this.options.sortMode === 'server' ? 'server' : 'local'
  }

  /** 걸려 있는 거르기 (칸 키 → 값) */
  getFilters(): GridFilters {
    return activeFilters(this.options.filters ?? this.ownFilters)
  }

  /** 거르기 바꾸기 (걸린 것만 남김). local이면 바로 다시 그리고, 쪽 넘김은 1쪽으로 */
  setFilters(filters: GridFilters): void {
    const _next = activeFilters(filters)
    if (JSON.stringify(_next) === JSON.stringify(this.getFilters())) return
    if (this.options.filters === undefined) {
      this.ownFilters = _next
      if (this.options.rememberFilters) this.saveSettings({ ...(this.settings ?? { v: 1 }), filters: _next })
    }
    this.currentPage = 1
    this.events.emit('filterChange', { filters: _next })
    this.options.onFilterChange?.(_next)
    if (this.options.filters === undefined) this.render()
  }

  /** 칸 하나 거르기 (null = 풀기) */
  setFilter(key: string, filter: ColumnFilter | null): void {
    const _next = { ...this.getFilters() }
    if (filter && isFilterActive(filter)) _next[key] = filter
    else delete _next[key]
    this.setFilters(_next)
  }

  clearFilters(): void {
    this.setFilters({})
  }

  /** 필터와 결과 내 검색으로 좁힌 행. 서버가 거르는 표면 받은 행 그대로 */
  private narrowRows(rows: R[], filters: GridFilters): R[] {
    if (this.filterModeOf() !== 'local') return rows
    const _rows = filterRows(rows, this.options.columns, filters, this.options.isPinned)
    const _text = this.getSearch()
    return _text ? searchRows(_rows, this.getVisibleDataColumns(), _text, this.options.isPinned) : _rows
  }

  /** 검색 칸이 보이는지: 개발자가 켰고 사용자가 숨기지 않았을 때 */
  private hasSearch(): boolean {
    return !!this.options.search && this.appearance.tools?.search !== false
  }

  /** 결과 내 검색어 (검색 칸이 안 보이면 늘 '') */
  getSearch(): string {
    return this.hasSearch() ? this.searchText : ''
  }

  /** 검색칸에 보일 것 (검색 칸이 없는 표는 null) */
  private searchView(): SearchView | null {
    const { search } = this.options
    if (!search || !this.hasSearch()) return null
    const _text = this.getSearch()
    const _isServer = this.filterModeOf() === 'server'
    const _recent = search === true ? undefined : search.recent
    return {
      text: _text,
      isServer: _isServer,
      result: _text && !_isServer ? this.texts.searchResult.replace('{n}', formatNumber(this.filteredRows.length)) : '',
      isEmpty: !_isServer && !this.filteredRows.length,
      recent: _recent === false ? null : { id: _recent ?? this.settingsId ?? null },
    }
  }

  /** 결과 내 검색: 앞의 검색어를 바꾼다 ('' = 풀기). local이면 바로 찾고, 페이지는 1페이지로 */
  setSearch(text: string): void {
    const _next = text.trim().replace(/\s+/g, ' ')
    if (!this.options.search || _next === this.searchText || (_next && !this.hasSearch())) return
    this.searchText = _next
    this.currentPage = 1
    this.events.emit('searchChange', { text: _next })
    this.options.onSearchChange?.(_next)
    this.render()
    this.view.toTop()
  }

  /** 거르기 줄을 보이는지: 도구 줄에 filter 단추가 있으면 사용자가 고른 대로(처음엔 걸린 거르기가 있을 때만), 없으면 늘 */
  isFilterRowShown(): boolean {
    const _isListed = this.listedTools().includes('filter')
    // 단추가 없는 표: 개발자가 안 적었으면 늘 보이고, 사용자가 단추를 뺐으면 줄도 숨는다
    if (!this.toolbarItems().includes('filter')) return !_isListed
    return this.settings?.filterRow ?? (!_isListed || Object.keys(this.getFilters()).length > 0)
  }

  /** 거르기 줄 보이기·숨기기 (사용자 설정에 저장) */
  toggleFilterRow(show = !this.isFilterRowShown()): void {
    this.saveSettings({ ...(this.settings ?? { v: 1 }), filterRow: show })
    this.render()
  }

  /** 개발자가 적은 단추 */
  private listedTools(): ToolbarItem[] {
    return this.options.toolbar === true ? ['settings'] : this.options.toolbar || []
  }

  /**
   * 사용자가 고를 수 있는 단추: 개발자가 적은 것 + 필터·한 줄로·컬럼·행 이동 (보는 방법만 바꾸는 것이라 늘 됨).
   * 엑셀·CSV는 일부러 뺀 화면이 있을 수 있어 개발자가 적었을 때만. 툴바가 없는 표는 없음
   */
  private toolChoices(): ToolbarItem[] {
    const _listed = this.listedTools()
    if (!_listed.length) return []
    const _more = (['filter', 'oneLine', 'columns', 'goRow'] as const).filter((item) => !_listed.includes(item) && (item !== 'filter' || this.options.columns.some((c) => !!c.filter)))
    const _at = _listed.indexOf('settings')
    const _all = _at < 0 ? [..._listed, ..._more] : [..._listed.slice(0, _at), ..._more, ..._listed.slice(_at)]
    return _all.filter((item) => {
      // 행 이동은 행 번호를 켠 표에서만
      if (item === 'goRow') return this.options.rowGo !== false && !!(this.appearance.rowNumbers ?? this.options.rowNumbers)
      if (item === 'addRow') return !this.options.readOnly && this.hasEditable
      if (item === 'addColumn') return !this.options.readOnly && !!this.options.columnAdd
      return true
    })
  }

  /** 설정의 [툴바 버튼]에 나오는 것. 창을 연 채로 행 번호를 켜고 끄면 달라진다 */
  private pickableTools(): PickableTool[] {
    return [...(this.options.search ? ['search' as const] : []), ...this.toolChoices().filter((item): item is Exclude<PickableTool, 'search'> => item !== 'settings' && (item !== 'filter' || this.options.columns.some((c) => !!c.filter)))]
  }

  /** 툴바에 보일 단추. 단추를 뺀 뒤에 호스트가 필터를 걸면 그동안은 필터 단추를 보인다 (안 보이는 조건으로 행이 빠지지 않게) */
  private toolbarItems(): ToolbarItem[] {
    const _listed = this.listedTools()
    const _picked = this.appearance.tools ?? {}
    return this.toolChoices().filter((item) => {
      if (item === 'settings') return true
      if (item === 'addRow' && !this.canAddRow) return false
      if (item === 'addColumn' && !this.canAddColumn) return false
      if (item === 'filter' && _listed.includes(item) && Object.keys(this.getFilters()).length) return true
      return _picked[item] ?? _listed.includes(item)
    })
  }

  /** 화면에 줄 거르기 상태 (거를 칸이 없으면 null) */
  private buildFilterState(): { shown: boolean; kinds: Record<string, FilterKind>; values: GridFilters; count: number; result: string } | null {
    const _kinds: Record<string, FilterKind> = {}
    for (const column of this.getVisibleDataColumns()) {
      const _kind = filterKindOf(column)
      if (_kind) _kinds[column.key] = _kind
    }
    if (!Object.keys(_kinds).length) return null
    const _values = this.getFilters()
    const _count = Object.keys(_values).length
    const _local = this.filterModeOf() === 'local'
    return {
      shown: this.isFilterRowShown(),
      kinds: _kinds,
      values: _values,
      count: _count,
      result: _count && _local ? this.texts.filterResult.replace('{n}', formatNumber(this.filteredRows.length)) : '',
    }
  }

  // ------------------------------------------------------------------ 엑셀·CSV 저장

  /** 저장할 행 기본값: 그리드가 가진 행 전부 (local 쪽 넘김이면 모든 쪽, 전체 정렬이면 정렬한 순서) */
  private exportRowsDefault(): R[] {
    const _paging = this.pagingOptions()
    if (this.treePageRows) {
      // 트리 보기: 접은 자식도 넣고 트리 순서로. 그리드가 쪽을 나누면 모든 쪽
      if (_paging?.mode !== 'local') return this.treePageRows
      const _index = this.filteredRows === this.options.rows ? this.treeIndex() : buildTreeIndex(this.filteredRows, this.rowKeyOf, this.treeParentOf)
      const _sort = this.getSort()
      const _mode = this.options.sortMode ?? 'server'
      const _sortSiblings = (_mode === 'page' || _mode === 'client') && _sort.length ? (list: R[]) => this.sortedRows(list, _sort) : undefined
      return flattenTree(_index, this.rowKeyOf, _sortSiblings ? { sortSiblings: _sortSiblings } : {})
    }
    // 행 묶음: 접은 묶음의 행도, 그리드가 페이지를 나누면 모든 페이지
    if (this.grouped) return [...this.grouped.pinned, ...groupedRows(this.grouped.groups)]
    if (_paging?.mode !== 'local') return this.arrangedRows
    const _rows = this.filteredRows
    const _sort = this.getSort()
    return this.options.sortMode === 'client' && _sort.length ? this.sortedRows(_rows, _sort) : _rows
  }

  /** 파일 이름 (확장자 없음) */
  private exportFileName(): string {
    const _name = this.options.excel?.fileName
    const _text = typeof _name === 'function' ? _name() : _name
    if (_text) return _text
    const _now = new Date()
    const _day = `${_now.getFullYear()}${String(_now.getMonth() + 1).padStart(2, '0')}${String(_now.getDate()).padStart(2, '0')}`
    return `${this.texts.exportFileName}_${_day}`
  }

  /**
   * 저장할 표 (보이는 그대로). rows를 주지 않으면 그리드가 가진 행.
   * 화면 폭·머리글 색은 지금 그려진 표에서 읽는다
   */
  getExportTable(rows?: R[]): ExportTable {
    const _visible = this.getVisibleDataColumns()
    const { rows: _rows, rowGroups: _rowGroups } = this.exportGroups(rows ?? this.exportRowsDefault(), _visible)
    const _colors = this.view.headerColors()
    const _fileName = this.exportFileName()
    // 합계 행: 칸 summary(저장하는 행 기준으로 다시 계산) + 호스트 summaryRows
    const _summaries: { label: string; values: Record<string, unknown>; texts: Record<string, string> }[] = []
    if (_visible.some((c) => c.summary)) {
      const _isPinned = this.options.isPinned
      const _base = _isPinned ? _rows.filter((r) => !_isPinned(r)) : _rows
      const _values: Record<string, unknown> = {}
      const _texts: Record<string, string> = {}
      for (const column of _visible) {
        if (!column.summary) continue
        const _value = summarize(column, _base)
        _values[column.key] = _value
        _texts[column.key] = formatSummary(column, _value, typeof column.summary === 'string' ? column.summary : 'custom')
      }
      // 화면의 페이지 합계와 달리 저장 행 전체의 합계다
      _summaries.push({ label: rows || this.pagingOptions()?.mode === 'local' ? this.texts.exportSummaryLabel : this.texts.summaryLabel, values: _values, texts: _texts })
    }
    for (const summary of this.options.summaryRows ?? []) {
      const _texts: Record<string, string> = {}
      for (const column of _visible) if (summary.values[column.key] !== undefined) _texts[column.key] = formatSummary(column, summary.values[column.key])
      _summaries.push({ label: summary.label, values: summary.values, texts: _texts })
    }
    // 트리 보기: 행마다 깊이(엑셀 개요·들여쓰기)
    const _treeIndex = this.treePageRows ? this.treeIndex() : null
    const _treeKey = this.options.tree?.column && _visible.some((c) => c.key === this.options.tree!.column) ? this.options.tree.column : _visible.find((c) => (c.type ?? 'data') === 'data')?.key
    return buildExportTable({
      groupLevels: this.getHeaderRows() - 1,
      groups: Object.fromEntries(this.getColumns().flatMap((r) => (r.group ? [[r.column.key, r.group]] : []))),
      ...(_treeIndex ? { rowLevels: _rows.map((r) => _treeIndex.level.get(this.rowKeyOf(r)) ?? 0), ...(_treeKey ? { treeColumnKey: _treeKey } : {}) } : {}),
      layout: {
        fileName: _fileName,
        sheetName: this.options.excel?.sheetName ?? _fileName,
        // 넘기는 칸(_visible)에는 선택 칸이 없으므로 고정 수에서도 뺀다
        freeze: this.isFreezable() ? Math.max(0, this.getFreeze() - this.getColumns().filter((r) => r.visible && isSelectColumn(r.column)).length) : 0,
        sort: this.getSort(),
        ...(this.grouped ? { groupBy: this.grouped.columns.map((c) => c.key) } : {}),
        ...(_colors.fill ? { headerFill: _colors.fill } : {}),
        ...(_colors.color ? { headerColor: _colors.color } : {}),
      },
      // 합치기는 화면과 같게: 사용자가 껐으면 칸마다 값, 고칠 수 없는 표(readOnly)면 editable 칸도 합친다
      columns: _visible.map((c) => (c.mergeSame ? { ...c, mergeSame: this.isMerged(), editable: this.hasEdit && c.editable } : c)),
      allColumns: this.options.columns,
      // 화면 폭은 글자 크기 비율만큼 늘어 있으므로 파일에는 보통 크기 기준으로
      widths: { ...this.widthsFromSettings(), ...Object.fromEntries(Object.entries(this.view.columnWidths()).map(([k, w]) => [k, Math.round(w / this.fontScale())])) },
      rows: _rows,
      ...(_rowGroups ? { rowGroups: _rowGroups } : {}),
      treeSumOf: this.treeSumOf,
      summaryRows: _summaries,
    })
  }

  /** 지금 보는 모양만 (서버 생성용: 검색 조건과 함께 서버로 보낸다) */
  getExportLayout(): ExportLayout {
    return exportLayoutOf(this.getExportTable([]))
  }

  /** 엑셀(xlsx) 저장. 서버 생성(excel.onExport)이면 모양만 넘긴다 */
  exportExcel(options?: { rows?: R[]; fileName?: string }): Promise<void> {
    return this.runExport('xlsx', options)
  }

  /** CSV 저장 (UTF-8 BOM, 엑셀에서 바로 열림) */
  exportCsv(options?: { rows?: R[]; fileName?: string }): Promise<void> {
    return this.runExport('csv', options)
  }

  private isExporting = false
  private async runExport(format: 'xlsx' | 'csv', options?: { rows?: R[]; fileName?: string }): Promise<void> {
    if (this.isExporting) return
    const _tool = format === 'xlsx' ? 'excel' : 'csv'
    this.isExporting = true
    this.view.setToolBusy(_tool, true)
    try {
      const _excel = this.options.excel
      if (_excel?.onExport && !options?.rows) {
        const _layout = this.getExportLayout()
        if (options?.fileName) { _layout.fileName = options.fileName; _layout.sheetName = _excel.sheetName ?? options.fileName }
        this.view.showToast(this.texts.exporting)
        await _excel.onExport(_layout, format)
        return
      }
      let _rows = options?.rows
      if (!_rows && _excel?.rows) {
        this.view.showToast(this.texts.exporting)
        _rows = await _excel.rows()
      }
      const _table = this.getExportTable(_rows)
      if (options?.fileName) { _table.fileName = options.fileName; if (!_excel?.sheetName) _table.sheetName = options.fileName }
      const _name = `${_table.fileName}.${format}`
      if (format === 'csv') {
        this.view.download(toCsv(_table), _name, 'text/csv;charset=utf-8')
      } else {
        if (_table.body.length > 3000) this.view.showToast(this.texts.exporting)
        const _bytes = await toXlsx(_table)
        this.view.download(_bytes as BlobPart, _name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      }
      this.view.showToast(this.texts.exported.replace('{name}', _name))
    } catch (error) {
      // 호스트(서버 생성·rows)가 던진 문구가 있으면 그대로 보인다 (예: "조건을 좁혀 주세요")
      console.error(error)
      this.view.showToast(error instanceof Error && error.message ? error.message : this.texts.exportFailed)
    } finally {
      this.isExporting = false
      if (!this.isDestroyed) this.view.setToolBusy(_tool, false)
    }
  }

  /** 사용자 설정·칸 정의의 숫자 폭 (표가 안 그려진 좁은 화면에서 쓸 값) */
  private widthsFromSettings(): Record<string, number> {
    const _result: Record<string, number> = {}
    for (const resolved of this.getColumns()) {
      const _width = resolved.width ?? resolved.column.width
      if (typeof _width === 'number') _result[resolved.column.key] = _width + 21
    }
    return _result
  }

  // ------------------------------------------------------------------ 쪽 넘김 (paging)

  /** paging 옵션을 다듬은 값 (없으면 null) */
  private pagingOptions(): (PagingOptions & { mode: 'local' | 'server'; pageSizes: number[] }) | null {
    const _raw = this.options.paging
    if (!_raw) return null
    const _options: PagingOptions = _raw === true ? {} : _raw
    const _sizes = (_options.pageSizes?.length ? _options.pageSizes : [20, 50, 100]).filter((n) => Number.isInteger(n) && (n > 0 || (n === 0 && _options.mode !== 'server')))
    // 기본값 pageSize가 목록에 없으면 목록에 넣는다 (안 그러면 콤보가 다른 값을 보인다)
    const _size = _options.pageSize
    if (_size !== undefined && Number.isInteger(_size) && (_size > 0 || (_size === 0 && _options.mode !== 'server')) && !_sizes.includes(_size)) {
      _sizes.push(_size)
      _sizes.sort((a, b) => a - b)
    }
    return { ..._options, mode: _options.mode ?? 'local', pageSizes: _sizes.length ? _sizes : [20] }
  }

  /** 지금 쪽 (1부터) */
  getPage(): number {
    const _paging = this.pagingOptions()
    if (_paging?.mode === 'server' && _paging.page !== undefined) return Math.max(1, _paging.page)
    return this.currentPage
  }

  /** 쪽 옮기기. 없는 쪽이면 첫 쪽·마지막 쪽으로 맞춘다. server면 pageChange만 알리고(호스트가 불러 넣음), local이면 바로 다시 그린다 */
  setPage(page: number): void {
    const _paging = this.pagingOptions()
    if (!_paging) return
    const _total = _paging.mode === 'local' ? this.localTotal : _paging.total ?? 0
    // 건수를 모르면(아직 안 불러왔거나 total을 안 줌) 마지막 쪽을 알 수 없어 받은 값 그대로
    const _next = Math.max(1, Math.min(Math.floor(page), _total > 0 ? this.countPages(_paging, _total).pages : Infinity))
    const _same = _next === this.getPage()
    if (_same && !_paging.activeReload) return
    this.currentPage = _next
    this.emitPageChange()
    if (_paging.mode === 'local' || _paging.page === undefined) this.render()
  }

  /** 한 쪽 행 수: 사용자 설정(개발자가 정한 목록 안에 있을 때) → 옵션 pageSize → 목록 첫 값. 0 = 전체 (paging을 안 써도 0) */
  getPageSize(): number {
    const _paging = this.pagingOptions()
    if (!_paging) return 0
    const _saved = this.settings?.pageSize
    const _size = _saved !== undefined && _paging.pageSizes.includes(_saved) ? _saved : _paging.pageSize ?? _paging.pageSizes[0]
    return _size || !this.isTooManyCards() ? _size : _paging.pageSizes.find((n) => n > 0) ?? 0
  }

  /** 쪽 계산에 쓰는 한 쪽 행 수 (전체면 아주 큰 수) */
  private pageLength(): number {
    return this.getPageSize() || Number.MAX_SAFE_INTEGER
  }

  /** 카드는 보이는 것만 그리지 않는다: 행이 많으면 전체를 골라 두었어도 쪽으로 나눈다 */
  private isTooManyCards(): boolean {
    if ((this.options.rows?.length ?? 0) <= CARD_LIMIT) return false
    const _width = this.cardWidth()
    if (!_width) return false
    return (this.view.isNarrowerThan(_width) ? this.getView() : this.getWideView()) !== 'table'
  }

  /** 이보다 좁으면 카드로 보이는 폭 (0 = 카드 보기 없음) */
  private cardWidth(): number {
    return typeof this.options.cardView === 'number' ? this.options.cardView : this.options.cardView || this.viewSet ? 600 : 0
  }

  /** 한 쪽 행 수 바꾸기 (사용자 설정으로 저장, 1쪽으로) */
  setPageSize(size: number): void {
    const _paging = this.pagingOptions()
    if (!_paging || !_paging.pageSizes.includes(size)) return
    this.saveSettings({ ...(this.settings ?? { v: 1 }), pageSize: size })
    this.currentPage = 1
    this.emitPageChange()
    if (_paging.mode === 'local' || _paging.page === undefined) this.render()
  }

  /** 쪽 넘김 모양 (사용자 설정 → 옵션 → block) */
  getPagingStyle(): PagingStyle {
    return this.appearance.pagingStyle ?? this.pagingOptions()?.style ?? 'block'
  }

  setPagingStyle(style: PagingStyle): void {
    this.setAppearance({ pagingStyle: style })
  }

  private emitPageChange(): void {
    const _payload = { page: this.currentPage, pageSize: this.getPageSize() }
    this.events.emit('pageChange', _payload)
    this.options.onPageChange?.(_payload.page, _payload.pageSize)
  }

  /** 전체 쪽 수와, 제한(limit.pages)을 넣어 갈 수 있는 쪽 수 */
  private countPages(paging: PagingOptions, total: number): { allPages: number; pages: number } {
    // 행 묶음: 접은 묶음은 한 줄로 세어 나눈다 (건수 글자는 행 수 그대로)
    const _units = paging.mode === 'local' && this.grouped ? this.grouped.page.units : total
    const _allPages = Math.max(1, Math.ceil(_units / this.pageLength()))
    const _limit = paging.limit?.pages
    return { allPages: _allPages, pages: _limit !== undefined ? Math.max(1, Math.min(_allPages, _limit)) : _allPages }
  }

  /** 표 아래 쪽 넘김 줄에 줄 값 (paging이 없거나 0건이면 null = 숨김) */
  private buildPagerModel(): PagerModel | null {
    const _paging = this.pagingOptions()
    if (!_paging) return null
    const _total = _paging.mode === 'local' ? this.localTotal : Math.max(0, _paging.total ?? (this.options.rows ?? []).length)
    if (_total <= 0) return null
    const _size = this.getPageSize()
    const _limitCount = _paging.limit?.count
    const _overCount = _limitCount !== undefined && _total > _limitCount
    const { allPages: _allPages, pages: _pages } = this.countPages(_paging, _total)
    const _t = this.texts
    return {
      page: Math.min(this.getPage(), _pages),
      pages: _pages,
      pageSize: _size,
      pageSizes: this.isTooManyCards() ? _paging.pageSizes.filter((n) => n > 0) : _paging.pageSizes,
      style: this.getPagingStyle(),
      blockSize: _paging.blockSize ?? 10,
      totalText: _overCount ? _t.pagerOver.replace('{n}', formatNumber(_limitCount!)) : _t.pagerTotal.replace('{n}', formatNumber(_total)),
      overLimit: _overCount || _allPages > _pages,
      hasLimitAction: !!_paging.onLimit,
      activeReload: !!_paging.activeReload,
      texts: _t,
    }
  }

  /** 사용자가 컬럼 설정을 저장한 뒤에 새로 생긴 칸의 키 (고르기 창을 열어 보면 비워진다) */
  getNewColumns(): string[] {
    return this.getColumns().filter((r) => r.isNew && !isSelectColumn(r.column)).map((r) => r.column.key)
  }

  /** 새 칸을 "본 것"으로: 지금 화면 그대로(새 칸은 숨김이면 숨김으로) 설정에 넣어 저장. 고르기 창이 닫힐 때 부른다 */
  private markColumnsSeen(): void {
    if (!this.getNewColumns().length || !this.settings) return
    this.saveSettings({ ...this.settings, columns: toColumnSettings(this.getColumns()) })
    this.render()
  }

  // ------------------------------------------------------------------ 데이터그리드 편집

  /** 지금 행 (편집 반영) */
  getRows(): R[] {
    return [...(this.options.rows ?? [])]
  }

  /** 칸 하나를 글자로 고친다 (붙여넣기·편집창과 같은 형식 변환·검사) */
  setCellText(cell: CellAddress, text: string): void {
    this.editCell(cell, text)
  }

  /** 행 추가 (기본: 끝에 새 행). 추가한 행의 키를 돌려준다 */
  addRow(row?: R, index?: number): string {
    const _rows = [...(this.options.rows ?? [])]
    const _row = row ?? this.buildNewRow(_rows)
    _rows.splice(index ?? _rows.length, 0, _row)
    this.openGroupsOf(_row)
    this.commitRows(_rows, 'add')
    return this.rowKeyOf(_row)
  }

  /**
   * 행 지우기 (키 목록). 트리면 자손도 함께 지운다(부모 없이 남지 않게) — keepChildren: true면 자식은 남아 맨 위 행이 된다.
   * 사용자에게 물으려면 먼저 getDescendantKeys로 자손 수를 본다
   */
  removeRows(keys: string[], options: { keepChildren?: boolean } = {}): void {
    const _drop = new Set(keys)
    if (this.options.tree && !options.keepChildren) {
      const _index = this.treeIndex()
      for (const key of keys) for (const k of descendantKeys(_index, this.rowKeyOf, key)) _drop.add(k)
    }
    const _rows = (this.options.rows ?? []).filter((r) => !_drop.has(this.rowKeyOf(r)))
    if (_rows.length === (this.options.rows ?? []).length) return
    for (const key of _drop) this.kept.delete(key)
    this.commitRows(_rows, 'remove')
  }

  /** 되돌리기 (Ctrl+Z) */
  undo(): boolean {
    const _prev = this.undoStack.pop()
    if (!_prev) return false
    this.redoStack.push(this.options.rows ?? [])
    this.applyRows(_prev, 'undo')
    return true
  }

  /** 다시 하기 (Ctrl+Y) */
  redo(): boolean {
    const _next = this.redoStack.pop()
    if (!_next) return false
    this.undoStack.push(this.options.rows ?? [])
    this.applyRows(_next, 'redo')
    return true
  }

  /**
   * 모든 행 검사 (아직 안 채운 빈 줄은 건너뜀). 틀린 칸을 표시하고, 첫 칸으로 옮긴다.
   * 저장 전에 부르고, 결과가 비어 있지 않으면 저장하지 않는다 (서버도 다시 검사할 것).
   * 올리는 중이거나 올리지 못한 이미지가 있는 칸도 함께 돌려준다
   */
  validate(): CellError[] {
    return this.showInvalid([...this.revalidateAll(), ...this.images.pendingErrors()])
  }

  /** 검사 결과를 그리고 첫 틀린 칸으로 옮긴다 */
  private showInvalid(list: CellError[]): CellError[] {
    this.render()
    if (list.length) this.focusCell(list[0])
    this.view.announce(list.length ? `${this.texts.liveErrors.replace('{n}', String(list.length))}: ${list[0].message}` : this.texts.liveValid)
    return list
  }

  /**
   * 바깥(서버)에서 받은 오류를 칸에 표시한다. 저장 결과가 행별 오류를 돌려줄 때.
   * colKey가 없으면 그 행의 첫 고칠 수 있는 칸에 단다. 지금 오류는 지우고 이것으로 바꾼다.
   * 그 칸을 고치면 다시 검사해서 사라지고, validate()를 부르면 모두 새로 검사한다(서버 오류도 지워짐).
   * 표시한 오류 수를 돌려준다(행을 못 찾은 것은 뺌)
   */
  setErrors(list: { rowKey: string; colKey?: string; message: string }[]): number {
    this.errors.clear()
    const _keys = new Set((this.options.rows ?? []).map(this.rowKeyOf))
    const _columns = this.getVisibleDataColumns()
    const _firstEditable = (_columns.find((c) => c.editable) ?? _columns[0])?.key
    const _shown: CellError[] = []
    for (const _item of list) {
      const _rowKey = String(_item.rowKey)
      const _colKey = _item.colKey ?? _firstEditable
      if (!_keys.has(_rowKey) || !_colKey) continue
      const _id = cellId(_rowKey, _colKey)
      this.errors.set(_id, this.errors.has(_id) ? `${this.errors.get(_id)} / ${_item.message}` : _item.message)
      _shown.push({ rowKey: _rowKey, colKey: _colKey, message: _item.message })
    }
    this.render()
    if (_shown.length) this.focusCell(_shown[0])
    return _shown.length
  }

  /** 칸 오류 모두 지우기 */
  clearErrors(): void {
    if (!this.errors.size) return
    this.errors.clear()
    this.render()
  }

  /** 지금 칸 오류 모두 (화면 순서). 다른 페이지나 접은 행의 오류도 들어 있다 */
  getErrors(): CellError[] {
    const _result: CellError[] = []
    if (!this.errors.size) return _result
    const _columns = this.getVisibleDataColumns()
    const _keys = new Set([...this.errors.keys()].map((id) => id.split('\u0000')[0]))
    for (const _row of this.rowsInOrder()) {
      const _rowKey = this.rowKeyOf(_row)
      if (!_keys.has(_rowKey)) continue
      for (const _column of [..._columns, ...this.options.columns.filter((x) => !_columns.includes(x))]) {
        const _message = this.errors.get(cellId(_rowKey, _column.key))
        if (_message) _result.push({ rowKey: _rowKey, colKey: _column.key, message: _message })
      }
    }
    return _result
  }

  /** 처음(또는 acceptChanges) 뒤로 바뀐 행. 빈 새 줄은 added에서 뺀다 */
  getChanges(): RowChanges<R> {
    const _rows = this.options.rows ?? []
    const _currentKeys = new Set(_rows.map(this.rowKeyOf))
    const _added: R[] = []
    const _modified: R[] = []
    for (const _row of _rows) {
      const _old = this.baseline.get(this.rowKeyOf(_row))
      if (!_old) {
        if (!this.isBlankRow(_row)) _added.push(_row)
      } else if (_old !== _row && !shallowEqual(_old, _row)) _modified.push(_row)
    }
    const _removed = [...this.baseline.entries()].filter(([k]) => !_currentKeys.has(k)).map(([, r]) => r)
    return { added: _added, modified: _modified, removed: _removed }
  }

  /** 저장이 끝났을 때: 지금 행을 새 기준으로 (바뀐 행 표시가 사라짐) */
  acceptChanges(): void {
    this.resetBaseline()
    this.render()
  }

  // ------------------------------------------------------------------ 사용자가 더한 컬럼 (columnAdd)

  /** 사용자가 더한 컬럼 (저장했다가 옵션 addedColumns나 setAddedColumns로 다시 넣는다) */
  getAddedColumns(): AddedColumn[] {
    return (this.options.addedColumns ?? []).map((c) => ({ ...c }))
  }

  /** 저장해 둔 목록으로 바꾼다 (이벤트는 내지 않는다) */
  setAddedColumns(columns: AddedColumn[]): void {
    this.givenAdded = ''
    this.setOptions({ addedColumns: columns })
  }

  /** 컬럼을 더하고 키를 돌려준다. after = 이 컬럼 바로 뒤 (기본: 보이는 마지막 컬럼 뒤). 키를 안 주면 col1, col2 … */
  addColumn(column: { title: string; type?: AddedColumnType; key?: string; after?: string }): string {
    const _all = this.getColumns()
    if (column.key !== undefined && this.options.columns.some((c) => c.key === column.key)) throw new Error(`CombGrid: column key "${column.key}" is already used`)
    const _key = column.key ?? newColumnKey(this.options.columns, this.options.rows ?? [])
    const _after = column.after ?? _all.filter((r) => r.visible && isTableColumn(r.column) && (r.column.type ?? 'data') === 'data').pop()?.column.key
    this.applyAdded([...this.getAddedColumns(), ...normalizeAdded([{ key: _key, title: column.title, type: column.type, after: _after }])], 'add')
    return _key
  }

  /** 더한 컬럼의 이름을 바꾼다. 개발자가 정한 컬럼이면 false */
  renameColumn(key: string, title: string): boolean {
    const _list = this.getAddedColumns()
    const _column = _list.find((c) => c.key === key)
    if (!_column || _column.title === title) return false
    _column.title = title
    this.applyAdded(_list, 'rename')
    return true
  }

  /** 더한 컬럼을 지운다. 행에 적은 값은 행에 그대로 남는다. 개발자가 정한 컬럼이면 false */
  removeColumn(key: string): boolean {
    const _list = this.getAddedColumns()
    const _column = _list.find((c) => c.key === key)
    if (!_column) return false
    // 이 컬럼 뒤에 놓은 것은 이 컬럼의 앞 컬럼 뒤로
    this.applyAdded(_list.filter((c) => c !== _column).map((c) => (c.after === key ? { ...c, after: _column.after } : c)), 'remove')
    return true
  }

  private get canAddColumn(): boolean {
    return !!this.options.columnAdd && !this.isLocked
  }

  /** 편집 모드에서 편집을 시작한 뒤로 더한 컬럼이 달라졌는지 */
  private get isAddedChanged(): boolean {
    return !!this.editSession && JSON.stringify(this.editSession.added) !== JSON.stringify(this.getAddedColumns())
  }

  /** 호스트가 넘긴 addedColumns를 따를지. 따르면 그 목록, 지금 것을 그대로 두면 null */
  private takeAdded(patch: Partial<CombGridOptions<R>>, isLoad: boolean): AddedColumn[] | null {
    if (!('addedColumns' in patch)) return null
    const _given = JSON.stringify(patch.addedColumns ?? [])
    const _isSame = _given === this.givenAdded && !(isLoad && patch.addedColumns)
    this.givenAdded = _given
    const _next = normalizeAdded(patch.addedColumns)
    return _isSame || JSON.stringify(_next) === JSON.stringify(this.getAddedColumns()) ? null : _next
  }

  private applyAdded(next: AddedColumn[], reason: AddedColumnsReason): void {
    const _shown = () => this.getColumns().filter((r) => r.visible && isTableColumn(r.column)).map((r) => r.column.key)
    const _frozen = _shown().slice(0, this.getFreeze())
    const _own = new Set(next.map((c) => c.key))
    const _gone = new Set(this.getAddedColumns().map((c) => c.key).filter((k) => !_own.has(k)))
    this.options = { ...this.options, addedColumns: next }
    this.options.columns = this.expand(this.sourceColumns)
    // 저장한 컬럼 설정이 있으면 자리를 바로 적는다 ([컬럼] 버튼에 "새 컬럼" 점이 생기지 않게)
    if (this.settings?.columns) this.saveSettings({ ...this.settings, columns: toColumnSettings(this.getColumns().filter((r) => !r.isNew || _own.has(r.column.key))) })
    // 고정한 컬럼은 그대로 고정: 그 사이에 더하면 함께 고정하고, 지우면 그만큼 줄인다
    const _now = _shown()
    if (_frozen.length) this.setFreeze(Math.max(0, ..._frozen.map((k) => _now.indexOf(k) + 1)))
    // 없어진 컬럼에 걸린 필터와 정렬도 푼다
    const _filters = Object.entries(this.getFilters())
    if (_filters.some(([k]) => _gone.has(k))) this.setFilters(Object.fromEntries(_filters.filter(([k]) => !_gone.has(k))))
    const _sort = this.getSort()
    if (_sort.some((s) => _gone.has(s.key))) this.changeSort(_sort.filter((s) => !_gone.has(s.key)))
    if (this.activeCell && _gone.has(this.activeCell.colKey)) this.activeCell = this.cellAnchor = null
    for (const _id of [...this.errors.keys()]) if (_gone.has(_id.slice(_id.indexOf('\u0000') + 1))) this.errors.delete(_id)
    this.render()
    const _event = { columns: this.getAddedColumns(), reason }
    this.events.emit('addedColumnsChange', _event)
    this.options.onAddedColumnsChange?.(_event.columns, reason)
  }

  /** 머리글 ⋮ 메뉴의 컬럼 추가, 이름 바꾸기, 삭제 */
  private columnEditItems(column: CombGridColumn<R>): { label: string; run(): void }[] {
    if (!this.canAddColumn) return []
    const _texts = this.texts
    return [
      { label: _texts.columnAddRight, run: () => void this.askNewColumn(column.key) },
      ...(!this.getAddedColumns().some((c) => c.key === column.key) ? [] : [
        { label: _texts.columnRename, run: () => void this.askColumnName(column) },
        { label: _texts.columnRemove, run: () => void this.askColumnRemove(column) },
      ]),
    ]
  }

  private openColumnForm(heading: string, ok: string, column?: CombGridColumn<R>): Promise<{ title: string; type: AddedColumnType } | null> {
    const _t = this.texts
    return openColumnForm({
      heading, title: column?.title, used: this.options.columns.filter((c) => c.key !== column?.key).map((c) => c.title),
      texts: {
        name: _t.columnName, type: _t.columnType, empty: _t.columnNameEmpty, used: _t.columnNameUsed, ok, cancel: _t.confirmCancel,
        types: { text: _t.columnTypeText, number: _t.columnTypeNumber, date: _t.columnTypeDate, checkbox: _t.columnTypeCheck },
      },
    }, this.openWindows)
  }

  /** after가 없으면(툴바) 지금 칸의 컬럼 뒤, 그것도 없으면 맨 끝 */
  private async askNewColumn(after = this.activeCell?.colKey): Promise<void> {
    this.view.closeEditor(true)
    const _answer = await this.openColumnForm(this.texts.columnAddTitle, this.texts.columnAddOk)
    if (!_answer || this.isDestroyed || !this.canAddColumn) return
    const _key = this.addColumn({ ..._answer, after })
    const _rowKey = this.activeCell?.rowKey ?? (this.arrangedRows.length ? this.rowKeyOf(this.arrangedRows[0]) : undefined)
    if (_rowKey !== undefined) this.focusCell({ rowKey: _rowKey, colKey: _key })
  }

  private async askColumnName(column: CombGridColumn<R>): Promise<void> {
    const _answer = await this.openColumnForm(this.texts.columnRename, this.texts.columnRenameOk, column)
    if (_answer && !this.isDestroyed && this.canAddColumn) this.renameColumn(column.key, _answer.title)
  }

  /** 적은 값이 있으면 묻고 지운다 */
  private async askColumnRemove(column: CombGridColumn<R>): Promise<void> {
    this.view.closeEditor(true)
    const _count = (this.options.rows ?? []).filter((r) => { const _value = cellValue(column, r); return !isBlank(_value) && _value !== false }).length
    if (_count) {
      const _text = this.texts.columnRemoveAsk.replace('{name}', () => column.title).replace('{n}', formatNumber(_count))
      if (!await openConfirm(_text, { ok: this.texts.columnRemove, cancel: this.texts.confirmCancel, danger: true }, this.openWindows) || this.isDestroyed || !this.canAddColumn) return
    }
    this.removeColumn(column.key)
  }

  // ------------------------------------------------------------------ 편집 모드 (editMode)

  /** 편집 모드에서 편집 중인지. editMode를 켜지 않은 표는 늘 false */
  isEditing(): boolean {
    return !!this.editSession
  }

  /** 편집 시작 ([편집] 단추와 같다). 이미 편집 중이거나 편집 모드가 아니면 false */
  startEdit(): boolean {
    if (!this.options.editMode || this.options.readOnly || this.editSession) return false
    this.editSession = { rows: this.options.rows ?? [], errors: new Map(this.errors), moved: new Map(), added: this.getAddedColumns() }
    this.changeEditMode({ editing: true, reason: 'start' })
    return true
  }

  /**
   * 바뀐 행을 저장하고 편집을 마친다 ([저장] 단추와 같다). 바뀐 행에 틀린 칸이 있으면 그 칸으로 옮기고 false,
   * onEditSave가 저장하지 못했다고 알려도 false. onEditSave가 던진 오류는 그대로 던진다. 어느 때나 고친 내용은 남는다
   */
  async saveEdit(): Promise<boolean> {
    if (!this.editSession || this.isSavingEdit) return false
    this.view.closeEditor(true)
    const _changes = this.getChanges()
    if (this.isAddedChanged) _changes.columns = this.getAddedColumns()
    const _changed = new Set([..._changes.added, ..._changes.modified])
    // 바뀐 행만 본다: 손대지 않은 옛 행의 틀린 값 때문에 저장이 막히지 않게
    const _invalid = [...this.checkRows(this.rowsInOrder().filter((r) => _changed.has(r))), ...this.images.pendingErrors()]
    if (_invalid.length) { this.showInvalid(_invalid); return false }
    if (this.options.onEditSave && (_changed.size || _changes.removed.length || _changes.columns)) {
      this.isSavingEdit = true
      this.render()
      let _result: EditSaveResult
      try {
        _result = await this.options.onEditSave(_changes)
      } finally {
        this.isSavingEdit = false
        if (!this.isDestroyed) this.render()
      }
      // 기다리는 동안 표가 없어졌거나 편집 모드가 꺼졌으면 할 일이 없다
      if (this.isDestroyed || !this.editSession) return false
      if (Array.isArray(_result) && _result.length) this.setErrors(_result)
      if (_result === false || (Array.isArray(_result) && _result.length)) return false
    }
    this.editSession = null
    // 채우지 않은 새 줄은 저장한 것이 아니므로 보기에 남기지 않는다
    const _rows = this.options.rows ?? []
    const _filled = _rows.filter((r) => this.baseline.has(this.rowKeyOf(r)) || !this.isBlankRow(r))
    if (_filled.length < _rows.length) this.applyRows(_filled, 'remove')
    this.resetBaseline()
    this.changeEditMode({ editing: false, reason: 'save', changes: _changes })
    return true
  }

  /** 편집을 그만두고 시작하기 전 행으로 돌아간다. 묻지 않는다 ([취소] 단추는 바뀐 행이 있으면 묻는다) */
  cancelEdit(): boolean {
    const _session = this.editSession
    if (!_session || this.isSavingEdit) return false
    this.view.closeEditor(false)
    this.images.clear()
    const _isAddedChanged = this.isAddedChanged
    this.editSession = null
    if (_isAddedChanged) this.applyAdded(_session.added, 'cancel')
    if (this.options.rows !== _session.rows) this.applyRows(_session.rows, 'cancel', [], new Map([..._session.moved].map(([from, to]) => [to, from])))
    this.errors = _session.errors
    this.pruneErrors()
    this.changeEditMode({ editing: false, reason: 'cancel' })
    return true
  }

  private changeEditMode(event: CombGridEvents<R>['editModeChange']): void {
    // 되돌리기로 편집을 시작하기 전이나 저장한 뒤를 넘나들지 않게
    this.undoStack = []
    this.redoStack = []
    this.render()
    this.events.emit('editModeChange', event)
    this.options.onEditModeChange?.(event)
  }

  /** 편집 모드의 단추. 고칠 수 있는 컬럼이 없으면 없음 */
  private editButtons(): EditButtonView[] {
    if (!this.options.editMode || this.options.readOnly || !(this.hasEditable || this.options.columnAdd)) return []
    if (!this.editSession) return [{ name: 'start', label: this.texts.editStart }]
    return [
      { name: 'save', label: this.isSavingEdit ? this.texts.editSaving : this.texts.editSave, busy: this.isSavingEdit },
      { name: 'cancel', label: this.texts.editCancel, busy: this.isSavingEdit },
    ]
  }

  private async handleEditButton(name: EditButton): Promise<void> {
    if (name === 'start') { this.startEdit(); return }
    if (name === 'save') {
      try {
        await this.saveEdit()
      } catch (error) {
        console.error(error)
        if (!this.isDestroyed) this.view.showToast(this.texts.editSaveFailed)
      }
      return
    }
    this.view.closeEditor(true)
    const _changes = this.getChanges()
    const _count = _changes.added.length + _changes.modified.length + _changes.removed.length
    if (_count || this.isAddedChanged) {
      const _focus = document.activeElement as HTMLElement | null
      const _ok = await openConfirm(this.isAddedChanged ? this.texts.editCancelAskColumns : this.texts.editCancelAsk.replace('{n}', formatNumber(_count)), { ok: this.texts.editDiscard, cancel: this.texts.editKeep, danger: true }, this.openWindows)
      _focus?.isConnected && _focus.focus()
      if (!_ok || this.isDestroyed) return
    }
    this.cancelEdit()
  }

  /** 이미지 칸에서 올리는 중인 파일이 있는지 (저장 단추를 막을 때) */
  isUploading(): boolean {
    return this.images.isBusy()
  }

  /** 칸으로 옮기고 포커스 (보이게 스크롤). 접힌 묶음·트리 안이면 펼치고, 그리드가 나눈 다른 페이지에 있으면 그 페이지로 옮긴다 */
  focusCell(cell: CellAddress): void {
    this.activeCell = { rowKey: cell.rowKey, colKey: cell.colKey }
    this.cellAnchor = { ...this.activeCell }
    const _row = (this.options.rows ?? []).find((r) => this.rowKeyOf(r) === cell.rowKey)
    if (_row) this.revealRow(_row)
    this.render()
    this.events.emit('activeCellChange', { cell: this.getActiveCell() })
    this.view.focusActive()
  }

  /**
   * 행 번호로 이동. 번호는 화면에 보이는 행 번호이고, 다른 페이지의 번호면 그 페이지로 옮긴다 (서버가 나누면 그 페이지의 행이 들어온 뒤에 간다).
   * 갈 수 있는 번호를 넘으면 끝 번호로 간다. 행 번호를 끈 표이거나 갈 행이 없으면 false
   */
  goToRow(no: number): boolean {
    const _range = this.goRange()
    if (!_range || !Number.isFinite(no)) return false
    const _no = Math.min(_range.to, Math.max(_range.from, Math.floor(no)))
    const _paging = this.pagingOptions()
    const _page = _paging && this.isPagedByRow() ? Math.floor((_no - 1) / this.pageLength()) + 1 : this.getPage()
    this.goingTo = null
    if (_page !== this.getPage()) {
      if (_paging!.mode === 'server') this.goingTo = { no: _no, page: _page, rows: this.options.rows }
      this.setPage(_page)
      if (this.goingTo || _paging!.mode === 'server') return true
    }
    return this.showRowNumber(_no)
  }

  /** 서버가 나눈 다른 페이지로 가는 중: 그 페이지의 행이 들어오면 간다 */
  private goingTo: { no: number; page: number; rows: R[] | undefined } | null = null

  /** 페이지를 행 수로 나누는지 (트리와 행 묶음은 맨 위 행이나 묶음으로 나눠서 번호로 페이지를 알 수 없다) */
  private isPagedByRow(): boolean {
    return !this.grouped && !this.treePageRows
  }

  /** 지금 갈 수 있는 행 번호. 행 번호를 껐거나 표로 보고 있지 않으면 null */
  private goRange(): { from: number; to: number } | null {
    const _numbering = this.options.rowGo === false || this.view.isCards() ? null : this.rowNumbering()
    if (!_numbering) return null
    const _paging = this.pagingOptions()
    if (_paging && this.isPagedByRow()) {
      const _total = _paging.mode === 'server' ? _paging.total ?? 0 : this.localTotal
      if (_total > 0) return { from: 1, to: Math.min(_total, (_paging.limit?.pages ?? Infinity) * this.pageLength()) }
    }
    return this.arrangedRows.length ? { from: _numbering.offset + 1, to: _numbering.offset + this.arrangedRows.length } : null
  }

  /** 지금 페이지에 있는 번호의 행으로 */
  private showRowNumber(no: number): boolean {
    const _row = this.arrangedRows[no - 1 - (this.rowNumbering()?.offset ?? 0)]
    if (!_row) return false
    const _rowKey = this.rowKeyOf(_row)
    const _colKey = this.activeCell?.colKey ?? this.getVisibleDataColumns()[0]?.key
    if (_colKey !== undefined && !this.kept.has(_rowKey)) {
      this.activeCell = { rowKey: _rowKey, colKey: _colKey }
      this.cellAnchor = { ...this.activeCell }
      this.render()
      this.events.emit('activeCellChange', { cell: this.getActiveCell() })
    }
    this.view.goToRow(_rowKey)
    return true
  }

  /** 접힌 묶음·트리 조상을 펼치고, 그리드가 나눈 페이지면 이 행이 있는 페이지로 (필터로 빠진 행은 그대로) */
  private revealRow(row: R): void {
    let _top = row
    if (this.grouped) this.openGroupsOf(row)
    else if (this.treePageRows) {
      const { parent: _parent, byKey: _byKey } = this.treeIndex()
      for (let _key = _parent.get(this.rowKeyOf(row)); _key !== undefined; _key = _parent.get(_key)) {
        this.expandRow(_key, true)
        _top = _byKey.get(_key)!
      }
    }
    const _paging = this.pagingOptions()
    if (_paging?.mode !== 'local') return
    const _unit = this.grouped ? unitOfRow(this.grouped.pinned, this.grouped.groups, (key) => !this.isGroupOpen(key), row) : this.pagedRows.indexOf(_top)
    const _page = Math.floor(_unit / this.pageLength()) + 1
    if (_unit < 0 || _page === this.currentPage || _page > (_paging.limit?.pages ?? Infinity)) return
    this.currentPage = _page
    this.emitPageChange()
  }

  /**
   * 엑셀 복사 글 붙여넣기 (Ctrl+V가 부름). 활성 셀부터 채우고, 모자란 행은 만든다.
   * 머리글 줄을 같이 복사했으면 컬럼 이름(title·label·pasteAliases)으로 맞춘다
   */
  pasteText(text: string): PasteResult | null {
    if (!this.hasEdit) return null
    const _cells = parseTsv(text)
    if (!_cells.length) return null
    const _visible = this.getVisibleDataColumns()
    if (!_visible.length) return null
    const _start = this.activeCell && this.displayedRows.some((r) => this.rowKeyOf(r) === this.activeCell!.rowKey)
      ? this.activeCell
      : this.displayedRows.length ? { rowKey: this.rowKeyOf(this.displayedRows[0]), colKey: _visible[0].key } : null
    const _startCol = _start && _visible.some((c) => c.key === _start.colKey) ? _start.colKey : _visible[0].key
    const _plan = planPaste(_cells, this.options.columns as CombGridColumn<AnyRow>[], _visible.map((c) => c.key), _startCol)
    const _rows = [...(this.options.rows ?? [])]
    const _before = [..._rows]
    const _indexOf = new Map(_rows.map((r, i) => [this.rowKeyOf(r), i]))
    const _used = new Set(_indexOf.keys())
    const _startIndex = _start ? Math.max(0, this.displayedRows.findIndex((r) => this.rowKeyOf(r) === _start.rowKey)) : 0
    const _result: PasteResult = { rows: 0, added: 0, cells: 0, errors: 0, header: _plan.header, dropped: 0 }
    const _touched: { before: string; after: string }[] = []
    _plan.rows.forEach((line, i) => {
      let _index: number
      const _shown = this.displayedRows[_startIndex + i]
      if (_shown !== undefined) {
        _index = _indexOf.get(this.rowKeyOf(_shown))!
      } else {
        const _created = this.tryBuildNewRow(_used)
        if (!_created) { _result.dropped++; return }
        _rows.push(_created)
        _before.push(_created)
        _index = _rows.length - 1
        _result.added++
      }
      _result.rows++
      let _row = _rows[_index]
      const _rowKey = this.rowKeyOf(_row) // 키 칸도 붙이면 도중에 바뀐다: 오류는 처음 키로 적고 commitRows가 옮긴다
      line.forEach((text, j) => {
        const _key = _plan.keys[j]
        const _column = _key ? this.findColumn(_key) : undefined
        // 이미지 칸의 복사 글은 파일 이름이라 주소가 아니다
        if (!_column || isImageColumn(_column) || !this.canEdit(_row, _column)) return
        const _written = this.writeCell(_row, _column, text.trim())
        _row = _written.row
        this.setError(_rowKey, _column.key, _written.error)
        _result.cells++
      })
      _rows[_index] = _row
      _touched.push({ before: _rowKey, after: this.rowKeyOf(_row) })
      _used.add(this.rowKeyOf(_row))
      if (this.isUnfilledRow(_row, _rowKey)) this.clearRowErrors(_rowKey)
    })
    // 붙인 자리를 범위로 (고치기 전 키로 적으면 commitRows가 새 키로 옮긴다)
    const _mapped = _plan.keys.map((k) => _visible.findIndex((c) => c.key === k)).filter((i) => i >= 0)
    if (_touched.length && _mapped.length) {
      this.cellAnchor = { rowKey: _touched[0].before, colKey: _visible[Math.min(..._mapped)].key }
      this.activeCell = { rowKey: _touched[_touched.length - 1].before, colKey: _visible[Math.max(..._mapped)].key }
    }
    this.commitRows(_rows, 'paste', _before)
    _result.errors = _touched.reduce((n, k) => n + _visible.filter((c) => this.errors.has(cellId(k.after, c.key))).length, 0)
    this.events.emit('paste', _result)
    this.options.onPaste?.(_result)
    this.view.announce(this.texts.livePaste.replace('{rows}', String(_result.rows)) + (_result.errors ? ', ' + this.texts.liveErrors.replace('{n}', String(_result.errors)) : ''))
    return _result
  }

  /** Ctrl+V: 줄이 많으면(pastePreview) 미리보기에서 칸 맞춤을 보고 붙인다 */
  private pasteFromUser(text: string): void {
    const _preview = this.options.pastePreview
    const _limit = _preview === false ? 0 : typeof _preview === 'number' ? _preview : 100
    const _cells = _limit > 0 && this.hasEdit ? parseTsv(text) : []
    const _visible = this.getVisibleDataColumns()
    if (!_limit || _cells.length < _limit || !_visible.length || typeof document === 'undefined') { this.pasteText(text); return }
    const _startCol = this.activeCell && _visible.some((c) => c.key === this.activeCell!.colKey) ? this.activeCell.colKey : _visible[0].key
    const _plan = planPaste(_cells, this.options.columns as CombGridColumn<AnyRow>[], _visible.map((c) => c.key), _startCol)
    if (_plan.rows.length < _limit) { this.pasteText(text); return }
    openPastePreview(_cells, _plan, (k) => this.findColumn(k) as CombGridColumn<AnyRow> | undefined, this.texts, () => this.pasteText(text), () => this.view.focusActive(), this.openWindows)
  }

  /** 다시 그리기. 행 안의 값이나, 칸 함수(render·editable 등)가 보는 바깥 값을 직접 바꾼 뒤에 부른다 */
  refresh(): void {
    this.forgetRows()
    this.render()
  }

  /** 행 객체가 같아도 안의 값이 바뀌었을 수 있다: 그려 둔 행, 트리 순서, 재어 둔 폭을 버린다 */
  private forgetRows(): void {
    this.treeCache = null
    this.fitEpoch = { ...this.fitEpoch, rows: null }
    this.view.forgetRows()
  }

  destroy(): void {
    if (this.isDestroyed) return
    for (const _close of [...this.openWindows]) _close() // 열어 둔 창은 취소로 닫는다
    this.isDestroyed = true
    // 플러그인을 붙인 거꾸로 떼기 (하나가 실패해도 나머지는 뗌)
    for (const _dispose of [...this.plugins.values()].reverse()) {
      try {
        _dispose?.()
      } catch {
        // 플러그인 정리 실패는 무시
      }
    }
    this.plugins.clear()
    this.unsubscribeAppearance?.()
    this.unsubscribeLocale?.()
    this.images.destroy()
    this.view.destroy()
    this.events.clear()
  }

  // ------------------------------------------------------------------ 안쪽

  /** 화면 문구: 언어 파일(옵션 locale, 없으면 페이지 언어) 위에 옵션 texts */
  private get texts(): CombGridTexts {
    const _base = getLocale(this.options.locale).texts
    const _own = this.options.texts
    // 칸마다 부르므로 언어와 옵션이 그대로면 만든 것을 다시 쓴다
    if (this.textsCache?.base !== _base || this.textsCache.own !== _own) this.textsCache = { base: _base, own: _own, merged: { ..._base, ..._own } }
    return this.textsCache.merged
  }
  private textsCache: { base: CombGridTexts; own: Partial<CombGridTexts> | undefined; merged: CombGridTexts } | null = null

  private get selectedKeys(): string[] {
    return this.options.selected ?? this.ownSelected
  }

  private get selectionMode(): SelectionMode {
    const _select = this.options.select
    if (_select === 'row') return 'single'
    if (_select === 'rows') return 'multi'
    return selectionModeOf(this.options.columns)
  }

  private isSelectable = (row: R): boolean => this.options.isSelectable?.(row) ?? true

  /** 화면에 있는 선택 가능한 행 키 (화면 순서) */
  private getSelectableKeys(): string[] {
    return this.arrangedRows.filter(this.isSelectable).map(this.rowKeyOf)
  }

  /** rows가 바뀌면 없어진 행의 선택을 뺀다 (제어형·keepSelection이면 그대로) */
  private pruneSelection(): void {
    if (this.options.selected !== undefined || this.options.keepSelection || !this.ownSelected.length) return
    const _keys = new Set((this.options.rows ?? []).map(this.rowKeyOf))
    const _next = this.ownSelected.filter((k) => _keys.has(k))
    if (_next.length !== this.ownSelected.length) this.commitSelection(_next, false)
  }

  private commitSelection(next: string[], redraw = true): void {
    if (this.options.selected === undefined) this.ownSelected = next
    const _keys = new Set(next)
    const _rows = (this.options.rows ?? []).filter((r) => _keys.has(this.rowKeyOf(r)))
    this.events.emit('selectionChange', { keys: [...next], rows: _rows })
    this.options.onSelectionChange?.([...next], _rows)
    if (redraw && this.options.selected === undefined) this.render()
  }

  private handleActivate(cell: CellAddress, anchor: CellAddress): void {
    this.cellAnchor = { ...anchor }
    if (this.activeCell && this.activeCell.rowKey === cell.rowKey && this.activeCell.colKey === cell.colKey) return
    const _rowChanged = this.activeCell?.rowKey !== cell.rowKey
    this.activeCell = { ...cell }
    this.events.emit('activeCellChange', { cell: this.getActiveCell() })
    // select: 'row' — 방향키로 행을 옮기면 선택도 따라감
    if (_rowChanged && this.options.select === 'row') {
      const _row = this.displayedRows.find((r) => this.rowKeyOf(r) === cell.rowKey)
      if (_row && this.isSelectable(_row)) {
        this.anchorKey = cell.rowKey
        this.commitIfChanged(this.selectedKeys, [cell.rowKey])
      }
    }
  }

  // ---- 편집 안쪽

  private get editTexts(): EditTexts {
    const _texts = this.texts
    return {
      required: _texts.required, notNumber: _texts.notNumber, notMoney: _texts.notMoney, tooManyDecimals: _texts.tooManyDecimals, notInteger: _texts.notInteger,
      tooLong: _texts.tooLong, notDate: _texts.notDate, notOption: _texts.notOption, notBool: _texts.notBool,
    }
  }

  private canEdit = (row: R, column: CombGridColumn<R>): boolean => {
    if (this.isLocked || (column.type ?? 'data') !== 'data' || column.spark) return false
    // 트리 합계 칸: 자식이 있는 행은 합계를 보이므로 못 고친다
    if (column.treeSum && this.treePageRows && this.treeIndex().children.has(this.rowKeyOf(row))) return false
    const _editable = column.editable
    return typeof _editable === 'function' ? !!_editable(row) : !!_editable
  }

  /** 고칠 수 있는 컬럼이 하나라도 있는지 (없으면 게시판 목록: 편집 키·붙여넣기 없음) */
  private get hasEdit(): boolean {
    return !this.isLocked && this.hasEditable
  }

  private get hasEditable(): boolean {
    return this.options.columns.some((c) => !!c.editable && (c.type ?? 'data') === 'data')
  }

  /** 지금 고칠 수 없는 표: 읽기 전용이거나, 편집 모드인데 편집을 시작하지 않았거나 저장하는 중 */
  private get isLocked(): boolean {
    return !!this.options.readOnly || (!!this.options.editMode && (!this.editSession || this.isSavingEdit))
  }

  private findColumn(key: string): CombGridColumn<R> | undefined {
    return this.options.columns.find((c) => c.key === key)
  }

  private getVisibleDataColumns(): CombGridColumn<R>[] {
    return this.getColumns().filter((r) => r.visible && !isSelectColumn(r.column) && isTableColumn(r.column)).map((r) => r.column)
  }

  /** 편집창 글자 */
  private textOf(row: R, column: CombGridColumn<R>): string {
    if (column.editText) return column.editText(row)
    return valueText(cellValue(column, row))
  }

  /** 복사 글 (화면에 보이는 모양: 선택 목록은 이름, 체크는 Y/N) */
  private copyTextOf(row: R, column: CombGridColumn<R>): string {
    if (column.type === 'button') return ''
    const _treeSum = this.treeSumOf(row, column)
    if (_treeSum !== undefined) return String(_treeSum)
    const _value = cellValue(column, row)
    if (column.editor === 'select') return optionLabel(column as CombGridColumn<AnyRow>, _value)
    if (column.editor === 'checkbox' && typeof _value === 'boolean') return _value ? 'Y' : 'N'
    if (isImageColumn(column)) return imageText(_value)
    if (column.spark) return sparkText(_value)
    if (column.editText) return column.editText(row)
    return valueText(_value)
  }

  /** 글자 → 새 행 (형식 변환·검사). 컬럼 key가 곧 필드 이름이고, 아니면 setValue를 쓴다 */
  private writeCell(row: R, column: CombGridColumn<R>, text: string): { row: R; error?: string } {
    if (column.setValue) return this.finishRow(row, column, column.setValue(row, text))
    const _converted = convertText(column as CombGridColumn<AnyRow>, text, this.editTexts)
    if (column.editor === 'checkbox' && typeof _converted.value === 'boolean') {
      // 값이 온 모양(Y/N, 1/0)대로 돌려준다. 빈 칸이면 같은 컬럼의 다른 행을 본다
      const _now = cellValue(column, row)
      const _sample = isBlank(_now) ? (this.options.rows ?? []).map((r) => cellValue(column, r)).find((v) => !isBlank(v)) : _now
      _converted.value = boolLike(_sample, _converted.value)
    }
    return this.finishRow(row, column, { [column.key]: _converted.value } as Partial<R>, _converted.error)
  }

  /** 바뀐 필드를 얹은 새 행 + 검사 */
  private finishRow(row: R, column: CombGridColumn<R>, patch: Partial<R>, error?: string): { row: R; error?: string } {
    const _texts = this.editTexts
    const _next: R = { ...row, ...patch }
    let _error = error
    _error ??= checkValue(column, cellValue(column, _next), _next, _texts)
    if (_error === _texts.required && this.isUnfilledRow(_next, this.rowKeyOf(row))) _error = undefined // 아직 안 채운 줄은 필수 검사 안 함
    // 고친 행은 새 객체라 임시 키를 옮겨 준다
    if (isEmptyKey(this.rawKeyOf(row))) Object.assign(_next as object, { [TEMP_KEY]: this.rowKeyOf(row) })
    return { row: _next, error: _error }
  }

  private isBlankRow(row: R): boolean {
    const _columns = this.options.columns.filter((c) => (c.type ?? 'data') === 'data' && c.editable)
    return _columns.length > 0 && _columns.every((c) => isBlank(cellValue(c, row)) || (c.editor === 'checkbox' && boolOf(c as CombGridColumn<AnyRow>, cellValue(c, row)) === false))
  }

  /** 아직 안 채운 줄: 빈 새 줄이나 처음부터 비어 있던 줄. 값이 있던 행을 모두 비운 것은 고친 행이라 검사한다 */
  private isUnfilledRow(row: R, rowKey: string): boolean {
    if (!this.isBlankRow(row)) return false
    const _old = this.baseline.get(rowKey)
    return !_old || this.isBlankRow(_old)
  }

  private setError(rowKey: string, colKey: string, message: string | undefined): void {
    if (message) this.errors.set(cellId(rowKey, colKey), message)
    else this.errors.delete(cellId(rowKey, colKey))
  }

  private clearRowErrors(rowKey: string): void {
    const _prefix = `${rowKey}\u0000`
    for (const _key of [...this.errors.keys()]) if (_key.startsWith(_prefix)) this.errors.delete(_key)
  }

  private pruneErrors(): void {
    if (!this.errors.size) return
    const _keys = new Set((this.options.rows ?? []).map(this.rowKeyOf))
    for (const _key of [...this.errors.keys()]) if (!_keys.has(_key.split('\u0000')[0])) this.errors.delete(_key)
  }

  /** 모든 행 다시 검사 */
  private revalidateAll(): CellError[] {
    this.errors.clear()
    return this.checkRows(this.rowsInOrder())
  }

  /** 가진 행 모두를 화면 순서로 (다른 페이지와 접은 행도). 필터에 걸려 빠진 행은 맨 뒤 */
  private rowsInOrder(): R[] {
    const _left = new Set(this.options.rows ?? [])
    // 그리기 전이면 화면 순서에 고치기 전 행이 섞여 있다: 지금 가진 행만 쓴다
    const _shown = this.exportRowsDefault().filter((row) => _left.delete(row))
    return [..._shown, ..._left]
  }

  /** 되돌리기·다시 하기 뒤: 값이 달라진 칸과, 그 값 때문에 났던 검사 오류를 다시 본다 (손대지 않은 칸의 서버 오류는 그대로) */
  private revalidateChanged(before: R[]): void {
    const _rows = this.options.rows ?? []
    const _byKey = new Map(before.map((r) => [this.rowKeyOf(r), r]))
    // 키가 바뀐 되돌리기면 같은 키가 다른 행일 수 있으므로 자리로 짝짓는다
    const _oldOf = (row: R, i: number) => (this.movedKeys.size ? before[i] : _byKey.get(this.rowKeyOf(row)) ?? (before.length === _rows.length ? before[i] : this.baseline.get(this.rowKeyOf(row))))
    const _old = new Map(_rows.map((row, i) => [row, _oldOf(row, i)]))
    this.checkRows(_rows.filter((row) => _old.get(row) !== row), (row, column) => {
      const _was = _old.get(row)
      if (!_was || !Object.is(cellValue(column, _was), cellValue(column, row))) return true
      // 값은 같아도 같은 행의 다른 칸을 보고 난 검사 오류면 다시 본다 (끝 날짜가 시작 날짜보다 앞)
      const _shown = this.errors.get(cellId(this.rowKeyOf(row), column.key))
      return _shown !== undefined && _shown === checkValue(column, cellValue(column, _was), _was, this.editTexts)
    })
  }

  /** 행들을 검사해 칸 오류를 새로 적는다. needs = 검사할 칸만 (없으면 모두) */
  private checkRows(rows: R[], needs?: (row: R, column: CombGridColumn<R>) => boolean): CellError[] {
    const _texts = this.editTexts
    const _result: CellError[] = []
    const _columns = this.options.columns.filter((c) => (c.type ?? 'data') === 'data' && (c.editable || c.required || c.validate))
    for (const _row of rows) {
      const _rowKey = this.rowKeyOf(_row)
      if (this.isUnfilledRow(_row, _rowKey)) { this.clearRowErrors(_rowKey); continue }
      for (const _column of _columns) {
        if (needs && !needs(_row, _column)) continue
        const _message = checkValue(_column, cellValue(_column, _row), _row, _texts)
        this.setError(_rowKey, _column.key, _message)
        if (_message) _result.push({ rowKey: _rowKey, colKey: _column.key, message: _message })
      }
    }
    return _result
  }

  /**
   * 키 칸을 고쳐 행 키가 바뀌었으면, 키로 기억하던 것(오류·활성 칸·선택·펼침·취소선·올리는 이미지)을 새 키로 옮긴다.
   * before와 next는 같은 자리끼리 같은 행. 다른 행과 겹치는 키로 바꾼 것은 오류만 옮긴다 (활성 칸이 다른 행으로 넘어가지 않게).
   * 키를 한 줄씩 밀어 붙이면(A,B,C → B,C,D) 옛 키가 다음 행의 새 키이므로, 하나씩 옮기지 않고 한꺼번에 바꾼다
   */
  private moveKeys(before: R[], next: R[], moved?: Map<string, string>): void {
    const _moved = moved ?? new Map<string, string>()
    if (!moved && before.length === next.length) next.forEach((row, i) => {
      if (row !== before[i] && this.rowKeyOf(row) !== this.rowKeyOf(before[i])) _moved.set(this.rowKeyOf(before[i]), this.rowKeyOf(row))
    })
    this.movedKeys = _moved
    if (!_moved.size) return
    // 자리만 바뀐 행은 고친 것이 아니다. 고치기 전부터 겹친 키는 어느 행의 것인지 모르므로 그대로 둔다
    const _kept = new Set(before)
    next.forEach((row, i) => { if (_kept.has(row)) _moved.delete(this.rowKeyOf(before[i])) })
    for (const _key of repeated(before.map(this.rowKeyOf))) _moved.delete(_key)
    const _errors = [...this.errors]
    this.errors.clear()
    for (const [_id, _message] of _errors) {
      const [_rowKey, _colKey] = _id.split('\u0000')
      this.errors.set(cellId(_moved.get(_rowKey) ?? _rowKey, _colKey), _message)
    }
    const _repeated = repeated(next.map(this.rowKeyOf))
    for (const [_from, _to] of [..._moved]) if (_repeated.has(_to)) _moved.delete(_from)
    if (this.editSession) {
      // 편집을 취소하면 처음 키로 돌아가야 하므로 이어 적는다 (A → B, B → C면 A → C)
      const _origins = new Map([...this.editSession.moved].map(([from, to]) => [to, from]))
      const _steps = [..._moved].map(([from, to]) => [_origins.get(from) ?? from, to] as const)
      for (const [_origin, _to] of _steps) this.editSession.moved.set(_origin, _to)
    }
    const _keyOf = (key: string) => _moved.get(key) ?? key
    if (this.activeCell) this.activeCell = { ...this.activeCell, rowKey: _keyOf(this.activeCell.rowKey) }
    if (this.cellAnchor) this.cellAnchor = { ...this.cellAnchor, rowKey: _keyOf(this.cellAnchor.rowKey) }
    if (this.anchorKey) this.anchorKey = _keyOf(this.anchorKey)
    this.treeToggled = new Set([...this.treeToggled].map(_keyOf))
    this.images.moveKeys(_keyOf)
    if (this.options.selected === undefined && this.ownSelected.some((k) => _moved.has(k))) this.commitSelection(this.ownSelected.map(_keyOf), false)
    this.kept = new Map([...this.kept].map(([key, row]) => [_keyOf(key), row]))
    if (this.options.marks !== false && [...this.getStruck(), ...Object.keys(this.getRowColors())].some((k) => _moved.has(k))) {
      this.saveMarks(this.getStruck().map(_keyOf), Object.fromEntries(Object.entries(this.getRowColors()).map(([key, color]) => [_keyOf(key), color])))
    }
  }

  private resetBaseline(): void {
    this.baseline = new Map((this.options.rows ?? []).map((r) => [this.rowKeyOf(r), r]))
  }

  /** 새 행 (createRow, 없으면 rowKey 필드만 있는 행) */
  private buildNewRow(rows: R[]): R {
    const _row = this.tryBuildNewRow(new Set(rows.map(this.rowKeyOf)))
    if (!_row) throw new Error('CombGrid: createRow option is required when rowKey is a function')
    return _row
  }

  /** used = 이미 있는 키 */
  private tryBuildNewRow(used: ReadonlySet<string>): R | null {
    if (this.options.createRow) return this.options.createRow()
    const _rowKey = this.options.rowKey
    if (typeof _rowKey !== 'string') return null
    let _id: string
    do _id = `new-${++this.newSeq}`; while (used.has(_id))
    return { [_rowKey]: _id } as R
  }

  /** 편집으로 행이 바뀜: 되돌리기 기록에 넣고 알린다. before = 고치기 전 행 (붙여넣기로 만든 새 행도 넣은 것) */
  private commitRows(next: R[], reason: RowsChangeReason, before?: R[]): void {
    this.undoStack.push(this.options.rows ?? [])
    if (this.undoStack.length > UNDO_LIMIT) this.undoStack.shift()
    this.redoStack = []
    this.applyRows(next, reason, before)
    if (reason === 'add' || reason === 'paste') this.warnDuplicateKeys(next)
  }

  /** 새 행의 키가 다른 행과 같으면 콘솔에 한 번 알린다 (빈 키는 임시 키로 갈리므로 해당 없음) */
  private warnDuplicateKeys(rows: R[]): void {
    if (this.isDuplicateWarned) return
    const _seen = new Set<string>()
    for (const _row of rows) {
      const _key = this.rowKeyOf(_row)
      if (_seen.has(_key)) {
        this.isDuplicateWarned = true
        console.warn(`CombGrid: duplicate row key "${_key}". Editing or removing one row affects every row with the same key. Return a unique or empty (null) key from createRow.`)
        return
      }
      _seen.add(_key)
    }
  }

  private applyRows(next: R[], reason: RowsChangeReason, before = this.options.rows ?? [], moved?: Map<string, string>): void {
    this.claimTempKeys(next)
    const _changes = this.events.has('cellChange') || this.options.onCellChange ? this.diffCells(this.options.rows ?? [], next) : []
    this.options = { ...this.options, rows: next }
    this.lastEmitted = next
    this.moveKeys(before, next, moved)
    this.pruneSelection()
    this.pruneErrors()
    if (reason === 'undo' || reason === 'redo') this.revalidateChanged(before)
    this.events.emit('rowsChange', { rows: next, reason })
    this.options.onRowsChange?.(next, reason)
    if (_changes.length) {
      this.events.emit('cellChange', { changes: _changes, reason })
      this.options.onCellChange?.(_changes, reason)
    }
    this.render()
  }

  /** 두 행 목록에서 값이 바뀐 칸 (같은 키의 행끼리, 새 행·지운 행은 뺀다) */
  private diffCells(prev: R[], next: R[]): CellChange<R>[] {
    const _before = new Map(prev.map((r) => [this.rowKeyOf(r), r]))
    const _columns = this.options.columns.filter((c) => (c.type ?? 'data') === 'data')
    const _changes: CellChange<R>[] = []
    for (const _row of next) {
      const _rowKey = this.rowKeyOf(_row)
      const _old = _before.get(_rowKey)
      if (_old === undefined || _old === _row) continue
      for (const _column of _columns) {
        const _oldValue = cellValue(_column, _old)
        const _value = cellValue(_column, _row)
        if (!Object.is(_oldValue, _value)) _changes.push({ rowKey: _rowKey, row: _row, column: _column, oldValue: _oldValue, value: _value })
      }
    }
    return _changes
  }

  /** 복사 직전: 호스트가 글을 바꾸거나 막는다 (null = 막음) */
  private handleCopyEvent(text: string, cut: boolean): string | null {
    if (!this.events.has('cellCopy') && !this.options.onCellCopy) return text
    let _cancelled = false
    const _event: CopyEvent = { text, cut, cancel: () => { _cancelled = true }, get cancelled() { return _cancelled } }
    this.events.emit('cellCopy', _event)
    this.options.onCellCopy?.(_event)
    return _cancelled ? null : String(_event.text ?? '')
  }

  private handleDblClick(row: R, rowKey: string, column: CombGridColumn<R>, event: MouseEvent): void {
    const _payload = { row, rowKey, column, value: cellValue(column, row), event }
    this.events.emit('cellDblClick', _payload)
    this.options.onCellDblClick?.(_payload)
    this.events.emit('rowDblClick', { row, rowKey, event })
    this.options.onRowDblClick?.(row, rowKey, event)
  }

  /** 칸 키 누름을 호스트에 먼저 보인다. 호스트가 막았으면 true */
  private handleKeyDown(event: KeyboardEvent, cell: CellAddress | null): boolean {
    this.events.emit('cellKeyDown', { event, cell })
    this.options.onCellKeyDown?.(event, cell)
    return event.defaultPrevented
  }

  /** 편집창 열림(cancelled = null)·닫힘 알림 */
  private emitEditEvent(cell: CellAddress, cancelled: boolean | null): void {
    if (this.isDestroyed) return
    const _find = (key: string | undefined) => (this.options.rows ?? []).find((r) => this.rowKeyOf(r) === key)
    // 키 칸을 고쳤으면 닫힐 때는 새 키의 행이다
    const _row = _find(cell.rowKey) ?? _find(this.movedKeys.get(cell.rowKey))
    const _column = this.findColumn(cell.colKey)
    if (_row === undefined || !_column) return
    const _rowKey = this.rowKeyOf(_row)
    if (cancelled === null) {
      const _payload = { row: _row, rowKey: _rowKey, column: _column, value: cellValue(_column, _row) }
      this.events.emit('cellEditStart', _payload)
      this.options.onCellEditStart?.(_payload)
    } else {
      const _payload = { row: _row, rowKey: _rowKey, column: _column, cancelled }
      this.events.emit('cellEditEnd', _payload)
      this.options.onCellEditEnd?.(_payload)
    }
  }

  private editCell(cell: CellAddress, text: string): void {
    const _rows = [...(this.options.rows ?? [])]
    const _rowIndex = _rows.findIndex((r) => this.rowKeyOf(r) === cell.rowKey)
    const _column = this.findColumn(cell.colKey)
    if (_rowIndex < 0 || !_column || !this.canEdit(_rows[_rowIndex], _column)) return
    const _written = this.writeCell(_rows[_rowIndex], _column, text)
    _rows[_rowIndex] = _written.row
    this.setError(cell.rowKey, _column.key, _written.error)
    if (this.isUnfilledRow(_written.row, cell.rowKey)) this.clearRowErrors(cell.rowKey)
    this.commitRows(_rows, 'edit')
  }

  /** 이미지 칸에 값 넣기 (올리기를 마침·빼기, 되돌리기 한 번) */
  private writeImage(rowKey: string, column: CombGridColumn<R>, value: unknown): void {
    const _rows = [...(this.options.rows ?? [])]
    const _rowIndex = _rows.findIndex((r) => this.rowKeyOf(r) === rowKey)
    if (_rowIndex < 0) return
    const _written = this.finishRow(_rows[_rowIndex], column, { [column.key]: value } as Partial<R>)
    _rows[_rowIndex] = _written.row
    this.setError(rowKey, column.key, _written.error)
    if (this.isUnfilledRow(_written.row, rowKey)) this.clearRowErrors(rowKey)
    this.commitRows(_rows, 'edit')
  }

  /** 이미지 칸 누름: cellClick을 먼저 알리고, 호스트가 막지(preventDefault) 않았으면 크게 보기·고르기 */
  private handleImagePress(row: R, rowKey: string, column: CombGridColumn<R>, event: ActivateEvent): void {
    if ('key' in event) {
      // 키는 스크롤 등 기본 동작을 이미 막아 두었으므로 호스트가 막았는지 알 수 없다
      this.images.press(row, rowKey, column)
      return
    }
    const _payload = { row, rowKey, column, value: cellValue(column, row), event }
    this.events.emit('cellClick', _payload)
    this.options.onCellClick?.(_payload)
    if (!event.defaultPrevented && !this.isDestroyed) this.images.press(row, rowKey, column)
  }

  /** 카드 편집 창: 한 행의 여러 칸을 한 번에 (되돌리기 한 번) */
  private editRow(rowKey: string, changes: Record<string, string>): void {
    const _rows = [...(this.options.rows ?? [])]
    const _rowIndex = _rows.findIndex((r) => this.rowKeyOf(r) === rowKey)
    if (_rowIndex < 0) return
    let _row = _rows[_rowIndex]
    for (const [_colKey, _text] of Object.entries(changes)) {
      const _column = this.findColumn(_colKey)
      if (!_column || !this.canEdit(_row, _column)) continue
      const _written = this.writeCell(_row, _column, _text)
      _row = _written.row
      this.setError(rowKey, _colKey, _written.error)
    }
    if (this.isUnfilledRow(_row, rowKey)) this.clearRowErrors(rowKey)
    _rows[_rowIndex] = _row
    this.commitRows(_rows, 'edit')
  }

  /** 범위(시작 칸~활성 셀) 안의 행·컬럼 (화면 순서) */
  private getRangeCells(): { rows: R[]; columns: CombGridColumn<R>[] } {
    const _visible = this.getColumns().filter((r) => r.visible).map((r) => r.column)
    const _activeCell = this.activeCell
    if (!_activeCell) return { rows: [], columns: [] }
    const _anchorCell = this.cellAnchor ?? _activeCell
    const _rowIndex = (k: string) => this.displayedRows.findIndex((r) => this.rowKeyOf(r) === k)
    const _colIndex = (k: string) => _visible.findIndex((c) => c.key === k)
    const [_anchorRow, _activeRow, _anchorCol, _activeCol] = [_rowIndex(_activeCell.rowKey), _rowIndex(_anchorCell.rowKey), _colIndex(_activeCell.colKey), _colIndex(_anchorCell.colKey)]
    if (_anchorRow < 0 || _anchorCol < 0) return { rows: [], columns: [] }
    const _rowRange = _activeRow < 0 ? [_anchorRow, _anchorRow] : [Math.min(_anchorRow, _activeRow), Math.max(_anchorRow, _activeRow)]
    const _colRange = _activeCol < 0 ? [_anchorCol, _anchorCol] : [Math.min(_anchorCol, _activeCol), Math.max(_anchorCol, _activeCol)]
    return {
      rows: this.displayedRows.slice(_rowRange[0], _rowRange[1] + 1),
      columns: _visible.slice(_colRange[0], _colRange[1] + 1).filter((c) => !isSelectColumn(c)),
    }
  }

  private getCopyText(): string {
    const { rows: _rows, columns: _columns } = this.getRangeCells()
    // 행 선택 방식: 칸 범위가 한 칸뿐이고 고른 행이 있으면 고른 행 전체 (화면 순서)
    const _select = this.options.select
    if ((_select === 'row' || _select === 'rows') && _rows.length <= 1 && _columns.length <= 1 && this.selectedKeys.length) {
      const _chosen = new Set(this.selectedKeys)
      const _all = this.getVisibleDataColumns().filter((c) => c.type !== 'button')
      return toTsv(this.arrangedRows.filter((r) => _chosen.has(this.rowKeyOf(r))).map((r) => _all.map((c) => this.copyTextOf(r, c))))
    }
    return toTsv(_rows.map((r) => _columns.map((c) => this.copyTextOf(r, c))))
  }

  /**
   * 채우기 (Ctrl+D·Ctrl+R, 엑셀과 같음). down: 범위 첫 행의 값을 아래 행들에, 한 행뿐이면 바로 윗행 값을.
   * right: 범위 첫 칸의 값을 오른쪽 칸들에, 한 칸뿐이면 바로 왼쪽 칸 값을. 고칠 수 있는 칸만, 되돌리기 한 번에
   */
  private fillRange(direction: 'down' | 'right'): void {
    const { rows: _range, columns: _columns } = this.getRangeCells()
    if (!_range.length || !_columns.length) return
    const _rows = [...(this.options.rows ?? [])]
    const _index = new Map(_rows.map((r, i) => [this.rowKeyOf(r), i]))
    const _pairs: { target: R; column: CombGridColumn<R>; text: string }[] = []
    if (direction === 'down') {
      let _source = _range[0]
      let _targets = _range.slice(1)
      if (!_targets.length) {
        const _above = this.displayedRows[this.displayedRows.indexOf(_range[0]) - 1]
        if (!_above) return
        _source = _above
        _targets = _range
      }
      for (const _target of _targets) for (const _column of _columns) _pairs.push({ target: _target, column: _column, text: this.textOf(_source, _column) })
    } else {
      const _visible = this.getVisibleDataColumns().filter((c) => c.type !== 'button')
      let _sourceColumn = _columns[0]
      let _targetColumns = _columns.slice(1)
      if (!_targetColumns.length) {
        const _left = _visible[_visible.indexOf(_columns[0]) - 1]
        if (!_left) return
        _sourceColumn = _left
        _targetColumns = _columns
      }
      for (const _target of _range) for (const _column of _targetColumns) _pairs.push({ target: _target, column: _column, text: this.textOf(_target, _sourceColumn) })
    }
    this.writePairs(_rows, _index, _pairs)
  }

  /** Ctrl+Enter: 범위의 고칠 수 있는 칸 모두에 같은 글 (한 칸뿐이면 그 칸만) */
  private fillRangeText(text: string): void {
    const { rows: _range, columns: _columns } = this.getRangeCells()
    const _rows = [...(this.options.rows ?? [])]
    const _index = new Map(_rows.map((r, i) => [this.rowKeyOf(r), i]))
    this.writePairs(_rows, _index, _range.flatMap((target) => _columns.map((column) => ({ target, column, text }))))
  }

  /** 여러 칸 쓰기를 한 번에 반영 (되돌리기 한 번). 값이 같은 칸·고칠 수 없는 칸은 건너뜀 */
  private writePairs(rows: R[], index: Map<string, number>, pairs: { target: R; column: CombGridColumn<R>; text: string }[]): void {
    let _changed = false
    for (const { target: _target, column: _column, text: _text } of pairs) {
      const _rowKey = this.rowKeyOf(_target)
      const _rowIndex = index.get(_rowKey)
      if (_rowIndex === undefined) continue
      const _row = rows[_rowIndex]
      if (isImageColumn(_column) || !this.canEdit(_row, _column) || this.textOf(_row, _column) === _text) continue
      const _written = this.writeCell(_row, _column, _text)
      rows[_rowIndex] = _written.row
      this.setError(_rowKey, _column.key, _written.error)
      if (this.isUnfilledRow(_written.row, _rowKey)) this.clearRowErrors(_rowKey)
      _changed = true
    }
    if (_changed) this.commitRows(rows, 'fill')
  }

  /** Delete·잘라내기: 범위 안 고칠 수 있는 칸을 비운다 */
  private clearRange(): void {
    const { rows: _target, columns: _columns } = this.getRangeCells()
    if (!_target.length) return
    const _rows = [...(this.options.rows ?? [])]
    const _index = new Map(_rows.map((r, i) => [this.rowKeyOf(r), i]))
    let _changed = false
    for (const _targetRow of _target) {
      const _rowKey = this.rowKeyOf(_targetRow)
      const _rowIndex = _index.get(_rowKey)!
      let _row = _rows[_rowIndex]
      for (const _column of _columns) {
        if (!this.canEdit(_row, _column) || isBlank(cellValue(_column, _row))) continue
        const _written = this.writeCell(_row, _column, _column.editor === 'checkbox' ? 'N' : '')
        _row = _written.row
        this.setError(_rowKey, _column.key, _written.error)
        _changed = true
      }
      if (this.isUnfilledRow(_row, _rowKey)) this.clearRowErrors(_rowKey)
      _rows[_rowIndex] = _row
    }
    if (_changed) this.commitRows(_rows, 'clear')
  }

  private handleSelect(row: R, rowKey: string, event: ActivateEvent): void {
    const _mode = this.selectionMode
    if (_mode === 'none' || !this.isSelectable(row)) return
    const _current = this.selectedKeys
    let _next: string[]
    if (_mode === 'multi' && event.shiftKey && this.anchorKey && this.anchorKey !== rowKey) {
      _next = rangeSelect(_current, this.getSelectableKeys(), this.anchorKey, rowKey, !_current.includes(rowKey))
    } else {
      _next = toggleKey(_current, rowKey, _mode)
    }
    this.anchorKey = rowKey
    if (_next.length === _current.length && _next.every((k, i) => k === _current[i])) return
    this.commitSelection(_next)
  }

  private handleSelectAll(): void {
    if (this.selectionMode !== 'multi') return
    this.commitSelection(toggleAll(this.selectedKeys, this.getSelectableKeys()))
  }

  private get settingsId(): string | undefined {
    return this.options.settings === false ? undefined : this.options.settingsId
  }

  private loadInitialSettings(): void {
    const _id = this.settingsId
    if (!_id) return
    // 동기 저장소(local)는 바로 반영해 처음 그릴 때 깜빡이지 않게 한다
    let _raw: ReturnType<SettingsStore['load']>
    try {
      _raw = this.store.load(_id)
    } catch {
      return
    }
    if (_raw && typeof (_raw as Promise<unknown>).then === 'function') {
      loadSettings({ load: () => _raw, save: () => {} }, _id).then((settings) => {
        if (this.isDestroyed || this.isSettingsTouched || _id !== this.settingsId) return
        this.applyLoaded(settings)
        this.render()
      })
    } else {
      this.applyLoaded(normalizeSettings(_raw))
    }
  }

  private applyLoaded(loaded: GridSettings | null): void {
    const _sizeBefore = this.getPageSize()
    let settings = loaded
    if (loaded?.pagingStyle) {
      // 예전 자리에 저장된 쪽 번호 모양은 보기 설정으로 옮긴다
      const { pagingStyle: _style, ...rest } = loaded
      settings = withAppearance(rest, patchTableAppearance(loaded.appearance, { pagingStyle: loaded.appearance?.pagingStyle ?? _style }))
    }
    this.settings = settings
    if (this.options.rememberSort && settings?.sort?.length) this.ownSort = [...settings.sort]
    if (this.options.rememberFilters && settings?.filters) this.ownFilters = activeFilters(settings.filters)
    // server 쪽 넘김: 사용자가 저장해 둔 한 쪽 행 수가 기본과 다르면 알린다 → 호스트가 그 행 수로 다시 불러옴 (1쪽부터)
    const _paging = this.pagingOptions()
    if (_paging?.mode === 'server' && this.getPageSize() !== _sizeBefore) {
      this.currentPage = 1
      this.emitPageChange()
    }
  }

  private saveSettings(settings: GridSettings | null): void {
    this.settings = settings
    this.isSettingsTouched = true
    this.settingsVersion++
    // 설정 창에서 칸을 미리 보는 중에 다른 설정(합계 줄·쪽 크기 등)을 바꾸면: 미리 보는 칸은 저장하지 않고,
    // 미리 보기 바탕(previewBase)에도 그 변경을 넣는다 (안 그러면 [저장]할 때 칸 적용이 그 변경을 덮어씀)
    let _stored = settings
    if (this.previewBase !== undefined) {
      const { columns: _c, freeze: _f, headerRows: _h, groupHeader: _g, ...rest } = settings ?? { v: 1 as const }
      const _old = this.previewBase
      const _base: GridSettings = { ...rest, v: 1 }
      if (_old?.columns) _base.columns = _old.columns
      if (_old?.freeze !== undefined) _base.freeze = _old.freeze
      if (_old?.headerRows !== undefined) _base.headerRows = _old.headerRows
      if (_old?.groupHeader !== undefined) _base.groupHeader = _old.groupHeader
      this.previewBase = Object.keys(_base).length > 1 ? _base : null
      _stored = this.previewBase
    }
    const _id = this.settingsId
    if (_id) {
      try {
        void Promise.resolve(this.store.save(_id, _stored)).catch(() => {})
      } catch {
        // 저장 실패해도 화면은 계속
      }
    }
    // 알림도 저장한 값으로 (미리 보는 칸이 사이트 서버에 저장되지 않게)
    const _notice = () => (_stored ? structuredClone(_stored) : null)
    this.events.emit('settingsChange', { settings: _notice() })
    this.options.onSettingsChange?.(_notice())
  }

  /** saveSettings 횟수 (설정 창 취소 때 저장소까지 되돌릴지) */
  private settingsVersion = 0

  private rawKeyOf(row: R): unknown {
    const _rowKey = this.options.rowKey
    return typeof _rowKey === 'function' ? _rowKey(row) : (row as Record<string, unknown>)[_rowKey]
  }

  private rowKeyOf = (row: R): string => {
    const _raw = this.rawKeyOf(row)
    // 함수가 숫자를 돌려줘도 키는 늘 글자 (트리 부모 찾기·선택 등이 글자로 비교)
    return isEmptyKey(_raw) ? this.tempKeyOf(row) : String(_raw)
  }

  /** 키가 빈 행의 임시 키. 행의 값은 그대로 두고 그리드 안에서만 행을 가른다 */
  private tempKeyOf(row: R): string {
    let _key = this.tempKeys.get(row as object) ?? (row as Record<symbol, string | undefined>)[TEMP_KEY]
    if (!_key) {
      _key = `~new-${++this.newSeq}`
      this.tempKeys.set(row as object, _key)
    }
    return _key
  }

  /** 행 목록이 들어올 때: 새 행을 {...row}로 복사해 넣어 임시 키가 겹치면 복사본에 새 키를 준다 */
  private claimTempKeys(rows: R[]): void {
    const _empty = rows.filter((r) => isEmptyKey(this.rawKeyOf(r)))
    if (!_empty.length) return
    const _used = new Set<string>()
    const _unclaimed: R[] = []
    for (const _row of _empty) {
      const _key = this.tempKeys.get(_row as object)
      if (_key) _used.add(_key)
      else _unclaimed.push(_row)
    }
    for (const _row of _unclaimed) {
      let _key = (_row as Record<symbol, string | undefined>)[TEMP_KEY]
      while (!_key || _used.has(_key)) _key = `~new-${++this.newSeq}`
      this.tempKeys.set(_row as object, _key)
      _used.add(_key)
    }
  }

  /** 한 줄로 보기: 폭을 처음부터 다시 맞출 때마다 하나 느는 번호와, 마지막으로 받은 행·그 행의 쪽·건수 */
  private fitEpoch = { value: 0, rows: null as R[] | null, page: 0, total: 0 }

  /**
   * 새로 불러온 행이면 번호를 올린다(폭을 줄이기도 함). 쪽만 넘겼거나 그리드에서 고친 행이면 그대로(늘리기만 해서 폭이 흔들리지 않게).
   * 서버 쪽 넘김은 쪽을 넘겨도 행 배열이 바뀌므로 쪽 번호와 전체 건수로 가른다.
   * 쪽 번호가 먼저 바뀌고 행은 나중에 오기도 하므로, 새 행이 올 때까지는(불러오는 동안 빈 배열이어도) 기억한 쪽을 그대로 둔다
   */
  private nextFitEpoch(): number {
    const _last = this.fitEpoch
    const _rows = this.options.rows ?? null
    if (_rows === _last.rows || !_rows?.length) return _last.value
    const _page = this.getPage()
    const _paging = this.pagingOptions()
    const _total = _paging?.mode === 'server' ? _paging.total ?? 0 : _rows.length
    const _isPageMove = _paging?.mode === 'server' && _page !== _last.page && _total === _last.total
    const _isNew = _rows !== this.lastEmitted && !_isPageMove
    this.fitEpoch = { value: _last.value + (_isNew ? 1 : 0), rows: _rows, page: _page, total: _total }
    return this.fitEpoch.value
  }

  /** 행 번호 (끄면 null). offset = 앞 페이지들에 보이는 행 수, digits = 가장 큰 번호의 자릿수 (페이지를 넘겨도 칸 폭이 그대로이게 전체 건수로) */
  private rowNumbering(): { offset: number; digits: number } | null {
    if (!(this.appearance.rowNumbers ?? this.options.rowNumbers)) return null
    const _paging = this.pagingOptions()
    let _offset = 0
    let _total = 0
    if (_paging) {
      _offset = _paging.mode === 'server' ? (this.getPage() - 1) * this.pageLength() : this.grouped?.page.rowsBefore ?? this.treeRowsBefore ?? (this.getPage() - 1) * this.pageLength()
      _total = _paging.mode === 'server' ? _paging.total ?? 0 : this.localTotal
    }
    return { offset: _offset, digits: Math.max(2, String(Math.max(_total, _offset + this.arrangedRows.length)).length) }
  }

  /** 트리를 그리드가 페이지로 나눌 때 앞 페이지들에 보이는 행 수 (맨 위 행만 세어 나누므로 자식 수만큼 다르다) */
  private treeRowsBefore: number | null = null

  private render(): void {
    if (this.isDestroyed) return
    const _cardWidth = this.cardWidth()
    const _sort = this.getSort()
    const _mode = this.options.sortMode ?? 'server'
    const _all = this.options.rows ?? []
    // 머리글 거르기 (local): 정렬·쪽 나누기·합계·엑셀 모두 거른 결과로. 상단 고정 행은 늘 남김
    const _treeOn = this.isTree() && this.getTreeView() === 'tree'
    let _rows = this.narrowRows(_all, this.getFilters())
    // 트리: 거르기에 걸린 자식이 있으면 부모(조상)도 남긴다
    if (_treeOn && _rows !== _all && _rows.length !== _all.length) _rows = withAncestors(_rows, _all, this.rowKeyOf, this.treeIndex())
    this.filteredRows = _rows
    const _paging = this.pagingOptions()
    const _sortRows = (list: R[]) => this.sortedRows(list, _sort)
    this.treePageRows = null
    this.treeRowsBefore = null
    this.grouped = null
    const _groupColumns = this.rowGroupColumns()
    if (_groupColumns.length) {
      // 행 묶음: 정렬한 뒤 묶고, 묶은 결과를 페이지로 나눈다 (쪽 안 정렬이어도 전체를 정렬해야 묶음이 페이지마다 흩어지지 않는다)
      const _sorted = (_mode === 'page' || _mode === 'client') && _sort.length ? _sortRows(_rows) : _rows
      const { pinned: _pinned, groups: _groups } = this.splitGroups(_sorted, _groupColumns)
      const _isLocal = _paging?.mode === 'local'
      const _page = arrangeGroups(_pinned, _groups, (key) => !this.isGroupOpen(key), _isLocal ? { page: this.currentPage, size: this.pageLength() } : undefined)
      if (_isLocal) {
        this.localTotal = _sorted.length
        this.currentPage = _page.page
      }
      this.grouped = { columns: _groupColumns, pinned: _pinned, groups: _groups, page: _page }
      this.displayedRows = _page.rows
    } else if (_treeOn) {
      // 트리 순서: 정렬은 같은 부모 안에서만, 쪽 넘김은 맨 위 행 기준(자식은 부모와 같은 쪽), 접힌 자식은 화면에서만 뺀다
      const _index = _rows === _all ? this.treeIndex() : buildTreeIndex(_rows, this.rowKeyOf, this.treeParentOf)
      const _sortSiblings = (_mode === 'page' || _mode === 'client') && _sort.length ? _sortRows : undefined
      let _roots = _sortSiblings ? _sortSiblings(_index.roots) : _index.roots
      if (_paging?.mode === 'local') {
        this.localTotal = _roots.length
        this.pagedRows = _roots
        const _size = this.pageLength()
        this.currentPage = Math.min(Math.max(1, this.currentPage), Math.max(1, Math.ceil(_roots.length / _size)))
        const _earlier = _roots.slice(0, (this.currentPage - 1) * _size)
        if (_earlier.length && (this.appearance.rowNumbers ?? this.options.rowNumbers)) this.treeRowsBefore = flattenTree(_index, this.rowKeyOf, { roots: _earlier, isCollapsed: (k) => !this.isExpanded(k) }).length
        _roots = _roots.slice((this.currentPage - 1) * _size, this.currentPage * _size)
      }
      const _flat = { roots: _roots, ...(_sortSiblings ? { sortSiblings: _sortSiblings } : {}) }
      this.treePageRows = flattenTree(_index, this.rowKeyOf, _flat)
      this.displayedRows = flattenTree(_index, this.rowKeyOf, { ..._flat, isCollapsed: (k) => !this.isExpanded(k) })
    } else if (_paging?.mode === 'local') {
      // 그리드가 나눔: 전체 정렬(client)이면 정렬한 뒤 자르고, 쪽 안 정렬(page)이면 자른 뒤 그 쪽만 정렬
      const _all = _mode === 'client' && _sort.length ? _sortRows(_rows) : _rows
      this.localTotal = _all.length
      this.pagedRows = _all
      const _size = this.pageLength()
      this.currentPage = Math.min(Math.max(1, this.currentPage), Math.max(1, Math.ceil(_all.length / _size)))
      const _slice = _all.slice((this.currentPage - 1) * _size, this.currentPage * _size)
      this.displayedRows = _mode === 'page' && _sort.length ? _sortRows(_slice) : _slice
    } else {
      this.displayedRows = (_mode === 'page' || _mode === 'client') && _sort.length ? _sortRows(_rows) : _rows
    }
    this.arrangedRows = this.displayedRows
    const _numbering = this.rowNumbering()
    this.isKeeping = this.isRowPickable() && this.options.rowKeep !== false && !_treeOn && !this.grouped
    const _kept = this.takeKeptRows(this.isKeeping, _numbering)
    const _selected = new Set(this.selectedKeys)
    // 사용자가 고른 행 높이로 남는 자리는 위아래로 나눈다. 개발자가 높이와 위 맞춤을 같이 정했으면 그대로 둔다
    const _centersRows = this.options.valign === 'top' && !!this.appearance.rowHeight && this.appearance.rowHeight !== this.options.defaultAppearance?.rowHeight
    const _track = !!this.options.trackChanges
    this.view.render({
      columns: this.scaledColumns(),
      rows: this.displayedRows,
      rowKeyOf: this.rowKeyOf,
      sort: _sort,
      sortMode: _mode,
      sortableOf: this.sortableOf,
      tableClassName: this.options.tableClassName,
      striped: this.appearance.striped ?? this.options.striped !== false,
      rowNumbers: _numbering,
      goTexts: this.texts,
      rowColors: this.options.marks === false ? {} : this.settings?.marks?.color ?? {},
      rowPick: !this.isRowPickable() ? null : {
        mark: this.appearance.rowMark ?? 'plain', canKeep: this.isKeeping, canMark: this.options.marks !== false, ..._kept,
        arranged: this.arrangedRows, texts: this.texts,
      },
      sortIndicator: this.getSortIndicator(),
      sortIcon: this.appearance.sortIcon ?? 'arrow',
      gridLines: this.appearance.gridLines ?? 'all',
      groupLevels: this.getHeaderRows() - 1,
      rangeSelect: this.options.select !== 'cell',
      struck: new Set(this.options.marks === false ? [] : this.settings?.marks?.strike ?? []),
      merge: this.isMerged(),
      rowSelectClick: this.options.select === 'row' || this.options.select === 'rows',
      rowLinks: !!this.options.rowHref,
      tree: this.treeState(),
      barScaleOf: this.barScales(),
      groups: this.groupViews(),
      groupBy: _groupColumns.map((c) => c.key),
      canGroup: !this.isTree(),
      appearanceVars: appearanceVars(this.appearance, this.options.theme, this.options.themes),
      currentRow: !!this.appearance.currentRow,
      toolbar: this.toolbarItems(),
      treeOpen: this.treeOpenState(),
      toolbarStyle: this.appearance.toolbarStyle ?? 'bar',
      toolbarStart: this.options.toolbarStart,
      editButtons: this.editButtons(),
      filter: this.buildFilterState(),
      hasNewColumns: this.getNewColumns().length > 0,
      longPressMs: this.options.longPressMs ?? [700, 1300],
      columnSelect: !!this.options.columnSelect,
      freezeMenu: !!this.options.freezeMenu && (this.isFreezable() || this.isRightFreezable()),
      headMenu: !!this.options.headMenu || this.canAddColumn,
      headPin: this.options.headPin !== false && this.isFreezable(),
      pinRight: this.isRightFreezable() ? this.getPinnedRight() : null,
      summaryRows: this.isSummaryShown() ? this.buildSummaryRows() : [],
      display: {
        clip: this.appearance.cellText === 'clip',
        lines: Object.fromEntries(this.getColumns().filter((r) => r.lines !== undefined).map((r) => [r.column.key, r.lines!])),
        fit: this.appearance.oneLine ? { epoch: this.nextFitEpoch() } : null,
        headWrap: !!this.appearance.headWrap,
        negativeRed: !!this.appearance.negativeRed,
        empty: this.appearance.emptyMark === 'dash' ? '-' : this.appearance.emptyMark === 'none' ? this.texts.emptyNone : '',
        date: this.appearance.dateFormat === 'iso' ? undefined : this.appearance.dateFormat,
        enterMove: this.appearance.enterMove === 'right' ? 'right' : this.appearance.enterMove === 'stay' ? 'stay' : 'down',
        pagerTop: this.appearance.pagerPosition === 'top',
        cardLabel: this.appearance.cardLabel !== false,
        summaryStick: this.appearance.summaryPosition !== 'end',
      },
      rangeSummary: !!this.options.rangeSummary,
      pager: this.buildPagerModel(), // 기본 켬 (줄마다 배경을 번갈아): 끄려면 striped: false
      active: this.activeCell,
      anchor: this.cellAnchor,
      edit: this.hasEdit
        ? {
            canEdit: this.canEdit,
            text: (row, col) => this.textOf(row, col),
            errorOf: (rk, ck) => this.errors.get(cellId(rk, ck)),
            statusOf: (rowKey, row) => {
              if (!_track) return undefined
              const _old = this.baseline.get(rowKey)
              if (!_old) return this.isBlankRow(row) ? undefined : 'added' // 빈 새 줄은 표시 안 함 (getChanges와 같게)
              return row !== _old && !shallowEqual(_old, row) ? 'modified' : undefined
            },
          }
        : null,
      images: {
        uploadOf: (rowKey, colKey) => this.images.uploadOf(rowKey, colKey),
        failed: (rowKey, column, url) => this.events.emit('imageError', { rowKey, column, url }),
      },
      ...this.effectiveHeight(),
      colors: this.options.colors,
      rowClassName: this.options.rowClassName,
      emptyText: this.getSearch() && !_rows.length ? this.texts.searchEmpty.replace('{text}', () => this.getSearch()) : this.options.emptyText ?? this.texts.empty,
      search: this.searchView(),
      emptyClassName: this.options.emptyClassName,
      loading: !!this.options.loading,
      loadingText: this.texts.loading,
      resizable: this.options.resizable !== false,
      columnMove: this.options.columnMove !== false && this.options.saveColumns !== 'width',
      maxFitWidth: this.appearance.fitMax ?? this.options.maxFitWidth ?? 600,
      floating: { header: this.getFloatingHeader(), scrollbar: this.options.floatingScrollbar !== false, top: this.options.stickyTop ?? 0 },
      aligns: { align: this.options.align, headerAlign: this.options.headerAlign, valign: _centersRows ? 'middle' : this.options.valign, headerValign: this.options.headerValign, mergedTop: _centersRows },
      selection: {
        mode: this.selectionMode,
        isSelected: (k) => _selected.has(k),
        isSelectable: this.isSelectable,
        all: allState(this.selectedKeys, this.getSelectableKeys()),
        name: this.radioName,
      },
      view: this.getView(),
      wideView: this.getWideView(),
      wideSwitch: !!this.viewSet || (_cardWidth > 0 && !!this.appearance.viewSwitch),
      views: this.viewSet ? this.getViews() : null,
      sortPick: !!this.viewSet?.sortPick,
      defaultSort: this.options.defaultSort ?? [],
      cardDetail: this.options.cardDetail ?? (!this.options.onRowClick && !this.options.rowHref && !this.events.has('rowClick')),
      cardView: _cardWidth,
      cardColumns: this.formattedColumns().filter((c) => !isSelectColumn(c)),
      rowLabelOf: (row) => this.rowLabelOf(row),
      locale: getLocale(this.options.locale).code,
      definitions: this.formattedColumns(),
      freezable: this.isFreezable(),
      freeze: this.isFreezable() ? this.getFreeze() : 0,
      rowFreezable: this.isRowFreezable(),
      freezeRows: this.isRowFreezable() ? this.getFreezeRows() : 0,
      virtual: this.options.virtual === false ? 0 : typeof this.options.virtual === 'number' ? this.options.virtual : 200,
      texts: { menuSortAsc: this.texts.menuSortAsc, menuSortDesc: this.texts.menuSortDesc, menuSortNone: this.texts.menuSortNone, menuHide: this.texts.menuHide, toolbarAddRow: this.texts.toolbarAddRow, toolbarAddColumn: this.texts.toolbarAddColumn, menuLines: this.texts.menuLines, searchPlaceholder: this.texts.searchPlaceholder, searchClear: this.texts.searchClear, searchRecent: this.texts.searchRecent, searchForget: this.texts.searchForget, rowNumber: this.texts.rowNumber, scrollRow: this.texts.scrollRow, toolbarOneLine: this.texts.toolbarOneLine, toolbarExpandAll: this.texts.toolbarExpandAll, toolbarCollapseAll: this.texts.toolbarCollapseAll, linesDefault: this.texts.linesDefault, linesCount: this.texts.linesCount, linesAll: this.texts.linesAll, linesNext: this.texts.linesNext, pageSortHint: this.texts.pageSortHint, resizeHint: this.texts.resizeHint, selectAll: this.texts.selectAll, selectRow: this.texts.selectRow, freezeHint: this.texts.freezeHint, freezeLabel: this.texts.freezeLabel, freezeToHere: this.texts.freezeToHere, pinHere: this.texts.pinHere, pinnedRight: this.texts.pinnedRight, pinRight: this.texts.pinRight, unpinRight: this.texts.unpinRight, unpinRightAll: this.texts.unpinRightAll,freezeNone: this.texts.freezeNone, freezeRowsHint: this.texts.freezeRowsHint, freezeRowsLabel: this.texts.freezeRowsLabel, viewTable: this.texts.viewTable, viewCard: this.texts.viewCard, viewWebzine: this.texts.viewWebzine, viewGallery: this.texts.viewGallery, viewPick: this.texts.viewPick, sortPick: this.texts.sortPick, sortPickNone: this.texts.sortPickNone, toolbarColumns: this.texts.toolbarColumns, toolbarSettings: this.texts.toolbarSettings, toolbarColumnsNew: this.texts.toolbarColumnsNew, toolbarExcel: this.texts.toolbarExcel, toolbarCsv: this.texts.toolbarCsv, toolbarFilter: this.texts.toolbarFilter, filterClear: this.texts.filterClear, filterText: this.texts.filterText, filterNumber: this.texts.filterNumber, filterDate: this.texts.filterDate, filterAll: this.texts.filterAll, filterPicked: this.texts.filterPicked, filterExcept: this.texts.filterExcept, filterSelectAll: this.texts.filterSelectAll, filterEmptyValue: this.texts.filterEmptyValue, filterSearch: this.texts.filterSearch, filterInvalid: this.texts.filterInvalid, filterLabel: this.texts.filterLabel, copied: this.texts.copied, copiedRow: this.texts.copiedRow, copyFailed: this.texts.copyFailed, copiedLines: this.texts.copiedLines, headMenu: this.texts.headMenu, selectColumn: this.texts.selectColumn, copyColumn: this.texts.copyColumn, copyColumnWithTitle: this.texts.copyColumnWithTitle, summaryLabel: this.texts.summaryLabel, rangeCount: this.texts.rangeCount, rangeSum: this.texts.rangeSum, rangeAvg: this.texts.rangeAvg, sheetTitle: this.texts.sheetTitle, sheetCancel: this.texts.sheetCancel, sheetApply: this.texts.sheetApply, detailTitle: this.texts.detailTitle, detailClose: this.texts.detailClose, imageOpen: this.texts.imageOpen, imageAdd: this.texts.imageAdd, imageBusy: this.texts.imageBusy, imageFailed: this.texts.imageFailed, treeExpand: this.texts.treeExpand, treeCollapse: this.texts.treeCollapse, treeChildren: this.texts.treeChildren, datePick: this.texts.datePick, groupThis: this.texts.groupThis, groupExpandAll: this.texts.groupExpandAll, groupCollapseAll: this.texts.groupCollapseAll },
    })
    this.events.emit('render', { grid: this })
    this.options.onRender?.()
    const { goingTo: _going } = this
    if (_going && _going.rows !== this.options.rows) {
      this.goingTo = null
      if (_going.page === this.getPage()) this.showRowNumber(_going.no)
    }
  }

  private handleHeaderClick(column: CombGridColumn<R>, event: MouseEvent): void {
    if (!this.sortableOf(column)) return
    const _additive = !!this.options.multiSort && event.shiftKey
    this.changeSort(nextSort(this.getSort(), column as CombGridColumn<AnyRow>, _additive))
  }

  /** 사용자가 정렬을 바꿈 (머리글·정렬 고르기): 기억하고 알린다 */
  private changeSort(sort: SortItem[]): void {
    const _sort = sort
    if (this.options.sort === undefined) {
      this.ownSort = _sort
      if (this.options.rememberSort) this.saveSettings({ ...(this.settings ?? { v: 1 }), sort: _sort })
    }
    // local 쪽 넘김 + 전체 정렬이면 순서가 다 바뀌므로 1쪽부터
    if (this.pagingOptions()?.mode === 'local' && this.options.sortMode === 'client') this.currentPage = 1
    this.events.emit('sortChange', { sort: _sort })
    this.options.onSortChange?.(_sort)
    if (this.options.sort === undefined) this.render()
  }

  /** 너비 끌기 끝: 지금 컬럼 상태에서 그 컬럼 너비만 바꿔 저장 (null이면 기본 너비) */
  /** 너비 바꾸기 끝: 끈 컬럼 + (폭 없는 왼쪽 컬럼을 지금 폭으로 굳힌 것 등) 다른 컬럼 너비도 같이 저장 */
  /**
   * 글자 크기 비율: 보기 설정 글자 크기 / 보통(13px). 칸 폭(정의·저장 값)은 이 비율로 늘려 보이고,
   * 사용자가 끌어 바꾼 폭은 이 비율로 나눠 저장한다 → 글자 크기를 바꿔도 줄바꿈이 그대로, 다른 기기와 같은 폭
   */
  private fontScale(): number {
    return (fontSizePx(this.appearance.fontSize) ?? FONT_SIZES.normal) / FONT_SIZES.normal
  }

  /** 화면에 넘길 칸: px 폭을 글자 크기 비율로 */
  private scaledColumns(): ResolvedColumn<R>[] {
    const _scale = this.fontScale()
    const _columns = this.getColumns()
    if (_scale === 1) return _columns
    return _columns.map((r) => (typeof r.width === 'number' ? { ...r, width: Math.round(r.width * _scale) } : r))
  }

  private handleResizeEnd(column: CombGridColumn<R>, width: number | null, others: Record<string, number> = {}): void {
    const _scale = this.fontScale()
    const _unscale = (n: number | null | undefined) => (typeof n === 'number' && _scale !== 1 ? Math.round(n / _scale) : n)
    const _list = this.getColumns().map((resolved) => {
      const _setting = settingOf(resolved)
      const _key = resolved.column.key
      const _width = _key === column.key ? _unscale(width) : others[_key] !== undefined ? _unscale(others[_key]) : resolved.ownWidth
      if (typeof _width === 'number') _setting.width = _width
      else delete _setting.width
      return _setting
    })
    this.setColumnSettings(_list)
    const _event = { key: column.key, width: _unscale(width) ?? null }
    this.events.emit('columnResize', _event)
    this.options.onColumnResize?.(_event.key, _event.width)
  }

  /**
   * 컬럼 자리 옮기기 (머리글 끌기가 부른다): key 컬럼을 beforeKey 앞으로(null이면 맨 끝). 숨긴 컬럼 자리는 그대로 둔다.
   * freeze를 주면 고정 수도 같이 바꾼다 (고정 안으로 넣음 +1, 밖으로 뺌 -1). 순서·고정 수를 한 번에 저장한다
   */
  moveColumn(key: string, beforeKey: string | null, freeze?: number): void {
    // 묶음 규칙: 묶음 칸은 자기 묶음 안에서만 (groupMove: 'free'면 자유)
    const _items = this.orderItems()
    const _from = _items.findIndex((c) => c.key === key)
    if (_from < 0 || key === beforeKey) return
    const _rest = _items.filter((_, i) => i !== _from)
    const _beforeIndex = beforeKey === null ? -1 : _rest.findIndex((c) => c.key === beforeKey)
    const _moved = moveItem(_items, _from, _beforeIndex < 0 ? _rest.length : _beforeIndex, this.options.groupMove === 'free')
    if (_moved.every((c, i) => c.key === _items[i].key) && freeze === undefined) return
    const _list = _moved.map((c) => c.setting)
    const _freeze = freeze === undefined ? this.getFreeze() : Math.max(0, Math.floor(freeze))
    const _resolved = resolveColumns(this.options.columns, normalizeSettings({ v: 1, columns: _list }))
    this.saveSettings({
      ...(this.settings ?? { v: 1 }),
      v: 1,
      columns: toColumnSettings(_resolved),
      ...(_freeze !== this.getFreeze() || this.settings?.freeze !== undefined ? { freeze: _freeze } : {}),
    })
    const _event = { key, order: _list.map((c) => c.key), freeze: _freeze }
    this.events.emit('columnMove', _event)
    this.options.onColumnMove?.(_event)
    this.render()
  }

  /** 순서 규칙에 넣을 목록: 지금 묶음(사용자가 옮긴 것 포함)과 저장할 모양 */
  private orderItems(): { key: string; group: string[]; setting: ColumnSetting }[] {
    return this.getColumns().map((resolved) => ({ key: resolved.column.key, group: groupOf(resolved), setting: settingOf(resolved) }))
  }

  /** 칸 정의의 묶음 단계 수 (0~2) */
  private groupDepth(): number {
    return Math.max(0, ...this.options.columns.map((c) => groupPath(c.group).length))
  }

  /** 머리글 줄 수 (사용자 설정 headerRows → 예전 groupHeader:false → 모두) */
  getHeaderRows(): number {
    const _max = this.groupDepth() + 1
    const _saved = this.settings?.headerRows ?? (this.settings?.groupHeader === false ? 1 : _max)
    return Math.max(1, Math.min(_max, _saved))
  }

  /** 묶음째 옮기기 (묶음 머리글 끌기): firstKey 칸이 든 level 단계 묶음 덩어리를 beforeKey 앞으로 (null = 맨 끝) */
  moveGroup(firstKey: string, beforeKey: string | null, level = 0): void {
    const _items = this.orderItems()
    const _index = _items.findIndex((c) => c.key === firstKey)
    const _run = groupRuns(_items, level).find((r) => _index >= r.start && _index <= r.end)
    if (!_run) return
    const _target = beforeKey === null ? _items.length : _items.findIndex((c) => c.key === beforeKey)
    if (_target < 0 || (_target >= _run.start && _target <= _run.end + 1)) return
    const _size = _run.end - _run.start + 1
    const _moved = moveRun(_items, _run.start, _run.end, _target > _run.end ? _target - _size : _target, this.options.groupMove === 'free', level)
    if (_moved.every((c, i) => c.key === _items[i].key)) return
    const _list = _moved.map((c) => c.setting)
    this.saveSettings({ ...(this.settings ?? { v: 1 }), v: 1, columns: toColumnSettings(resolveColumns(this.options.columns, normalizeSettings({ v: 1, columns: _list }))) })
    const _event = { key: firstKey, order: _list.map((c) => c.key), freeze: this.getFreeze() }
    this.events.emit('columnMove', _event)
    this.options.onColumnMove?.(_event)
    this.render()
  }

  /** 머리글이 빈 컬럼에 이름 붙이기 (label → '동작') */
  /** 사용자가 고른 정렬 표시 모양 (없으면 옵션 기본값) */
  private sortIndicator: 'active' | 'always' | undefined

  /** 정렬 표시 모양: active = 정렬한 칸에만, always = 정렬 가능한 칸마다 ▲▼ (사용자 선택. 저장은 보기 설정과 함께) */
  getSortIndicator(): 'active' | 'always' {
    return this.appearance.sortIndicator ?? this.sortIndicator ?? this.options.sortIndicator ?? 'active'
  }

  /** 사용자 선택으로 저장 (보기 설정) */
  setSortIndicator(style: 'active' | 'always'): void {
    this.sortIndicator = style
    this.setAppearance({ sortIndicator: style })
  }

  private readonly sortableOf = (c: CombGridColumn<R>): boolean => isSortable(c as CombGridColumn<AnyRow>, this.options.sortMode ?? 'server', this.options.sortable)
  /** 제목을 비운 컬럼에 사람이 읽을 이름을 붙인다 (컬럼 키는 보이지 않게) */
  private readonly namedColumn = (c: CombGridColumn<R>): CombGridColumn<R> =>
    (c.title ? c : { ...c, title: c.label || (isSelectColumn(c) ? this.texts.selectionColumn : this.texts.buttonColumn) })

  /** 컬럼 정의 펼치기 (등록 타입) */
  private expand(columns: CombGridColumn<R>[]): CombGridColumn<R>[] {
    this.sourceColumns = columns
    return insertAdded(expandColumns(columns, this.options.columnTypes), this.options.addedColumns ?? [])
  }

  /** 행 이름 (화면 읽기용 단추 이름 등): 카드 제목 칸 → 숨길 수 없는 칸 → 첫 data 칸의 글자 */
  private rowLabelOf(row: R): string {
    const _data = this.options.columns.filter((c) => (c.type ?? 'data') === 'data')
    const _column = _data.find((c) => c.card === 'title') ?? _data.find((c) => c.hideable === false) ?? _data[0]
    return _column ? this.copyTextOf(row, _column) : ''
  }

  /**
   * 단추 누름: confirm이 있으면 그리드 대화창으로 묻고 → buttonClick 이벤트 → actions[name] 또는 기본 제공 동작.
   * 기본 제공: remove = 그 행 지우기(removeRows). actions에 같은 이름이 있으면 그것만
   */
  private async handleButtonPress(row: R, rowKey: string, column: CombGridColumn<R>, name: string, event: ActivateEvent): Promise<void> {
    const _button = column.buttons?.find((b) => b.name === name)
    if (!_button || _button.disabled?.(row)) return
    const _question = typeof _button.confirm === 'function' ? _button.confirm(row) : _button.confirm
    // 사용자가 보기 설정에서 묻기를 껐으면 바로 (개발자가 confirmAlways로 정한 단추는 늘 물음)
    if (_question && (this.appearance.askConfirm !== false || _button.confirmAlways)) {
      const _focus = document.activeElement as HTMLElement | null
      const _ok = await openConfirm(_question, { ok: this.texts.confirmOk, cancel: this.texts.confirmCancel, danger: _button.tone === 'danger' }, this.openWindows)
      _focus?.isConnected && _focus.focus()
      if (!_ok || this.isDestroyed) return
    }
    const _payload = { name, row, rowKey, column, event }
    this.events.emit('buttonClick', _payload)
    this.options.onButtonClick?.(_payload)
    const _action = this.options.actions?.[name]
    if (_action) _action({ row, rowKey, column, value: cellValue(column, row), event, button: name })
    else if (name === 'remove') {
      // 트리: 아래 행이 있으면 함께 지울지 묻는다 (몰래 같이 지워지지 않게)
      const _children = this.getDescendantKeys(rowKey).length
      if (!_children) {
        this.removeRows([rowKey])
        return
      }
      const _focus = document.activeElement as HTMLElement | null
      const _answer = await openChoice(this.texts.treeRemoveAsk.replace('{n}', String(_children)), [
        { value: 'one', text: this.texts.treeRemoveOne },
        { value: 'all', text: this.texts.treeRemoveAll, danger: true },
      ], this.texts.confirmCancel, this.openWindows)
      _focus?.isConnected && _focus.focus()
      if (!_answer || this.isDestroyed) return
      this.removeRows([rowKey], { keepChildren: _answer === 'one' })
    }
  }

  /** 행 주소 열기 (rowHref): 새 탭이면 noopener */
  private openRowHref(row: R, newTab: boolean): boolean {
    const _href = this.options.rowHref?.(row)
    if (!_href) return false
    if (newTab) window.open(_href, '_blank', 'noopener')
    else window.location.assign(_href)
    return true
  }

  /** 가운데 단추 누름 (화면이 부름) */
  private handleRowAux(rowKey: string): void {
    const _row = this.kept.get(rowKey) ?? this.displayedRows.find((r) => this.rowKeyOf(r) === rowKey)
    if (_row) this.openRowHref(_row, true)
  }

  /** select: 'row'·'rows'의 행 누름 (탐색기 방식) */
  private handleRowSelectClick(row: R, rowKey: string, event: ActivateEvent): void {
    if (!this.isSelectable(row)) return
    const _current = this.selectedKeys
    const _mouse = event as Partial<MouseEvent>
    let _next: string[]
    if (this.options.select === 'row') _next = [rowKey]
    else if (_mouse.shiftKey && this.anchorKey && this.anchorKey !== rowKey) {
      _next = rangeSelect(_mouse.ctrlKey || _mouse.metaKey ? _current : [], this.getSelectableKeys(), this.anchorKey, rowKey, true)
      if (!_next.includes(rowKey)) _next.push(rowKey)
      this.commitIfChanged(_current, _next)
      return // Shift는 기준 행을 그대로 둔다
    } else if (_mouse.ctrlKey || _mouse.metaKey) _next = toggleKey(_current, rowKey, 'multi')
    else _next = [rowKey]
    this.anchorKey = rowKey
    this.commitIfChanged(_current, _next)
  }

  private commitIfChanged(current: string[], next: string[]): void {
    if (next.length === current.length && next.every((k, i) => k === current[i])) return
    this.commitSelection(next)
  }

  private handleCellClick(row: R, rowKey: string, column: CombGridColumn<R>, event: ActivateEvent): void {
    const _select = this.options.select
    const _mouse = event as Partial<MouseEvent>
    // 행 링크: Ctrl(⌘)+누름 = 새 탭 (행 누름·선택으로 이어지지 않게)
    if ((_mouse.ctrlKey || _mouse.metaKey) && this.options.rowHref && _select !== 'rows' && _select !== 'cells' && this.openRowHref(row, true)) return
    if (_select === 'row' || _select === 'rows') this.handleRowSelectClick(row, rowKey, event)
    else if (this.options.selectOnRowClick && !_select) this.handleSelect(row, rowKey, event)
    const _payload = { row, rowKey, column, value: cellValue(column, row), event }
    this.events.emit('cellClick', _payload)
    this.options.onCellClick?.(_payload)
    // 고칠 수 있는 칸을 누르면 편집이지 행 누름(글 열기)이 아니다
    if (this.canEdit(row, column)) return
    // 동작이 등록된 칸은 그 동작만 (행 누름 = 글 열기로 이어지지 않게)
    const _action = column.action ? this.options.actions?.[column.action] : undefined
    if (_action) {
      _action(_payload)
      return
    }
    this.events.emit('rowClick', { row, rowKey, event })
    if (this.options.onRowClick) this.options.onRowClick(row, rowKey, event)
    else if (this.options.rowHref && (_select === undefined || _select === 'none')) this.openRowHref(row, false)
  }
}

function shallowEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  const _keysA = Object.keys(a as object)
  const _keysB = Object.keys(b as object)
  if (_keysA.length !== _keysB.length) return false
  return _keysA.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}
