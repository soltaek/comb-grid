import { cellValue, groupOf, isTableColumn } from '../core/columns.js'
import { paintFormat } from '../core/columnFormat.js'
import { alignOf, boolOf, formatValue, numberIn, optionLabel, displayText, isBlank } from '../core/edit.js'
import { sortKeyOf } from '../core/sort.js'
import { isAllSized, spareWidthPlace } from '../core/spareWidth.js'
import { writeClipboard } from './clipboard.js'
import { ColumnMap, type ColumnMapTarget } from './ColumnMap.js'
import { ColumnPins } from './ColumnPins.js'
import { openHeaderMenu, type HeaderMenuItem } from './HeaderMenu.js'
import { RowPicker, type KeptRow, type RowPickState } from './RowPicker.js'
import { renderPager, type PagerModel } from './Pager.js'
import { openCalendar, parseDay, type CalendarHandle, type CalendarTexts } from './Calendar.js'
import { openFilterPopup } from './FilterPopup.js'
import { isSearchable } from '../core/search.js'
import { isSelectColumn } from '../core/selection.js'
import { isFilterTextValid, normalizeDateText, type ColumnFilter, type FilterKind, type GridFilters } from '../core/filter.js'
import { buildDetail, canEditText, getCardLayout, openDetailSheet, openRowSheet, renderCards, requiredMark, setupInput } from './CardView.js'
import { fillImages, type ImageUploadView } from './images.js'
import { isImageColumn } from '../core/images.js'
import { defaultLinesOf } from '../core/lineCount.js'
import { barOptionsOf, barSpanOf, type BarScale } from '../core/cellCharts.js'
import { numberOf } from '../core/summary.js'
import { fillSpark, paintBar } from './cellCharts.js'
import { fillGroupRow, type RowGroupView } from './rowGroups.js'
export type { RowGroupView } from './rowGroups.js'
import type { ToolbarStyle } from '../core/appearance.js'
import type { ActivateEvent, Align, AnyRow, CellAddress, CombGridColumn, CombGridColors, CombGridTexts, GridView, ResolvedColumn, RowColor, SelectionMode, SortItem, SortMode, ToolbarItem, VerticalAlign } from '../core/types.js'
import { LineHeights } from '../core/lineHeights.js'
import { FastScroll } from './FastScroll.js'
import { RowScroll } from './RowScroll.js'
import { isAltEnter, LineBreaker } from './LineBreaker.js'
import { openGoRow, type GoRange } from './GoRow.js'
import { formatNumber } from '../i18n/index.js'
import { isMergedColumn, mergeKeyer } from '../core/columnMerge.js'
import { icon, type IconName } from '../icons.js'

/** 편집 상태 (그리기에 필요한 만큼만). 읽기 전용 그리드면 null */
/** 선택 목록이 이보다 길면 글자로 찾는 입력칸(자동 완성)으로 고친다 */
const SELECT_SEARCH_FROM = 10
/** 가상 스크롤: 보이는 행 위아래로 더 그려 둘 행 수 */
const VIRTUAL_OVERSCAN = 15
/** 가상 스크롤 중에 고정하려고 늘 그려 두는 행 수의 한도. 표 높이를 넘는 만큼은 어차피 고정하지 않는다 */
const FROZEN_LIMIT = 100
/** 행 고정 손잡이를 표 왼쪽 바깥에 줄여서라도 놓을 수 있는 가장 좁은 자리 px */
const ROW_HANDLE_MIN = 10
/** 묶음 제목이 읽히는 최소 폭 px: 고정한 컬럼이 이보다 좁으면 제목 줄은 고정하지 않는다 */
const MIN_GROUP_TITLE = 120
/** 칸 안에 호스트가 넣은 누를 것: 누르면 그 동작만 하고 그리드는 편집을 시작하지 않는다 */
import { wrapLink } from './link.js'
import { SearchBox, SearchMarks, type SearchTexts, type SearchView } from './SearchBox.js'
import { ToolsCorner } from './ToolsCorner.js'

const HOST_CONTROLS = 'a[href],button,input,select,textarea,label'
let listSeq = 0
/** 여러 줄 편집창이 한 번에 보이는 줄 수의 한도 */
const EDITOR_LINES = 8

/** 고치는 중인 칸 */
interface EditSession {
  td: HTMLTableCellElement
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  /** 칸에 넣은 것 (입력칸이거나, 입력칸과 단추를 담은 상자) */
  box: HTMLElement
  cell: CellAddress
  /** 바로 타자로 열었는지: 네 방향키가 모두 옆 칸으로 */
  typed: boolean
  /** 한 번 눌러 열었는지: ↑↓가 옆 행으로 */
  clicked: boolean
  /** 줄바꿈을 넣을 수 있는 글자 칸인지 */
  isText: boolean
  done: boolean
  saved: Node[]
  /** 이 값 그대로 닫으면 고치지 않은 것 */
  start: string
}

export interface ViewEdit<R = AnyRow> {
  canEdit(row: R, column: CombGridColumn<R>): boolean
  /** 편집창에 처음 보일 글자 */
  text(row: R, column: CombGridColumn<R>): string
  errorOf(rowKey: string, colKey: string): string | undefined
  /** 바뀐 행 표시 (trackChanges일 때만) */
  statusOf(rowKey: string, row: R): 'added' | 'modified' | undefined
}

/** 선택 상태 (그리기에 필요한 만큼만) */
export interface ViewSelection<R = AnyRow> {
  mode: SelectionMode
  isSelected(rowKey: string): boolean
  isSelectable(row: R): boolean
  /** 머리글 전체 선택 상태 */
  all: 'none' | 'some' | 'all'
  /** 라디오 묶음 이름 (그리드마다 다르게) */
  name: string
}

/** 화면이 쓰는 트리 상태 */
export interface TreeViewState<R = AnyRow> {
  /** ▸/▾·들여쓰기를 보일 칸 키 (안 보이면 첫 데이터 칸) */
  column: string
  /** 평평한 보기 (들여쓰기·접기 없음, 자식에 부모 표시) */
  flat: boolean
  levelOf(key: string): number
  /** 바로 아래 자식 수 (평평한 보기 = 0) */
  childCount(key: string): number
  expanded(key: string): boolean
  /** 평평한 보기에서 자식 앞에 붙일 부모 표시 ('' = 없음) */
  parentLabel(row: R, key: string): string
  /** 트리 합계 칸 값 (자식이 있는 행·treeSum 칸만, 아니면 undefined) */
  sumOf(row: R, column: CombGridColumn<R>): number | undefined
}

/** 보일 행도 묶음 제목도 없는 표인지 (모두 접은 묶음은 빈 표가 아니다) */
const isBlankTable = (state: { rows: unknown[]; groups: RowGroupView[] | null }): boolean => !state.rows.length && !state.groups?.length

/** 그리기 층이 받는 화면 상태. 나중에 가상 스크롤 View도 같은 상태를 받는다 */
export interface ViewState<R = AnyRow> {
  columns: ResolvedColumn<R>[]
  rows: R[]
  rowKeyOf: (row: R) => string
  sort: SortItem[]
  sortMode: SortMode
  /** 머리글을 눌러 정렬할 수 있는 칸인지 (칸 sortable → 그리드 sortable → 정렬 방식 기본값) */
  sortableOf: (column: CombGridColumn<R>) => boolean
  tableClassName?: string
  striped: boolean
  /** 맨 왼쪽 행 번호 (null = 끔). offset = 첫 행 앞에 있는 행 수, digits = 칸 폭을 정하는 자릿수 */
  rowNumbers: { offset: number; digits: number } | null
  /** 행 번호로 이동하는 칸의 글자 */
  goTexts: CombGridTexts
  /** 정렬 표시: active = 정렬한 칸에만 ▲/▼, always = 정렬 가능한 모든 칸에 ▲▼를 흐리게 두고 정렬 방향만 진하게 */
  sortIndicator: 'active' | 'always'
  /** 정렬 표시 모양 */
  sortIcon: 'arrow' | 'tri' | 'both'
  /** 칸 선: inner = 양옆 없음, ticks = 짧은 구분선, rows = 세로선 없음 */
  gridLines: 'all' | 'inner' | 'ticks' | 'rows' | 'none'
  /** 표 위 도구 줄 단추 */
  toolbar: ToolbarItem[]
  /** 그중 검색 칸 앞에 놓일 단추 수 */
  toolsBeforeSearch: number
  /** 트리가 모두 펼쳐졌는지. 접을 줄이 없으면 null (펼치기 단추를 숨김) */
  treeOpen: boolean | null
  /** 설정한 뒤에 새로 생긴 칸이 있음 → 컬럼 단추에 점 */
  hasNewColumns: boolean
  /** 두 번 누르고 길게: [글자 전체 선택, 복사] 까지 누르고 있는 시간 ms */
  longPressMs: [number, number]
  /** 머리글 ⋮ 메뉴 (칸 전체 선택·복사) */
  columnSelect: boolean
  freezeMenu: boolean
  /** ⋮ 메뉴에 화면이 더한 항목이 있을 수 있는지 */
  headMenu: boolean
  /** 붙인 편집 모드의 화면 조각과, 한 번 누르면 고치는지 (켜져 있을 때) */
  editMode: { bar: HTMLElement; panel: HTMLElement; oneClick: boolean; removeOff: boolean } | null
  /** 머리글 핀으로 왼쪽 고정 */
  headPin: boolean
  /** 오른쪽 고정한 컬럼 키 (null = 오른쪽 고정을 쓰지 않는 표) */
  pinRight: string[] | null
  /** 합계 행 (화면 글자): 칸 키 → 글자, label은 첫 칸 */
  summaryRows: { label: string; cells: Record<string, string> }[]
  /** 범위를 고르면 표 아래 개수·합계·평균 */
  rangeSummary: boolean
  /** 머리글 거르기 (거를 칸이 없으면 null) */
  filter: { shown: boolean; kinds: Record<string, FilterKind>; values: GridFilters; count: number; result: string } | null
  /** 쪽 넘김 줄 (없으면 숨김) */
  pager: PagerModel | null
  colors?: CombGridColors
  height?: number | string
  maxHeight?: number | string
  /** 활성 셀 (키보드 위치). 없으면 첫 칸이 Tab으로 들어오는 자리 */
  active: CellAddress | null
  /** 범위 선택의 시작 칸 (활성 셀과 다르면 그 사이 사각형이 범위) */
  anchor: CellAddress | null
  /** 편집 (null = 읽기 전용) */
  edit: ViewEdit<R> | null
  /** 이미지 칸 */
  images: {
    /** 올리는 중이거나 실패한 칸 */
    uploadOf(rowKey: string, colKey: string): ImageUploadView | undefined
    /** 그림을 불러오지 못함 */
    failed(rowKey: string, column: CombGridColumn<R>, url: string): void
  }
  rowClassName?: (row: R) => string | undefined
  emptyText: string
  /** 결과 내 검색 칸 (없으면 null) */
  search: SearchView | null
  emptyClassName?: string
  /** 목록을 불러오는 중 */
  loading: boolean
  loadingText: string
  resizable: boolean
  /** 머리글 끌어 컬럼 순서 바꾸기 */
  columnMove: boolean
  /** 내용에 맞춤의 최대 너비 px */
  maxFitWidth: number
  /** 떠 있는 머리글·가로 스크롤바 (페이지 스크롤 표) */
  floating: { header: boolean; scrollbar: boolean; top: number | (() => number) }
  /** 보기 설정 CSS 변수 (테마·색·글자·행 높이) */
  appearanceVars: Record<string, string>
  /** 사용자 보기 설정 — 글자·값·동작 */
  display: {
    /** 긴 글자를 한 줄로 자르고 … */
    clip: boolean
    /** 컬럼마다 정한 줄 수 (컬럼 키 → 1~3 그만큼만 보이고 …, 0 = 모두). 없는 컬럼은 clip을 따름 */
    lines: Record<string, number>
    /** 한 줄로 보기 (null = 끔). epoch가 바뀌면 폭을 처음부터 다시 맞추고, 같으면 늘리기만 한다 */
    fit: { epoch: number } | null
    headWrap: boolean
    negativeRed: boolean
    /** 빈 값 표시 글자 (빈 값 = 빈칸) */
    empty: string
    date?: 'dot' | 'slash' | 'short'
    enterMove: 'down' | 'right' | 'stay'
    pagerTop: boolean
    /** 카드에서 label이 없는 컬럼은 title을 이름으로 보인다 */
    cardLabel: boolean
    /** 합계 줄을 아래에 고정 (false = 표 맨 끝) */
    summaryStick: boolean
  }
  /** 보일 묶음 단계 수 (0 = 칸 제목 한 줄, 1 = 안쪽 묶음, 2 = 모두). 바깥부터 숨김 */
  groupLevels: number
  /** select: 'row'·'rows' — Shift+누름도 행 누름으로 넘김 (행 범위 선택) */
  rowSelectClick: boolean
  /** 취소선 그은 행 키 */
  struck: Set<string>
  /** 행 키 → 칠한 색 */
  rowColors: Record<string, RowColor>
  /** 행 번호로 고르기와 모아 두기 (null = 안 씀). 모은 행은 rows에서 빠져 있다 */
  rowPick: RowPickState<R> | null
  /** 같은 값 합치기(mergeSame) 켬 (사용자가 끄면 false) */
  merge: boolean
  /** 칸 끌기·Shift+누름 범위 (select: 'cell'이면 끔) */
  rangeSelect: boolean
  /** 행이 링크 (rowHref): 가운데 단추 = 새 탭 */
  rowLinks: boolean
  /** 트리 (없으면 트리 아님) */
  tree: TreeViewState<R> | null
  /** 칸 막대(bar)의 눈금. 그릴 것이 없으면 null */
  barScaleOf(column: CombGridColumn<R>): BarScale | null
  /** 행 묶음 제목 (before 순서, 묶지 않으면 null) */
  groups: RowGroupView[] | null
  /** 지금 묶는 컬럼 키 (바깥 → 안쪽) */
  groupBy: string[]
  /** 행 묶음을 쓸 수 있는 표인지 (트리면 false) */
  canGroup: boolean
  /** 지금 보는 행 옅게 칠하기 */
  currentRow: boolean
  /** 그리드 기본 정렬 (컬럼 값이 이긴다) */
  aligns: { align?: Align; headerAlign?: Align | 'cell'; valign?: VerticalAlign; headerValign?: VerticalAlign; /** 여러 행을 합친 칸은 가운데 대신 첫 행의 글자 높이에 */ mergedTop?: boolean }
  selection: ViewSelection<R>
  /** 카드 보기: 그리드 폭이 이 값(px)보다 좁으면 카드로 (0 = 끔) */
  cardView: number
  /** 카드 누르면 자세히 창 */
  cardDetail: boolean
  /** 좁을 때 볼 모양 (사용자가 [표로 보기]를 고르면 table) */
  view: GridView
  /** 넓은 화면 보기 (wideSwitch일 때만 씀) */
  wideView: GridView
  /** 넓은 화면에도 [카드로 보기] 단추 (보기 설정 viewSwitch, cardView를 켠 표만) */
  wideSwitch: boolean
  /** 고를 수 있는 보기 (단추로 하나씩). null이면 카드 ↔ 표 단추 하나, 빈 배열이면 단추 없음 */
  views: GridView[] | null
  /** 머리글이 없는 보기에 정렬 고르기를 보일지 */
  sortPick: boolean
  /** 처음 정렬: 정렬 고르기의 [기본 순서]가 뜻하는 것 */
  defaultSort: SortItem[]
  /** 툴바 모양 (좁은 화면·손가락 화면·카드 보기는 늘 buttons로 그림) */
  toolbarStyle: ToolbarStyle
  /** 아이콘 옆에 이름을 늘 보일지 (bar·icons) */
  toolbarLabel: 'hover' | 'always'
  /** 툴바 왼쪽 개발자 자리 */
  toolbarStart?: string | HTMLElement
  /** 카드에 놓을 컬럼 (정의 순서, 선택 컬럼 제외) */
  cardColumns: CombGridColumn<R>[]
  /** 행 이름 (화면 읽기용 단추 이름 등) */
  rowLabelOf?: (row: R) => string
  /** 언어 코드 (칸을 그리는 함수에 넘김) */
  locale: string
  /** 컬럼 정의 배열 그대로 (같으면 바뀐 행만 다시 그린다) */
  definitions: unknown
  /** 고정 얼음 아이콘을 보일지 */
  freezable: boolean
  /** 행 고정을 쓰는지 (사용자 보기 설정, 기본 끔) */
  rowFreezable: boolean
  /** 왼쪽 고정 컬럼 수 (보이는 컬럼 기준) */
  freeze: number
  /** 위 고정 행 수 (지금 보이는 순서 기준) */
  freezeRows: number
  /** 가상 스크롤: 행이 이 수 이상이고 표 안 세로 스크롤(height·maxHeight)이 있으면 보이는 행만 그린다 (0 = 끔) */
  virtual: number
  /** 페이지 전체를 스크롤할 때도 보이는 행만 그리는지 */
  isPageVirtual: boolean
  texts: SearchTexts & CalendarTexts & { filterDatePick: string; menuSortAsc: string; menuSortDesc: string; menuSortNone: string; menuHide: string; menuLines: string; rowNumber: string; scrollRow: string; pageSortHint: string; resizeHint: string; selectAll: string; selectRow: string; freezeHint: string; freezeLabel: string; freezeToHere: string; pinHere: string; pinnedRight: string; pinRight: string; unpinRight: string; unpinRightAll: string; freezeNone: string; freezeRowsHint: string; freezeRowsLabel: string; viewTable: string; viewCard: string; viewWebzine: string; viewGallery: string; viewPick: string; sortPick: string; sortPickNone: string; toolbarColumns: string; toolbarSettings: string; toolbarColumnsNew: string; toolbarExcel: string; toolbarCsv: string; toolbarFilter: string; filterClear: string; filterText: string; filterNumber: string; filterDate: string; filterAll: string; filterPicked: string; filterExcept: string; filterSelectAll: string; filterEmptyValue: string; filterSearch: string; filterInvalid: string; filterLabel: string; copied: string; copiedRow: string; copyFailed: string; copiedLines: string; headMenu: string; selectColumn: string; copyColumn: string; copyColumnWithTitle: string; summaryLabel: string; rangeCount: string; rangeSum: string; rangeAvg: string; sheetTitle: string; sheetCancel: string; sheetApply: string; detailTitle: string; detailClose: string; imageOpen: string; imageAdd: string; imageBusy: string; imageFailed: string; treeExpand: string; treeCollapse: string; treeChildren: string; datePick: string; toolbarOneLine: string; toolbarExpandAll: string; toolbarCollapseAll: string; linesDefault: string; linesCount: string; linesAll: string; linesNext: string; groupThis: string; groupExpandAll: string; groupCollapseAll: string }
}

export interface ViewHandlers<R = AnyRow> {
  headerClick(column: CombGridColumn<R>, event: MouseEvent): void
  cellClick(row: R, rowKey: string, column: CombGridColumn<R>, event: ActivateEvent): void
  /** button 컬럼의 단추 누름 (name = 단추 이름) */
  buttonPress(row: R, rowKey: string, column: CombGridColumn<R>, name: string, event: ActivateEvent): void
  /** 너비 끌기가 끝났을 때. width가 null이면 기본 너비로 (손잡이 더블클릭) */
  resizeEnd(column: CombGridColumn<R>, width: number | null, others?: Record<string, number>): void
  /** 그 컬럼의 모든 행 글자 (화면 모양, 안 그린 행 포함) — 내용에 맞춤. limit = 앞에서부터 이만큼만 */
  columnTexts(column: CombGridColumn<R>, limit?: number): string[]
  /** 컬럼의 보일 줄 수를 정함 (undefined = 설정대로) */
  columnLines(key: string, lines: number | undefined): void
  /** 선택 칸(체크·라디오)을 누름 */
  select(row: R, rowKey: string, event: ActivateEvent): void
  /** 가운데 단추로 행 누름 (rowHref 새 탭) */
  rowAux(rowKey: string): void
  /** 머리글 전체 선택을 누름 */
  selectAll(event: MouseEvent): void
  /** 활성 셀이 바뀜 (누르거나 방향키). anchor = 범위 시작 칸 (범위가 없으면 cell과 같음) */
  activate(cell: CellAddress, anchor: CellAddress): void
  /** 이미지 칸을 누름 (올리는 중·그림·추가 단추 어느 것이든) */
  imagePress(row: R, rowKey: string, column: CombGridColumn<R>, event: ActivateEvent): void
  /** 이미지 칸에 파일을 끌어다 놓거나 붙여넣음 */
  imageFiles(rowKey: string, column: CombGridColumn<R>, files: File[]): void
  /** 칸 하나를 글자로 고침 (편집창 확정·체크박스) */
  edit(cell: CellAddress, text: string): void
  /** 카드 편집 창: 한 행 여러 칸 (컬럼 키 → 글자) */
  editRow(rowKey: string, changes: Record<string, string>): void
  /** 다시 그려 달라 (카드 ↔ 표 바뀔 때: React 포털도 다시 붙게 그리드가 그린다) */
  refresh(): void
  /** 범위(없으면 활성 셀) 지우기 — Delete·잘라내기 */
  clear(): void
  /** 활성 셀부터 붙여넣기 (엑셀 복사 글) */
  paste(text: string): void
  /** 범위(없으면 활성 셀)를 엑셀에 붙일 글로 */
  copy(): string
  /** 복사 직전: 호스트가 바꾼 글, 막으면 null */
  copyFilter(text: string, cut: boolean): string | null
  /** 편집 칸이 아닌 칸을 두 번 누름 */
  dblClick(row: R, rowKey: string, column: CombGridColumn<R>, event: MouseEvent): void
  /** 칸에서 키를 누름 (편집창 밖). 호스트가 막았으면 true */
  keyDown(event: KeyboardEvent, cell: CellAddress | null): boolean
  /** 칸 편집창이 열림·닫힘 */
  editStart(cell: CellAddress): void
  editEnd(cell: CellAddress, cancelled: boolean): void
  /** 채우기 (Ctrl+D 아래로·Ctrl+R 오른쪽으로): 범위의 첫 행(열) 값을 나머지에. 한 줄뿐이면 바로 위(왼쪽) 값을 */
  fill(direction: 'down' | 'right'): void
  /** Ctrl+5 취소선 */
  strike(): void
  /** 행 번호로 고른 행이 바뀜 */
  rowPickChange(keys: string[]): void
  /** 모은 행의 at번째 앞에 넣기 (이미 모은 행이면 옮기기), 빼기 */
  rowKeep(keys: string[], at: number): void
  rowUnkeep(keys: string[]): void
  rowStrike(keys: string[], on: boolean): void
  rowColor(keys: string[], color: RowColor | null): void
  /** 여러 행의 복사 글 */
  rowsCopyText(keys: string[], withTitle: boolean): string
  /** 행 번호 오른쪽 클릭 메뉴의 항목. isAll = 모서리에서 열어 모든 행을 고름 */
  rowMenu(keys: string[], isAll: boolean): HeaderMenuItem[]
  /** 행 번호로 이동할 수 있는 번호 (행 번호를 껐으면 null) */
  goRange(): GoRange | null
  goToRow(no: number): void
  /** 트리 행 펼치기·접기 (expanded 없으면 뒤집기) */
  treeToggle(rowKey: string, expanded?: boolean): void
  /** 묶음 접기·펼치기 */
  groupToggle(path: string[]): void
  /** 이 컬럼으로 묶기·풀기 (이미 묶었으면 안쪽 단계로 더한다) */
  groupColumn(key: string, on: boolean): void
  /** 묶음 모두 펼치기·접기 */
  groupAll(open: boolean): void
  /** 고른 범위의 고칠 수 있는 칸 모두에 같은 글 (Ctrl+Enter) */
  fillText(text: string): void
  /** 칸(열) 전체 복사 글: 화면 순서대로 줄바꿈, withTitle이면 맨 위에 제목 */
  columnCopyText(column: CombGridColumn<R>, withTitle: boolean): string
  /** 칸 하나의 복사 글 (화면에 보이는 값) */
  cellCopyText(row: R, column: CombGridColumn<R>): string
  /** 칸의 숫자 값 (원래 값 기준, 숫자가 아니면 null): 범위 합계용 */
  cellNumber(row: R, column: CombGridColumn<R>): number | null
  /** 행 하나: 보이는 칸들을 탭으로 이어 (엑셀에 한 줄로 붙음) */
  rowCopyText(row: R): string
  undo(): void
  redo(): void
  /** 얼음 아이콘을 끌어 고정 컬럼 수를 정함 */
  freezeChange(count: number): void
  freezeRowsChange(count: number): void
  /** 오른쪽 고정하거나 풀기 (key가 null이면 모두) */
  pinRight(key: string | null, on: boolean): void
  /** 머리글을 끌어 key 컬럼을 beforeKey 앞으로 (null = 맨 끝), freeze = 옮긴 뒤 고정 수 */
  columnMove(key: string, beforeKey: string | null, freeze: number): void
  /** 묶음 머리글을 끌어 묶음째 옮기기: group 묶음(첫 칸 firstKey가 든 덩어리)을 beforeKey 앞으로(null = 맨 끝) */
  groupMove(firstKey: string, beforeKey: string | null, level: number): void
  /** 좁은 화면의 [표로 보기]/[카드로 보기] 단추 */
  /** wide: 넓은 화면에서 누름 (넓은 화면 보기는 따로 저장) */
  viewChange(view: GridView, wide: boolean): void
  /** 정렬 고르기에서 고름 (빈 배열 = 정렬 안 함) */
  sortTo(sort: SortItem[]): void
  /** 머리글 ⋮ 메뉴: 컬럼 숨기기, 화면이 더한 항목 */
  columnHide(key: string): void
  headItems(column: CombGridColumn<R>): { label: string; checked?: boolean; run(): void }[]
  /** 도구 줄 단추 누름 */
  toolbarPress(item: ToolbarItem): void
  /** 결과 내 검색어 */
  searchChange(text: string): void
  /** 쪽 넘김 */
  pageTo(page: number): void
  pageSizeTo(size: number): void
  pageLimit(): void
  /** 거르기 */
  filterChange(key: string, filter: ColumnFilter | null): void
  filterClear(): void
  filterOptions(key: string): string[]
  /** 그리드 render 밖에서 행을 새로 그렸다 (가상 스크롤): React 포털 등을 붙이게 */
  rendered(): void
}

/** 그리기 층 인터페이스: <table> 그리기, 나중에 div 그리드(가상 스크롤·고정 컬럼)를 같은 자리에 */
export interface View<R = AnyRow> {
  /** 그리드의 폭이 width보다 좁은지 (안 보이는 동안은 false) */
  isNarrowerThan(width: number): boolean
  render(state: ViewState<R>): void
  toTop(): void
  /** 그려 둔 행을 다음 그리기에서 모두 새로 만든다 (행 객체가 같아도 안의 값이 바뀌었을 때) */
  forgetRows(): void
  /** 행 번호로 고른 행 (화면 순서) */
  getPicked(): string[]
  setPicked(keys: string[]): void
  /** 자리가 있는지 보고 모아 두기, 빼기 */
  keepRows(keys: string[]): void
  unkeepRows(keys: string[]): void
  copyRows(keys: string[], withTitle: boolean): void
  focusActive(): void
  /** 활성 셀을 옆으로 옮긴다 (포커스는 그대로) */
  moveActive(rowStep: number, colStep: number): void
  /** 셀 편집창을 닫는다. commit = 적던 값을 넣는다 */
  closeEditor(commit: boolean): void
  /** 열린 셀 편집창 (없으면 null) */
  openEditor(): { cell: CellAddress; el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement } | null
  /** 지금 그려진 셀 (표가 아니거나 가려진 행이면 null) */
  cellElement(cell: CellAddress): HTMLTableCellElement | null
  /** 카드로 보고 있는지 */
  isCards(): boolean
  /** 이 행이 보이게 스크롤하고 잠깐 강조한다 */
  goToRow(key: string): void
  /** 행 번호를 넣는 칸을 연다. fromTool = 툴바 버튼 아래에 (버튼이 안 보이면 행 번호 머리글 아래) */
  openGoRow(fromTool?: boolean): void
  /** 화면 읽기 알림 */
  announce(text: string): void
  /** 화면 아래 짧은 알림 */
  showToast(message: string, action?: { label: string; run(): void }): void
  /** 칸 키 → 지금 그려진 머리글 폭 px (좁은 화면 카드 보기 등 표가 없으면 빈 값) */
  columnWidths(): Record<string, number>
  /** 표를 넣은 자리의 글자 크기 px (잴 수 없으면 0) */
  siteFontSize(): number
  /** 내용에 딱 맞는 컬럼 폭 px (표로 그려져 있지 않으면 null) */
  fitWidth(key: string): number | null
  /** 머리글 배경·글자색 (화면 테마) */
  headerColors(): { fill?: string; color?: string }
  /** 파일 내려받기 */
  download(data: BlobPart, fileName: string, type: string): void
  /** 도구 줄 단추를 만드는 중 표시 (두 번 누름 막기) */
  setToolBusy(item: ToolbarItem, busy: boolean): void
  /** 컬럼을 줄여 보이는 작은 표를 열거나 닫는다. 표가 없는 보기면 null */
  toggleColumnMap(target: ColumnMapTarget): 'opened' | 'closed' | null
  /** 툴바를 숨긴 모양으로 그렸는지 (휴대폰과 좁은 화면은 숨기지 않는다) */
  isToolbarHidden(): boolean
  destroy(): void
}

/**
 * 편집창을 칸에 넣는다. 글자 노드만 떼어 두고, 요소(호스트 JSX·render 노드)는 그대로 두고 CSS로 숨긴다:
 * React 포털이 넣은 노드를 그리드가 떼면 React가 나중에 지울 때 오류가 나서 표 전체가 사라진다.
 */
function coverCell(td: HTMLTableCellElement, box: HTMLElement): Node[] {
  // 편집창이 칸을 꽉 채우게: 칸 높이는 내용이 정해서 CSS의 100%로는 채워지지 않는다
  const _style = getComputedStyle(td)
  const _height = td.getBoundingClientRect().height - (parseFloat(_style.borderTopWidth) || 0) - (parseFloat(_style.borderBottomWidth) || 0)
  box.style.minHeight = _height > 0 ? `${_height}px` : ''
  const _texts = [...td.childNodes].filter((n) => n.nodeType !== Node.ELEMENT_NODE)
  for (const _text of _texts) _text.remove()
  td.classList.add('cg-editing')
  td.appendChild(box)
  return _texts
}

/** 합친 칸의 글자를 따라오는 상자에 넣는다 (글자 노드만 있을 때, 이미 넣었으면 그대로) */
function wrapMergeText(td: HTMLTableCellElement): void {
  if (td.firstElementChild?.classList.contains('cg-merge-text')) return
  if ([...td.childNodes].some((n) => n.nodeType !== Node.TEXT_NODE && !(n as HTMLElement).classList?.contains('cg-link')) || !td.textContent) return
  const _span = document.createElement('span')
  _span.className = 'cg-merge-text'
  _span.append(...td.childNodes)
  td.appendChild(_span)
}

/** 편집 취소: 편집창을 빼고 떼어 둔 글자를 되돌린다 */
function uncoverCell(td: HTMLTableCellElement, box: HTMLElement, saved: Node[]): void {
  box.remove()
  td.prepend(...saved)
  td.classList.remove('cg-editing')
}

const toCssSize = (w: number | string | undefined) => (typeof w === 'number' ? `${w}px` : w)

/** 카드를 한 번에 그리는 장수 */
const CARD_STEP = 100

/** 행 번호 칸의 폭을 정하는 가장 큰 자릿수 */
const NUMBER_DIGITS = 5

/** 오늘 날짜 YYYY-MM-DD (이 PC 시간대) */
function todayText(): string {
  const _now = new Date()
  return `${_now.getFullYear()}-${String(_now.getMonth() + 1).padStart(2, '0')}-${String(_now.getDate()).padStart(2, '0')}`
}

/** 도구 줄 단추 아이콘 (icons.ts, Lucide 모양) */
const TOOLBAR_ICONS: Record<ToolbarItem, IconName> = { columns: 'columns', settings: 'settings', filter: 'filter', oneLine: 'oneLine', goRow: 'goRow', expand: 'expandAll', excel: 'download', csv: 'fileDown' }

/** 한 줄로 보기에서 폭을 재는 행 수 상한, 컬럼마다 실제로 재는 긴 글자 수, 그려진 칸 중 재는 수 */
const FIT_ROW_LIMIT = 5000
const FIT_TEXT_LIMIT = 40
const FIT_CELL_LIMIT = 300

/** 글자 폭 어림값: 한글·한자 같은 넓은 글자는 두 칸 */
function roughWidth(text: string): number {
  let _width = 0
  for (let i = 0; i < text.length; i++) _width += text.charCodeAt(i) > 0x2e7f ? 2 : 1
  return _width
}

/** 어림값이 큰 줄만 남긴다 (모든 글자를 재지 않게) */
function longestLines(texts: string[], limit: number): string[] {
  const _lines = [...new Set(texts.flatMap((t) => (t.includes('\n') ? t.split('\n') : t)))]
  if (_lines.length <= limit) return _lines
  return _lines.map((text) => ({ text, width: roughWidth(text) })).sort((a, b) => b.width - a.width).slice(0, limit).map((x) => x.text)
}

/** 고정 컬럼 오른쪽에 최소한 남길 스크롤 폭(px). 고정 폭이 화면보다 넓으면 나머지 컬럼을 볼 수 없어서 */
const MIN_SCROLL_ROOM = 48
/** 핀을 두 번 누른 것으로 보는 시간, 핀으로 푼 뒤 머리글이 쉬는 시간 ms */
const PIN_PAUSE = 400

/**
 * 캔버스 글자 재기용 글꼴. computed style의 font 한 줄은 font-variant-numeric(tabular-nums) 같은 값이 있으면 빈 문자열이 되어
 * 캔버스가 기본 10px로 재고 맞춤 폭이 좁게 나온다. 그래서 항목별로 읽어 조립한다
 */
function canvasFontOf(style: CSSStyleDeclaration): string {
  return [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].filter(Boolean).join(' ')
}

/**
 * <table> 그리기. 데이터는 textContent·노드로만 넣는다(innerHTML 안 씀).
 * 클릭은 표 하나에 리스너 하나(위임)로 받는다.
 */
export class TableView<R = AnyRow> implements View<R> {
  /** 내용에 맞춤 글자 재기용 (그리드 전체에 하나) */
  private static measureCanvas: HTMLCanvasElement | undefined
  /** 단추 칸에서 키보드로 고른 단추 (0부터) */
  private buttonIndex = 0
  private wrap: HTMLDivElement
  private freezeBar: HTMLDivElement
  private loadingBox: HTMLDivElement
  /** 마지막으로 그린 행 수: 불러오는 동안 행을 비워도 회색 줄로 비슷한 높이를 지킨다 */
  private lastRowCount = 0
  private freezeHandle: HTMLButtonElement
  /** 머리글 맨 윗선의 파란 굵은 줄: 고정된 칸 폭만큼 */
  private freezeTrack: HTMLDivElement
  /** 행 고정: 표 왼쪽 끝의 파란 세로줄(고정 행 높이만큼) + 줄 끝 손잡이, 끄는 동안 가로 점선 */
  private rowBar: HTMLDivElement
  private rowTrack: HTMLDivElement
  private rowHandle: HTMLButtonElement
  private rowGuide: HTMLDivElement
  private rowsWanted = 0
  private rowsShown = 0
  /** 고정한 행의 높이 합 px */
  private frozenHeight = 0
  private frozenRowEls: HTMLTableRowElement[] = []
  private scroll: HTMLDivElement
  private freezeGuide: HTMLDivElement
  private table: HTMLTableElement
  /** 카드 보기 (휴대폰) */
  private cards: HTMLDivElement
  private isCardMode = false
  /** 범위 상태 줄에 지금 적힌 것이 어느 범위의 것인지 */
  private counted: { rows: R[]; visible: CombGridColumn<R>[]; range: string } | null = null
  /** 그리드 폭이 카드 기준보다 좁은지 (좁으면 보기 바꾸기 단추를 보인다) */
  private isNarrow = false
  private viewBar: HTMLDivElement
  private corner: ToolsCorner
  private viewSwitch: HTMLButtonElement
  /** 보기가 여러 가지일 때의 단추 묶음 */
  private viewPick: HTMLDivElement
  /** 머리글이 없는 보기의 정렬 고르기 */
  private sortPick: HTMLSelectElement
  /** 넓은 화면 카드의 빠른 보기 패널 (카드를 누르면 오른쪽에 그 행 내용) */
  private side!: HTMLElement
  private sideKey: string | null = null
  private toolbarBox: HTMLDivElement
  /** 검색 칸 앞에 놓은 단추들. 없으면 문서에 넣지 않는다 (검색 칸을 옮기면 치던 글이 끊기므로 단추를 나눈다) */
  private toolbarFront = document.createElement('div')
  /** 툴바 단추마다 같이 다니는 요소 (필터 = 결과 수, 단추, 지우기) */
  private toolGroups: HTMLElement[][] = []
  /** toolbarFront에 놓은 단추 수 */
  private toolsInFront = 0
  private searchBox = new SearchBox((text) => this.handlers.searchChange(text))
  private searchMarks = new SearchMarks()
  /** 툴바 왼쪽 개발자 자리 (제목·업무 단추) */
  private toolbarStart: HTMLDivElement
  /** 지금 그린 도구 줄 (같으면 다시 안 그림) */
  private toolbarDrawn = ''
  private sheet: HTMLDialogElement | null = null
  /** 연 머리글 메뉴 */
  private headMenu: { close(): void } | null = null
  private lastRender: { state: ViewState<R>; visible: CombGridColumn<R>[] } | null = null
  private readonly onClick = (e: MouseEvent) => this.handleClick(e)
  private readonly onKey = (e: KeyboardEvent) => this.handleKey(e)
  private resizeObserver: ResizeObserver | null = null
  private layoutFrame = 0
  /** 원하는 고정 수(설정)와 화면 폭 때문에 실제로 고정한 수 */
  private freezeWanted = 0
  /** 머리글 끌기가 끝난 바로 뒤의 click 무시 */
  private suppressHeadClick = false
  private freezeShown = 0
  private hadFrozen = false
  /** 오른쪽 고정 */
  private pins: ColumnPins
  /** 핀으로 푼 때, 오른쪽 고정한 컬럼의 핀을 누른 때와 그 컬럼 */
  private unpinnedAt = -Infinity
  private pinPress = { key: '', at: -Infinity }
  /** 컬럼마다 머리글 칸 (묶음 머리글이 있으면 둘째 줄 칸 포함, 컬럼 순서) */
  private columnHeads: HTMLTableCellElement[] = []
  /** 묶음 머리글 칸 (data-first·data-last = 묶은 컬럼 범위) */
  private groupHeads: HTMLTableCellElement[] = []
  private headRowCount = 1
  /** 범위 표시를 붙인 칸 (지울 때 표 전체를 찾지 않게) */
  private rangeTds: HTMLElement[] = []
  private isDragging = false
  /** 다시 그리며 편집창을 옮기는 중 (그동안 blur는 확정이 아님) */
  private isRelocating = false
  /** 범위 시작 칸 */
  private anchorCell: CellAddress | null = null
  /** 지금 활성 셀 (화면에 안 그려져 있어도 — 가상 스크롤) */
  private activeCell: CellAddress | null = null
  /** 가상 스크롤: 켜졌는지, 그린 줄 범위 [start, end) */
  /** frozen = 그린 범위 위에 따로 그려 둔 고정 행 수 (범위가 첫 줄부터면 0) */
  private virtualWindow = { isOn: false, start: 0, end: 0, frozen: 0 }
  private readonly lineHeights = new LineHeights()
  /** 세로 스크롤 자리 (표 안이든 페이지 전체든) */
  private readonly rowScroll: RowScroll
  /** 그리기 직전에 맨 위에 보이던 줄과 그 줄에서 지나간 px. 맨 아래까지 내려가 있었는지. past = 페이지를 표보다 더 내려간 px */
  private viewAnchor = { line: 0, inside: 0, isEnd: false, past: 0 }
  /** 잰 뒤에 화면이 덜 차서 이어서 다시 그린 횟수 */
  private refillCount = 0
  /** 스크롤바를 멀리 끌 때 (멈추면 그린다) */
  private readonly fastScroll: FastScroll
  /** 스크롤바를 잡았을 때의 본문 높이 px. 잡고 있는 동안 높이가 바뀌면 브라우저가 스크롤 자리를 다시 옮긴다 */
  private heldHeight = 0
  private heldScroll = 0
  /** 잡고 있는 동안에는 스크롤 자리를 고치지 못해, 보던 줄을 맞추려고 위쪽 빈 줄에 더한 높이 px */
  private viewShift = 0
  private padTop: HTMLTableRowElement | null = null
  private padBottom: HTMLTableRowElement | null = null
  private resolvedVisible: ResolvedColumn<R>[] = []
  private readonly onScroll = () => { this.handleScroll(); this.syncFloatBar(); this.pins.sync(); this.syncGroupNames(); this.columnMap?.markSeen() }
  /** 페이지(조상) 스크롤·창 크기: 떠 있는 머리글·가로 스크롤바 자리 */
  private readonly onPageScroll = (event: Event) => {
    if (this.tip) this.hideTip()
    if (event.target === this.scroll) return
    if (event.type === 'resize' && this.lastRender?.state.height === 'fill') this.scroll.style.height = this.fillHeight()
    if (!this.rowScroll.isInner) this.handleScroll()
    this.queueFloating()
  }
  private floatFrame = 0
  /** 떠 있는 가로 스크롤바 (화면 맨 아래) */
  private floatBar: HTMLDivElement
  private floatInner: HTMLDivElement
  private isSyncingFloat = false
  /** 지금 머리글을 내린 거리 px */
  private headShift = 0
  /** 고정한 행을 내린 px */
  private rowShift = 0
  private floating: ViewState<R>['floating'] = { header: true, scrollbar: true, top: 0 }
  /** 지금 합계 줄을 올린 거리 px (음수 = 위로) */
  private footShift = 0
  /** 화면 읽기 알림 (붙여넣기·검사 결과) */
  private live: HTMLDivElement
  /** "복사함" 같은 짧은 알림 (잠깐 떴다 사라짐) */
  private toast: HTMLDivElement
  /** 범위 상태 줄 (rangeSummary): 개수·합계·평균 */
  private status: HTMLDivElement
  /** 쪽 넘김 줄 */
  private pagerBox: HTMLDivElement
  private toastTimer = 0
  /** 두 번 누르고 길게: 진행 중인 타이머와 칸 */
  private hold: { td: HTMLTableCellElement; timers: number[]; cancel: () => void } | null = null
  /** 고치는 중인 칸 */
  private editing: EditSession | null = null
  /** 날짜 칸에 열어 둔 달력 */
  private calendar: CalendarHandle | null = null
  /** 이 표에서 마지막으로 연 것들. 표를 없앨 때 이것만 닫는다 (같은 페이지의 다른 표가 연 것은 둔다) */
  private readonly popups: { goRow?: { close(): void }; filter?: { close(): void }; filterDays?: { close(): void } } = {}
  /** 붙여 둔 편집 모드의 화면 조각 */
  private editParts: { bar: HTMLElement; panel: HTMLElement } | null = null
  /** 고칠 수 있는 칸을 보이는 행 (편집 모드) */
  private editRow: HTMLElement | null = null
  /** 손가락 탭이면 한 번에 편집 시작 */
  private lastPointer = ''
  private readonly onDblClick = (e: MouseEvent) => this.handleDblClick(e)
  private readonly onPointerDown = (e: PointerEvent) => this.handlePointerDown(e)
  private readonly onMouseDown = (e: MouseEvent) => this.handleMouseDown(e)
  private readonly onCopy = (e: ClipboardEvent) => this.handleCopy(e, false)
  private readonly onCut = (e: ClipboardEvent) => this.handleCopy(e, true)
  private readonly onPaste = (e: ClipboardEvent) => this.handlePaste(e)

  /**
   * 구조:  div.cg-wrap
   *          div.cg-view-bar    ← 도구 줄: [컬럼](toolbar) + 좁을 때 [표로 보기]/[카드로 보기]. 둘 다 없으면 숨김
   *          div.cg-freeze-bar  ← 고정 손잡이 (표 위 손잡이 전용 띠, 머리글을 덮지 않음)
   *          div.cg-scroll      ← 가로 스크롤
   *            table.cg-table
   *          div.cg-freeze-guide ← 끄는 동안 고정 경계 선
   */
  constructor(host: HTMLElement, private handlers: ViewHandlers<R>) {
    this.wrap = document.createElement('div')
    this.wrap.className = 'cg-wrap'
    this.freezeBar = document.createElement('div')
    this.freezeBar.className = 'cg-freeze-bar'
    this.freezeHandle = document.createElement('button')
    this.freezeHandle.type = 'button'
    this.freezeHandle.className = 'cg-freeze-handle'
    this.freezeHandle.appendChild(icon('freeze'))
    this.freezeTrack = document.createElement('div')
    this.freezeTrack.className = 'cg-freeze-track'
    this.freezeBar.append(this.freezeTrack, this.freezeHandle)
    this.rowBar = document.createElement('div')
    this.rowBar.className = 'cg-row-freeze-bar'
    this.rowTrack = document.createElement('div')
    this.rowTrack.className = 'cg-freeze-track cg-row-track'
    this.rowHandle = document.createElement('button')
    this.rowHandle.type = 'button'
    this.rowHandle.className = 'cg-freeze-handle cg-row-handle'
    this.rowHandle.appendChild(icon('freeze'))
    this.rowBar.append(this.rowTrack, this.rowHandle)
    this.rowGuide = document.createElement('div')
    this.rowGuide.className = 'cg-freeze-guide cg-row-guide'
    this.scroll = document.createElement('div')
    this.scroll.className = 'cg-scroll'
    this.freezeGuide = document.createElement('div')
    this.freezeGuide.className = 'cg-freeze-guide'
    this.table = document.createElement('table')
    this.pins = new ColumnPins(this.scroll, () => this.table)
    // 핀으로 푼 뒤 바로 이어서 누른 것은 머리글이 받지 않는다 (정렬되거나 다시 고정되지 않게)
    for (const _type of ['pointerdown', 'mousedown', 'click', 'dblclick']) {
      this.table.addEventListener(_type, (event) => {
        if (performance.now() - this.unpinnedAt > PIN_PAUSE || !(event.target as Element).closest('thead')) return
        if (event.type === 'click' && (event as MouseEvent).detail < 2) return // 이어서 누른 것이 아님
        event.stopPropagation()
        event.preventDefault()
      }, true)
    }
    this.table.addEventListener('click', this.onClick)
    this.table.addEventListener('keydown', this.onKey)
    this.table.addEventListener('dblclick', this.onDblClick)
    this.table.addEventListener('pointerdown', this.onPointerDown)
    this.table.addEventListener('mousedown', this.onMouseDown)
    this.table.addEventListener('copy', this.onCopy)
    // 행 링크(rowHref): 가운데 단추 = 새 탭. mousedown 기본(자동 스크롤)은 막는다
    this.cards = document.createElement('div')
    const _rowSelector = 'tbody tr[data-key], .cg-card[data-key]'
    for (const _area of [this.table, this.cards]) {
      _area.addEventListener('mousedown', (event) => {
        if (event.button === 1 && this.lastRender?.state.rowLinks && (event.target as Element).closest(_rowSelector)) event.preventDefault()
      })
      _area.addEventListener('auxclick', (event) => {
        if (event.button !== 1 || !this.lastRender?.state.rowLinks) return
        const _target = event.target as Element
        if (_target.closest('a, button, input, select, textarea')) return
        const _row = _target.closest(_rowSelector) as HTMLElement | null
        if (_row && _area.contains(_row)) {
          event.preventDefault()
          this.handlers.rowAux(_row.dataset.key!)
        }
      })
    }
    this.rowScroll = new RowScroll(this.scroll, this.table, () => this.stickyLine() + (this.floating.header ? this.table.tHead?.offsetHeight ?? 0 : 0))
    this.picker = this.buildPicker()
    for (const _type of ['pointerdown', 'mousedown', 'click', 'dblclick'] as const) this.scroll.addEventListener(_type, this.onKeptRow, true)
    this.table.addEventListener('cut', this.onCut)
    this.table.addEventListener('paste', this.onPaste)
    this.cards.className = 'cg-cards'
    this.cards.setAttribute('role', 'list')
    this.cards.addEventListener('click', (e) => this.handleCardClick(e))
    this.cards.addEventListener('keydown', (e) => this.handleCardKey(e))
    this.cards.addEventListener('change', (e) => this.handleCardInlineChange(e))
    this.scroll.addEventListener('scroll', this.onScroll, { passive: true })
    this.fastScroll = this.buildFastScroll()
    this.side = document.createElement('aside')
    this.side.className = 'cg-side'
    this.side.hidden = true
    this.side.addEventListener('click', (e) => { if ((e.target as Element).closest('.cg-side-close')) this.closeSide(true) })
    this.side.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.closeSide(true) } })
    this.scroll.append(this.table, this.cards, this.side)
    this.bindFileDrop()
    this.live = document.createElement('div')
    this.live.className = 'cg-sr'
    this.live.setAttribute('aria-live', 'polite')
    this.live.setAttribute('role', 'status')
    this.viewBar = document.createElement('div')
    this.viewBar.className = 'cg-view-bar'
    this.viewBar.hidden = true
    this.viewSwitch = document.createElement('button')
    this.viewSwitch.type = 'button'
    this.viewSwitch.className = 'cg-view-switch'
    this.viewSwitch.addEventListener('click', () => this.handlers.viewChange(this.isCardMode ? 'table' : 'card', !this.isNarrow))
    this.toolbarBox = document.createElement('div')
    this.toolbarBox.className = 'cg-toolbar'
    this.toolbarFront.className = 'cg-toolbar cg-toolbar-front'
    this.viewPick = document.createElement('div')
    this.viewPick.className = 'cg-view-pick'
    this.viewPick.hidden = true
    this.viewPick.setAttribute('role', 'group')
    this.viewPick.addEventListener('click', (event) => {
      const _name = ((event.target as Element).closest('.cg-view-choice') as HTMLElement | null)?.dataset.view
      if (_name) this.handlers.viewChange(_name as GridView, !this.isNarrow)
    })
    this.sortPick = document.createElement('select')
    this.sortPick.className = 'cg-sort-pick'
    this.sortPick.hidden = true
    this.sortPick.addEventListener('change', () => {
      const _value = this.sortPick.value
      this.handlers.sortTo(_value ? [{ key: _value.slice(_value.indexOf(':') + 1), direction: _value.startsWith('DESC') ? 'DESC' : 'ASC' }] : [])
    })
    this.toolbarStart = document.createElement('div')
    this.toolbarStart.className = 'cg-toolbar-start'
    this.toolbarStart.hidden = true
    this.corner = new ToolsCorner({ wrap: this.wrap, toolbar: this.toolbarBox, search: this.searchBox.el, putBack: () => this.toolbarBox.before(this.searchBox.el) })
    this.viewBar.append(this.toolbarStart, this.sortPick, this.searchBox.el, this.toolbarBox, this.viewPick, this.viewSwitch)
    this.toast = document.createElement('div')
    this.toast.className = 'cg-toast'
    this.toast.setAttribute('aria-hidden', 'true') // 화면 읽기는 live로 알린다
    this.status = document.createElement('div')
    this.status.className = 'cg-status'
    this.status.hidden = true
    this.pagerBox = document.createElement('div')
    this.pagerBox.className = 'cg-pager'
    this.pagerBox.hidden = true
    this.floatBar = document.createElement('div')
    this.floatBar.className = 'cg-float-scroll'
    this.floatBar.hidden = true
    this.floatBar.setAttribute('aria-hidden', 'true')
    this.floatInner = document.createElement('div')
    this.floatBar.appendChild(this.floatInner)
    this.floatBar.addEventListener('scroll', () => {
      if (this.isSyncingFloat) { this.isSyncingFloat = false; return }
      this.scroll.scrollLeft = this.floatBar.scrollLeft
    }, { passive: true })
    document.addEventListener('scroll', this.onPageScroll, { capture: true, passive: true })
    window.addEventListener('resize', this.onPageScroll, { passive: true })
    this.loadingBox = document.createElement('div')
    this.loadingBox.className = 'cg-loading'
    this.loadingBox.setAttribute('role', 'status')
    this.loadingBox.hidden = true
    this.wrap.addEventListener('keydown', this.onGoKey)
    this.wrap.append(this.floatBar)
    this.wrap.append(this.viewBar, this.freezeBar, this.scroll, this.status, this.pagerBox, this.freezeGuide, this.rowBar, this.rowGuide, this.fastScroll.el, this.loadingBox, this.live, this.toast)
    host.appendChild(this.wrap)
    this.bindFreezeHandle()
    this.bindRowHandle()
    this.bindTip()
    if (typeof ResizeObserver !== 'undefined') this.resizeObserver = new ResizeObserver(() => this.queueLayout())
  }

  /** 표를 넣은 자리의 글자 크기 px: 사용자가 크기를 고르지 않았을 때 보이는 크기 (잴 수 없으면 0) */
  siteFontSize(): number {
    const _host = this.wrap.parentElement
    if (!_host) return 0
    const _style = getComputedStyle(_host)
    const _own = _style.getPropertyValue('--cg-font-size').trim()
    return Math.round(parseFloat(_own.endsWith('px') ? _own : _style.fontSize)) || 0
  }

  /**
   * 불러오는 중 표시. 행이 있으면 흐리게 두고 가운데에 도는 표시, 없으면 회색 줄(buildSkeleton·renderCards)만 보인다.
   * 금방 끝날 때 깜빡이지 않게 늦게 나타나는 것은 CSS가 한다. 누르는 것은 막지 않는다
   */
  private drawLoading(state: ViewState<R>): void {
    const _isEmpty = isBlankTable(state)
    this.wrap.classList.toggle('cg-is-loading', state.loading)
    this.loadingBox.classList.toggle('cg-loading-empty', _isEmpty)
    if (state.loading) this.scroll.setAttribute('aria-busy', 'true')
    else this.scroll.removeAttribute('aria-busy')
    const _wasOn = !this.loadingBox.hidden
    this.loadingBox.hidden = !state.loading
    if (!state.loading) {
      this.loadingBox.replaceChildren()
      return
    }
    // 머리글은 가리지 않는다. 불러오는 중에 다시 그려도 자리만 맞추고 도는 표시는 그대로 (처음부터 다시 나타나지 않게)
    const _headHeight = this.isCardMode ? 0 : (this.table.tHead?.offsetHeight ?? 0)
    this.loadingBox.style.top = `${this.scroll.offsetTop + _headHeight}px`
    this.loadingBox.style.height = `${Math.max(0, this.scroll.offsetHeight - _headHeight)}px`
    const _old = _wasOn ? this.loadingBox.firstElementChild : null
    if (_old) {
      if (_old.textContent !== state.loadingText) _old.lastChild!.textContent = state.loadingText
      return
    }
    const _mark = document.createElement('div')
    _mark.className = 'cg-loading-mark'
    _mark.append(Object.assign(document.createElement('span'), { className: 'cg-loading-spin', ariaHidden: 'true' }), state.loadingText)
    this.loadingBox.appendChild(_mark)
  }

  /** 불러오는 중인데 행이 없을 때의 회색 줄. 바로 앞에 보이던 행 수만큼(5~20줄) 그려 표 높이가 덜 출렁이게 한다 */
  private buildSkeleton(body: HTMLTableSectionElement, columnCount: number): void {
    const _count = Math.min(20, Math.max(5, this.lastRowCount))
    for (let i = 0; i < _count; i++) {
      const _tr = body.insertRow()
      _tr.className = 'cg-skeleton'
      _tr.setAttribute('aria-hidden', 'true')
      if (this.lead) _tr.appendChild(this.buildNumberCell('td', ''))
      for (let c = 0; c < Math.max(1, columnCount); c++) {
        const _td = _tr.insertCell()
        _td.className = 'cg-td'
        _td.appendChild(Object.assign(document.createElement('span'), { className: 'cg-skeleton-bar' }))
      }
    }
  }

  columnWidths(): Record<string, number> {
    const _result: Record<string, number> = {}
    const _columns = this.lastRender?.state.columns.filter((c) => c.visible && isTableColumn(c.column)) ?? []
    const _head = this.table.tHead
    if (!_head || this.wrap.classList.contains('cg-table-hidden')) return _result
    for (const th of _head.querySelectorAll<HTMLTableCellElement>('th[data-col]')) {
      const _column = _columns[Number(th.dataset.col)]
      if (_column && th.offsetWidth > 0) _result[_column.column.key] = th.offsetWidth
    }
    return _result
  }

  headerColors(): { fill?: string; color?: string } {
    const _th = this.table.tHead?.querySelector<HTMLElement>('th[data-col]')
    if (!_th) return {}
    const _style = getComputedStyle(_th)
    return { fill: _style.backgroundColor, color: _style.color }
  }

  download(data: BlobPart, fileName: string, type: string): void {
    const _url = URL.createObjectURL(new Blob([data], { type }))
    const _link = document.createElement('a')
    _link.href = _url
    _link.download = fileName
    _link.style.display = 'none'
    document.body.appendChild(_link)
    _link.click()
    _link.remove()
    // 내려받기가 시작된 뒤에 놓아 준다
    setTimeout(() => URL.revokeObjectURL(_url), 30000)
  }

  setToolBusy(item: ToolbarItem, busy: boolean): void {
    const _button = this.viewBar.querySelector<HTMLButtonElement>(`[data-tool="${item}"]`)
    if (!_button) return
    _button.disabled = busy
    _button.setAttribute('aria-busy', String(busy))
  }

  /**
   * height: 'fill' — 창 높이에서 표 상자 윗자리(문서 기준)와 표 아래 줄(상태·쪽 넘김)을 뺀 높이.
   * 문서 맨 위에서 잰 값이라 페이지를 스크롤해도 바뀌지 않는다
   */
  private fillHeight(): string {
    const _top = this.scroll.getBoundingClientRect().top + window.scrollY
    const _below = (this.pagerBox.hidden ? 0 : this.pagerBox.offsetHeight + 10) + (this.status.hidden ? 0 : this.status.offsetHeight) + 16
    return `${Math.max(240, Math.floor(window.innerHeight - _top - _below))}px`
  }

  private queueFloating(): void {
    if (this.floatFrame) return
    this.floatFrame = requestAnimationFrame(() => {
      this.floatFrame = 0
      this.updateFloating()
    })
  }

  /** 페이지 스크롤에서 stickyTop 옵션이 가리키는 화면 높이 px */
  private stickyTop(): number {
    const { top: _top } = this.floating
    return typeof _top === 'function' ? _top() : _top
  }

  /**
   * 페이지 스크롤에서 머리글이 멈출 화면 높이. 고정 손잡이 띠와 편집 줄(긴 입력창과 저장 버튼)이 머리글 위에 있으므로 그만큼 아래:
   * 띠까지 화면에 남아야 내린 채로도 고정할 수 있다. 머리글을 띄우지 않으면 화면 위 그대로
   */
  private stickyLine(): number {
    return this.stickyTop() + (this.floating.header ? this.freezeBar.offsetHeight + (this.editParts?.panel?.offsetHeight ?? 0) : 0)
  }

  /**
   * 떠 있는 머리글·고정 행·가로 스크롤바. 페이지 스크롤 표에서만:
   * - 머리글: 표 위쪽이 화면 위(stickyTop)를 지나면 머리글 칸을 그만큼 아래로 옮긴다(transform). 진짜 머리글이라 누름·끌기가 그대로
   * - 스크롤바: 표 아래쪽이 화면 밖이고 가로로 넘치면 화면 맨 아래에 같은 폭의 스크롤바를 띄우고 표와 맞춰 움직인다
   */
  private updateFloating(): void {
    const _state = this.lastRender?.state
    const _head = this.table.tHead
    const _pageMode = !!_state && !this.isCardMode && !this.scroll.classList.contains('cg-scroll-y') && !this.wrap.classList.contains('cg-table-hidden') && this.scroll.isConnected
    const _top = this.stickyTop()
    const _panel = this.editParts?.panel
    const _line = this.stickyLine()
    // 머리글, 그 바로 아래 고정한 행
    let _shift = 0
    let _rowShift = 0
    if (_pageMode && _head) {
      const _tableRect = this.table.getBoundingClientRect()
      const _headHeight = _head.offsetHeight
      const _footHeight = this.table.tFoot?.offsetHeight ?? 0
      const _shiftOf = (passed: number) => Math.round(Math.max(0, Math.min(passed, _tableRect.height - _headHeight - this.frozenHeight - _footHeight - 1)))
      if (_state!.floating.header) _shift = _shiftOf(_line - _tableRect.top)
      if (this.rowsShown) _rowShift = _state!.floating.header ? _shift : _shiftOf(_line - _tableRect.top - _headHeight)
    }
    // 합친 칸 글자 따라오기 (페이지 스크롤 표): 안쪽 스크롤 표는 CSS sticky로 되지만, 페이지가 스크롤되는 표는
    // 가로 스크롤 상자(.cg-scroll) 때문에 sticky가 듣지 않는다 → 글자를 머리글 바로 아래로 옮겨 준다
    this.followMergedText(_pageMode, _state && _head ? _line + (_state.floating.header ? _head.offsetHeight : 0) + this.frozenHeight : 0)
    if (_shift !== this.headShift) {
      this.headShift = _shift
      const _transform = _shift ? `translateY(${_shift}px)` : ''
      if (_head) for (const row of _head.rows) for (const cell of row.cells) cell.style.transform = _transform
      this.table.classList.toggle('cg-head-floating', _shift > 0)
      // 칸 고정 손잡이·파란 줄도 머리글과 같이
      this.freezeBar.style.transform = _transform
      this.freezeBar.classList.toggle('cg-floating', _shift > 0)
    }
    if (_rowShift !== this.rowShift) {
      this.rowShift = _rowShift
      this.shiftFrozenRows()
    }
    if (_panel) this.floatPanel(_panel, _pageMode && _state!.floating.header, _top, _shift)
    // 가로 스크롤바
    let _showBar = false
    if (_pageMode && _state!.floating.scrollbar) {
      const _rect = this.scroll.getBoundingClientRect()
      const _overflow = this.scroll.scrollWidth > this.scroll.clientWidth + 1
      _showBar = _overflow && _rect.bottom > window.innerHeight + 2 && _rect.top < window.innerHeight - 60
      if (_showBar) {
        this.floatBar.style.left = `${Math.round(_rect.left + this.scroll.clientLeft)}px`
        this.floatBar.style.width = `${this.scroll.clientWidth}px`
        this.floatInner.style.width = `${this.scroll.scrollWidth}px`
      }
    }
    if (this.floatBar.hidden === _showBar) {
      this.floatBar.hidden = !_showBar
      if (_showBar) this.syncFloatBar()
    }
    // 합계 줄 (사용자 "아래에 고정", 페이지 스크롤 표): 표 끝이 화면 아래 밖이면 합계 줄을 화면 아래(떠 있는 스크롤바 위)로 올린다.
    // 머리글 바로 밑보다 위로는 안 올림. 진짜 합계 칸이라 폭·고정 칸이 그대로
    const _foot = this.table.tFoot
    let _footShift = 0
    if (_pageMode && _foot && _state!.display.summaryStick) {
      const _tableRect = this.table.getBoundingClientRect()
      const _line = window.innerHeight - (_showBar ? this.floatBar.offsetHeight : 0)
      const _footHeight = _foot.offsetHeight
      const _lowest = _tableRect.top + (_head?.offsetHeight ?? 0) + Math.max(_shift, _rowShift) + this.frozenHeight + _footHeight - _tableRect.bottom
      _footShift = Math.round(Math.max(Math.min(0, _line - _tableRect.bottom), _lowest))
    }
    if (_footShift !== this.footShift) {
      this.footShift = _footShift
      const _transform = _footShift ? `translateY(${_footShift}px)` : ''
      if (_foot) for (const row of _foot.rows) for (const cell of row.cells) cell.style.transform = _transform
      this.table.classList.toggle('cg-foot-floating', _footShift < 0)
    }
  }

  /** 페이지 스크롤에서 고정한 행과 그 손잡이를 머리글과 같이 내린다 */
  private shiftFrozenRows(): void {
    const _transform = this.rowShift ? `translateY(${this.rowShift}px)` : ''
    for (const _row of this.frozenRowEls) for (const _cell of _row.cells) _cell.style.transform = _transform
    this.rowBar.style.transform = _transform
  }

  /**
   * 편집 줄을 화면 위(top)에 남긴다. 툴바는 그 밑으로 지나가고, 손잡이 띠에 닿으면(gap) 머리글이 옮겨진 만큼만 더 내려간다.
   * 자리는 옮김(transform)이 들지 않는 offsetTop으로 잰다
   */
  private floatPanel(panel: HTMLElement, isOn: boolean, top: number, headShift: number): void {
    let _shift = 0
    if (isOn && !panel.hidden) {
      const _gap = this.scroll.offsetTop - this.freezeBar.offsetHeight - panel.offsetTop - panel.offsetHeight
      // 자리를 정수로 재며 생기는 1px 안팎의 차이로 위가 잘리지 않게 조금 넉넉히
      _shift = Math.ceil(Math.max(0, Math.min(top - this.wrap.getBoundingClientRect().top - panel.offsetTop, _gap + headShift + 1.5)))
    }
    const _transform = _shift ? `translateY(${_shift}px)` : ''
    if (panel.style.transform !== _transform) panel.style.transform = _transform
    panel.classList.toggle('cg-floating', _shift > 0)
  }

  /**
   * 합친 칸(cg-merged)의 글자를 보이는 맨 위(line, 화면 좌표)에 붙여 따라오게: 칸 안에서만 움직인다(칸 끝에 닿으면 멈춤).
   * transform이라 칸 높이·줄 배치는 그대로. 페이지 스크롤 표가 아니면 옮김을 지운다(안쪽 스크롤 표는 CSS sticky)
   */
  private followMergedText(pageMode: boolean, line: number): void {
    const _spans = this.table.tBodies[0]?.querySelectorAll<HTMLElement>('td.cg-merged > :is(.cg-merge-text, .cg-lines), td:not(.cg-merged) > :is(.cg-merge-text, .cg-lines)[style*="transform"]')
    if (!_spans) return
    for (const _span of _spans) {
      const _td = _span.parentElement as HTMLTableCellElement
      let _offset = 0
      if (pageMode && _td.classList.contains('cg-merged') && !_td.parentElement!.classList.contains('cg-frozen-row')) {
        const _rect = _td.getBoundingClientRect()
        // 칸 위가 선보다 아래면 0, 칸 아래가 선을 지나면 끝에서 멈춤 (글자 높이 + 아래 여백만큼 남김)
        const _room = _rect.height - _span.offsetTop - _span.offsetHeight - 6
        _offset = Math.round(Math.max(0, Math.min(line + 6 - _rect.top - _span.offsetTop, _room)))
      }
      const _transform = _offset > 0 ? `translateY(${_offset}px)` : ''
      if (_span.style.transform !== _transform) _span.style.transform = _transform
      if (!_transform && _span.getAttribute('style') === '') _span.removeAttribute('style')
    }
  }

  /** 표를 옆으로 스크롤하면 떠 있는 스크롤바도 */
  private syncFloatBar(): void {
    const _before = this.floatBar.scrollLeft
    if (this.floatBar.hidden || _before === this.scroll.scrollLeft) return
    this.floatBar.scrollLeft = this.scroll.scrollLeft
    // 이미 끝이라 움직이지 않으면 scroll 이벤트가 오지 않는다. 그때 켜 두면 사용자가 끈 것을 한 번 놓친다
    if (this.floatBar.scrollLeft !== _before) this.isSyncingFloat = true
  }

  /** 표 아래 쪽 넘김 줄 */
  private drawPager(state: ViewState<R>): void {
    // 불러오는 동안 행을 비워 쪽 수가 없어지면 자리만 남긴다 (표 아래가 올라왔다 내려가지 않게)
    const _isWaiting = !state.pager && state.loading && !this.pagerBox.hidden && this.pagerBox.childElementCount > 0
    this.pagerBox.classList.toggle('cg-pager-wait', _isWaiting)
    if (_isWaiting) return
    this.pagerBox.hidden = !state.pager
    if (!state.pager) { this.pagerBox.replaceChildren(); return }
    renderPager(this.pagerBox, state.pager, {
      page: (page) => this.handlers.pageTo(page),
      pageSize: (size) => this.handlers.pageSizeTo(size),
      limitAction: () => this.handlers.pageLimit(),
    })
    this.pagerBox.classList.toggle('cg-pager-compact', this.wrap.clientWidth > 0 && this.wrap.clientWidth < 560)
  }

  /** 표 위 도구 줄 단추 (바뀔 때만 다시 그림) */
  private drawToolbar(state: ViewState<R>): void {
    const _names: Record<ToolbarItem, string> = { columns: state.texts.toolbarColumns, goRow: state.goTexts.toolbarGoRow, settings: state.texts.toolbarSettings, excel: state.texts.toolbarExcel, csv: state.texts.toolbarCsv, filter: state.texts.toolbarFilter, oneLine: state.texts.toolbarOneLine, expand: state.treeOpen ? state.texts.toolbarCollapseAll : state.texts.toolbarExpandAll }
    const _labels = state.toolbar.map((item) => _names[item] ?? item)
    const _filterCount = state.filter?.count ?? 0
    const _filterShown = !!state.filter?.shown
    const _signature = state.toolbar.join(',') + '|' + _labels.join(',') + '|' + state.hasNewColumns + '|' + _filterCount + '|' + _filterShown + '|' + !!state.filter + '|' + (state.filter?.result ?? '') + '|' + !!state.display.fit + '|' + state.treeOpen + '|' + this.isCardMode
    if (_signature === this.toolbarDrawn) return
    this.toolbarDrawn = _signature
    this.toolGroups = state.toolbar
      .map((item, index) => {
        const _button = document.createElement('button')
        _button.type = 'button'
        _button.className = `cg-tool cg-tool-${item}`
        _button.dataset.tool = item
        const _label = document.createElement('span')
        _label.className = 'cg-tool-label'
        _label.textContent = _labels[index]
        _button.append(icon(item === 'expand' && state.treeOpen ? 'collapseAll' : TOOLBAR_ICONS[item] ?? 'columns'), _label)
        if (item === 'expand') _button.hidden = state.treeOpen === null
        if (item === 'goRow') _button.hidden = this.isCardMode // 카드에는 행 번호가 없다
        if ((item === 'columns' || (item === 'settings' && !state.toolbar.includes('columns'))) && state.hasNewColumns) {
          // 새 칸 알림 점: 고르기 창을 한 번 열면 사라진다
          const _dot = document.createElement('span')
          _dot.className = 'cg-tool-dot'
          _button.appendChild(_dot)
          _button.title = state.texts.toolbarColumnsNew
          _button.setAttribute('aria-label', `${_labels[index]} (${state.texts.toolbarColumnsNew})`)
        }
        if (item === 'oneLine') _button.setAttribute('aria-pressed', String(!!state.display.fit))
        if (item === 'filter') {
          // 거르기: 줄을 보이면 눌린 모양, 걸린 수는 작은 숫자
          _button.hidden = !state.filter
          _button.setAttribute('aria-pressed', String(_filterShown))
          if (_filterCount) {
            const _count = document.createElement('span')
            _count.className = 'cg-tool-count'
            _count.textContent = String(_filterCount)
            _button.appendChild(_count)
          }
        }
        _button.addEventListener('click', () => this.handlers.toolbarPress(item))
        const _parts: HTMLElement[] = [_button]
        if (item === 'filter' && state.filter?.result) {
          const _note = document.createElement('span')
          _note.className = 'cg-tool-note'
          _note.textContent = state.filter.result
          _parts.unshift(_note)
        }
        if (item === 'filter' && _filterCount) {
          const _clear = document.createElement('button')
          _clear.type = 'button'
          _clear.className = 'cg-tool cg-tool-clear'
          _clear.title = state.texts.filterClear
          _clear.setAttribute('aria-label', state.texts.filterClear)
          _clear.append(icon('close'))
          _clear.addEventListener('click', () => this.handlers.filterClear())
          _parts.push(_clear)
        }
        return _parts
      })
    this.placeTools(this.toolsInFront)
  }

  /** 앞의 count개는 검색 칸 앞에, 나머지는 뒤에 놓는다 */
  private placeTools(count: number): void {
    this.toolsInFront = count
    this.toolbarFront.replaceChildren(...this.toolGroups.slice(0, count).flat())
    this.toolbarBox.replaceChildren(...this.toolGroups.slice(count).flat())
    if (count) this.searchBox.el.before(this.toolbarFront)
    else this.toolbarFront.remove()
  }

  /** 보기 단추 묶음. 단추는 목록이 바뀔 때만 새로 만든다 (누른 단추가 포커스를 잃지 않게) */
  private drawViewPick(state: ViewState<R>, view: GridView): void {
    const _views = state.views ?? []
    this.viewPick.hidden = _views.length < 2
    if (this.viewPick.hidden) {
      this.viewPick.replaceChildren()
      return
    }
    const _texts = state.texts
    this.viewPick.setAttribute('aria-label', _texts.viewPick)
    const _buttons = () => [...this.viewPick.children] as HTMLElement[]
    if (_buttons().map((b) => b.dataset.view).join() !== _views.join()) {
      const _icons = { table: 'table', webzine: 'webzine', card: 'cards', gallery: 'gallery' } as const
      this.viewPick.replaceChildren(..._views.map((name) => {
        const _button = Object.assign(document.createElement('button'), { type: 'button', className: 'cg-view-choice' })
        _button.dataset.view = name
        _button.appendChild(icon(_icons[name]))
        return _button
      }))
    }
    const _names = { table: _texts.viewTable, webzine: _texts.viewWebzine, card: _texts.viewCard, gallery: _texts.viewGallery }
    for (const _button of _buttons()) {
      const _name = _button.dataset.view as GridView
      _button.title = _names[_name]
      _button.setAttribute('aria-label', _names[_name])
      _button.setAttribute('aria-pressed', String(_name === view))
    }
  }

  /** 정렬 고르기: 표에서 머리글을 눌러 정렬할 수 있는 컬럼마다 두 방향 (먼저 눌리는 방향이 위) */
  private drawSortPick(state: ViewState<R>, cardMode: boolean): void {
    const _sorted = state.sort[0]
    const _columns = !cardMode || !state.sortPick ? [] : state.columns
      .filter((c) => isTableColumn(c.column) && !isImageColumn(c.column) && state.sortableOf(c.column) && (c.visible || sortKeyOf(c.column as CombGridColumn<AnyRow>) === _sorted?.key))
      .map((c) => c.column)
    this.sortPick.hidden = !_columns.length
    if (this.sortPick.hidden) return
    const _valueOf = (sort: SortItem[]) => (sort.length ? `${sort[0].direction}:${sort[0].key}` : '')
    const _picks = _columns.flatMap((c) => {
      const _key = sortKeyOf(c as CombGridColumn<AnyRow>)
      const _directions = c.firstDirection === 'DESC' ? ['DESC', 'ASC'] : ['ASC', 'DESC']
      return _directions.map((d) => ({ value: `${d}:${_key}`, text: `${c.label ?? c.title} ${d === 'ASC' ? '↑' : '↓'}` }))
    })
    const _has = (value: string) => _picks.some((x) => x.value === value)
    const _value = _has(_valueOf(state.sort)) ? _valueOf(state.sort) : ''
    // 처음 정렬이 항목에 있으면 [기본 순서]는 같은 것이 둘이 되므로 뺀다
    const _items = _value && _has(_valueOf(state.defaultSort)) ? _picks : [{ value: '', text: state.texts.sortPickNone }, ..._picks]
    // 항목은 바뀔 때만 새로 만든다 (고른 뒤 포커스를 잃지 않게)
    if ([...this.sortPick.options].map((o) => `${o.value}\n${o.text}`).join('\n') !== _items.map((x) => `${x.value}\n${x.text}`).join('\n')) {
      this.sortPick.replaceChildren(..._items.map((x) => Object.assign(document.createElement('option'), { value: x.value, textContent: x.text })))
    }
    this.sortPick.title = state.texts.sortPick
    this.sortPick.setAttribute('aria-label', state.texts.sortPick)
    this.sortPick.value = _value
  }

  private isRowsStale = false

  forgetRows(): void {
    this.isRowsStale = true
    this.keptCache.clear()
  }

  /** 옆으로 스크롤해 묶음 머리글이 일부만 보이면 이름을 보이는 부분의 가운데로 (왼쪽 맞춤이면 보이는 왼쪽 끝으로) */
  private syncGroupNames(): void {
    const _names = [...(this.table.tHead?.querySelectorAll<HTMLElement>('.cg-group > .cg-group-name') ?? [])]
    if (!_names.length || !this.scroll.clientWidth) return
    const _area = this.scroll.getBoundingClientRect()
    const _heads = this.getHeadCells()
    const _edge = (name: string, side: 'left' | 'right') => _heads.filter((th) => th.classList.contains(name)).map((th) => th.getBoundingClientRect()[side])
    const _left = Math.max(_area.left + this.leadWidth, ..._edge('cg-frozen', 'right'))
    const _right = Math.min(_area.left + this.scroll.clientLeft + this.scroll.clientWidth, ..._edge('cg-stuck-right', 'left'))
    const _shifts = _names.map((name) => {
      const _th = name.parentElement as HTMLElement
      const _rect = _th.getBoundingClientRect()
      const _isFixed = _th.classList.contains('cg-frozen')
      const _from = _isFixed ? _rect.left : Math.max(_rect.left, _left)
      const _to = _isFixed ? _rect.right : Math.min(_rect.right, _right)
      if (_to <= _from || (_from === _rect.left && _to === _rect.right)) return 0
      const _align = _th.style.textAlign
      const _want = _align === 'left' ? _from - _rect.left : _align === 'right' ? _to - _rect.right : (_from + _to - _rect.left - _rect.right) / 2
      const _room = Math.max(0, _rect.width - name.offsetWidth - 16)
      const _limit = _align === 'left' ? [0, _room] : _align === 'right' ? [-_room, 0] : [-_room / 2, _room / 2]
      return Math.round(Math.min(_limit[1], Math.max(_limit[0], _want)))
    })
    _names.forEach((name, i) => { name.style.transform = _shifts[i] ? `translateX(${_shifts[i]}px)` : '' })
  }

  private cardWatch: IntersectionObserver | null = null
  private cardLimit = CARD_STEP
  private firstCard = ''

  /** 카드는 앞에서부터 CARD_STEP장만 그리고, 끝에 가까워지면 이어서 그린다. 행 묶음이 있으면 모두 그린다 */
  private drawCards(state: ViewState<R>, view: GridView): void {
    this.cardWatch?.disconnect()
    const _first = state.rows.length ? state.rowKeyOf(state.rows[0]) : ''
    if (_first !== this.firstCard) this.cardLimit = CARD_STEP // 다른 목록이면 처음부터. 고치기만 했으면 그린 만큼 그대로
    this.firstCard = _first
    const _isAll = !!state.groups?.length || typeof IntersectionObserver === 'undefined' || state.rows.length <= this.cardLimit
    const _summary = this.buildCardSummary(state)
    if (_isAll) {
      this.cards.replaceChildren(...renderCards(state, view), ..._summary)
      return
    }
    const _end = document.createElement('div')
    _end.className = 'cg-card-more'
    this.cards.replaceChildren(...renderCards(state, view, 0, this.cardLimit), _end, ..._summary)
    this.cardWatch = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || !_end.isConnected) return
      const _from = this.cardLimit
      this.cardLimit += CARD_STEP
      _end.before(...renderCards(state, view, _from, this.cardLimit))
      this.markSearch(state)
      if (this.cardLimit >= state.rows.length) _end.remove()
      else {
        // 더 그려도 끝이 아직 화면 가까이면 이어서 그리게 다시 지켜본다
        this.cardWatch?.unobserve(_end)
        this.cardWatch?.observe(_end)
      }
      this.handlers.rendered()
    }, { rootMargin: '1200px' })
    this.cardWatch.observe(_end)
  }

  private columnMap: ColumnMap | null = null

  toggleColumnMap(target: ColumnMapTarget): 'opened' | 'closed' | null {
    if (this.columnMap) { this.columnMap.close(); return 'closed' }
    if (this.isCardMode || !this.lastRender) return null
    this.columnMap = new ColumnMap({
      wrap: this.wrap, scroll: this.scroll,
      heads: () => this.getHeadCells(),
      headHeight: () => this.table.tHead?.offsetHeight ?? 0,
      leadWidth: () => this.leadWidth,
      cellsOf: (index) => this.columnCells(index),
      button: () => this.viewBar.querySelector<HTMLElement>('[data-tool="columns"]'),
      announce: (text) => this.announce(text),
    }, { ...target, closed: () => { this.columnMap = null; target.closed() } })
    return 'opened'
  }

  // ------------------------------------------------------------------ 행 번호로 고르기, 모아 두기

  private picker: RowPicker

  private buildPicker(): RowPicker {
    const { handlers } = this
    return new RowPicker({
      wrap: this.wrap, scroll: this.scroll, rowScroll: this.rowScroll, table: this.table,
      state: () => {
        const _state = this.lastRender?.state
        return !_state?.rowPick || this.isCardMode ? null : { pick: _state.rowPick as RowPickState, get keys() { return _state.rows.map(_state.rowKeyOf) }, struck: _state.struck }
      },
      colors: () => this.lastRender?.state.rowColors ?? {},
      toast: (message) => this.showToast(message),
      changed: (keys) => handlers.rowPickChange(keys),
      keep: (keys, at) => handlers.rowKeep(keys, at),
      unkeep: (keys) => handlers.rowUnkeep(keys),
      strike: (keys, on) => handlers.rowStrike(keys, on),
      color: (keys, color) => handlers.rowColor(keys, color),
      copyText: (keys, withTitle) => handlers.rowsCopyText(keys, withTitle),
      menu: (keys, isAll) => handlers.rowMenu(keys, isAll),
    })
  }

  getPicked(): string[] {
    return this.picker.keys
  }

  setPicked(keys: string[]): void {
    const _state = this.lastRender?.state
    if (!_state?.rowPick || this.isCardMode) return
    const _shown = new Set([..._state.rowPick.kept.map((k) => k.key), ..._state.rows.map(_state.rowKeyOf)])
    this.picker.set(keys.filter((k) => _shown.has(k)))
  }

  keepRows(keys: string[]): void {
    this.picker.keep(keys)
  }

  unkeepRows(keys: string[]): void {
    this.picker.unkeep(keys)
  }

  copyRows(keys: string[], withTitle: boolean): void {
    void this.picker.copy(keys, withTitle)
  }

  private keptCache = new Map<string, { row: R; sig: string; tr: HTMLTableRowElement }>()

  private keptRowEls(): HTMLTableRowElement[] {
    return [...(this.table.tHead?.rows ?? [])].filter((tr) => tr.classList.contains('cg-keep'))
  }

  /**
   * 모은 행을 thead의 마지막 줄로 그린다: 머리글 높이를 재는 곳(행 고정, 가상 스크롤, 떠 있는 머리글, 스크롤바)이 모은 행까지 친다.
   * 자료 칸과 같은 모양이지만 셀 선택과 편집은 하지 않는다 (누르기는 onKeptRow)
   */
  private drawKept(state: ViewState<R>, columns: CombGridColumn<R>[]): void {
    const _head = this.table.tHead
    if (!_head) return
    const _next: typeof this.keptCache = new Map()
    const _trs = (state.rowPick?.kept ?? []).map((kept: KeptRow<R>) => {
      const _sig = `${this.lastHead}|${this.signatureOfRow(state, kept.row, kept.key, columns)}`
      const _cached = this.keptCache.get(kept.key)
      const _tr = _cached && _cached.row === kept.row && _cached.sig === _sig ? _cached.tr : this.buildKeptRow(state, columns, kept.row)
      const _number = _tr.cells[0]
      if (_number.textContent !== kept.number) _number.textContent = kept.number
      _number.classList.toggle('cg-num-long', kept.number.length > NUMBER_DIGITS)
      _next.set(kept.key, { row: kept.row, sig: _sig, tr: _tr })
      return _tr
    })
    this.keptCache = _next
    for (const _tr of this.keptRowEls()) if (!_trs.includes(_tr)) _tr.remove()
    _trs.forEach((tr, i) => {
      tr.classList.toggle('cg-keep-last', i === _trs.length - 1)
      const _at = _head.rows.length - (this.keptRowEls().length - i)
      if (_head.rows[_at] !== tr) _head.insertBefore(tr, _head.rows[_at] ?? null)
    })
  }

  private buildKeptRow(state: ViewState<R>, columns: CombGridColumn<R>[], row: R): HTMLTableRowElement {
    const _tr = this.buildRow(state, columns, row, -1)
    _tr.classList.remove('cg-row', 'cg-even', 'cg-odd')
    _tr.classList.add('cg-keep')
    _tr.removeAttribute('aria-rowindex')
    for (const _td of _tr.cells) _td.removeAttribute('tabindex')
    return _tr
  }

  /** 모은 행의 칸 누르기: 체크, 버튼, 그림, 링크, 행 누름만 하고 표의 셀 처리로 넘기지 않는다 */
  private readonly onKeptRow = (event: MouseEvent) => {
    const _target = event.target as Element
    const _td = _target.closest<HTMLElement>('tr.cg-keep > td.cg-td')
    if (!_td || !this.lastRender || !this.table.contains(_td)) return
    event.stopPropagation()
    if (event.type === 'pointerdown') {
      this.lastPointer = ((event as PointerEvent).pointerType || 'mouse') as typeof this.lastPointer
      if (!_td.classList.contains('cg-select-cell')) this.picker.cellPressed()
      return
    }
    if (event.type !== 'click') return
    const _key = (_td.parentElement as HTMLElement).dataset.key!
    const _row = this.lastRender.state.rowPick?.kept.find((k) => k.key === _key)?.row
    const _column = this.lastRender.visible[Number(_td.dataset.col)]
    if (_row === undefined || !_column) return
    if (_td.classList.contains('cg-select-cell')) {
      if (!_td.classList.contains('cg-disabled')) this.handlers.select(_row, _key, event)
      return
    }
    const _button = _target.closest<HTMLButtonElement>('button[data-cg-button]')
    if (_button) {
      if (!_button.disabled) this.handlers.buttonPress(_row, _key, _column, _button.dataset.cgButton!, event)
    } else if (_target.closest('button[data-cg-image]')) this.handlers.imagePress(_row, _key, _column, event)
    else if (_target.classList.contains('cg-bool')) event.preventDefault() // 고치기는 원래 자리에서
    else if (_column.type !== 'button' && !_target.closest('a.cg-link')) this.handlers.cellClick(_row, _key, _column, event)
  }

  render(state: ViewState<R>): void {
    const _visible = state.columns.filter((c) => c.visible && isTableColumn(c.column))
    const _table = this.table
    _table.className = ['cg-table', state.tableClassName].filter(Boolean).join(' ')
    _table.classList.toggle('cg-exact-width', this.spareOf(_visible, state) === 'none')
    _table.dataset.sortMode = state.sortMode
    this.floating = state.floating
    this.applyColors(state)
    // 높이를 주면 표 안 세로 스크롤 + 머리글 고정(CSS .cg-scroll-y)
    this.scroll.style.height = state.height === 'fill' ? this.fillHeight() : toCssSize(state.height) ?? ''
    this.scroll.style.maxHeight = toCssSize(state.maxHeight) ?? ''
    this.scroll.classList.toggle('cg-scroll-y', state.height !== undefined || state.maxHeight !== undefined)
    const _focus = this.captureFocus()
    // 고치는 중에 다시 그리면(호스트가 늦게 다시 그림 등) 편집창을 새 표의 같은 칸으로 옮겨 입력을 살린다
    const _narrow = state.cardView > 0 && this.wrap.clientWidth > 0 && this.wrap.clientWidth < state.cardView
    // 넓은 화면: 보기 설정에서 단추를 켠 사용자만 카드로 볼 수 있다 (좁은 화면 선택과 따로 저장)
    const _view: GridView = _narrow ? state.view : state.wideSwitch ? state.wideView : 'table'
    const _cardMode = _view !== 'table'
    const _wasCard = this.isCardMode
    this.isNarrow = _narrow
    this.isCardMode = _cardMode
    if (_cardMode && state.rowPick?.numbers) state = { ...state, rows: state.rowPick.arranged } // 카드에는 모아 둘 머리글이 없다
    this.wrap.classList.toggle('cg-card-view', _cardMode)
    this.wrap.classList.toggle('cg-wide-cards', _view === 'card' && !_narrow)
    this.wrap.classList.toggle('cg-view-webzine', _view === 'webzine')
    this.wrap.classList.toggle('cg-view-gallery', _view === 'gallery')
    this.drawToolbar(state)
    this.searchBox.sync(state.search, state.texts)
    // 카드 보기에는 거르기 줄이 없어 거르기 단추를 숨긴다(걸린 거르기는 그대로, 지우기 단추는 보임)
    const _filterTool = this.viewBar.querySelector<HTMLButtonElement>('.cg-tool-filter')
    if (_filterTool) _filterTool.hidden = !state.filter || _cardMode
    const _oneLineTool = this.viewBar.querySelector<HTMLButtonElement>('.cg-tool-oneLine')
    if (_oneLineTool) _oneLineTool.hidden = _cardMode // 카드에는 컬럼 폭이 없다
    this.hideTip()
    this.drawPager(state)
    this.viewSwitch.hidden = state.views !== null || (!_narrow && !state.wideSwitch)
    this.drawToolbarStart(state.toolbarStart)
    this.drawViewPick(state, _view)
    this.drawSortPick(state, _cardMode)
    this.drawEditMode(state.editMode)
    this.viewBar.hidden = this.viewSwitch.hidden && this.viewPick.hidden && this.sortPick.hidden && !state.toolbar.length && !state.search && this.toolbarStart.hidden && !this.hasEditBar
    this.viewSwitch.replaceChildren(icon(_cardMode ? 'table' : 'cards'), Object.assign(document.createElement('span'), { className: 'cg-tool-label', textContent: _cardMode ? state.texts.viewTable : state.texts.viewCard }))
    this.syncToolbarStyle(state)
    const _keep = this.editing && !this.editing.done && !_cardMode ? this.editing : null
    const _caret = _keep && !(_keep.el instanceof HTMLSelectElement) ? [_keep.el.selectionStart, _keep.el.selectionEnd] : null
    this.isRelocating = true
    const _cardFocus = _cardMode ? (document.activeElement as HTMLElement | null)?.closest?.('.cg-card')?.getAttribute('data-key') : null
    if (_cardMode) {
      _table.replaceChildren()
      this.drawCards(state, _view)
    } else {
      this.cardWatch?.disconnect()
      this.cards.replaceChildren()
      this.drawTable(state, _visible)
      if (_wasCard) {
        this.syncTableHidden()
        this.syncToolbarStyle(state)
      }
    }
    this.markSearch(state)
    if (state.rows.length) this.lastRowCount = state.rows.length
    this.drawLoading(state)
    this.syncSide(state, _cardMode && !_narrow)
    if (_cardFocus) this.cards.querySelector<HTMLElement>(`.cg-card[data-key="${CSS.escape(_cardFocus)}"]`)?.focus({ preventScroll: true })
    const _dropped = this.editing && !this.editing.done && !_keep ? this.editing : null
    this.editing = null
    this.lastRender = { state, visible: _visible.map((v) => v.column) }
    this.resolvedVisible = _visible
    if (!_cardMode) this.syncFilterRow(state)
    this.applyFit()
    this.queueFit()
    this.anchorCell = state.anchor ?? state.active
    this.applyActive(state.active)
    this.paintRange()
    this.picker.sync()
    this.restoreFocus(_focus)
    // 머리글을 새로 만들었으면 옮김이 풀렸다: 떠 있던 중이면 바로(깜빡임 없게), 아니면 다음 그림 때 맞춘다
    const _wasFloating = this.headShift > 0 || this.footShift < 0
    this.headShift = -1
    this.footShift = 1
    if (_wasFloating) this.updateFloating()
    else this.queueFloating()
    if (_keep) {
      const _td = this.tdOf(_keep.cell)
      if (_td && _td.classList.contains('cg-editable')) {
        _keep.saved = coverCell(_td, _keep.box)
        _keep.td = _td
        this.editing = _keep
        if (_focus) {
          _keep.el.focus({ preventScroll: true })
          if (_caret && !(_keep.el instanceof HTMLSelectElement)) _keep.el.setSelectionRange(_caret[0], _caret[1])
        }
      } else {
        _keep.done = true // 그 칸이 없어졌거나 이제 못 고침
        this.queueEditEnd(_keep.cell)
      }
    }
    if (_dropped) {
      _dropped.done = true
      this.queueEditEnd(_dropped.cell)
    }
    this.isRelocating = false
    this.freezeBar.hidden = !state.freezable
    this.freezeWanted = Math.min(Math.max(0, state.freeze), _visible.length)
    this.freezeHandle.title = state.texts.freezeHint
    this.rowsWanted = Math.max(0, state.freezeRows)
    this.rowHandle.title = state.texts.freezeRowsHint
    // 머리글 칸 크기가 바뀌면(너비 끌기·창 크기) 고정 위치를 다시 잰다
    if (this.resizeObserver) {
      this.resizeObserver.disconnect()
      this.resizeObserver.observe(this.scroll)
      for (const _th of this.getHeadCells()) this.resizeObserver.observe(_th)
    }
    this.layoutHeadRows()
    this.layoutFreeze()
    this.layoutRowFreeze()
    this.layoutMerged()
    this.syncGroupNames()
    const _map = this.columnMap
    if (_map && _cardMode) queueMicrotask(() => _map.close()) // 닫으면 새 컬럼을 본 것으로 저장하며 다시 그릴 수 있다
    else _map?.sync()
  }

  // ------------------------------------------------------------------ 표 그리기 (바뀐 행만)

  /** 툴바를 숨긴 표에서 버튼을 모아 둘 ☰가 필요한지 (행 번호가 있을 때만 나온다) */
  private hasCorner(state: ViewState<R>): boolean {
    return state.toolbarStyle === 'none' && (state.toolbar.length > 0 || !!state.search)
  }

  /** 툴바를 숨긴 표의 ⋮ 메뉴 끝에 넣는 [설정] */
  private hasMenuSettings(state: ViewState<R>): boolean {
    return state.toolbarStyle === 'none' && state.toolbar.includes('settings')
  }

  /** 머리글·컬럼이 그대로인지 알아보는 글자 (같으면 머리글을 두고 바뀐 행만 다시 그린다) */
  private signatureOfHead(state: ViewState<R>, visible: ResolvedColumn<R>[]): string {
    return [
      visible.map((c) => `${c.column.key}:${c.width ?? ''}${c.ownWidth === undefined ? '' : '!'}${c.group ? `:${c.group.join('/')}` : ''}`).join(','), JSON.stringify(state.sort), state.sortMode,
      state.selection.mode, state.selection.all, state.rows.some((r) => state.selection.isSelectable(r)), !!state.edit,
      state.tableClassName ?? '', state.emptyText, state.resizable, state.columnMove, state.columnSelect, state.freezeMenu, state.headMenu, this.hasCorner(state), this.hasMenuSettings(state), state.headPin, !!state.pinRight, JSON.stringify(state.aligns),
      state.filter?.shown ? JSON.stringify(state.filter.kinds) : '', state.groupLevels,
      state.groupBy.join('\n'), state.canGroup, state.rowNumbers?.digits ?? '', state.texts.rowNumber,
      !!state.display.fit, state.display.clip, JSON.stringify(state.display.lines),
      // 언어나 문구가 바뀌면 머리글 안내, 행 안의 이름(체크박스 등), 직접 그리는 칸도 다시
      state.locale, Object.values(state.texts).join('\n'),
    ].join('|')
  }

  /** 행 모양을 바꾸는 바깥 상태 (선택·바뀜 표시·칸 오류) */
  private signatureOfRow(state: ViewState<R>, row: R, rowKey: string, visible: CombGridColumn<R>[]): string {
    const _selectOffset = state.selection.mode !== 'none' && state.selection.isSelected(rowKey) ? 1 : 0
    const _status = state.edit?.statusOf(rowKey, row) ?? ''
    const _errs = state.edit ? visible.map((c) => state.edit!.errorOf(rowKey, c.key) ?? '').join('\u0001') : ''
    const _uploads = visible.filter(isImageColumn).map((c) => {
      const _upload = state.images.uploadOf(rowKey, c.key)
      return _upload ? `${_upload.state}${_upload.preview}` : ''
    }).join('\u0001')
    const _tree = state.tree
    const _treePart = _tree
      ? `${_tree.flat ? 'f' : 't'}${_tree.levelOf(rowKey)}/${_tree.childCount(rowKey)}/${_tree.expanded(rowKey) ? 1 : 0}/${_tree.parentLabel(row, rowKey)}/${visible.filter((c) => c.treeSum).map((c) => _tree.sumOf(row, c) ?? '').join(',')}`
      : ''
    // 값 표시 설정(빈 값·날짜 모양)이 바뀌면 칸 글자가 달라지므로 다시 그림 (줄 수는 머리글 서명에 있어 표 전체를 다시 그림)
    const _display = `${state.display.empty}/${state.display.date ?? ''}`
    // 다른 행의 값이 바뀌어 칸 막대의 눈금이 달라지면 모든 막대를 다시 그림
    const _bars = visible.filter((c) => c.bar).map((c) => { const _scale = state.barScaleOf(c); return _scale ? `${_scale.min}~${_scale.max}` : '' }).join(',')
    return `${state.rowClassName?.(row) ?? ''}|${state.selection.isSelectable(row) ? 1 : 0}|${state.rowNumbers?.offset ?? ''}|${_selectOffset}|${_status}|${_errs}|${_uploads}|${state.struck.has(rowKey) ? 1 : 0}|${_treePart}|${state.merge ? 1 : 0}|${_display}|${_bars}`
  }

  /** 이 컬럼에 보일 줄 수: 1~3 = 그만큼만 보이고 …, 0 = 모두 */
  private linesOf(state: ViewState<R>, column: CombGridColumn<R>): number {
    if (!this.hasLines(column)) return 0
    return state.display.lines[column.key] ?? defaultLinesOf(column, state.display.clip)
  }

  /** 줄 수를 고를 수 있는 컬럼인지 (글자가 아닌 칸은 자르지 않는다) */
  private hasLines(column: CombGridColumn<R>): boolean {
    return !column.noClip && column.type !== 'check' && column.type !== 'radio' && column.type !== 'button' && column.editor !== 'checkbox'
  }

  /** 트리 칸 키: 정한 칸이 보이면 그 칸, 아니면 첫 데이터 칸 */
  private treeColumnKey(state: ViewState<R>, visible: CombGridColumn<R>[]): string {
    const _want = state.tree?.column
    if (_want && visible.some((c) => c.key === _want)) return _want
    return visible.find((c) => (c.type ?? 'data') === 'data')?.key ?? ''
  }

  /**
   * 트리 칸 꾸미기: 트리 보기 = 들여쓰기 + ▸/▾(자식이 있을 때) + 내용(여러 줄이어도 내용끼리 맞게),
   * 평평한 보기 = 자식 행 앞에 "↳ 부모"
   */
  private decorateTreeCell(state: ViewState<R>, td: HTMLTableCellElement, row: R, rowKey: string, wrap: boolean): void {
    const _tree = state.tree!
    if (_tree.flat) {
      const _label = _tree.parentLabel(row, rowKey)
      if (_label) (td.querySelector(':scope > .cg-lines') ?? td).prepend(Object.assign(document.createElement('span'), { className: 'cg-tree-parent', textContent: `↳ ${_label}`, title: _label }), ' ')
      return
    }
    const _level = _tree.levelOf(rowKey)
    const _kids = _tree.childCount(rowKey)
    td.classList.add('cg-tree-cell')
    td.dataset.level = String(_level)
    const _lead: HTMLElement[] = []
    if (_level) _lead.push(Object.assign(document.createElement('span'), { className: 'cg-tree-indent', style: `width:${_level * 18}px` }))
    if (_kids) {
      const _open = _tree.expanded(rowKey)
      const _button = document.createElement('button')
      _button.type = 'button'
      _button.className = 'cg-tree-toggle'
      _button.tabIndex = -1
      _button.setAttribute('aria-expanded', String(_open))
      _button.setAttribute('aria-label', `${_open ? state.texts.treeCollapse : state.texts.treeExpand} (${state.texts.treeChildren.replace('{n}', String(_kids))})`)
      _button.title = state.texts.treeChildren.replace('{n}', String(_kids))
      _button.replaceChildren(icon('chevronRight')) // 펼치면 CSS가 90도 돌림 (aria-expanded)
      _lead.push(_button)
    } else {
      _lead.push(Object.assign(document.createElement('span'), { className: 'cg-tree-leaf', ariaHidden: 'true' }))
    }
    if (!wrap) {
      ;(td.querySelector(':scope > .cg-lines') ?? td).prepend(..._lead)
      return
    }
    const _body = document.createElement('span')
    _body.className = 'cg-tree-body'
    _body.append(...Array.from(td.childNodes))
    const _box = document.createElement('span')
    _box.className = 'cg-tree-box'
    _box.append(..._lead, _body)
    td.appendChild(_box)
  }

  private rowCache = new Map<string, { row: R; index: number; sig: string; tr: HTMLTableRowElement }>()
  private lastHead = ''
  private lastDefinitions: unknown = null
  /** 그린 묶음 제목 줄 (묶음 키 → 줄) */
  private groupCache = new Map<string, { group: RowGroupView; sig: string; tr: HTMLTableRowElement }>()
  /** 행 묶음이 있을 때 표의 줄 순서: at = 줄마다 행 번호(제목 줄이면 -1 - 제목 번호), rowLines = 행 번호 → 줄 번호. 없으면 줄 = 행 */
  private lines: { at: number[]; rowLines: number[] } | null = null

  private readLines(state: ViewState<R>): void {
    if (!state.groups?.length) { this.lines = null; return }
    const _at: number[] = []
    const _rowLines: number[] = []
    let _next = 0
    for (let i = 0; i <= state.rows.length; i++) {
      for (; _next < state.groups.length && state.groups[_next].before <= i; _next++) _at.push(-1 - _next)
      if (i === state.rows.length) break
      _rowLines.push(_at.length)
      _at.push(i)
    }
    this.lines = { at: _at, rowLines: _rowLines }
  }

  /**
   * 머리글과 본문을 새로 넣는다. 거르기 칸에 글자를 치는 중이면 그 줄은 떼지 않고 나머지만 바꾼다
   * (떼었다 붙이면 포커스를 되돌려도 한글 조합이 끊겨 "ㄴ나날"처럼 써진다)
   */
  private replaceHeadAndBody(state: ViewState<R>, visible: ResolvedColumn<R>[], body: HTMLTableSectionElement): void {
    const _oldHead = this.table.tHead
    const _active = document.activeElement
    const _typing = _active instanceof HTMLInputElement && _active.classList.contains('cg-filter-input') && _oldHead?.contains(_active) ? _active.closest('tr') : null
    const _kept = _typing && state.filter?.shown && this.filterRowSignature === this.signatureOfFilterRow(state, visible) ? _typing : null
    const _head = this.buildHead(state, visible, _kept)
    if (!_oldHead || !_kept) {
      this.table.replaceChildren(_head, body)
      return
    }
    for (const el of [...this.table.children]) if (el !== _oldHead) el.remove()
    for (const row of [..._oldHead.rows]) if (row !== _kept) row.remove()
    _kept.before(..._head.rows)
    this.table.append(body)
  }

  private lineCount(state: ViewState<R>): number {
    return this.lines?.at.length ?? state.rows.length
  }

  private lineOfRow(index: number): number {
    return this.lines?.rowLines[index] ?? index
  }

  /** 컬럼 칸 앞에 있는 칸 수: 행 번호를 켜면 1 */
  private lead = 0
  /** 행 번호 칸의 폭 px (0 = 아직 재지 않음) */
  private leadWidth = 0

  /** 행의 컬럼 칸 */
  private cellAt(tr: HTMLTableRowElement | null | undefined, colIndex: number): HTMLTableCellElement | null {
    return tr?.cells[colIndex + this.lead] ?? null
  }

  /**
   * 행 번호 칸. 자료 칸(cg-td)이 아니라서 누름·범위 선택·편집·복사가 지나친다.
   * 늘 왼쪽에 붙어 있게 고정 칸 모양(cg-frozen)을 쓴다
   */
  private buildNumberCell(tag: 'td' | 'th', className: string, text = ''): HTMLTableCellElement {
    const _cell = document.createElement(tag)
    // 여섯 자리(100000)부터는 글자를 줄여 다섯 자리 폭에 넣는다
    _cell.className = `cg-num cg-frozen ${text.length > NUMBER_DIGITS ? 'cg-num-long ' : ''}${className}`.trim()
    _cell.textContent = text
    return _cell
  }

  private fillGroup(state: ViewState<R>, tr: HTMLTableRowElement, group: RowGroupView, columns: CombGridColumn<R>[]): void {
    fillGroupRow(tr, group, columns, state.texts, this.groupSplit, (c) => this.cellAlign(state, c))
    if (this.lead) tr.prepend(this.buildNumberCell('td', ''))
  }

  /** 묶음 제목 줄 (바뀐 것이 없으면 그린 줄 그대로) */
  private buildGroupRow(state: ViewState<R>, columns: CombGridColumn<R>[], group: RowGroupView, line: number): HTMLTableRowElement {
    const _sig = JSON.stringify([group.level, group.expanded, group.name, group.label, group.count, group.sums(), line])
    const _cached = this.groupCache.get(group.key)
    if (_cached?.sig === _sig) return _cached.tr
    const _tr = document.createElement('tr')
    _tr.className = 'cg-row-group'
    _tr.dataset.group = group.key
    _tr.setAttribute('aria-rowindex', String(line + 1 + this.headRowCount))
    this.fillGroup(state, _tr, group, columns)
    this.groupCache.set(group.key, { group, sig: _sig, tr: _tr })
    return _tr
  }

  /** 제목 줄을 나누는 고정 컬럼 수. 고정한 폭이 좁으면 제목이 다 잘리므로 나누지 않는다 */
  private groupSplit = 0

  /** 폭을 정한 컬럼 키: 띄어쓰기 없는 긴 글도 그 폭에서 줄을 바꾼다 */
  private sizedKeys = new Set<string>()

  /**
   * 머리글·컬럼 정의가 그대로면 행 객체가 같고(편집은 새 객체를 만든다) 자리·선택·오류가 같은 행은 그대로 두고 나머지만 새로 그린다.
   * 2,000줄 표에서 한 칸을 고칠 때 표 전체를 다시 그리면 0.5초 걸리던 것을 줄인다
   */
  private drawTable(state: ViewState<R>, visible: ResolvedColumn<R>[]): void {
    const _table = this.table
    this.lead = state.rowNumbers ? 1 : 0
    this.sizedKeys = new Set(visible.filter((v) => v.width !== undefined).map((v) => v.column.key))
    const _columns = visible.map((v) => v.column)
    const _head = this.signatureOfHead(state, visible)
    const _oldBody = _table.tBodies[0]
    const _reuse = !!_oldBody && !!_table.tHead && _head === this.lastHead && state.definitions === this.lastDefinitions && !isBlankTable(state) && this.rowCache.size + this.groupCache.size > 0
    this.lastHead = _head
    this.lastDefinitions = state.definitions
    // 줄 = 행 + 묶음 제목. 가상 스크롤과 그릴 범위는 줄로 센다
    this.readLines(state)
    const _lineCount = this.lineCount(state)
    this.virtualWindow.isOn = state.virtual > 0 && _lineCount >= state.virtual && (this.rowScroll.isInner || state.isPageVirtual)
    this.rowScroll.refresh()
    // 높이가 바뀔 때 스크롤 자리는 그리드가 맞춘다. 브라우저도 맞추면 두 번 움직인다
    this.scroll.style.overflowAnchor = this.virtualWindow.isOn ? 'none' : ''
    if (this.virtualWindow.isOn && this.lineHeights.count !== _lineCount) this.lineHeights.reset(_lineCount)
    // 보던 자리는 본문을 갈아 끼우기 전에 읽는다. 본문이 비면 브라우저가 맨 위로 올린다
    const [_start, _end, _frozen] = this.computeWindow(state)
    if (this.virtualWindow.isOn) this.keepAnchor()
    this.viewShift = 0
    if (!_reuse) {
      this.rowCache.clear()
      this.groupCache.clear()
      const _body = this.buildBody(state, _columns)
      this.replaceHeadAndBody(state, visible, _body)
    }
    // 가상 스크롤이면 화면 읽기에 전체 줄 수를 알린다: 머리글, 행과 묶음 제목, 합계 (그린 줄은 aria-rowindex)
    if (this.virtualWindow.isOn) _table.setAttribute('aria-rowcount', String(this.headRowCount + _lineCount + state.summaryRows.length))
    else _table.removeAttribute('aria-rowcount')
    this.drawKept(state, _columns)
    if (isBlankTable(state)) return
    const _body = _table.tBodies[0]
    this.virtualWindow.start = _start
    this.virtualWindow.end = _end
    this.virtualWindow.frozen = _frozen
    const _next = new Map<string, { row: R; index: number; sig: string; tr: HTMLTableRowElement }>()
    const _nextGroups: typeof this.groupCache = new Map()
    const _trs: HTMLTableRowElement[] = []
    /** 그린 줄의 행 (제목 줄이면 null) */
    const _rows: (R | null)[] = []
    for (let at = _start - _frozen; at < _end; at++) {
      const line = at < _start ? at - _start + _frozen : at // 고정 행이 먼저, 그다음 그린 범위
      const i = this.lines ? this.lines.at[line] : line
      if (i < 0) {
        const _group = state.groups![-1 - i]
        _trs.push(this.buildGroupRow(state, _columns, _group, line))
        _nextGroups.set(_group.key, this.groupCache.get(_group.key)!)
        _rows.push(null)
        continue
      }
      const _row = state.rows[i]
      const _key = state.rowKeyOf(_row)
      const _signature = `${this.signatureOfRow(state, _row, _key, _columns)}|${line - i}|${state.rowPick?.numbers?.[i] ?? ''}`
      const _cached = this.isRowsStale ? undefined : this.rowCache.get(_key)
      const _tr = _cached && _cached.row === _row && _cached.index === i && _cached.sig === _signature ? _cached.tr : this.buildRow(state, _columns, _row, i)
      _next.set(_key, { row: _row, index: i, sig: _signature, tr: _tr })
      _trs.push(_tr)
      _rows.push(_row)
    }
    this.rowCache = _next
    this.groupCache = _nextGroups
    this.isRowsStale = false
    // 가상 스크롤: 위·아래 빈 줄로 안 그린 행 자리를 채운다 (스크롤 막대 길이가 맞게)
    const _want: HTMLTableRowElement[] = []
    const _top = _trs.splice(0, _frozen)
    const _topRows = _rows.splice(0, _frozen)
    _want.push(..._top)
    if (this.virtualWindow.isOn && _start > 0) _want.push(this.buildPad('top', _start, _columns.length + this.lead))
    for (const tr of _trs) _want.push(tr)
    if (this.virtualWindow.isOn && _end < _lineCount) _want.push(this.buildPad('bottom', _lineCount - _end, _columns.length + this.lead))
    this.reconcile(_body, _want)
    if (_frozen) this.applyMerges(state, _columns, _topRows, _top)
    // 합친 칸은 고정하는 행까지와 그 아래로 나눈다. 나누지 않으면 긴 묶음에서는 고정할 수 있는 자리가 없다
    this.mergeCut = _start === 0 && this.canFreezeRows(state) ? this.frozenLines(state) : 0
    this.mergedLines = { rows: _rows, trs: _trs, isFirst: _start === 0 }
    this.applyMerges(state, _columns, _rows, _trs, this.mergeCut)
    if (this.virtualWindow.isOn && this.measureRows(_trs, _top) && this.refillCount < 4) {
      this.refillCount++
      this.drawTable(state, visible)
      return
    }
    this.refillCount = 0
    this.drawFoot(state, _columns)
  }

  /**
   * 합계 행 (tfoot): 칸마다 합계 글자, 첫 자료 칸이 비어 있으면 행 이름(합계·전체 합계).
   * 정렬은 본문 칸과 같게. 표 안 세로 스크롤이면 아래에 붙는다(layoutFootRows)
   */
  private drawFoot(state: ViewState<R>, columns: CombGridColumn<R>[]): void {
    const _bottoms = [...(this.table.tFoot?.rows ?? [])].map((row) => row.cells[0]?.style.bottom ?? '')
    this.table.tFoot?.remove()
    this.isFootPlaced = false
    if (!state.summaryRows.length || isBlankTable(state)) return
    const _foot = this.table.createTFoot()
    const _labelIndex = columns.findIndex((c) => c.type !== 'check' && c.type !== 'radio')
    for (const _summary of state.summaryRows) {
      const _tr = _foot.insertRow()
      _tr.className = 'cg-summary-row'
      _tr.setAttribute('aria-rowindex', String(this.headRowCount + this.lineCount(state) + _foot.rows.length))
      if (this.lead) _tr.appendChild(this.buildNumberCell('td', 'cg-summary-cell'))
      columns.forEach((column, index) => {
        const _td = _tr.insertCell()
        _td.className = 'cg-summary-cell'
        _td.dataset.col = String(index)
        const _text = _summary.cells[column.key]
        if (_text !== undefined && _text !== '') {
          _td.textContent = _text
          const _align = this.cellAlign(state, column) ?? (/^[-+]?[\d,.]+$/.test(_text) ? 'right' : undefined)
          if (_align) _td.style.textAlign = _align
        } else if (index === _labelIndex) {
          _td.textContent = _summary.label
          _td.classList.add('cg-summary-label')
        }
      })
    }
    // 앞에 그린 합계 행의 자리를 이어 쓴다: 다시 잴 때까지 표 밖으로 나가 깜빡이지 않게
    if (_bottoms[0] && _bottoms.length === _foot.rows.length && this.isFootSticky(state)) {
      ;[..._foot.rows].forEach((row, i) => { for (const _cell of row.cells) _cell.style.bottom = _bottoms[i] })
      this.isFootPlaced = true
    }
  }

  /** 합계 행의 자리(bottom)를 정했는지 */
  private isFootPlaced = false

  /** 합계 행을 표 아래에 붙이는지: 표 안 스크롤이고 사용자가 "아래에 고정"일 때 ("표 맨 끝"이면 같이 스크롤) */
  private isFootSticky(state: ViewState<R>): boolean {
    return this.scroll.classList.contains('cg-scroll-y') && state.display.summaryStick !== false
  }

  /** 합계 행을 표 안 세로 스크롤의 아래에 붙인다: 아래 행부터 높이를 쌓아 bottom을 정함 */
  private layoutFootRows(): void {
    const _foot = this.table.tFoot
    const _state = this.lastRender?.state
    if (!_foot || !_state) return
    const _sticky = this.isFootSticky(_state)
    let _bottom = 0
    for (const _row of [..._foot.rows].reverse()) {
      for (const _cell of _row.cells) _cell.style.bottom = _sticky ? `${_bottom}px` : ''
      if (_sticky) _bottom += _row.offsetHeight
    }
    this.isFootPlaced = true
  }

  /** 카드 보기의 합계: 카드 목록 맨 아래 상자 하나 ("합계 · 수량 120 · 금액 1,234,000") */
  private buildCardSummary(state: ViewState<R>): HTMLElement[] {
    if (!state.summaryRows.length || isBlankTable(state)) return []
    const _columns = state.columns.filter((c) => c.visible).map((c) => c.column)
    return state.summaryRows.map((summary) => {
      const _box = document.createElement('div')
      _box.className = 'cg-card-summary'
      const _label = document.createElement('b')
      _label.textContent = summary.label
      _box.appendChild(_label)
      for (const _column of _columns) {
        const _text = summary.cells[_column.key]
        if (_text === undefined || _text === '') continue
        const _item = document.createElement('span')
        const _name = document.createElement('span')
        _name.className = 'cg-card-summary-name'
        _name.textContent = _column.label ?? _column.title
        _item.append(_name, ' ', _text)
        _box.appendChild(_item)
      }
      return _box
    })
  }

  /** 합친 칸을 나눈 자리 (위에서부터 행 수, 0 = 나누지 않음) */
  private mergeCut = 0
  private mergedLines: { rows: (R | null)[]; trs: HTMLTableRowElement[]; isFirst: boolean } = { rows: [], trs: [], isFirst: false }

  /** 합친 칸을 위에서 count번째 행 아래에서 나눈다 (표가 낮아 정한 것보다 적게 고정할 때) */
  private cutMerges(count: number): void {
    const { rows: _rows, trs: _trs, isFirst: _isFirst } = this.mergedLines
    if (!this.lastRender || !_isFirst || count === this.mergeCut) return // 첫 행부터 그리지 않았으면 고정 행과 이미 나뉘어 있다
    this.mergeCut = count
    this.applyMerges(this.lastRender.state, this.lastRender.visible, _rows, _trs, count)
  }

  /**
   * 같은 값 세로 병합 (mergeSame): 그린 범위 안에서 위아래로 같은 값이 이어지면 첫 칸에 rowspan, 나머지 칸은 숨긴다.
   * 칸은 지우지 않고 숨겨서(display:none) 행의 칸 번호가 그대로다 (키보드·편집·고정이 칸 번호를 쓴다).
   * 다시 쓰는 행(바뀌지 않은 행)도 병합 경계가 바뀔 수 있어 그릴 때마다 다시 계산한다
   */
  private applyMerges(state: ViewState<R>, columns: CombGridColumn<R>[], rows: (R | null)[], trs: HTMLTableRowElement[], cut = 0): void {
    columns.forEach((column, colIndex) => {
      if (!column.mergeSame || (state.edit && column.editable)) return
      // 사용자가 합치기를 껐으면 칸마다 값 (이전 병합은 아래에서 지움)
      const _keyOf = isMergedColumn(column, state.merge) ? this.mergeKeyerOf(state, column, columns) : () => null
      let _head: HTMLTableCellElement | null = null
      let _headKey: string | null = null
      trs.forEach((tr, i) => {
        const _row = rows[i]
        if (_row === null) { _head = null; _headKey = null; return } // 묶음 제목 줄을 넘어 합치지 않는다
        const _td = this.cellAt(tr, colIndex)
        if (!_td) return
        _td.classList.remove('cg-merged', 'cg-merged-hidden')
        _td.rowSpan = 1
        const _key = _keyOf(_row)
        if (_head && _key !== null && _key === _headKey && !(cut && i === cut)) {
          _head.rowSpan += 1
          _head.classList.add('cg-merged')
          _td.classList.add('cg-merged-hidden')
          return
        }
        _head = _td
        _headKey = _key
      })
      // 합친 칸 글자 따라오기: 긴 묶음을 스크롤해도 묶음 이름이 칸 위쪽(머리글 아래)에 붙어 따라온다.
      // 글자만 든 칸만 감싼다(호스트가 그린 요소·React 노드는 건드리지 않음). CSS sticky라 스크롤 중 계산이 없다
      trs.forEach((tr, i) => {
        const _td = rows[i] === null ? null : this.cellAt(tr, colIndex)
        if (_td?.classList.contains('cg-merged')) wrapMergeText(_td)
      })
    })
  }

  /**
   * 보이는 높이의 절반보다 긴 묶음은 글자를 위에서 시작한다. 가운데 두면 묶음이 시작하는 곳에서 글자가 화면 밖이라 빈칸으로 보인다
   * (따라오기는 글자를 아래로만 옮긴다). 짧은 묶음은 정한 세로 맞춤 그대로
   */
  private layoutMerged(): void {
    const _state = this.lastRender?.state
    if (!_state || this.isCardMode) return
    const _cells = [...this.table.querySelectorAll<HTMLTableCellElement>('tbody td:is(.cg-merged, .cg-merged-long)')]
    if (!_cells.length) return
    const _foot = this.isFootSticky(_state) ? this.table.tFoot?.offsetHeight ?? 0 : 0
    const _half = (this.rowScroll.height - (this.table.tHead?.offsetHeight ?? 0) - this.frozenHeight - _foot) / 2
    if (_half <= 0) return // 숨겨져 있어 못 잰다
    const _isLong = _cells.map((td) => td.classList.contains('cg-merged')
      && !td.parentElement!.classList.contains('cg-frozen-row') // 고정한 칸은 늘 다 보인다
      && !!td.querySelector(':scope > :is(.cg-merge-text, .cg-lines)') // 따라오지 않는 칸(개발자가 그린 것)은 그대로
      && this.isMergeOver(_state, td, _half))
    if (_isLong.some(Boolean)) {
      const _plain = this.table.querySelector('tbody td.cg-td:not(.cg-merged)')
      if (_plain) this.table.style.setProperty('--cg-cell-top', getComputedStyle(_plain).paddingTop)
    }
    let _isChanged = false
    _cells.forEach((td, i) => {
      if (td.classList.contains('cg-merged-long') === _isLong[i]) return
      td.classList.toggle('cg-merged-long', _isLong[i])
      _isChanged = true
    })
    if (_isChanged && !this.rowScroll.isInner) this.updateFloating()
  }

  /** 묶음이 height보다 긴지. 보이는 행만 그리는 표는 안 그린 행까지 센다: 그린 만큼만 재면 스크롤할 때 글자 자리가 바뀐다 */
  private isMergeOver(state: ViewState<R>, td: HTMLTableCellElement, height: number): boolean {
    let _height = td.offsetHeight
    if (_height > height || !this.virtualWindow.isOn) return _height > height
    const { column: _column } = this.resolvedVisible[Number(td.dataset.col)] ?? {}
    if (!_column) return false
    const _keyOf = this.mergeKeyerOf(state, _column, this.resolvedVisible.map((c) => c.column))
    const _first = Number((td.parentElement as HTMLElement).dataset.row)
    const _key = _keyOf(state.rows[_first])
    const _isSame = (line: number) => {
      const _index = this.lines ? this.lines.at[line] : line
      return _index !== undefined && _index >= 0 && _index < state.rows.length && _keyOf(state.rows[_index]) === _key
    }
    const _line = this.lineOfRow(_first)
    const _cut = Math.max(this.mergeCut, this.virtualWindow.frozen)
    for (let at = _line - 1; at >= _cut && _height <= height && _isSame(at); at--) _height += this.lineHeights.heightOf(at)
    for (let at = _line + td.rowSpan; _height <= height && _isSame(at); at++) _height += this.lineHeights.heightOf(at)
    return _height > height
  }

  private mergeKeyerOf(state: ViewState<R>, column: CombGridColumn<R>, columns: CombGridColumn<R>[]): (row: R) => string | null {
    return mergeKeyer(column, columns, state.columns.map((c) => c.column), state.merge)
  }

  /** 병합으로 숨은 칸이면 그 병합 칸(위쪽 첫 칸) */
  private shownTd(td: HTMLTableCellElement | null): HTMLTableCellElement | null {
    let _td = td
    while (_td?.classList.contains('cg-merged-hidden')) {
      const _prev = (_td.parentElement as HTMLTableRowElement).previousElementSibling as HTMLTableRowElement | null
      _td = _prev?.classList.contains('cg-row') ? this.cellAt(_prev, Number(_td.dataset.col)) : null
    }
    return _td
  }

  /**
   * tbody 줄을 want 순서로 맞춘다. 남길 줄은 옮기지 않으려고 먼저 빠질 줄을 지우고, 빠진 자리에 새 줄을 끼운다
   * (포커스가 있는 칸·React 포털이 붙은 칸이 그대로 남게)
   */
  private reconcile(body: HTMLTableSectionElement, want: HTMLTableRowElement[]): void {
    const _keep = new Set(want)
    for (const _tr of [...body.rows]) if (!_keep.has(_tr)) _tr.remove()
    want.forEach((tr, i) => {
      const _tr = body.rows[i]
      if (_tr !== tr) body.insertBefore(tr, _tr ?? null)
    })
  }

  /** 가상 스크롤 빈 줄 (n행 높이) */
  private buildPad(where: 'top' | 'bottom', count: number, span: number): HTMLTableRowElement {
    let _tr = where === 'top' ? this.padTop : this.padBottom
    if (!_tr) {
      _tr = document.createElement('tr')
      _tr.className = 'cg-pad'
      _tr.setAttribute('aria-hidden', 'true')
      _tr.insertCell()
      if (where === 'top') this.padTop = _tr
      else this.padBottom = _tr
    }
    const _td = _tr.cells[0]
    _td.colSpan = Math.max(1, span)
    _td.style.height = `${where === 'top' ? this.heightAbove() : this.heightBelow()}px`
    _td.style.setProperty('--cg-pad-line', `${Math.round(this.lineHeights.base)}px`)
    _tr.dataset.rows = String(count)
    return _tr
  }

  /** 그린 범위 위에 비워 둘 높이 px (늘 그려 두는 고정 행은 뺀다) */
  private heightAbove(): number {
    return this.lineHeights.offsetOf(this.virtualWindow.start) - this.lineHeights.offsetOf(this.virtualWindow.frozen)
  }

  /** 그린 줄 아래에 남은 높이 px */
  private heightBelow(): number {
    const _all = this.fastScroll.isHeld && this.heldHeight ? this.heldHeight : this.lineHeights.offsetOf(this.lineHeights.count)
    return Math.max(0, _all - this.lineHeights.offsetOf(this.virtualWindow.end) - this.viewShift)
  }

  /**
   * 그린 줄의 높이를 재어 빈 줄 높이를 맞추고, 보던 줄이 제자리에 있게 스크롤 자리를 고친다.
   * 짐작보다 낮은 줄이 많아 화면이 덜 찼으면 true (다시 그려야 한다)
   */
  private measureRows(trs: HTMLTableRowElement[], frozen: HTMLTableRowElement[]): boolean {
    const { start: _start, end: _end } = this.virtualWindow
    const _lines = this.lineHeights
    const _tops = trs.map((tr) => tr.offsetTop)
    const _last = trs[trs.length - 1]
    if (!_last?.offsetHeight) return false
    _tops.push(_tops[trs.length - 1] + _last.offsetHeight)
    const _heights = trs.map((_, i) => _tops[i + 1] - _tops[i])
    const _isNew = !trs.some((_, i) => _lines.isMeasured(_start + i))
    const _changed = _heights.filter((h, i) => _lines.isMeasured(_start + i) && h !== _lines.heightOf(_start + i)).length
    // 컬럼 폭이나 글자 크기를 바꿔 거의 모든 줄의 높이가 달라졌으면 전에 잰 것은 버린다
    const _isReset = _changed * 2 > trs.length || (_isNew && _start === 0)
    if (_isReset) _lines.reset(_lines.count, (_tops[trs.length] - _tops[0]) / trs.length)
    _heights.forEach((h, i) => { if (h > 0) _lines.set(_start + i, h) })
    let _isTopChanged = false
    _tops.splice(0, _tops.length, ...frozen.map((tr) => tr.offsetTop), this.padTop?.offsetTop ?? 0)
    frozen.forEach((_, i) => {
      const _height = _tops[i + 1] - _tops[i]
      if (_height <= 0 || (_lines.isMeasured(i) && _lines.heightOf(i) === _height)) return
      _lines.set(i, _height)
      _isTopChanged = true
    })
    // 그린 줄만 다시 쟀으면 빈 줄의 높이는 그대로다. 같은 값도 다시 쓰면 브라우저가 표를 한 번 더 계산한다
    if ((_isReset || _isTopChanged) && this.padTop?.isConnected) this.padTop.cells[0].style.height = `${this.heightAbove()}px`
    if ((_isReset || this.fastScroll.isHeld) && this.padBottom?.isConnected) this.padBottom.cells[0].style.height = `${this.heightBelow()}px`
    const { line: _line, inside: _inside, isEnd: _isEnd, past: _past } = this.viewAnchor
    const _top = _isEnd ? this.rowScroll.end : _past > 0 ? _lines.offsetOf(_lines.count) + _past : _lines.offsetOf(_line) + Math.min(_inside, _lines.heightOf(_line) - 1)
    const _shift = this.rowScroll.top - _top
    if (Math.abs(_shift) >= 1) {
      const _above = this.heightAbove() + _shift
      if (this.fastScroll.isHeld && !_isReset && this.padTop?.isConnected && this.padBottom?.isConnected && _above >= 0 && this.heightBelow() >= _shift) {
        this.viewShift = _shift
        this.padTop.cells[0].style.height = `${_above}px`
        this.padBottom.cells[0].style.height = `${this.heightBelow()}px`
      } else this.rowScroll.top = _top
    }
    // 소수점 높이를 더하다 1px 어긋나도 브라우저는 자리를 옮긴다
    const _over = this.fastScroll.isHeld ? this.rowScroll.total - this.heldScroll : 0
    if (_over && this.padBottom?.isConnected) this.padBottom.cells[0].style.height = `${Math.max(0, this.heightBelow() - _over)}px`
    const [_first, _lastVisible] = this.visibleLines()
    return _first < _start || (_lastVisible >= _end && _end < _lines.count)
  }

  /** 줄 높이로 센 지금 자리 px */
  private viewTop(): number {
    const { top: _top } = this.rowScroll
    return _top && _top - this.viewShift // 맨 위는 언제나 첫 줄
  }

  /** 지금 보이는 첫 줄과 마지막 줄. 머리글은 위에 붙어 있어 스크롤한 만큼이 곧 본문의 자리다 */
  private visibleLines(): [number, number] {
    const _top = this.viewTop()
    return [this.lineHeights.lineAt(_top), this.lineHeights.lineAt(_top + (this.rowScroll.height || 600))]
  }

  /** 지금 스크롤 위치에서 그릴 줄 범위 [start, end) */
  private computeWindow(state: ViewState<R>): [start: number, end: number, frozen: number] {
    const _count = this.lineCount(state)
    if (!this.virtualWindow.isOn) return [0, _count, 0]
    const [_first, _last] = this.visibleLines()
    const _start = Math.max(0, _first - VIRTUAL_OVERSCAN)
    const _end = Math.min(_count, _last + 1 + VIRTUAL_OVERSCAN)
    if (!this.canFreezeRows(state)) return [_start, _end, 0]
    const _frozen = this.frozenLines(state)
    // 첫 화면 안에서는 첫 줄부터 그린다: 손잡이를 끌 때 위쪽 행의 경계를 모두 알아야 한다
    if (_start <= _frozen || this.lineHeights.offsetOf(_start) < this.rowScroll.height) return [0, Math.max(_end, _frozen), 0]
    return [_start, _end, _frozen]
  }

  /** 늘 그려 둘 고정 행 수 */
  private frozenLines(state: ViewState<R>): number {
    return Math.min(Math.max(0, state.freezeRows), state.rows.length, FROZEN_LIMIT)
  }

  /** 맨 위에 보이는 줄을 적어 둔다 (그리고 나서 그 줄을 같은 자리에 둔다) */
  private keepAnchor(): void {
    const { top: _scrolled } = this.rowScroll
    const _top = this.viewTop()
    const _line = this.lineHeights.lineAt(_top)
    this.viewAnchor = {
      line: _line, inside: Math.max(0, _top - this.lineHeights.offsetOf(_line)),
      isEnd: this.isRelocating && _scrolled > 0 && _scrolled >= this.rowScroll.end - 1,
      past: this.rowScroll.isInner ? 0 : Math.max(0, _top - this.lineHeights.offsetOf(this.lineHeights.count)),
    }
  }

  /** 스크롤: 그린 범위 끝에 가까워지면 그 자리 행을 새로 그린다 */
  private handleScroll(): void {
    if (!this.virtualWindow.isOn || !this.lastRender || this.isCardMode || this.fastScroll.handle()) return
    const { start: _start, end: _end } = this.virtualWindow
    const [_first, _last] = this.visibleLines()
    const _margin = Math.floor(VIRTUAL_OVERSCAN / 3)
    const _near = (_first - _start < _margin && _start > 0) || (_end - _last - 1 < _margin && _end < this.lineHeights.count)
    if (_near) this.redrawWindow()
  }

  private buildFastScroll(): FastScroll {
    const _isFar = () => {
      const [_first, _last] = this.visibleLines()
      return this.virtualWindow.isOn && !this.isCardMode && (_last < this.virtualWindow.start || _first >= this.virtualWindow.end)
    }
    return new FastScroll(this.scroll, {
      scroller: () => this.rowScroll.scroller,
      height: () => this.rowScroll.height,
      isInView: () => this.rowScroll.isInView,
      fixedShift: () => this.rowShift,
      isFar: _isFar,
      label: () => {
        const { state: _state } = this.lastRender!
        // 묶음 제목 줄이면 그 아래 첫 행. 고정한 행이 가린 줄은 뺀다
        const _line = this.lineHeights.lineAt(this.viewTop() + this.frozenHeight)
        const _row = this.lines ? this.lines.at.slice(_line).find((at) => at >= 0) ?? _state.rows.length - 1 : _line
        const _before = _state.rowNumbers?.offset ?? 0
        return _state.texts.scrollRow.replace('{n}', formatNumber(_before + _row + 1)).replace('{total}', formatNumber(_before + _state.rows.length))
      },
      draw: () => {
        const _before = this.virtualWindow.start
        this.redrawWindow()
        return this.virtualWindow.start - _before
      },
      spare: (side) => {
        if (!this.virtualWindow.isOn) return side < 0 ? this.rowScroll.top : this.rowScroll.end - this.rowScroll.top
        const { start: _start, end: _end } = this.virtualWindow
        const _top = this.viewTop()
        return Math.max(0, side < 0 ? _top - this.lineHeights.offsetOf(_start) : this.lineHeights.offsetOf(_end) - _top - this.rowScroll.height)
      },
      body: () => this.table.tBodies[0] ?? null,
      fixed: () => this.frozenRowEls.flatMap((tr) => [...tr.cells]),
      hold: () => {
        this.heldHeight = this.lineHeights.offsetOf(this.lineHeights.count)
        this.heldScroll = this.rowScroll.total
      },
      release: () => {
        const _top = this.viewTop()
        this.heldHeight = 0
        this.viewShift = 0
        if (!this.virtualWindow.isOn) return
        if (this.padTop?.isConnected) this.padTop.cells[0].style.height = `${this.heightAbove()}px`
        if (this.padBottom?.isConnected) this.padBottom.cells[0].style.height = `${this.heightBelow()}px`
        if (Math.abs(_top - this.rowScroll.top) >= 1) this.rowScroll.top = _top
      },
    })
  }

  /** 찾은 글자 강조. 찾지 않는 컬럼의 글자는 뺀다 */
  private markSearch(state: ViewState<R>): void {
    if (state.search?.text) for (const [i, { column }] of state.columns.filter((c) => c.visible && isTableColumn(c.column)).entries()) {
      if (!isSearchable(column)) for (const td of this.table.querySelectorAll<HTMLElement>(`tr:is(.cg-row, .cg-keep) > td[data-col="${i}"]`)) td.dataset.nosearch = ''
    }
    this.searchMarks.paint([...this.keptRowEls(), ...this.table.tBodies, this.cards],state.search?.text ?? '')
  }

  /** 첫 행이 보이게 (필터와 검색의 결과는 처음부터 보인다). 페이지를 스크롤하는 표는 첫 행이 지나갔을 때만 머리글부터 보이게 올린다 */
  toTop(): void {
    this.fastScroll.release()
    if (this.rowScroll.isInner) {
      if (this.rowScroll.top) this.rowScroll.top = 0
    } else if (!this.isCardMode) this.rowScroll.showStart(this.stickyLine(), this.stickyLine() - this.stickyTop())
  }

  /** 행 범위만 다시 그린다 (스크롤·키보드로 안 그린 행에 갈 때) */
  private redrawWindow(): void {
    const _last = this.lastRender
    if (!_last) return
    // 고치던 칸이 그린 범위 밖으로 나가면 먼저 확정한다 (확정하면 그리드가 다시 그린다)
    if (this.editing && !this.editing.done) {
      const _line = this.lineOfRow(Number((this.editing.td.parentElement as HTMLElement).dataset.row))
      const [_start, _end, _frozen] = this.computeWindow(_last.state)
      if (_line >= _frozen && (_line < _start || _line >= _end)) { this.finishEdit(true, null, false); return }
    }
    const _focus = this.captureFocus()
    this.isRelocating = true
    this.drawTable(_last.state, this.resolvedVisible)
    this.markSearch(_last.state)
    this.isRelocating = false
    this.applyActive(this.activeCell)
    this.paintRange()
    this.picker.paint()
    this.restoreFocus(_focus)
    this.layoutFreeze()
    this.layoutRowFreeze()
    this.layoutMerged()
    this.handlers.rendered()
  }

  /** 행 번호 → 그 행의 칸 (안 그려져 있으면 스크롤해서 그린다) */
  private tdAt(index: number, colIndex: number): HTMLTableCellElement | null {
    const _body = this.table.tBodies[0]
    if (!_body) return null
    let _tr = _body.querySelector<HTMLTableRowElement>(`tr.cg-row[data-row="${index}"]`)
    if (!_tr && this.virtualWindow.isOn) {
      this.showRow(index)
      _tr =_body.querySelector<HTMLTableRowElement>(`tr.cg-row[data-row="${index}"]`)
    }
    return this.shownTd(this.cellAt(_tr, colIndex))
  }

  /** 안 그린 행을 보이게 스크롤해서 그린다. 그리면서 잰 높이로 자리가 달라지므로 한 번 더 맞춘다 */
  private showRow(index: number): void {
    this.scrollToRow(index)
    this.redrawWindow()
    this.scrollToRow(index)
  }

  /** 행이 보이게 세로 스크롤 (안 그린 줄은 짐작한 높이로) */
  private scrollToRow(index: number): void {
    this.fastScroll.release()
    const _line = this.lineOfRow(index)
    if (_line < this.rowsShown) return // 고정한 행은 늘 보인다
    const _rowHeight = this.lineHeights.heightOf(_line)
    const _headHeight = this.table.tHead?.offsetHeight ?? 0
    const _offset = this.lineHeights.offsetOf(_line)
    const { top: _top } = this.rowScroll
    const _view = this.rowScroll.height - _headHeight
    if (_offset < _top + this.frozenHeight) this.rowScroll.top = _offset - this.frozenHeight
    else if (_offset + _rowHeight > _top + _view) this.rowScroll.top = _offset + _rowHeight - _view
  }

  /** 행 키 → 행 번호 */
  private indexOfKey(key: string): number {
    const _cached = this.rowCache.get(key)
    if (_cached) return _cached.index
    return this.lastRender ? this.lastRender.state.rows.findIndex((r) => this.lastRender!.state.rowKeyOf(r) === key) : -1
  }

  // ------------------------------------------------------------------ 키보드 (활성 셀)

  /**
   * 활성 셀 하나만 tabindex=0 (Tab으로 표에 들어오면 그 칸), 나머지 칸은 -1 (방향키로 옮김).
   * 활성 셀이 없거나 지금 화면에 없으면 첫 칸.
   */
  private appearanceNames: string[] = []
  /** 보일 묶음 단계 수 (사용자 설정) */
  private groupLevels = 2
  /** 화면에 그릴 묶음 경로 (바깥 단계부터 숨김) */
  private pathOf(resolved: ResolvedColumn<R>): string[] {
    const _path = groupOf(resolved)
    return this.groupLevels <= 0 ? [] : _path.slice(-this.groupLevels)
  }

  /** 지금 보는 행 표시 (currentRow): 활성 칸의 행 하나에만 */
  private markCurrentRow(active: CellAddress | null): void {
    this.markEditRow(active)
    if (!this.lastRender?.state.currentRow && !this.wrap.classList.contains('cg-current-row-on')) return
    const _row = active && this.lastRender?.state.currentRow ? this.tdOf(active)?.parentElement : null
    for (const _tr of this.table.querySelectorAll('tr.cg-current')) if (_tr !== _row) _tr.classList.remove('cg-current')
    _row?.classList.add('cg-current')
  }

  /** 편집 모드가 켜져 있으면 지금 행의 고칠 수 있는 칸을 입력칸처럼 보인다 (지금 행 표시를 끈 표에서도) */
  private markEditRow(active: CellAddress | null): void {
    const _row = active && this.wrap.classList.contains('cg-edit-on') ? this.tdOf(active)?.parentElement ?? null : null
    if (this.editRow !== _row) this.editRow?.classList.remove('cg-edit-row')
    _row?.classList.add('cg-edit-row')
    this.editRow = _row
  }

  private applyActive(active: CellAddress | null): void {
    const _body = this.table.tBodies[0]
    if (!_body) return
    this.markCurrentRow(active)
    // 칸은 만들 때 tabindex=-1. 전에 활성이던 칸만 되돌린다 (큰 표에서 모든 칸을 돌지 않게)
    for (const _td of _body.querySelectorAll<HTMLTableCellElement>('td.cg-td[tabindex="0"], td.cg-active')) {
      _td.tabIndex = -1
      _td.classList.remove('cg-active')
    }
    this.activeCell = active
    let _target = active ? this.tdOf(active) : null
    _target ??= _body.querySelector<HTMLTableCellElement>('td.cg-td')
    if (_target) {
      _target.tabIndex = 0
      if (active) _target.classList.add('cg-active')
    }
  }

  private colKeyOf(td: HTMLElement): string | undefined {
    return this.lastRender?.visible[Number(td.dataset.col)]?.key
  }

  /** 칸을 활성으로 (다시 그리지 않고 표시만 옮긴다). extend면 범위 시작 칸은 그대로 두고 범위를 넓힌다 */
  private setActive(td: HTMLTableCellElement, focus: boolean, extend = false): void {
    const _prev = this.table.querySelector<HTMLTableCellElement>('td.cg-td[tabindex="0"]')
    if (_prev && _prev !== td) {
      _prev.tabIndex = -1
      _prev.classList.remove('cg-active')
    }
    td.tabIndex = 0
    td.classList.add('cg-active')
    if (_prev !== td) this.markButton(td, 0)
    if (focus) td.focus()
    const _cell = this.addressOf(td)
    if (!_cell) return
    this.activeCell = _cell
    if (!extend || !this.anchorCell) this.anchorCell = _cell
    this.markCurrentRow(_cell)
    this.paintRange()
    this.handlers.activate(_cell, this.anchorCell)
  }

  private addressOf(td: HTMLElement): CellAddress | null {
    const _tr = td.parentElement as HTMLElement | null
    const _colKey = this.colKeyOf(td)
    return _tr?.dataset.key !== undefined && _colKey ? { rowKey: _tr.dataset.key, colKey: _colKey } : null
  }

  /** 셀 좌표 → 지금 그려진 td */
  private tdOf(cell: CellAddress): HTMLTableCellElement | null {
    const _colIndex = this.lastRender?.visible.findIndex((x) => x.key === cell.colKey) ?? -1
    if (_colIndex < 0) return null
    return this.shownTd(this.table.querySelector<HTMLTableCellElement>(`tbody tr[data-key="${CSS.escape(cell.rowKey)}"] td[data-col="${_colIndex}"]`))
  }

  private getActiveTd(): HTMLTableCellElement | null {
    return this.table.querySelector<HTMLTableCellElement>('td.cg-td[tabindex="0"]')
  }

  /** 그리드의 폭이 width보다 좁은지 (안 보이는 동안은 false) */
  isNarrowerThan(width: number): boolean {
    return this.wrap.clientWidth > 0 && this.wrap.clientWidth < width
  }

  /**
   * 범위 상태 줄 (rangeSummary): 두 칸 이상 고르면 표 아래에 "개수 n · 합계 x · 평균 y" (엑셀 상태 줄처럼).
   * 개수 = 빈 칸이 아닌 칸, 합계·평균 = 숫자 칸만(원래 값 기준). 가상 스크롤이라도 데이터로 센다
   */
  private paintStatus(): void {
    const _state = this.lastRender?.state
    const _cell = this.activeCell
    const _anchor = this.anchorCell
    if (!_state?.rangeSummary || !_cell || !_anchor || this.isCardMode) { this.status.hidden = true; return }
    const _visible = this.lastRender!.visible
    const _cols = [_visible.findIndex((c) => c.key === _anchor.colKey), _visible.findIndex((c) => c.key === _cell.colKey)]
    const _rows = [this.indexOfKey(_anchor.rowKey), this.indexOfKey(_cell.rowKey)]
    if (_cols.includes(-1) || _rows.includes(-1)) { this.status.hidden = true; return }
    const [_rowMin, _rowMax] = [Math.min(..._rows), Math.max(..._rows)]
    const [_colMin, _colMax] = [Math.min(..._cols), Math.max(..._cols)]
    if (_rowMin === _rowMax && _colMin === _colMax) { this.status.hidden = true; return }
    // 스크롤할 때마다 부른다: 같은 범위면 다시 세지 않는다. visible은 render()마다 새 배열이라 값을 바꾸고 다시 그리면 다시 센다
    const _range = [_rowMin, _rowMax, _colMin, _colMax].join()
    if (this.counted?.rows === _state.rows && this.counted.visible === _visible && this.counted.range === _range) { this.status.hidden = false; return }
    this.counted = { rows: _state.rows, visible: _visible, range: _range }
    let _count = 0
    const _numbers: number[] = []
    for (let r = _rowMin; r <= _rowMax; r++) {
      for (let c = _colMin; c <= _colMax; c++) {
        const _column = _visible[c]
        if (!_column || _column.type === 'check' || _column.type === 'radio' || _column.type === 'button') continue
        const _row = _state.rows[r]
        if (this.handlers.cellCopyText(_row, _column).trim() !== '') _count++
        const _number = this.handlers.cellNumber(_row, _column)
        if (_number !== null) _numbers.push(_number)
      }
    }
    const _format = (n: number) => formatNumber(n, { maximumFractionDigits: 2 })
    const _parts = [`${_state.texts.rangeCount} ${formatNumber(_count)}`]
    if (_numbers.length) {
      const _sum = _numbers.reduce((a, b) => a + b, 0)
      _parts.push(`${_state.texts.rangeSum} ${_format(_sum)}`, `${_state.texts.rangeAvg} ${_format(_sum / _numbers.length)}`)
    }
    this.status.textContent = _parts.join(' · ')
    this.status.hidden = false
  }

  /** 범위(시작 칸 ~ 활성 셀 사각형)에 cg-in-range. 한 칸뿐이면 표시 없음. 가상 스크롤이면 그려진 행만 */
  private paintRange(): void {
    this.paintStatus()
    for (const _td of this.rangeTds) _td.classList.remove('cg-in-range')
    this.rangeTds = []
    const _cell = this.activeCell
    const _anchor = this.anchorCell
    if (!_cell || !_anchor || !this.lastRender || (_cell.rowKey === _anchor.rowKey && _cell.colKey === _anchor.colKey)) return
    const _visible = this.lastRender.visible
    const _anchorCol = _visible.findIndex((c) => c.key === _anchor.colKey)
    const _activeCol = _visible.findIndex((c) => c.key === _cell.colKey)
    const _anchorRow = this.indexOfKey(_anchor.rowKey)
    const _activeRow = this.indexOfKey(_cell.rowKey)
    if (_anchorCol < 0 || _activeCol < 0 || _anchorRow < 0 || _activeRow < 0) return
    const [_rowMin, _rowMax, _colMin, _colMax] = [Math.min(_anchorRow, _activeRow), Math.max(_anchorRow, _activeRow), Math.min(_anchorCol, _activeCol), Math.max(_anchorCol, _activeCol)]
    for (const _tr of this.table.tBodies[0]?.rows ?? []) {
      if (!_tr.classList.contains('cg-row')) continue
      const _rowIndex = Number(_tr.dataset.row)
      if (_rowIndex < _rowMin || _rowIndex > _rowMax) continue
      for (let _colIndex = _colMin; _colIndex <= _colMax; _colIndex++) {
        const _td = this.cellAt(_tr, _colIndex)
        if (_td) { _td.classList.add('cg-in-range'); this.rangeTds.push(_td) }
      }
    }
  }

  /**
   * 방향키 ↑↓←→ 한 칸, Home·End 행 처음·끝, Ctrl+Home·End 표 처음·끝, PageUp·PageDown 10행,
   * Enter = 행 누름(글 열기), Space = 선택 켜고 끄기(Shift면 범위).
   * 칸 안의 링크·버튼에 포커스가 있으면 그 요소의 기본 동작을 막지 않는다.
   */
  private handleKey(event: KeyboardEvent): void {
    if (!this.lastRender) return
    const _target = event.target as HTMLElement
    const _td = _target.closest('td.cg-td') as HTMLTableCellElement | null
    if (!_td || !this.table.contains(_td) || _td.closest('tr.cg-keep')) return
    if (_target.classList.contains('cg-editor')) return // 편집창 안 키는 편집창이 받는다
    const _inSelectInput = _target.matches('input[type=checkbox],input[type=radio]')
    if (_target !== _td && !_inSelectInput) return
    if (this.handlers.keyDown(event, this.addressOf(_td)) || event.defaultPrevented) return
    const _edit = this.lastRender.state.edit
    const _hasModifier = event.ctrlKey || event.metaKey
    if (_hasModifier && !event.altKey) {
      const _key = event.key.toLowerCase()
      if (_key === 'z' && _edit) { event.preventDefault(); if (event.shiftKey) this.handlers.redo(); else this.handlers.undo(); return }
      if (_key === 'y' && _edit) { event.preventDefault(); this.handlers.redo(); return }
      if (_key === 'a') { event.preventDefault(); this.selectAllCells(); return }
      // Ctrl+5 = 취소선 (엑셀과 같음, 행 단위)
      if (event.code === 'Digit5' || event.key === '5') { event.preventDefault(); this.handlers.strike(); return }
      // 엑셀 채우기 (편집 표·고칠 수 있는 칸만): Ctrl+D = 위 값을 아래로, Ctrl+R = 왼쪽 값을 오른쪽으로 (브라우저 즐겨찾기·새로 고침 대신)
      if (_key === 'd' && _edit && !event.shiftKey) { event.preventDefault(); this.handlers.fill('down'); return }
      if (_key === 'r' && _edit && !event.shiftKey) { event.preventDefault(); this.handlers.fill('right'); return }
      // Ctrl+; = 오늘 날짜로 편집 시작 (엑셀과 같음: Enter로 확정)
      if (event.key === ';' && this.canEditTd(_td)) { event.preventDefault(); this.startEdit(_td, todayText()); return }
      // Ctrl+Space = 칸(열) 전체 (엑셀과 같음)
      if (event.key === ' ' && !event.shiftKey) { event.preventDefault(); this.selectColumn(Number(_td.dataset.col)); return }
    }
    // Shift+Space = 행 전체 칸 범위 (엑셀과 같음). 행 선택(체크·라디오)이 있는 표는 원래대로 Space = 선택, Shift+Space = 선택 범위
    if (event.key === ' ' && event.shiftKey && !_hasModifier && !event.altKey && this.lastRender.state.selection.mode === 'none') {
      event.preventDefault()
      this.selectRowRange(_td as HTMLTableCellElement)
      return
    }
    // 단추 칸: Enter·Space = 고른 단추 누름, 여러 개면 ←→로 고름 (끝에서는 옆 칸으로)
    const _buttons = this.buttonsIn(_td)
    if (_buttons.length && !_hasModifier && !event.altKey) {
      const _index = Math.min(this.buttonIndex, _buttons.length - 1)
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        const _row = this.lastRender.state.rows[Number((_td.parentElement as HTMLElement).dataset.row)]
        const _column = this.lastRender.visible[Number(_td.dataset.col)]
        if (_row !== undefined && _column) this.handlers.buttonPress(_row, (_td.parentElement as HTMLElement).dataset.key!, _column, _buttons[_index].dataset.cgButton!, event)
        return
      }
      if ((event.key === 'ArrowRight' && _index < _buttons.length - 1) || (event.key === 'ArrowLeft' && _index > 0)) {
        event.preventDefault()
        this.markButton(_td, _index + (event.key === 'ArrowRight' ? 1 : -1), true)
        return
      }
    }
    // 이미지 칸: Enter = 누름 (보기·추가·다시 올리기)
    if (event.key === 'Enter' && !_hasModifier && !event.altKey && !event.shiftKey && _td.querySelector('button[data-cg-image]')) {
      const _rowCol = this.rowColOf(_td)
      event.preventDefault()
      if (_rowCol) this.handlers.imagePress(_rowCol.row, (_td.parentElement as HTMLElement).dataset.key!, _rowCol.col, event)
      return
    }
    const _editable = this.canEditTd(_td)
    if (_editable && !_hasModifier && !event.altKey) {
      if (event.key === 'F2' || (event.key === 'Enter' && !event.shiftKey)) { event.preventDefault(); this.startEdit(_td); return }
      if (event.key === ' ' && this.isBoolTd(_td)) { event.preventDefault(); this.toggleBool(_td); return }
      if (event.key.length === 1 && event.key !== ' ' && !event.isComposing) { event.preventDefault(); this.startEdit(_td, event.key); return }
      // 한글 입력기: 첫 글자가 조합 중(Process)으로 오므로 막지 않고 편집창을 연다 → 조합이 편집창으로 이어진다
      if (event.key === 'Process' || event.isComposing) { this.startEdit(_td, ''); return }
    }
    if (_edit && (event.key === 'Delete' || event.key === 'Backspace') && !_hasModifier) { event.preventDefault(); this.handlers.clear(); return }
    const _tr = _td.parentElement as HTMLTableRowElement
    const _rowIndex = Number(_tr.dataset.row)
    const _colIndex = Number(_td.dataset.col)
    const _lastRowIndex = this.lastRender.state.rows.length - 1
    const _lastColIndex = this.lastRender.visible.length - 1
    let _destination: [number, number] | null = null
    // 트리 칸에서 ←→ (탐색기와 같게): → 접힌 행 펼치기, ← 펼친 행 접기·아니면 부모 행으로
    const _tree = this.lastRender.state.tree
    if (_tree && !_tree.flat && _td.classList.contains('cg-tree-cell') && !_hasModifier && !event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const _key = _tr.dataset.key!
      const _kids = _tree.childCount(_key)
      if (event.key === 'ArrowRight' && _kids && !_tree.expanded(_key)) { event.preventDefault(); this.handlers.treeToggle(_key, true); return }
      if (event.key === 'ArrowLeft' && _kids && _tree.expanded(_key)) { event.preventDefault(); this.handlers.treeToggle(_key, false); return }
      const _level = _tree.levelOf(_key)
      if (event.key === 'ArrowLeft' && _level > 0) {
        const _rows = this.lastRender.state.rows
        let _p = _rowIndex - 1
        while (_p >= 0 && _tree.levelOf(this.lastRender.state.rowKeyOf(_rows[_p])) >= _level) _p--
        if (_p >= 0) _destination = [_p, _colIndex]
      }
    }
    if (!_destination) switch (event.key) {
      case 'ArrowUp': _destination = _hasModifier ? this.jumpTarget(_rowIndex, _colIndex, -1, 0) : [_rowIndex - 1, _colIndex]; break
      case 'ArrowDown': _destination = _hasModifier ? this.jumpTarget(_rowIndex, _colIndex, 1, 0) : [_rowIndex + Math.max(1, _td.rowSpan), _colIndex]; break
      case 'ArrowLeft': _destination = _hasModifier ? this.jumpTarget(_rowIndex, _colIndex, 0, -1) : [_rowIndex, _colIndex - 1]; break
      case 'ArrowRight': _destination = _hasModifier ? this.jumpTarget(_rowIndex, _colIndex, 0, 1) : [_rowIndex, _colIndex + 1]; break
      case 'Home': _destination = event.ctrlKey ? [0, 0] : [_rowIndex, 0]; break
      case 'End': _destination = event.ctrlKey ? [_lastRowIndex, _lastColIndex] : [_rowIndex, _lastColIndex]; break
      case 'PageUp': _destination = [_rowIndex - 10, _colIndex]; break
      case 'PageDown': _destination = [_rowIndex + 10, _colIndex]; break
      case 'Enter':
      case ' ': {
        const _row = this.lastRender.state.rows[Number(_tr.dataset.row)]
        const _column = this.lastRender.visible[_colIndex]
        if (_row === undefined || !_column) return
        event.preventDefault()
        const _isSelect = _td.classList.contains('cg-select-cell')
        if (event.key === ' ' || _isSelect) {
          if (this.lastRender.state.selection.mode !== 'none' && !_td.classList.contains('cg-disabled')) this.handlers.select(_row, _tr.dataset.key!, event)
        } else {
          const _link = _td.querySelector<HTMLAnchorElement>('a.cg-link')
          if (_link) {
            this.isRangeDragged = false
            _link.click()
          } else this.handlers.cellClick(_row, _tr.dataset.key!, _column, event)
        }
        return
      }
      default:
        return
    }
    event.preventDefault() // 페이지 스크롤·라디오 기본 이동 막기
    const _rowCount = Math.max(0, Math.min(_lastRowIndex, _destination[0]))
    const _colCount = Math.max(0, Math.min(_lastColIndex, _destination[1]))
    const _next = this.tdAt(_rowCount, _colCount)
    // Shift+방향키 = 범위 넓히기
    if (_next && _next.classList.contains('cg-td')) {
      this.setActive(_next, true, event.shiftKey && event.key.startsWith('Arrow') || (event.shiftKey && (event.key === 'Home' || event.key === 'End')))
      this.uncover(_next)
    }
  }

  // ------------------------------------------------------------------ 빠른 복사 (Alt+누름, 두 번 누르고 길게)

  /** 칸 안 글자 전체를 선택 (브라우저 글자 선택: 바로 Ctrl+C로 복사할 수 있게) */
  private selectCellText(td: HTMLTableCellElement): void {
    const _selection = document.getSelection()
    if (!_selection) return
    const _range = document.createRange()
    _range.selectNodeContents(td)
    _selection.removeAllRanges()
    _selection.addRange(_range)
  }

  private copyCellOf(td: HTMLTableCellElement): void {
    const _rowCol = this.rowColOf(td)
    if (!_rowCol) return
    const _text = this.handlers.cellCopyText(_rowCol.row, _rowCol.col)
    void this.copyAndTell(_text, `${this.lastRender!.state.texts.copied}: ${_text.length > 40 ? _text.slice(0, 40) + '…' : _text}`)
  }

  private copyRowOf(td: HTMLTableCellElement): void {
    const _rowCol = this.rowColOf(td)
    if (!_rowCol) return
    void this.copyAndTell(this.handlers.rowCopyText(_rowCol.row), this.lastRender!.state.texts.copiedRow)
  }

  /** 클립보드에 쓰고 결과를 잠깐 알린다 */
  private async copyAndTell(text: string, message: string): Promise<boolean> {
    const _text = this.handlers.copyFilter(text, false)
    if (_text === null) return false
    const _ok = await writeClipboard(_text)
    this.showToast(_ok ? message : this.lastRender?.state.texts.copyFailed ?? '')
    return _ok
  }

  // ------------------------------------------------------------------ 잘린 글자 보기 (칸 바로 아래 작은 상자)

  private tip: HTMLDivElement | null = null
  private tipCell: HTMLElement | null = null
  private tipTimer = 0

  /** 글자가 잘린 칸이면 전체 글자, 아니면 빈 값 */
  private clippedText(td: HTMLElement): string {
    const _box = td.querySelector<HTMLElement>(':scope > .cg-lines, :scope .cg-tree-body > .cg-lines')
      ?? (td.classList.contains('cg-clip') ? td.querySelector<HTMLElement>('.cg-tree-body, :scope > .cg-merge-text') ?? td : null)
    if (!_box || td.classList.contains('cg-editing')) return ''
    const _isCut = _box.classList.contains('cg-lines') ? _box.scrollHeight > _box.clientHeight + 1 : _box.scrollWidth > _box.clientWidth
    return _isCut ? (_box.innerText ?? _box.textContent ?? '').trim() : ''
  }

  /** 잘린 칸의 전체 글자를 띄운다. 오류가 있는 칸은 오류 설명이 먼저라 띄우지 않는다 */
  private showTip(td: HTMLElement): void {
    const _text = td.title || !td.isConnected ? '' : this.clippedText(td)
    if (!_text) return
    this.hideTip()
    const _tip = document.createElement('div')
    _tip.className = 'cg-tip'
    _tip.setAttribute('aria-hidden', 'true') // 화면 읽기는 칸에서 전체 글자를 읽는다
    _tip.textContent = _text
    this.wrap.appendChild(_tip)
    this.tip = _tip
    this.tipCell = td
    // 손가락은 벗어난다는 신호가 없으니 표 밖을 눌러도 닫는다
    document.addEventListener('pointerdown', this.onTipOutside, true)
    // 합친 칸은 칸 끝이 글자에서 멀 수 있어 글자 바로 밑에 띄운다
    const _inner = td.classList.contains('cg-merged') ? td.querySelector('.cg-merge-text, .cg-lines') : null
    const _rect = (_inner ?? td).getBoundingClientRect()
    const _below = window.innerHeight - _rect.bottom - 6
    const _above = _rect.top - 6
    if (_tip.scrollHeight > _tip.clientHeight + 1) {
      // 아주 긴 글: 넓히고, 위아래 중 넓은 쪽을 다 쓴다
      _tip.classList.add('cg-tip-long')
      _tip.style.maxHeight = `${Math.max(_below, _above)}px`
    }
    const _left = Math.max(4, Math.min(_rect.left, window.innerWidth - _tip.offsetWidth - 4))
    const _isBelow = _tip.offsetHeight <= _below
    _tip.style.left = `${_left}px`
    _tip.style.top = `${_isBelow ? _rect.bottom + 2 : Math.max(4, _rect.top - 2 - _tip.offsetHeight)}px`
  }

  private readonly onTipOutside = () => this.hideTip()

  private hideTip(): void {
    clearTimeout(this.tipTimer)
    document.removeEventListener('pointerdown', this.onTipOutside, true)
    this.tip?.remove()
    this.tip = null
    this.tipCell = null
  }

  /** 마우스를 잠깐 올리면 띄우고, 벗어나거나 누르거나 스크롤하면 닫는다 */
  private bindTip(): void {
    this.table.addEventListener('pointerover', (event) => {
      if (event.pointerType !== 'mouse') return
      const _td = (event.target as Element | null)?.closest?.('td.cg-td') as HTMLElement | null
      if (_td && _td === this.tipCell) return
      this.hideTip()
      if (_td && event.buttons === 0) this.tipTimer = window.setTimeout(() => this.showTip(_td), 350)
    })
    this.table.addEventListener('pointerleave', () => this.hideTip())
    this.table.addEventListener('keydown', () => this.hideTip())
  }

  /** 짧은 알림: 표 위 가운데 아래쪽에 잠깐. action이 있으면 버튼을 붙이고 더 오래 보인다 */
  showToast(message: string, action?: { label: string; run(): void }): void {
    if (!message) return
    this.toast.textContent = message
    this.live.textContent = message
    this.toast.classList.toggle('cg-toast-has-action', !!action)
    if (action) {
      const _button = document.createElement('button')
      _button.type = 'button'
      _button.className = 'cg-toast-action'
      _button.textContent = action.label
      _button.addEventListener('click', (event) => {
        event.stopPropagation()
        this.toast.classList.remove('cg-toast-on', 'cg-toast-has-action')
        action.run()
      })
      this.toast.appendChild(_button)
      this.toast.removeAttribute('aria-hidden')
    } else this.toast.setAttribute('aria-hidden', 'true')
    this.toast.classList.add('cg-toast-on')
    clearTimeout(this.toastTimer)
    // 긴 문구는 읽을 시간을 더 준다
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('cg-toast-on', 'cg-toast-has-action'), action ? 6000 : Math.min(6000, Math.max(1600, message.length * 80)))
  }

  /**
   * 두 번 누르고 길게: 두 번째 누름을 떼지 않고 있으면 단계가 올라간다.
   * 0.3초부터 칸 배경이 차오르고 → 0.7초 칸 글자 전체 선택 → 계속 누르면 1.3초 클립보드 복사.
   * 떼거나 4px 넘게 움직이면 거기서 멈춘다(움직이면 브라우저의 끌어서 넓히기 그대로).
   */
  private startHold(td: HTMLTableCellElement, event: MouseEvent): void {
    this.hold?.cancel()
    const [_select, _copy] = this.lastRender?.state.longPressMs ?? [700, 1300]
    const [_startX, _startY] = [event.clientX, event.clientY]
    const _timers: number[] = []
    const _clear = () => td.classList.remove('cg-hold-1', 'cg-hold-2')
    const _cancel = () => {
      _timers.forEach((t) => clearTimeout(t))
      document.removeEventListener('pointerup', _cancel)
      document.removeEventListener('pointercancel', _cancel)
      document.removeEventListener('pointermove', _onMove)
      _clear()
      if (this.hold?.td === td) this.hold = null
    }
    const _onMove = (moveEvent: PointerEvent) => {
      if (Math.hypot(moveEvent.clientX - _startX, moveEvent.clientY - _startY) > 4) _cancel()
    }
    td.style.setProperty('--cg-hold-1', `${Math.max(0, _select - 300)}ms`)
    td.style.setProperty('--cg-hold-2', `${Math.max(0, _copy - _select)}ms`)
    _timers.push(window.setTimeout(() => td.classList.add('cg-hold-1'), Math.min(300, _select)))
    _timers.push(window.setTimeout(() => {
      this.selectCellText(td)
      td.classList.add('cg-hold-2')
    }, _select))
    _timers.push(window.setTimeout(() => {
      this.selectCellText(td)
      const _rowCol = this.rowColOf(td)
      if (_rowCol) {
        const _text = this.handlers.cellCopyText(_rowCol.row, _rowCol.col)
        void this.copyAndTell(_text, `${this.lastRender!.state.texts.copied}: ${_text.length > 40 ? _text.slice(0, 40) + '…' : _text}`)
      }
      window.setTimeout(_cancel, 150)
    }, _copy))
    document.addEventListener('pointerup', _cancel)
    document.addEventListener('pointercancel', _cancel)
    document.addEventListener('pointermove', _onMove)
    this.hold = { td, timers: _timers, cancel: _cancel }
  }

  /**
   * 범위를 칸 좌표로 바로 정한다 (Ctrl+Space 칸 전체·Shift+Space 행 전체). 화면을 스크롤하지 않는다:
   * 활성 칸이 그려져 있으면 그 칸에 포커스, 가상 스크롤로 안 그려졌으면 범위 표시만
   */
  private selectRect(anchor: CellAddress, active: CellAddress): void {
    const _td = this.tdOf(active)
    const _prev = this.getActiveTd()
    if (_td) {
      if (_prev && _prev !== _td) { _prev.tabIndex = -1; _prev.classList.remove('cg-active') }
      _td.tabIndex = 0
      _td.classList.add('cg-active')
      _td.focus({ preventScroll: true })
    }
    this.anchorCell = anchor
    this.activeCell = active
    this.markCurrentRow(active)
    this.paintRange()
    this.handlers.activate(active, anchor)
  }

  /** 칸(열) 전체를 범위로: 맨 윗행 ~ 맨 아랫행. 활성 칸은 지금 행에 두려고 맨 위·아래 중 가까운 쪽을 시작으로 */
  selectColumn(colIndex: number): void {
    const _state = this.lastRender?.state
    const _column = this.lastRender?.visible[colIndex]
    if (!_state || !_column || !_state.rows.length) return
    const _top = { rowKey: _state.rowKeyOf(_state.rows[0]), colKey: _column.key }
    const _bottom = { rowKey: _state.rowKeyOf(_state.rows[_state.rows.length - 1]), colKey: _column.key }
    const _current = this.activeCell ? this.indexOfKey(this.activeCell.rowKey) : 0
    // 활성 칸(포커스)은 끝 하나에 있어야 하므로, 지금 행에 더 가까운 끝으로
    if (_current > (_state.rows.length - 1) / 2) this.selectRect(_top, _bottom)
    else this.selectRect(_bottom, _top)
  }

  /** 행 전체를 범위로: 첫 자료 칸 ~ 마지막 칸 (선택 칸은 뺌) */
  private selectRowRange(td: HTMLTableCellElement): void {
    const _visible = this.lastRender?.visible
    const _cell = this.addressOf(td)
    if (!_visible || !_cell) return
    const _data = _visible.filter((c) => c.type !== 'check' && c.type !== 'radio')
    if (!_data.length) return
    this.selectRect({ rowKey: _cell.rowKey, colKey: _data[0].key }, { rowKey: _cell.rowKey, colKey: _data[_data.length - 1].key })
  }

  /** 머리글 ⋮ 단추: 칸 전체 선택·이 칸 복사·제목 포함 복사 (columnSelect), 왼쪽 고정 (freezeMenu), 행 묶기 (groupable 컬럼) */
  private buildHeadMenuButton(colIndex: number, column: CombGridColumn<R>, state: ViewState<R>): HTMLButtonElement {
    const _button = document.createElement('button')
    _button.type = 'button'
    _button.className = 'cg-head-menu'
    _button.title = state.texts.headMenu
    _button.setAttribute('aria-label', `${column.title} ${state.texts.headMenu}`)
    _button.setAttribute('aria-haspopup', 'menu')
    _button.setAttribute('aria-expanded', 'false')
    _button.appendChild(icon('moreVertical'))
    _button.addEventListener('pointerdown', (event) => event.stopPropagation()) // 머리글 끌어 옮기기 시작 안 되게
    _button.addEventListener('click', (event) => {
      event.stopPropagation() // 정렬 안 되게
      const _texts = state.texts
      const _copy = (withTitle: boolean) => {
        const _text = this.handlers.columnCopyText(column, withTitle)
        const _lines = _text ? _text.split('\n').length : 0
        void this.copyAndTell(_text, _texts.copiedLines.replace('{n}', _lines.toLocaleString()))
      }
      const _isGrouped = state.groupBy.includes(column.key)
      const _pinned = this.lastRender?.state.pinRight ?? null
      // 왼쪽 고정은 핀이 맡는다. 핀은 마우스를 올려야 보이므로 손가락으로 쓰는 화면에는 메뉴에 둔다
      const _hasPin = state.headPin && !window.matchMedia?.('(hover: none)').matches
      const _freezeHere = state.freezeMenu && state.freezable && !_hasPin
      const _sort = this.lastRender?.state.sort ?? []
      const _sortKey = sortKeyOf(column as CombGridColumn<AnyRow>)
      const _direction = _sort.find((s) => s.key === _sortKey)?.direction
      const _own = state.display.lines[column.key]
      const _linesName = (lines: number | undefined) => (lines === undefined ? _texts.linesDefault : lines === 0 ? _texts.linesAll : _texts.linesCount.replace('{n}', String(lines)))
      const _hasSort = state.sortableOf(column)
      const _canHide = column.hideable !== false && (this.lastRender?.visible.length ?? 0) > 1
      this.headMenu = openHeaderMenu(_button, [
        ...(!_hasSort ? [] : [
          { label: _texts.menuSortAsc, checked: _direction === 'ASC', multiple: true, run: () => this.handlers.sortTo([{ key: _sortKey, direction: 'ASC' }]) },
          { label: _texts.menuSortDesc, checked: _direction === 'DESC', multiple: true, run: () => this.handlers.sortTo([{ key: _sortKey, direction: 'DESC' }]) },
          ...(!_direction ? [] : [{ label: _texts.menuSortNone, run: () => this.handlers.sortTo(_sort.filter((s) => s.key !== _sortKey)) }]),
        ]),
        ...(!_canHide ? [] : [{ label: _texts.menuHide, separated: _hasSort, run: () => this.handlers.columnHide(column.key) }]),
        ...(!state.columnSelect ? [] : [
          { label: _texts.selectColumn, separated: _hasSort || _canHide, run: () => this.selectColumn(colIndex) },
          { label: _texts.copyColumn, run: () => _copy(false) },
          { label: _texts.copyColumnWithTitle, run: () => _copy(true) },
        ]),
        ...(!_freezeHere ? [] : [
          { label: _texts.freezeToHere, checked: this.freezeWanted === colIndex + 1, multiple: true, separated: state.columnSelect, run: () => this.handlers.freezeChange(colIndex + 1) },
          ...(!this.freezeWanted ? [] : [{ label: _texts.freezeNone, run: () => this.handlers.freezeChange(0) }]),
        ]),
        ...(!state.freezeMenu || !_pinned ? [] : [
          { label: _pinned.includes(column.key) ? _texts.unpinRight : _texts.pinRight, separated: state.columnSelect && !_freezeHere, run: () => this.handlers.pinRight(column.key, !_pinned.includes(column.key)) },
          ...(_pinned.length < 2 ? [] : [{ label: _texts.unpinRightAll, run: () => this.handlers.pinRight(null, false) }]),
        ]),
        ...(!state.canGroup || !column.groupable ? [] : [
          { label: _texts.groupThis, checked: _isGrouped, multiple: true, separated: state.columnSelect || state.freezeMenu, run: () => this.handlers.groupColumn(column.key, !_isGrouped) },
          ...(!state.groupBy.length ? [] : [
            { label: _texts.groupExpandAll, run: () => this.handlers.groupAll(true) },
            { label: _texts.groupCollapseAll, run: () => this.handlers.groupAll(false) },
          ]),
        ]),
        ...(!state.columnSelect || !this.hasLines(column) ? [] : [{
          label: `${_texts.menuLines}: ${_linesName(_own)}`, separated: true, run: () => {},
          items: [undefined, 1, 2, 3, 0].map((lines) => ({ label: _linesName(lines), checked: _own === lines, run: () => this.handlers.columnLines(column.key, lines) })),
        }]),
        ...(!state.headMenu ? [] : this.handlers.headItems(column).map((item, i) => ({ ...item, multiple: true, separated: i === 0 }))),
        ...(!this.hasMenuSettings(state) || !this.isToolbarHidden() ? [] : [{ label: _texts.toolbarSettings, separated: true, run: () => this.handlers.toolbarPress('settings') }]),
      ], `${column.title} ${_texts.headMenu}`)
    })
    return _button
  }

  /** 머리글 핀: 누르면 왼쪽부터 여기까지 고정. 고정한 끝 컬럼과 오른쪽 고정한 컬럼에는 채워진 핀이 늘 보인다 (pressPin이 푼다) */
  private buildPinButton(colIndex: number, column: CombGridColumn<R>): HTMLButtonElement {
    const _button = document.createElement('button')
    _button.type = 'button'
    _button.className = 'cg-pin'
    _button.dataset.key = column.key
    _button.appendChild(icon('pin'))
    for (const _type of ['pointerdown', 'mousedown', 'dblclick']) _button.addEventListener(_type, (event) => event.stopPropagation()) // 머리글 끌기·정렬이 시작되지 않게
    _button.addEventListener('click', (event) => {
      event.stopPropagation()
      this.pressPin(_button, colIndex, column)
    })
    return _button
  }

  private pressPin(button: HTMLButtonElement, colIndex: number, column: CombGridColumn<R>): void {
    const _state = this.lastRender!.state
    if (!this.isPinnedRight(colIndex, column.key)) {
      const _isLast = this.freezeWanted === colIndex + 1
      if (_isLast) this.unpinnedAt = performance.now()
      this.handlers.freezeChange(_isLast ? 0 : colIndex + 1)
      return
    }
    // 오른쪽 고정은 한 번 누르면 메뉴, 이어서 한 번 더 누르면 바로 푼다
    const _release = (key: string | null) => {
      this.unpinnedAt = performance.now()
      this.handlers.pinRight(key, false)
    }
    const _isTwice = this.pinPress.key === column.key && performance.now() - this.pinPress.at < PIN_PAUSE
    this.pinPress = _isTwice ? { key: '', at: -Infinity } : { key: column.key, at: performance.now() }
    this.headMenu?.close()
    if (_isTwice) {
      _release(column.key)
      return
    }
    this.headMenu = openHeaderMenu(button, [
      { label: _state.texts.unpinRight, run: () => _release(column.key) },
      ...(_state.pinRight!.length < 2 ? [] : [{ label: _state.texts.unpinRightAll, run: () => _release(null) }]),
    ], `${column.title} ${_state.texts.pinRight}`)
  }

  /** 오른쪽 고정이 걸린 컬럼인지. 왼쪽 고정 안에 든 컬럼은 왼쪽이 이긴다 */
  private isPinnedRight(index: number, key: string): boolean {
    return this.pins.isOn && index >= this.freezeShown && !!this.lastRender?.state.pinRight?.includes(key)
  }

  /** 핀의 모양을 지금 고정에 맞춘다 */
  private syncPinButtons(): void {
    const _state = this.lastRender?.state
    if (!_state) return
    this.getHeadCells().forEach((th, index) => {
      const _button = th.querySelector<HTMLButtonElement>(':scope > .cg-pin')
      if (!_button) return
      const _isRight = this.isPinnedRight(index, _button.dataset.key!)
      const _isOn = _isRight || (_state.headPin && this.freezeWanted === index + 1)
      _button.hidden = !_isRight && !_state.headPin
      _button.title = _isRight ? _state.texts.pinnedRight : _isOn ? _state.texts.freezeNone : _state.texts.pinHere
      _button.setAttribute('aria-label', `${this.lastRender!.visible[index]?.title ?? ''} ${_button.title}`)
      _button.setAttribute('aria-pressed', String(_isOn))
    })
  }

  /** 글자를 자르는 컬럼의 머리글 단추: 누를 때마다 1 → 2 → 3 → 1줄 */
  private buildLinesButton(column: CombGridColumn<R>, lines: number, state: ViewState<R>): HTMLButtonElement {
    const _next = (lines % 3) + 1
    const _button = document.createElement('button')
    _button.type = 'button'
    _button.className = 'cg-head-lines'
    _button.textContent = state.texts.linesCount.replace('{n}', String(lines))
    _button.title = state.texts.linesNext.replace('{n}', String(_next))
    _button.setAttribute('aria-label', `${column.title} ${_button.textContent}: ${_button.title}`)
    _button.addEventListener('pointerdown', (event) => event.stopPropagation())
    _button.addEventListener('click', (event) => {
      event.stopPropagation()
      this.handlers.columnLines(column.key, _next)
    })
    return _button
  }

  /**
   * Ctrl+방향키 점프 (엑셀과 같음): 지금 칸과 다음 칸이 둘 다 차 있으면 이어진 값의 끝까지,
   * 아니면(지금 칸이나 다음 칸이 비었으면) 다음으로 차 있는 칸까지, 없으면 표 끝. 빈 칸 = 화면 글자가 빈 칸
   */
  private jumpTarget(rowIndex: number, colIndex: number, rowStep: number, colStep: number): [number, number] {
    const _state = this.lastRender!.state
    const _visible = this.lastRender!.visible
    const _lastRow = _state.rows.length - 1
    const _lastCol = _visible.length - 1
    const _inside = (r: number, c: number) => r >= 0 && r <= _lastRow && c >= 0 && c <= _lastCol
    const _filled = (r: number, c: number) => {
      const _column = _visible[c]
      if (!_column || _column.type === 'check' || _column.type === 'radio' || _column.type === 'button') return false
      return this.handlers.cellCopyText(_state.rows[r], _column).trim() !== ''
    }
    let [_r, _c] = [rowIndex, colIndex]
    const [_nextR, _nextC] = [_r + rowStep, _c + colStep]
    if (!_inside(_nextR, _nextC)) return [_r, _c]
    if (_filled(_r, _c) && _filled(_nextR, _nextC)) {
      // 이어진 값의 끝
      while (_inside(_r + rowStep, _c + colStep) && _filled(_r + rowStep, _c + colStep)) { _r += rowStep; _c += colStep }
      return [_r, _c]
    }
    // 다음으로 차 있는 칸, 없으면 끝
    _r = _nextR; _c = _nextC
    while (!_filled(_r, _c) && _inside(_r + rowStep, _c + colStep)) { _r += rowStep; _c += colStep }
    return [_r, _c]
  }

  /** Ctrl+A: 표 전체를 범위로 */
  private selectAllCells(): void {
    if (!this.lastRender?.state.rows.length) return
    const _first = this.tdAt(0, 0)
    if (!_first || !_first.classList.contains('cg-td')) return
    this.setActive(_first, false)
    const _lastCell = this.tdAt(this.lastRender.state.rows.length - 1, this.lastRender.visible.length - 1)
    if (!_lastCell || !_lastCell.classList.contains('cg-td')) return
    this.setActive(_lastCell, true, true)
  }

  // ------------------------------------------------------------------ 편집 (데이터그리드, 모드 없음)

  private rowColOf(td: HTMLElement): { row: R; col: CombGridColumn<R> } | null {
    if (!this.lastRender) return null
    const _tr = td.parentElement as HTMLElement
    const _row = this.lastRender.state.rows[Number(_tr.dataset.row)]
    const _column = this.lastRender.visible[Number(td.dataset.col)]
    return _row === undefined || !_column ? null : { row: _row, col: _column }
  }

  /** 편집창으로 고칠 수 있는 칸인지 (이미지는 편집창 없이 누름·끌어다 놓기로 고친다) */
  private canEditTd(td: HTMLElement): boolean {
    const _rowCol = this.rowColOf(td)
    return !!_rowCol && !isImageColumn(_rowCol.col) && !!this.lastRender?.state.edit && td.classList.contains('cg-editable')
  }

  /** 파일이 놓일 이미지 칸 (표의 칸이나 카드의 그림 자리, 지금 고칠 수 있는 것만) */
  private imageTargetOf(target: Element | null): { node: HTMLElement; row: R; rowKey: string; column: CombGridColumn<R> } | null {
    const _state = this.lastRender?.state
    const _node = target?.closest<HTMLElement>('td.cg-image-cell, .cg-card-part')
    const _owner = _node?.closest<HTMLElement>('tr[data-key], .cg-card')
    if (!_state?.edit || !_node || !_owner || !this.scroll.contains(_node)) return null
    const _row = _state.rows[Number(_owner.dataset.row)]
    const _column = _node.tagName === 'TD' ? this.lastRender!.visible[Number(_node.dataset.col)] : _state.cardColumns.find((c) => c.key === _node.dataset.colKey)
    if (_row === undefined || !_column || !isImageColumn(_column) || !_column.image?.upload || !_state.edit.canEdit(_row, _column)) return null
    return { node: _node, row: _row, rowKey: _owner.dataset.key!, column: _column }
  }

  /** 끌어온 파일을 이미지 칸에 놓기. 칸을 벗어난 곳에 놓아도 브라우저가 그 파일을 열어 화면을 떠나지 않게 한다 */
  private bindFileDrop(): void {
    let _over: HTMLElement | null = null
    const _mark = (node: HTMLElement | null) => {
      if (_over === node) return
      _over?.classList.remove('cg-image-drop')
      node?.classList.add('cg-image-drop')
      _over = node
    }
    const _accepts = (event: DragEvent) => !!event.dataTransfer?.types.includes('Files') && !!this.lastRender?.state.edit && this.lastRender.state.cardColumns.some((c) => isImageColumn(c) && !!c.editable)
    this.scroll.addEventListener('dragover', (event) => {
      if (!_accepts(event)) return
      event.preventDefault()
      const _hit = this.imageTargetOf(event.target as Element)
      event.dataTransfer!.dropEffect = _hit ? 'copy' : 'none'
      _mark(_hit?.node ?? null)
    })
    this.scroll.addEventListener('dragleave', (event) => { if (!this.scroll.contains(event.relatedTarget as Node | null)) _mark(null) })
    this.scroll.addEventListener('drop', (event) => {
      if (!_accepts(event)) return
      event.preventDefault()
      _mark(null)
      const _hit = this.imageTargetOf(event.target as Element)
      const _files = [...event.dataTransfer!.files]
      if (_hit && _files.length) this.handlers.imageFiles(_hit.rowKey, _hit.column, _files)
    })
  }

  private isBoolTd(td: HTMLElement): boolean {
    return this.rowColOf(td)?.col.editor === 'checkbox'
  }

  private toggleBool(td: HTMLTableCellElement): void {
    const _rowCol = this.rowColOf(td)
    const _cell = this.addressOf(td)
    if (!_rowCol || !_cell) return
    this.handlers.edit(_cell, boolOf(_rowCol.col as CombGridColumn<AnyRow>, cellValue(_rowCol.col, _rowCol.row)) ? 'false' : 'true')
  }

  /**
   * 편집창 열기. initial을 주면(타자로 시작) 그 글자로 바꿔 쓰고, 방향키가 확정+이동이 된다(엑셀과 같게).
   * 없으면(두 번 누름·Enter·F2) 지금 값을 고치고, 방향키는 글자 안 커서 이동.
   */
  private startEdit(td: HTMLTableCellElement, initial?: string, isClick = false): void {
    // 다른 칸을 고치던 중이면 먼저 확정한다. 확정하면 표를 다시 그리므로 같은 자리의 새 td를 다시 찾는다
    if (this.editing && this.editing.td !== td) {
      const _nextCell = this.addressOf(td)
      this.finishEdit(true, null, false)
      const _nextTd = _nextCell ? this.tdOf(_nextCell) : null
      if (!_nextTd) return
      td = _nextTd
    }
    const _edit = this.lastRender?.state.edit
    const _rowCol = this.rowColOf(td)
    const _cell = this.addressOf(td)
    if (!_edit || !_rowCol || !_cell || isImageColumn(_rowCol.col) || !_edit.canEdit(_rowCol.row, _rowCol.col) || this.editing?.td === td) return
    if (_rowCol.col.editor === 'checkbox') { this.toggleBool(td); return }
    if (this.getActiveTd() !== td) this.setActive(td, false)
    let _start = _edit.text(_rowCol.row, _rowCol.col)
    let _node: EditSession['el']
    let _box: HTMLElement | null = null
    const _isText = (_rowCol.col.editor ?? 'text') === 'text'
    const _options = _rowCol.col.options ?? []
    if (_rowCol.col.editor === 'select' && _options.length > SELECT_SEARCH_FROM) {
      // 목록이 길면 글자로 찾기: 입력칸 + 자동 완성 목록 (이름으로 고르면 그리드가 값으로 바꾼다)
      const _input = document.createElement('input')
      _input.type = 'text'
      _input.autocomplete = 'off'
      const _list = document.createElement('datalist')
      _list.id = `cg-list-${++listSeq}`
      for (const _option of _options) _list.appendChild(new Option(typeof _option === 'object' ? _option.label : String(_option)))
      _input.setAttribute('list', _list.id)
      _start = optionLabel(_rowCol.col as CombGridColumn<AnyRow>, cellValue(_rowCol.col, _rowCol.row))
      _input.value = initial ?? _start
      _node = _input
      _box = document.createElement('span')
      _box.className = 'cg-editor-box'
      _box.append(_input, _list)
    } else if (_rowCol.col.editor === 'select') {
      const _select = document.createElement('select')
      _select.add(new Option('', ''))
      for (const _option of _rowCol.col.options ?? []) {
        const { value: _value, label: _label } = typeof _option === 'object' ? _option : { value: _option, label: _option }
        _select.add(new Option(String(_label), String(_value)))
      }
      // 목록에 없는 값(옛 코드 등)도 하나 넣어 둔다: 안 넣으면 select가 ''이 되어 그냥 나가도 값이 지워진다
      if (_start !== '' && ![..._select.options].some((o) => o.value === _start)) _select.add(new Option(_start, _start), 1)
      _select.value = _start
      _node = _select
    } else if (_isText && (initial ?? _start).includes('\n')) {
      // 줄바꿈이 든 값은 여러 줄 입력칸으로 (한 줄 입력칸은 줄바꿈을 지운다)
      _node = this.buildTextArea(initial ?? _start, _rowCol.col)
    } else {
      const _input = document.createElement('input')
      _input.type = 'text'
      setupInput(_input, _rowCol.col)
      _input.value = initial ?? _start
      _input.spellcheck = false
      _input.autocomplete = 'off'
      _node = _input
      if (_rowCol.col.editor === 'date' || _rowCol.col.editor === 'datetime') _box = this.buildDatePicker(_input, _rowCol.col.editor, () => _editSession)
    }
    _node.className = 'cg-editor'
    _node.setAttribute('aria-label', _rowCol.col.title)
    const _saved = coverCell(td, _box ?? _node)
    const _editSession: EditSession = {
      td, el: _node, box: _box ?? _node, cell: _cell, typed: initial !== undefined, clicked: isClick, isText: _isText, done: false, saved: _saved,
      // 입력칸이 값을 다듬으면(줄바꿈을 지움) 다듬은 것이 처음 값이다: 열었다 닫기만 해도 값이 바뀌지 않게
      start: initial === undefined ? _node.value : _start,
    }
    this.editing = _editSession
    this.handlers.editStart(_cell)
    _node.focus()
    if (!(_node instanceof HTMLSelectElement)) {
      if (isClick) _node.select()
      else _node.setSelectionRange(_node.value.length, _node.value.length)
    }
    this.bindEditor(_node, _editSession)
    // 한 번 눌러 연 목록은 바로 펼친다
    if (isClick && _node instanceof HTMLSelectElement) {
      try { _node.showPicker() } catch { /* 펼치지 못하는 브라우저: 한 번 더 누르면 펼쳐진다 */ }
    }
  }

  /** 여러 줄 편집창. 줄 수에 맞춰 커진다 */
  private buildTextArea(value: string, column: CombGridColumn<R>): HTMLTextAreaElement {
    const _area = document.createElement('textarea')
    const _fit = () => { _area.rows = Math.min(EDITOR_LINES, Math.max(2, _area.value.split('\n').length)) }
    if (column.maxLength !== undefined && !column.setValue) _area.maxLength = column.maxLength
    _area.value = value
    _area.spellcheck = false
    _fit()
    _area.addEventListener('input', _fit)
    return _area
  }

  /** 편집창 커서 자리에 줄바꿈을 넣는다. 한 줄 입력칸이면 여러 줄 입력칸으로 바꾼다 */
  private breakLine(session: EditSession): void {
    if (session.el instanceof HTMLSelectElement) return
    const _old = session.el
    const [_from, _to] = [_old.selectionStart ?? _old.value.length, _old.selectionEnd ?? _old.value.length]
    if (_old instanceof HTMLInputElement) {
      const _column = this.rowColOf(session.td)?.col
      if (!_column) return
      const _area = this.buildTextArea(_old.value, _column)
      _area.className = _old.className
      _area.style.minHeight = _old.style.minHeight
      _area.setAttribute('aria-label', _old.getAttribute('aria-label') ?? '')
      // 바꿔 끼우며 나는 blur로 편집이 끝나지 않게
      this.isRelocating = true
      _old.replaceWith(_area)
      session.el = _area
      if (session.box === _old) session.box = _area
      _area.focus()
      this.isRelocating = false
      this.bindEditor(_area, session)
    }
    session.typed = false
    ;(session.el as HTMLTextAreaElement).setRangeText('\n', _from, _to, 'end')
    session.el.dispatchEvent(new Event('input', { bubbles: true }))
  }

  /** 편집창의 키와 나갈 때 */
  private bindEditor(_node: EditSession['el'], _editSession: EditSession): void {
    const _breaker = new LineBreaker(_node, (run) => {
      this.isRelocating = true
      run()
      this.isRelocating = false
    }, () => { if (this.editing === _editSession && _editSession.el === _node) this.breakLine(_editSession) })
    _node.addEventListener('keydown', (e) => this.handleEditorKey(e as KeyboardEvent, _breaker))
    // 다른 칸을 눌러 나가면 그 칸에 포커스를 둔다 (다시 그린 뒤 키보드가 계속 표로)
    _node.addEventListener('blur', (event) => {
      if (this.editing !== _editSession || _editSession.el !== _node || this.isRelocating) return
      const _relatedTarget = (event as FocusEvent).relatedTarget as Node | null
      if (this.calendar?.contains(_relatedTarget)) return // 달력의 시각 칸
      // 창 밖(휴대폰의 달력·다른 프로그램)으로 포커스가 나간 것은 편집을 끝내지 않는다
      if (!_relatedTarget && !document.hasFocus()) return
      this.finishEdit(true, null, !!_relatedTarget && this.table.contains(_relatedTarget))
    })
    if (_node instanceof HTMLSelectElement) _node.addEventListener('change', () => { if (this.editing === _editSession) this.finishEdit(true, null) })
  }

  /**
   * 날짜 칸: 글자 입력(2026.12.17·20261217도 받음) 옆에 달력 단추. Alt+↓도 달력.
   * 달력에서 고르면 그 날짜로 확정한다. 손가락으로 쓰는 화면에서는 그 기기의 달력을 연다.
   */
  private buildDatePicker(input: HTMLInputElement, kind: 'date' | 'datetime', current: () => { done: boolean } | null): HTMLElement {
    const _box = document.createElement('span')
    _box.className = 'cg-editor-box cg-date-box'
    const _pick = document.createElement('input')
    _pick.type = kind === 'date' ? 'date' : 'datetime-local'
    _pick.className = 'cg-date-pick'
    _pick.tabIndex = -1
    _pick.setAttribute('aria-hidden', 'true')
    const _button = document.createElement('button')
    _button.type = 'button'
    _button.className = 'cg-date-btn'
    _button.tabIndex = -1
    _button.setAttribute('aria-label', this.lastRender?.state.texts.datePick ?? 'Calendar')
    _button.title = _button.getAttribute('aria-label')!
    _button.appendChild(icon('calendar'))
    const _openOwn = () => {
      if (this.calendar) { this.calendar.close(); return }
      const _texts = this.lastRender?.state.texts
      const _isMine = () => !!this.editing && this.editing === current()
      if (!_texts || !_isMine()) return
      const _calendar = openCalendar({
        input, anchor: _box, mode: kind, texts: _texts,
        done: () => { if (_isMine()) this.finishEdit(true, null) },
        left: (to) => { if (_isMine()) this.finishEdit(true, null, !!to && this.table.contains(to)) },
        closed: () => { if (this.calendar === _calendar) this.calendar = null },
      })
      this.calendar = _calendar
    }
    const _open = () => {
      if (!window.matchMedia?.('(pointer: coarse)').matches) return _openOwn()
      if (kind === 'datetime') {
        const _found = parseDay(input.value)
        _pick.value = _found?.time ? `${normalizeDateText(input.value).slice(0, 10)}T${_found.time}` : ''
        try { _pick.showPicker() } catch { _pick.focus() }
        return
      }
      const _match = input.value.trim().match(/^(\d{4})[-./]?\s*(\d{1,2})[-./]?\s*(\d{1,2})$/)
      _pick.value = _match ? `${_match[1]}-${_match[2].padStart(2, '0')}-${_match[3].padStart(2, '0')}` : ''
      try { _pick.showPicker() } catch { _pick.focus() }
    }
    _button.addEventListener('pointerdown', (e) => e.preventDefault()) // 입력칸 포커스 유지
    _button.addEventListener('click', _open)
    input.addEventListener('keydown', (event) => { if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); _open() } })
    _pick.addEventListener('change', () => {
      const _editSession = this.editing
      if (!_pick.value || !_editSession || _editSession !== current()) return
      input.value = _pick.value.replace('T', ' ')
      this.finishEdit(true, null)
    })
    _box.append(input, _button, _pick)
    return _box
  }

  private handleEditorKey(event: KeyboardEvent, breaker: LineBreaker): void {
    const _editSession = this.editing
    if (!_editSession) return
    // Alt+Enter = 줄바꿈 (엑셀과 같음). 한 줄 입력칸은 편집 모드에서만 여러 줄로 바꾼다
    if (isAltEnter(event) && _editSession.isText && (_editSession.el instanceof HTMLTextAreaElement || this.lastRender?.state.editMode?.oneClick)) {
      event.preventDefault()
      breaker.press()
      return
    }
    if (event.isComposing) return
    const _move = (rowStep: number, colStep: number) => { event.preventDefault(); this.finishEdit(true, [rowStep, colStep]) }
    // Ctrl+Enter = 이 값을 고른 범위 모든 칸에 (엑셀과 같음). Ctrl+; = 커서 자리에 오늘 날짜
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      if (event.key === 'Enter') {
        event.preventDefault()
        const _value = _editSession.el.value
        this.finishEdit(false, null)
        this.handlers.fillText(_value)
        return
      }
      if (event.key === ';' && (_editSession.el instanceof HTMLInputElement || _editSession.el instanceof HTMLTextAreaElement)) {
        event.preventDefault()
        const _el = _editSession.el
        _el.setRangeText(todayText(), _el.selectionStart ?? _el.value.length, _el.selectionEnd ?? _el.value.length, 'end')
        _editSession.typed = true
        return
      }
    }
    switch (event.key) {
      case 'Enter': {
        // 고친 뒤 Enter로 갈 곳 (보기 설정, 엑셀 옵션과 같음): 아래(기본) · 오른쪽 · 그대로. Shift는 반대로
        const _way = this.lastRender?.state.display.enterMove ?? 'down'
        const _step = event.shiftKey ? -1 : 1
        return _way === 'right' ? _move(0, _step) : _way === 'stay' ? _move(0, 0) : _move(_step, 0)
      }
      case 'Tab': return _move(0, event.shiftKey ? -1 : 1)
      case 'Escape': event.preventDefault(); this.finishEdit(false, null); return
      case 'ArrowUp':
      case 'ArrowDown': {
        // 한 번 눌러 연 글자 칸도 옆 행으로. 목록은 고르기, 여러 줄은 글자를 모두 고른 채일 때만 (아니면 커서를 옮긴다)
        const _el = _editSession.el
        const _isStep = _editSession.clicked && (_el instanceof HTMLInputElement
          ? !_el.hasAttribute('list') && !event.altKey
          : _el instanceof HTMLTextAreaElement && _el.selectionStart === 0 && _el.selectionEnd === _el.value.length)
        if (_editSession.typed || _isStep) _move(event.key === 'ArrowUp' ? -1 : 1, 0)
        return
      }
      case 'ArrowLeft': if (_editSession.typed) _move(0, -1); return
      case 'ArrowRight': if (_editSession.typed) _move(0, 1); return
    }
  }

  /** 그리는 중에 편집창이 없어짐: 그리기가 끝난 뒤 닫힘을 알린다 (호스트가 그 안에서 다시 그려도 되게) */
  private queueEditEnd(cell: CellAddress): void {
    queueMicrotask(() => this.handlers.editEnd(cell, true))
  }

  /** 편집 끝: commit이면 바뀐 글자를 알리고(그리드가 다시 그림), move면 옆 칸으로. focus=false면 포커스는 건드리지 않음(바깥을 누른 경우) */
  private finishEdit(commit: boolean, move: [number, number] | null, focus = true): void {
    const _editSession = this.editing
    if (!_editSession || _editSession.done) return
    _editSession.done = true
    this.editing = null
    this.calendar?.close()
    const _value = _editSession.el.value
    // 옮길 칸을 먼저 정해 둔다 (다시 그린 뒤에도 같은 자리)
    if (move) this.stepFrom(_editSession.td, move)
    if (commit && _value !== _editSession.start) {
      this.handlers.edit(_editSession.cell, _value)
    } else if (_editSession.td.isConnected) {
      uncoverCell(_editSession.td, _editSession.box, _editSession.saved)
    }
    this.handlers.editEnd(_editSession.cell, !commit)
    const _next = focus ? this.getActiveTd() : null
    _next?.focus()
    if (_next) this.uncover(_next)
  }

  /** 이 칸에서 [행, 컬럼]만큼 옆 칸을 활성 칸으로 */
  private stepFrom(td: HTMLTableCellElement, [rowStep, colStep]: [number, number]): void {
    const _tr = td.parentElement as HTMLTableRowElement
    const _rowIndex = Math.max(0, Math.min((this.lastRender?.state.rows.length ?? 1) - 1, Number(_tr.dataset.row) + rowStep))
    const _colIndex = Math.max(0, Math.min((this.lastRender?.visible.length ?? 1) - 1, Number(td.dataset.col) + colStep))
    const _next = this.tdAt(_rowIndex, _colIndex)
    if (_next?.classList.contains('cg-td')) this.setActive(_next, false)
  }

  moveActive(rowStep: number, colStep: number): void {
    const _td = this.getActiveTd()
    if (_td) this.stepFrom(_td as HTMLTableCellElement, [rowStep, colStep])
  }

  closeEditor(commit: boolean): void {
    this.finishEdit(commit, null, false)
  }

  openEditor(): { cell: CellAddress; el: EditSession['el'] } | null {
    return this.editing && !this.editing.done ? { cell: this.editing.cell, el: this.editing.el } : null
  }

  cellElement(cell: CellAddress): HTMLTableCellElement | null {
    return this.isCardMode ? null : this.tdOf(cell)
  }

  /** 칸 안 누를 수 있는 단추 (button 컬럼) */
  private buttonsIn(td: Element): HTMLButtonElement[] {
    return [...td.querySelectorAll<HTMLButtonElement>('button[data-cg-button]:not(:disabled)')]
  }

  /** 단추 칸에서 고른 단추 표시 (키보드 Enter가 누를 단추). announce면 화면 읽기에 단추 이름을 알린다 */
  private markButton(td: HTMLTableCellElement, index: number, announce = false): void {
    const _buttons = this.buttonsIn(td)
    this.buttonIndex = Math.max(0, index)
    for (const _old of td.querySelectorAll('.cg-btn-current')) _old.classList.remove('cg-btn-current')
    const _current = _buttons[this.buttonIndex]
    if (!_current) return
    if (_buttons.length > 1) _current.classList.add('cg-btn-current')
    if (announce) this.live.textContent = _current.getAttribute('aria-label') ?? _current.textContent ?? ''
  }

  private handleDblClick(event: MouseEvent): void {
    const _td = (event.target as Element | null)?.closest('td.cg-td') as HTMLTableCellElement | null
    if (!_td || !this.table.contains(_td) || this.editing?.td === _td) return
    if ((event.target as Element).closest(HOST_CONTROLS)) return // 칸 안 링크·버튼(호스트 JSX): 그 동작만
    if (this.canEditTd(_td)) {
      if (!this.isBoolTd(_td)) {
        event.preventDefault()
        this.startEdit(_td)
      }
      return
    }
    const _rowCol = this.rowColOf(_td)
    const _key = (_td.parentElement as HTMLElement).dataset.key
    if (_rowCol && _key !== undefined) this.handlers.dblClick(_rowCol.row, _key, _rowCol.col, event)
  }

  /**
   * 마우스 누름 횟수가 필요한 동작 (pointerdown의 detail은 늘 0이라 여기서):
   * Alt+누름 = 칸 값 바로 복사, Alt+Shift+누름 = 행 복사, Alt+두 번 누름 = 칸 글자 전체 선택 (Ctrl·Shift 동작과 안 겹침).
   * 두 번 누르고 길게 = 0.7초 칸 글자 전체 선택 → 1.3초 복사 (그냥 두 번 누름은 브라우저 단어 선택 그대로). 마우스만.
   */
  private handleMouseDown(event: MouseEvent): void {
    if (event.button !== 0) return
    const _target = event.target as Element
    const _td = _target.closest('td.cg-td') as HTMLTableCellElement | null
    if (!_td || !this.table.contains(_td) || this.editing?.td === _td) return
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault() // 브라우저 글자 선택·링크 끌기 대신 우리 동작
      if (event.detail >= 2) this.selectCellText(_td)
      else if (event.shiftKey) this.copyRowOf(_td)
      else this.copyCellOf(_td)
      return
    }
    // 마우스에서만 (손가락은 두 번 누름이 확대·글자 선택과 겹치고 기기마다 달라 하지 않는다: 휴대폰은 기본 길게 눌러 복사)
    if (this.lastPointer === 'mouse' && event.detail === 2 && !event.shiftKey && !event.ctrlKey && !event.metaKey && !this.canEditTd(_td) && !_target.closest('input,select,button,textarea')) this.startHold(_td, event)
  }

  /** 마우스 누름: 활성 셀·범위 시작. 끌면 범위, Shift+누름은 범위 넓히기. 손가락은 스크롤이라 끌기 없음 */
  private handlePointerDown(event: PointerEvent): void {
    this.lastPointer = event.pointerType
    this.hideTip()
    const _target = event.target as Element
    const _td = _target.closest('td.cg-td') as HTMLTableCellElement | null
    if (!_td || !this.table.contains(_td) || event.button !== 0) return
    if (event.pointerType === 'mouse' && this.editing?.td !== _td) this.keepClick(_td, event)
    if (this.editing?.td === _td || _target.closest('input,select,button,a:not(.cg-link),textarea')) return
    this.isRangeDragged = false
    if (event.pointerType !== 'mouse') {
      // 손가락: 편집 중에 다른 칸을 탭하면 저장하며 표를 다시 그려 탭한 칸이 사라진다 → 손을 뗄 때 같은 자리 칸을 찾아 편집을 연다
      const _cell = this.addressOf(_td)
      if (!_cell || !this.editing) return
      const [_startX, _startY] = [event.clientX, event.clientY]
      const _onPointerUp = (upEvent: PointerEvent) => {
        document.removeEventListener('pointerup', _onPointerUp)
        document.removeEventListener('pointercancel', _onPointerUp)
        if (upEvent.type !== 'pointerup' || Math.hypot(upEvent.clientX - _startX, upEvent.clientY - _startY) > 10) return // 스크롤
        setTimeout(() => {
          const _targetTd = this.tdOf(_cell)
          if (!_targetTd || this.editing?.td === _targetTd) return
          this.setActive(_targetTd, false)
          if (this.canEditTd(_targetTd) && !this.isBoolTd(_targetTd)) this.startEdit(_targetTd)
        }, 0)
      }
      document.addEventListener('pointerup', _onPointerUp)
      document.addEventListener('pointercancel', _onPointerUp)
      return
    }
    // Alt+누름(빠른 복사)은 mousedown에서: 활성 칸만 옮기고 범위 끌기는 시작하지 않는다
    if (event.altKey && !event.ctrlKey && !event.metaKey) {
      this.setActive(_td, false)
      return
    }
    if (!this.lastRender?.state.rangeSelect) {
      // select: 'cell' — 누른 칸만 (범위 없음)
      this.setActive(_td, false)
      return
    }
    if (event.shiftKey) {
      event.preventDefault() // 글자 선택 막기
      this.setActive(_td, true, true)
      return
    }
    this.setActive(_td, false)
    const _move = (moveEvent: PointerEvent) => {
      const _over = (document.elementFromPoint(moveEvent.clientX, moveEvent.clientY) as Element | null)?.closest('td.cg-td') as HTMLTableCellElement | null
      if (_over && this.table.contains(_over) && _over !== this.getActiveTd()) {
        this.table.classList.add('cg-range-drag')
        this.isRangeDragged = true
        this.setActive(_over, false, true)
      }
    }
    const _onPointerUp = () => {
      document.removeEventListener('pointermove', _move)
      document.removeEventListener('pointerup', _onPointerUp)
      this.table.classList.remove('cg-range-drag')
    }
    document.addEventListener('pointermove', _move)
    document.addEventListener('pointerup', _onPointerUp)
  }

  /**
   * 고치던 칸에서 같은 행의 다른 칸을 누르면, 누르는 사이 고친 값이 들어가며 행을 새로 그려 브라우저가 click을 주지 않는다.
   * 그때는 새로 그린 같은 자리에 click을 대신 낸다 (한 번 눌러 편집, 체크박스, 버튼, 링크).
   * 다시 정렬되어 누른 행이 다른 자리로 갔으면 그 칸에 낸다. 버튼·체크박스·링크를 눌렀을 때는 내지 않는다
   */
  private keepClick(td: HTMLTableCellElement, down: PointerEvent): void {
    const _cell = this.addressOf(td)
    const _isPlain = !(down.target as Element).closest('button, a, input, select, textarea, label')
    const _onEnd = (event: PointerEvent) => {
      document.removeEventListener('pointerup', _onEnd, true)
      document.removeEventListener('pointercancel', _onEnd, true)
      if (event.type !== 'pointerup' || td.isConnected || !_cell) return
      setTimeout(() => {
        const _now = this.tdOf(_cell)
        const _at = document.elementFromPoint(event.clientX, event.clientY)
        const _isStill = Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < 4
        const _target = _at && _now?.contains(_at) ? _at : _isPlain && _isStill ? _now : null
        if (!_target) return
        const { clientX, clientY, ctrlKey, shiftKey, altKey, metaKey } = event
        _target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX, clientY, ctrlKey, shiftKey, altKey, metaKey }))
      }, 0)
    }
    document.addEventListener('pointerup', _onEnd, true)
    document.addEventListener('pointercancel', _onEnd, true)
  }

  /** 누른 뒤 다른 칸까지 끌었는지 (링크에서 끌기 시작했다가 돌아와 놓아도 열리지 않게) */
  private isRangeDragged = false

  /** 지금 칸 하나 안에서 드래그해 고른 글자. 여러 칸을 골랐거나 고른 글자가 없으면 빈 글자 */
  private pickedText(): string {
    const _selection = document.getSelection()
    if (!_selection || _selection.isCollapsed || this.rangeTds.length > 1) return ''
    const _tdOf = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)?.closest('td.cg-td') ?? null
    const _td = _tdOf(_selection.anchorNode)
    return _td && _td === this.getActiveTd() && _tdOf(_selection.focusNode) === _td ? _selection.toString() : ''
  }

  private handleCopy(event: ClipboardEvent, cut: boolean): void {
    const _target = event.target as Element
    if (_target.classList?.contains('cg-editor') || !this.lastRender || !event.clipboardData) return
    if (!_target.closest?.('td.cg-td')) return
    event.preventDefault()
    const _text = this.handlers.copyFilter((cut ? '' : this.pickedText()) || this.handlers.copy(), cut)
    if (_text === null) return
    event.clipboardData.setData('text/plain', _text)
    if (cut && this.lastRender.state.edit) this.handlers.clear()
  }

  /** 붙여넣기: 편집창 안에서 한 칸짜리 글이면 편집창이 받고, 여러 칸(탭·줄바꿈)이면 그리드가 받는다 */
  private handlePaste(event: ClipboardEvent): void {
    if (!this.lastRender?.state.edit || !event.clipboardData) return
    const _text = event.clipboardData.getData('text/plain')
    const _target = event.target as Element
    // 화면 캡처·복사한 그림: 글이 같이 오면(엑셀 칸 복사) 글을 붙인다
    const _files = [...(event.clipboardData.files ?? [])]
    const _image = _files.length && !_text ? this.imageTargetOf(_target) : null
    if (_image) {
      event.preventDefault()
      this.handlers.imageFiles(_image.rowKey, _image.column, _files)
      return
    }
    const _multi = /[\t\n]/.test(_text.replace(/\r?\n$/, ''))
    if (_target.classList?.contains('cg-editor')) {
      if (!_multi) return
      this.finishEdit(false, null)
    } else if (!_target.closest?.('td.cg-td')) {
      return
    }
    event.preventDefault()
    this.handlers.paste(_text)
    this.getActiveTd()?.focus({ preventScroll: true })
  }

  private getHeadCells(): HTMLTableCellElement[] {
    return this.table.tHead ? this.columnHeads : []
  }

  /** 묶음 머리글이 있으면 둘째 머리글 줄을 첫 줄 아래에 붙인다 (표 안 세로 스크롤의 머리글 고정) */
  private layoutHeadRows(): void {
    const _head = this.table.tHead
    if (!_head || _head.rows.length < 2) return
    const _sticky = this.scroll.classList.contains('cg-scroll-y')
    // 둘째 줄부터: 위 줄 높이 합만큼 내려 붙인다 (묶음 머리글 둘째 줄, 거르기 줄)
    let _sum = 0
    for (let i = 1; i < _head.rows.length; i++) {
      _sum += _head.rows[i - 1].getBoundingClientRect().height // 반올림한 높이를 쌓으면 줄 사이가 벌어지거나 겹친다
      for (const _th of _head.rows[i].cells) _th.style.top = _sticky ? `${_sum}px` : ''
    }
  }

  private queueLayout(): void {
    if (this.layoutFrame || this.isDragging) return
    this.layoutFrame = requestAnimationFrame(() => {
      this.layoutFrame = 0
      // 폭이 카드 기준을 넘나들면 표 ↔ 카드로 다시 그린다 (좁아도 표를 고른 사용자는 단추만 다시 보인다)
      const _cardWidth = this.lastRender?.state.cardView ?? 0
      if (_cardWidth > 0 && this.wrap.clientWidth > 0 && (this.wrap.clientWidth < _cardWidth) !== this.isNarrow) {
        this.handlers.refresh()
        return
      }
      this.syncTableHidden()
      if (this.lastRender) this.syncToolbarStyle(this.lastRender.state)
      if (this.lastRender?.state.height === 'fill') {
        const _height = this.fillHeight()
        if (this.scroll.style.height !== _height) this.scroll.style.height = _height
      }
      // 숨겨져 있어 못 잰 표가 보이게 되면 이때 폭을 맞춘다
      if (this.fitted.isPending) this.applyFit()
      this.layoutFreeze(true)
      this.layoutRowFreeze()
      this.layoutMerged()
      this.updateFloating()
      this.syncGroupNames()
      this.columnMap?.sync()
      if (!this.pagerBox.hidden) this.pagerBox.classList.toggle('cg-pager-compact', this.wrap.clientWidth > 0 && this.wrap.clientWidth < 560)
    })
  }

  // ------------------------------------------------------------------ 카드 보기 (휴대폰)

  private cardOf(event: Event): { card: HTMLElement; row: R; rowKey: string } | null {
    const _card = (event.target as Element | null)?.closest?.('.cg-card') as HTMLElement | null
    if (!_card || !this.lastRender || !this.cards.contains(_card)) return null
    const _row = this.lastRender.state.rows[Number(_card.dataset.row)]
    return _row === undefined ? null : { card: _card, row: _row, rowKey: _card.dataset.key! }
  }

  /** 카드 누름: 선택 칸 → 선택, 동작 칸 → 그 동작, 고칠 수 있는 행 → 편집 창, 그 밖 → 행 누름 */
  private handleCardClick(event: MouseEvent | KeyboardEvent): void {
    const _group = (event.target as Element).closest<HTMLElement>('.cg-card-group')
    if (_group) { this.toggleGroupOf(_group); return }
    const _hit = this.cardOf(event)
    if (!_hit || !this.lastRender) return
    const _state = this.lastRender.state
    const _target = event.target as Element
    if (_target.closest('.cg-tree-toggle')) {
      this.handlers.treeToggle(_hit.rowKey)
      return
    }
    if (_target.classList.contains('cg-card-check')) {
      if (!(_target as HTMLInputElement).disabled) this.handlers.select(_hit.row, _hit.rowKey, event)
      return
    }
    const _button = _target.closest('button[data-cg-button]') as HTMLButtonElement | null
    if (_button) {
      const _key = (_button.closest('.cg-card-part') as HTMLElement | null)?.dataset.colKey
      const _column = _key ? _state.cardColumns.find((c) => c.key === _key) : undefined
      if (_column && !_button.disabled) this.handlers.buttonPress(_hit.row, _hit.rowKey, _column, _button.dataset.cgButton!, event)
      return
    }
    const _partKey = (_target.closest('.cg-card-part') as HTMLElement | null)?.dataset.colKey
    const _part = _partKey ? _state.cardColumns.find((c) => c.key === _partKey) : undefined
    if (_part && _target.closest('button[data-cg-image]')) {
      this.handlers.imagePress(_hit.row, _hit.rowKey, _part, event)
      return
    }
    if (_target !== _hit.card && _target.closest('a,button,input,select,textarea,label')) return // 칸 안 링크·버튼(호스트 JSX)
    if (_part?.action) {
      this.handlers.cellClick(_hit.row, _hit.rowKey, _part, event)
      return
    }
    if (_state.edit && _state.cardColumns.some((c) => canEditText(_state.edit!, _hit.row, c))) {
      this.sheet = openRowSheet(_state, _hit.row, _hit.rowKey, (changes) => this.handlers.editRow(_hit.rowKey, changes))
      return
    }
    const _title = getCardLayout(_state).find((x) => x.place === 'title')?.column ?? _state.cardColumns[0]
    if (_title) this.handlers.cellClick(_hit.row, _hit.rowKey, _title, event)
    // 누를 곳이 없는 목록(글 화면이 없는 표): 모든 칸을 이름과 함께 보여 준다
    if (!_state.cardDetail) return
    // 넓은 화면 카드: 오른쪽 빠른 보기 패널 (같은 카드를 다시 누르면 닫힘). 좁으면 아래에서 올라오는 창
    if (this.wrap.classList.contains('cg-wide-cards')) {
      if (this.sideKey === _hit.rowKey) this.closeSide(false)
      else {
        this.sideKey = _hit.rowKey
        this.syncSide(_state, true)
        this.side.scrollTop = 0
      }
      return
    }
    this.sheet = openDetailSheet(_state, _hit.row, _hit.rowKey, Number(_hit.card.dataset.row))
  }

  /** 빠른 보기 패널을 지금 상태에 맞춤: 넓은 카드가 아니거나 행이 없어졌으면 닫고, 있으면 최신 값으로 다시 채움 */
  private syncSide(state: ViewState<R>, wide: boolean): void {
    const _index = wide && this.sideKey !== null ? state.rows.findIndex((r) => state.rowKeyOf(r) === this.sideKey) : -1
    if (_index < 0) {
      this.sideKey = null
      this.side.hidden = true
      this.side.replaceChildren()
      this.wrap.classList.remove('cg-side-open')
      return
    }
    const _row = state.rows[_index]
    const _detail = buildDetail(state, _row, this.sideKey!, _index)
    const _close = document.createElement('button')
    _close.type = 'button'
    _close.className = 'cg-side-close'
    _close.setAttribute('aria-label', state.texts.detailClose)
    _close.title = state.texts.detailClose
    _close.appendChild(icon('close'))
    const _head = document.createElement('div')
    _head.className = 'cg-side-head'
    _head.append(Object.assign(document.createElement('h2'), { className: 'cg-side-title', textContent: _detail.title }), _close)
    this.side.replaceChildren(_head, _detail.list)
    this.side.setAttribute('aria-label', `${state.texts.detailTitle}: ${_detail.title}`)
    this.side.hidden = false
    this.wrap.classList.add('cg-side-open')
    for (const _card of this.cards.querySelectorAll('.cg-card-open')) _card.classList.remove('cg-card-open')
    this.cards.querySelector(`.cg-card[data-key="${CSS.escape(this.sideKey!)}"]`)?.classList.add('cg-card-open')
  }

  /** 빠른 보기 닫기 (focusCard: 닫은 뒤 그 카드로 포커스 — 패널 안에서 닫았을 때) */
  private closeSide(focusCard: boolean): void {
    const _key = this.sideKey
    this.sideKey = null
    this.side.hidden = true
    this.side.replaceChildren()
    this.wrap.classList.remove('cg-side-open')
    for (const _card of this.cards.querySelectorAll('.cg-card-open')) _card.classList.remove('cg-card-open')
    if (focusCard && _key !== null) this.cards.querySelector<HTMLElement>(`.cg-card[data-key="${CSS.escape(_key)}"]`)?.focus({ preventScroll: true })
  }

  /** 카드 안에서 바로 고친 값 (체크는 누르면, 글자는 Enter·바깥 누름) */
  private handleCardInlineChange(event: Event): void {
    const _input = event.target as HTMLInputElement
    if (!_input.classList?.contains('cg-card-input')) return
    const _card = _input.closest('.cg-card') as HTMLElement | null
    const _colKey = _input.dataset.colKey
    if (!_card?.dataset.key || !_colKey) return
    const _text = _input.type === 'checkbox' ? String(_input.checked) : _input.value
    if (_input.type !== 'checkbox' && _text === _input.dataset.start) return
    this.handlers.edit({ rowKey: _card.dataset.key, colKey: _colKey }, _text)
  }

  /** 한 줄에 놓인 카드 수 (바둑판이 아니면 1) */
  private cardsPerRow(): number {
    const _style = getComputedStyle(this.cards)
    if (_style.display !== 'grid') return 1
    return Math.max(1, _style.gridTemplateColumns.split(' ').filter((track) => parseFloat(track) > 0).length)
  }

  /** 카드 키: 화살표 = 카드 옮기기, Enter = 누름, Space = 선택 */
  private handleCardKey(event: KeyboardEvent): void {
    const _input = event.target as HTMLInputElement
    if (_input.classList?.contains('cg-card-input') && _input.type === 'text') {
      if (event.key === 'Enter') { event.preventDefault(); _input.blur() }
      if (event.key === 'Escape') { event.preventDefault(); _input.value = _input.dataset.start ?? ''; _input.blur() }
      return
    }
    const _hit = this.cardOf(event)
    if (!_hit || event.target !== _hit.card) return
    const _cards = [...this.cards.querySelectorAll<HTMLElement>('.cg-card')]
    const _cardIndex = _cards.indexOf(_hit.card)
    const _moveTo = (index: number) => {
      const _next = _cards[Math.max(0, Math.min(_cards.length - 1, index))]
      if (!_next || _next === _hit.card) return
      _hit.card.tabIndex = -1
      _next.tabIndex = 0
      _next.focus()
    }
    // 바둑판이면 ↑↓은 줄, ←→는 옆 카드
    const _perRow = this.cardsPerRow()
    const _isLastLine = Math.floor(_cardIndex / _perRow) === Math.floor((_cards.length - 1) / _perRow)
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); if (!_isLastLine) _moveTo(_cardIndex + _perRow); break
      case 'ArrowUp': event.preventDefault(); if (_cardIndex >= _perRow) _moveTo(_cardIndex - _perRow); break
      case 'ArrowRight': if (_perRow > 1) { event.preventDefault(); _moveTo(_cardIndex + 1) } break
      case 'ArrowLeft': if (_perRow > 1) { event.preventDefault(); _moveTo(_cardIndex - 1) } break
      case 'Home': event.preventDefault(); _moveTo(0); break
      case 'End': event.preventDefault(); _moveTo(_cards.length - 1); break
      case 'Enter': event.preventDefault(); this.handleCardClick(event); break
      case ' ':
        event.preventDefault()
        if (this.lastRender?.state.selection.mode !== 'none' && this.lastRender?.state.selection.isSelectable(_hit.row)) this.handlers.select(_hit.row, _hit.rowKey, event)
        break
    }
  }

  /** 행 번호 칸의 폭 (끄면 0) */
  private measureLead(): number {
    return this.lead ? this.table.tHead?.querySelector('.cg-num')?.getBoundingClientRect().width ?? 0 : 0
  }

  /** 표 모양으로 보이는지 다시 본다 (카드 보기이거나 표가 숨어 있으면 아님). 도구 줄 모양과 손잡이가 이것을 따른다 */
  private syncTableHidden(): boolean {
    const _heads = this.getHeadCells()
    const _isShown = _heads.length > 0 && _heads[0].offsetWidth > 0
    this.wrap.classList.toggle('cg-table-hidden', !_isShown)
    return _isShown
  }

  /** 아이콘뿐인 고정 손잡이의 이름: "칸 고정 (고정한 수)" */
  private nameFreezeHandle(count: number): void {
    this.freezeHandle.setAttribute('aria-label', `${this.lastRender?.state.texts.freezeLabel ?? ''} (${count})`)
  }

  /**
   * 고정 컬럼 배치: 앞 n개 칸에 position:sticky + left(앞 칸 너비 합)를 준다.
   * - 표가 카드 모양(머리글이 안 보임, 휴대폰)이면 고정하지 않고 아이콘도 숨긴다
   * - 고정 폭이 화면보다 넓으면 나머지를 볼 수 있게 화면에 맞는 만큼만 고정한다(설정은 그대로)
   */
  private layoutFreeze(force = false): void {
    // 고정이 없고 전에도 없었으면 크기를 재지 않는다: 크기를 읽으면 큰 표 전체 배치를 다시 계산해 느리다(2,000줄에서 한 칸 고칠 때 0.1초).
    // 표↔카드 모양(cg-table-hidden) 판단은 크기가 바뀔 때(ResizeObserver → force) 한다
    const _pinned = this.pinnedIndexes()
    if (!force && this.freezeWanted === 0 && !this.hadFrozen && !_pinned.length && !this.pins.isOn) {
      this.syncPinButtons()
      if (!this.leadWidth) this.leadWidth = this.measureLead()
      this.freezeHandle.classList.remove('cg-on')
      this.freezeHandle.style.left = `${this.leadWidth}px`
      this.scroll.style.scrollPaddingLeft = `${this.leadWidth}px`
      this.freezeTrack.style.width = '0px'
      this.nameFreezeHandle(0)
      if (!this.isFootPlaced) this.layoutFootRows()
      return
    }
    const _heads = this.getHeadCells()
    const _tableMode = this.syncTableHidden()
    const _widths = _heads.map((th) => th.getBoundingClientRect().width)
    let _freezeCount = _tableMode ? this.freezeWanted : 0
    // 행 번호 칸은 늘 붙어 있다: 고정 컬럼은 그 오른쪽부터
    this.leadWidth = _tableMode ? this.measureLead() : 0
    const _room = this.scroll.clientWidth - MIN_SCROLL_ROOM - this.leadWidth
    while (_freezeCount > 0 && _widths.slice(0, _freezeCount).reduce((a, b) => a + b, 0) > _room) _freezeCount--
    this.freezeShown = _freezeCount
    const _lefts: number[] = []
    let _left = this.leadWidth
    for (let i = 0; i < _freezeCount; i++) {
      _lefts.push(_left)
      _left += _widths[i]
    }
    // 고정이 없고 전에도 없었으면 모든 칸을 돌 필요가 없다 (새로 그린 칸엔 고정 표시가 없음)
    const _needsLayout = _freezeCount > 0 || this.hadFrozen
    this.hadFrozen = _freezeCount > 0
    this.groupSplit = _left - this.leadWidth >= MIN_GROUP_TITLE ? _freezeCount : 0
    const _place = (cell: HTMLTableCellElement, first: number, last: number) => {
      const _isFrozen = last < _freezeCount
      cell.classList.toggle('cg-frozen', _isFrozen)
      cell.classList.toggle('cg-frozen-last', _isFrozen && last === _freezeCount - 1)
      cell.style.left = _isFrozen ? `${_lefts[first]}px` : ''
    }
    if (_needsLayout) {
      _heads.forEach((th, i) => _place(th, i, i))
      for (const _group of this.groupHeads) _place(_group, Number(_group.dataset.first), Number(_group.dataset.last))
      this.filterCells.forEach((cell, i) => _place(cell, i, i))
      for (const _row of this.dataRows()) {
        if (_row.classList.contains('cg-row-group')) {
          const _cached = this.groupCache.get(_row.dataset.group!)
          const _state = this.lastRender?.state
          if (_cached && _state && _row.dataset.split !== String(this.groupSplit)) {
            this.fillGroup(_state, _row, _cached.group, this.lastRender!.visible)
          }
          for (const _cell of [..._row.cells].slice(this.lead)) _place(_cell, Number(_cell.dataset.first), Number(_cell.dataset.last))
          continue
        }
        if (_row.cells.length !== _heads.length + this.lead) continue // 빈 목록 줄(colspan)
        ;[..._row.cells].slice(this.lead).forEach((cell, i) => _place(cell, i, i))
      }
    }
    this.pins.layout(!_tableMode || !_pinned.length ? null : {
      indexes: _pinned.filter((i) => i >= _freezeCount), widths: _widths, lead: this.leadWidth, start: _left, room: MIN_SCROLL_ROOM,
      heads: _heads, groupHeads: this.groupHeads, cellsOf: (index) => this.columnCells(index),
    })
    this.table.classList.toggle('cg-has-frozen', _freezeCount > 0 || this.pins.isOn)
    this.syncPinButtons()
    // 방향키로 옮길 때 칸이 고정 칸·고정 머리글 밑에 숨지 않게
    this.layoutHeadRows()
    this.layoutFootRows()
    this.scroll.style.scrollPaddingLeft = `${_left}px`
    this.scroll.style.scrollPaddingRight = this.pins.isOn ? `${this.pins.width}px` : ''
    this.scroll.style.scrollPaddingTop = this.scroll.classList.contains('cg-scroll-y') ? `${this.table.tHead?.offsetHeight ?? 0}px` : ''
    this.freezeHandle.classList.toggle('cg-on', _freezeCount > 0)
    this.freezeHandle.style.left = `${_left}px` // 고정하면 손잡이의 오른쪽 끝이 경계선에 맞는다 (CSS transform)
    this.freezeTrack.style.width = `${_freezeCount > 0 ? _left : 0}px`
    this.nameFreezeHandle(_freezeCount)
  }

  /** 오른쪽 고정한 컬럼의 자리 (보이는 순서) */
  private pinnedIndexes(): number[] {
    const _keys = this.lastRender?.state.pinRight
    if (!_keys?.length) return []
    return this.lastRender!.visible.flatMap((column, i) => (_keys.includes(column.key) ? [i] : []))
  }

  /** 컬럼 하나의 칸 모두: 머리글, 필터 줄, 본문(묶음 제목 줄은 이 컬럼만의 합계 칸), 합계 줄 */
  private columnCells(index: number): HTMLElement[] {
    const _cells: HTMLElement[] = [this.columnHeads[index], ...(this.filterCells[index] ? [this.filterCells[index]] : [])]
    const _count = this.columnHeads.length + this.lead
    for (const _row of this.dataRows()) {
      if (_row.classList.contains('cg-row-group')) {
        const _sum = _row.querySelector<HTMLElement>(`:scope > [data-first="${index}"][data-last="${index}"]`)
        if (_sum) _cells.push(_sum)
      } else if (_row.cells.length === _count) _cells.push(_row.cells[index + this.lead])
    }
    return _cells
  }

  /** 머리글과 필터 아래의 줄 모두: 모은 행, 본문, 합계 */
  private dataRows(): HTMLTableRowElement[] {
    return [...this.keptRowEls(), ...[...this.table.tBodies].flatMap((body) => [...body.rows]), ...(this.table.tFoot?.rows ?? [])]
  }

  /** 데이터 행 (빈 목록 줄·가상 스크롤 여백 줄 빼고) */
  private bodyRows(): HTMLTableRowElement[] {
    return [...this.table.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr.cg-row')]
  }

  /** 표 왼쪽 바깥에 보이는 자리 px (화면 끝이나 넘친 것을 자르는 바깥 상자까지) */
  private roomOnLeft(): number {
    const _left = this.wrap.getBoundingClientRect().left
    let _room = _left
    for (let _box = this.wrap.parentElement; _box && _box !== document.body; _box = _box.parentElement) {
      if (getComputedStyle(_box).overflowX !== 'visible') _room = Math.min(_room, _left - _box.getBoundingClientRect().left)
    }
    return _room
  }

  /** 고정 행을 고를 때 쓰는, 첫 줄부터 이어진 행 (가상 스크롤로 멀리 내려가 있으면 고정해 둔 행만) */
  private topRows(): HTMLTableRowElement[] {
    const { isOn: _isOn, start: _start, frozen: _frozen } = this.virtualWindow
    return _isOn && _start > 0 ? this.bodyRows().slice(0, _frozen) : this.bodyRows()
  }

  /** 지금 행을 고정할 수 있는지. 행 묶음 중에는 사이에 묶음 제목이 끼어 "위 n행"이 이어지지 않는다 */
  private canFreezeRows(state: ViewState<R>): boolean {
    return state.rowFreezable && !state.groups && !this.isCardMode && !this.wrap.classList.contains('cg-table-hidden')
  }

  /**
   * 행 고정 배치: 위 n개 행의 칸에 position:sticky + top(머리글 높이 + 앞 행 높이 합).
   * - 페이지 스크롤이면 sticky가 듣지 않아 머리글처럼 칸을 옮긴다 (shiftFrozenRows). 화면의 절반까지만 고정한다
   * - 가상 스크롤 중에도 고정한 행은 늘 그려 둔다 (computeWindow)
   * - 고정 높이가 표 높이를 넘으면 나머지를 볼 수 있게 들어가는 만큼만 고정한다(설정은 그대로)
   */
  private layoutRowFreeze(): void {
    const _state = this.lastRender?.state
    const _usable = !!_state && this.canFreezeRows(_state)
    this.rowBar.hidden = !_usable
    const _rows = _usable && this.rowsWanted > 0 ? this.topRows() : []
    const _headHeight = this.table.tHead?.offsetHeight ?? 0
    const _heights = _rows.slice(0, this.rowsWanted).map((row) => row.getBoundingClientRect().height)
    // 모은 행이 있으면 둘을 합쳐 표 높이의 절반까지
    const _keptHeight = this.keptRowEls().reduce((sum, tr) => sum + tr.offsetHeight, 0)
    const _view = _usable ? this.rowScroll.height : 0
    const _room = Math.min(this.rowScroll.isInner ? _view - _headHeight - MIN_SCROLL_ROOM : _view / 2 - _headHeight, _keptHeight ? _view / 2 - _keptHeight : Infinity)
    let _count = _heights.length
    for (let _sum = _heights.reduce((a, b) => a + b, 0); _count > 0 && _sum > _room;) _sum -= _heights[--_count]
    if (_usable) this.cutMerges(_count)
    this.rowsShown = _count
    const _frozen = _rows.slice(0, _count)
    for (const _row of this.frozenRowEls) {
      if (_frozen.includes(_row)) continue
      _row.classList.remove('cg-frozen-row', 'cg-frozen-row-last')
      for (const _cell of _row.cells) {
        _cell.style.top = ''
        _cell.style.transform = ''
        _cell.classList.remove('cg-frozen-row-end')
      }
    }
    let _top = _headHeight
    _frozen.forEach((row, i) => {
      row.classList.add('cg-frozen-row')
      row.classList.toggle('cg-frozen-row-last', i === _count - 1)
      for (const _cell of row.cells) {
        _cell.style.top = `${Math.floor(_top)}px` // 소수점 높이가 쌓여 틈이 생기면 뒤 행이 1px 비친다: 내려서 살짝 겹치게
        _cell.classList.toggle('cg-frozen-row-end', _cell.rowSpan > 1 && i + _cell.rowSpan === _count) // 합친 칸의 아래 끝이 고정 경계
      }
      _top += _heights[i]
    })
    this.frozenRowEls = _frozen
    if (this.rowScroll.isInner || !_count) this.rowShift = 0
    else if (this.floating.header) this.rowShift = Math.max(0, this.headShift)
    this.shiftFrozenRows()
    this.frozenHeight = _top - _headHeight
    this.table.classList.toggle('cg-has-frozen-rows', _count > 0)
    // 합친 칸 글자 따라오기가 붙을 높이: 머리글 + 고정 행
    this.scroll.style.setProperty('--cg-sticky-top', `${Math.floor(_top)}px`)
    // 세로 스크롤바가 비켜 갈 머리글과 합계 줄의 높이
    this.scroll.style.setProperty('--cg-head-height', `${_headHeight}px`)
    this.scroll.style.setProperty('--cg-foot-height', `${_state && this.isFootSticky(_state) ? this.table.tFoot?.offsetHeight ?? 0 : 0}px`)
    if (!_usable) return
    // 왼쪽 자리가 손잡이보다 좁으면 손잡이를 줄여 바깥에 둔다. 안쪽에 두면 첫 칸을 가린다
    this.rowBar.style.removeProperty('--cg-handle')
    const _outside = this.roomOnLeft()
    const _width = this.rowHandle.offsetWidth
    if (_outside < _width && _outside >= ROW_HANDLE_MIN) this.rowBar.style.setProperty('--cg-handle', `${(parseFloat(getComputedStyle(this.rowBar).getPropertyValue('--cg-handle')) || _width / 0.62) * _outside / _width}px`)
    this.rowBar.classList.toggle('cg-row-inside', _outside < Math.min(_width, ROW_HANDLE_MIN))
    // 파란 세로줄·손잡이: 표 상자 왼쪽, 머리글 아래부터 고정 행 높이만큼 (고정 행은 스크롤해도 그 자리라 줄도 그대로)
    this.rowBar.style.top = `${this.scroll.offsetTop + _headHeight}px`
    this.rowTrack.style.height = `${_top - _headHeight}px`
    this.rowHandle.style.top = `${_top - _headHeight}px`
    this.rowHandle.classList.toggle('cg-on', _count > 0)
    this.rowHandle.setAttribute('aria-label', `${_state?.texts.freezeRowsLabel ?? ''} (${_count})`)
    // 방향키로 옮길 때 칸이 고정 행 밑에 숨지 않게
    this.scroll.style.scrollPaddingTop = `${_top}px`
  }

  /**
   * 행 손잡이 끌기: 놓을 수 있는 자리는 행 경계. 끄는 동안 가장 가까운 경계에 가로 점선, 파란 줄도 따라온다.
   * 두 번 누르면 풀기. 키보드는 ↑↓(하나씩)·Home(풀기).
   */
  private bindRowHandle(): void {
    const _button = this.rowHandle
    _button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      _button.focus()
      const _rows = this.topRows()
      if (!_rows.length && !this.lastRender?.state.rows.length) return
      const { rowShift: _shift } = this
      const _boxTop = this.scroll.getBoundingClientRect().top + _shift
      const _scrollTop = this.rowScroll.isInner ? this.scroll.scrollTop : _shift
      const _viewHeight = this.rowScroll.height
      const _startCount = this.rowsShown
      const _headHeight = this.table.tHead?.offsetHeight ?? 0
      const _room = this.rowScroll.isInner ? _viewHeight - MIN_SCROLL_ROOM : _viewHeight / 2
      // 경계 k = 머리글 + 앞 k개 행의 아래 끝 (스크롤 영역 위 기준). 고정된 곳은 스크롤과 상관없이 그 자리
      const _edges: (number | null)[] = [_headHeight]
      let _bottom = _headHeight
      _rows.forEach((row, i) => {
        _bottom += row.getBoundingClientRect().height
        const _count = i + 1
        const _y = _count <= _startCount ? _bottom : _bottom - _scrollTop
        const _hidden = _count > _startCount && _y <= (_edges[_startCount] ?? _headHeight) + 0.5
        _edges.push(_bottom <= _room && !_hidden && _y <= _viewHeight ? _y : null)
      })
      let _target = _startCount
      this.isDragging = true
      this.wrap.classList.add('cg-freezing-rows')
      _button.setPointerCapture(event.pointerId)
      const _place = (clientY: number) => {
        const _pointerY = clientY - _boxTop
        let _best = 0
        let _distance = Infinity
        _edges.forEach((y, count) => {
          if (y === null) return
          const _gap = Math.abs(y - _pointerY)
          if (_gap < _distance) {
            _best = count
            _distance = _gap
          }
        })
        _target = _best
        const _edge = _edges[_best] ?? _headHeight
        this.rowGuide.style.top = `${this.scroll.offsetTop + _shift + _edge}px`
        this.rowTrack.style.height = `${_edge - _headHeight}px` // 파란 줄은 놓일 경계에 붙어 따라온다
        _button.style.top = `${Math.max(0, Math.min(_pointerY, _viewHeight) - _headHeight)}px`
      }
      _place(event.clientY)
      const _move = (ev: PointerEvent) => _place(ev.clientY)
      const _end = (upEvent: PointerEvent) => {
        _button.removeEventListener('pointermove', _move)
        _button.removeEventListener('pointerup', _end)
        _button.removeEventListener('pointercancel', _end)
        this.isDragging = false
        this.wrap.classList.remove('cg-freezing-rows')
        if (upEvent.type === 'pointerup' && _target !== this.rowsWanted && !(_target === _startCount && _startCount !== this.rowsWanted)) {
          this.handlers.freezeRowsChange(_target)
        } else {
          this.layoutRowFreeze()
        }
      }
      _button.addEventListener('pointermove', _move)
      _button.addEventListener('pointerup', _end)
      _button.addEventListener('pointercancel', _end)
    })
    _button.addEventListener('dblclick', (event) => {
      event.preventDefault()
      if (this.rowsWanted !== 0) this.handlers.freezeRowsChange(0)
    })
    _button.addEventListener('keydown', (event) => {
      let _next: number | null = null
      if (event.key === 'ArrowDown') _next = Math.min(this.rowsShown + 1, this.lastRender?.state.rows.length ?? 0)
      else if (event.key === 'ArrowUp') _next = Math.max(0, this.rowsShown - 1)
      else if (event.key === 'Home') _next = 0
      if (_next === null) return
      event.preventDefault()
      if (_next !== this.rowsWanted) this.handlers.freezeRowsChange(_next)
    })
  }

  /**
   * 얼음 아이콘 끌기: 놓을 수 있는 자리는 컬럼 경계. 끄는 동안 가장 가까운 경계에 점선을 보이고, 놓으면 그 앞까지 고정.
   * 두 번 누르면 고정 풀기. 키보드는 ←→(하나씩)·Home(풀기).
   */
  private bindFreezeHandle(): void {
    const _button = this.freezeHandle
    _button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return
      event.preventDefault()
      _button.focus()
      const _heads = this.getHeadCells()
      if (!_heads.length) return
      const _box = this.scroll.getBoundingClientRect()
      const _scrollLeft = this.scroll.scrollLeft
      const _startCount = this.freezeShown
      const _room = this.scroll.clientWidth - MIN_SCROLL_ROOM
      // 경계 k = 앞 k개 컬럼의 오른쪽 끝 (화면 좌표, 스크롤 영역 왼쪽 기준). 고정된 곳은 스크롤과 상관없이 그 자리
      const _edges: (number | null)[] = [this.leadWidth]
      let _left = this.leadWidth
      _heads.forEach((th, i) => {
        _left += th.getBoundingClientRect().width
        const _count = i + 1
        const _x = _count <= _startCount ? _left : _left - _scrollLeft
        // 고정 경계보다 오른쪽 자리는, 스크롤로 고정 칸 밑에 숨은 컬럼이면 놓을 수 없다
        const _hidden = _count > _startCount && _x <= (_edges[_startCount] ?? 0) + 0.5
        _edges.push(_left <= _room && !_hidden && _x <= this.scroll.clientWidth ? _x : null)
      })
      let _target = _startCount
      this.isDragging = true
      this.wrap.classList.add('cg-freezing')
      this.freezeGuide.style.top = `${this.scroll.offsetTop}px` // 점선은 표 윗선부터 (손잡이 띠 아래)
      _button.setPointerCapture(event.pointerId)
      const _place = (clientX: number) => {
        const _pointerX = clientX - _box.left
        let _best = 0
        let _distance = Math.abs(_pointerX)
        _edges.forEach((x, count) => {
          if (x === null) return
          const _gap = Math.abs(x - _pointerX)
          if (_gap < _distance) {
            _best = count
            _distance = _gap
          }
        })
        _target = _best
        this.freezeGuide.style.left = `${_edges[_best] ?? 0}px`
        this.freezeTrack.style.width = `${_edges[_best] ?? 0}px` // 파란 줄은 놓일 경계에 붙어 따라온다
        _button.style.left = `${Math.max(0, Math.min(_pointerX, this.scroll.clientWidth))}px`
      }
      _place(event.clientX)
      const _move = (ev: PointerEvent) => _place(ev.clientX)
      const _end = (upEvent: PointerEvent) => {
        _button.removeEventListener('pointermove', _move)
        _button.removeEventListener('pointerup', _end)
        _button.removeEventListener('pointercancel', _end)
        this.isDragging = false
        this.wrap.classList.remove('cg-freezing')
        if (upEvent.type === 'pointerup' && _target !== this.freezeWanted && !(_target === _startCount && _startCount !== this.freezeWanted)) {
          this.handlers.freezeChange(_target)
        } else {
          this.layoutFreeze()
        }
      }
      _button.addEventListener('pointermove', _move)
      _button.addEventListener('pointerup', _end)
      _button.addEventListener('pointercancel', _end)
    })
    _button.addEventListener('dblclick', (event) => {
      event.preventDefault()
      if (this.freezeWanted !== 0) this.handlers.freezeChange(0)
    })
    _button.addEventListener('keydown', (event) => {
      const _max = this.getHeadCells().length
      let _next: number | null = null
      if (event.key === 'ArrowRight') _next = Math.min(_max, this.freezeShown + 1)
      else if (event.key === 'ArrowLeft') _next = Math.max(0, this.freezeShown - 1)
      else if (event.key === 'Home') _next = 0
      if (_next === null) return
      event.preventDefault()
      if (_next !== this.freezeWanted) this.handlers.freezeChange(_next)
    })
  }

  /**
   * 배경색: 준 색만 CSS 변수로 표에 넣고 클래스로 켠다 (안 준 것은 호스트 CSS 그대로).
   * 우선순위(CSS): 선택 행 > 호스트 행 클래스(rowClassName) > 줄무늬. 홀짝은 화면 순서 기준(cg-odd·cg-even)
   */
  private applyColors(state: ViewState<R>): void {
    const _table = this.table
    const _colors = state.colors ?? {}
    const _vars: [keyof CombGridColors, string, string][] = [
      ['background', '--cg-bg', 'cg-has-bg'],
      ['header', '--cg-head-bg', 'cg-has-head-bg'],
      ['odd', '--cg-odd-bg', 'cg-has-odd-bg'],
      ['even', '--cg-even-bg', 'cg-has-even-bg'],
      ['hover', '--cg-hover-bg', 'cg-has-hover-bg'],
      ['selected', '--cg-selected-bg', 'cg-has-selected-bg'],
    ]
    for (const [_key, _variable, _className] of _vars) {
      if (_colors[_key]) _table.style.setProperty(_variable, _colors[_key]!)
      else _table.style.removeProperty(_variable)
      _table.classList.toggle(_className, !!_colors[_key])
    }
    _table.classList.toggle('cg-striped', state.striped)
    // 보기 설정 변수는 바깥 상자에 (표·카드·도구 줄·쪽 넘김 모두). 지난번에 넣은 것 중 빠진 것은 지운다
    for (const name of this.appearanceNames) if (!(name in state.appearanceVars)) this.wrap.style.removeProperty(name)
    for (const [name, value] of Object.entries(state.appearanceVars)) this.wrap.style.setProperty(name, value)
    // 변수에 inherit를 넣으면 없는 것과 같아서, 머리글만 사이트 글꼴인 것은 클래스로 건다
    this.wrap.classList.toggle('cg-head-site-font', state.appearanceVars['--cg-head-font-family'] === 'inherit')
    this.appearanceNames = Object.keys(state.appearanceVars)
    this.wrap.classList.toggle('cg-current-row-on', state.currentRow)
    _table.classList.toggle('cg-sort-always', state.sortIndicator === 'always')
    for (const _shape of ['tri', 'both'] as const) this.wrap.classList.toggle(`cg-sort-${_shape}`, state.sortIcon === _shape)
    for (const _lines of ['inner', 'ticks', 'rows', 'none'] as const) this.wrap.classList.toggle(`cg-line-${_lines}`, state.gridLines === _lines)
    this.wrap.classList.toggle('cg-head-wrap', state.display.headWrap)
    this.wrap.classList.toggle('cg-negative-red', state.display.negativeRed)
  }

  /** 편집 모드의 단추 줄이 보이는지 */
  private get hasEditBar(): boolean {
    return !!this.editParts && !this.editParts.bar.hidden
  }

  /** 편집 모드의 조각을 붙이거나 뗀다: 켜고 끄는 단추는 툴바 오른쪽 끝, 편집 줄은 툴바 위 (툴바는 표에 붙은 채로) */
  private drawEditMode(mode: ViewState<R>['editMode']): void {
    if (this.editParts?.bar !== mode?.bar) {
      this.editParts?.bar.remove()
      this.editParts?.panel.remove()
      if (mode) {
        this.viewBar.append(mode.bar)
        this.wrap.prepend(mode.panel)
      }
      this.editParts = mode
    }
    this.wrap.classList.toggle('cg-edit-on', !!mode?.oneClick)
    this.wrap.classList.toggle('cg-remove-off', !!mode?.removeOff)
  }

  /** 툴바 왼쪽 개발자 자리. 요소는 그대로 옮겨 넣고, 같은 것이면 두어 포커스가 남게 한다 */
  private drawToolbarStart(start: string | HTMLElement | undefined): void {
    this.toolbarStart.hidden = !start
    if (typeof start === 'object') {
      if (this.toolbarStart.firstChild !== start || this.toolbarStart.childNodes.length > 1) this.toolbarStart.replaceChildren(start)
    } else if (!start) this.toolbarStart.replaceChildren()
    else if (this.toolbarStart.textContent !== start || this.toolbarStart.firstElementChild?.className !== 'cg-toolbar-title') {
      this.toolbarStart.replaceChildren(Object.assign(document.createElement('strong'), { className: 'cg-toolbar-title', textContent: start }))
    }
  }

  /**
   * 툴바 모양을 바깥 상자 클래스로. 아이콘만 있으면 마우스를 올려야 이름이 보이므로 좁은 화면·손가락 화면은 글자 단추로 둔다.
   * 표에 붙는 모양이면 표 위 쪽 넘김 줄은 툴바 위로 간다 (툴바와 표 사이가 벌어지지 않게)
   */
  private syncToolbarStyle(state: ViewState<R>): void {
    const _isTouch = typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches
    const _isSmall = this.wrap.clientWidth > 0 && this.wrap.clientWidth < 560
    const _style = this.viewBar.hidden || this.isCardMode || this.isNarrow || _isTouch || _isSmall || this.wrap.classList.contains('cg-table-hidden') ? 'buttons' : state.toolbarStyle
    this.wrap.classList.toggle('cg-tools-small', _style === 'buttons' && this.wrap.clientWidth > 0 && this.wrap.clientWidth < 480)
    // 숨김: 버튼과 검색칸만 숨긴다. 개발자 자리나 보기 고르기가 있으면 그 줄은 붙은 툴바로 남는다
    const _isHidden = _style === 'none'
    const _hasOthers = !this.toolbarStart.hidden || this.hasEditBar || !this.viewSwitch.hidden || !this.viewPick.hidden || !this.sortPick.hidden
    this.wrap.classList.toggle('cg-tools-none', _isHidden)
    this.wrap.classList.toggle('cg-tools-filtered', _isHidden && (!!state.filter?.count || !!state.search?.text))
    if (!_isHidden || !state.rowNumbers || !state.search) this.corner.closeSearch()
    // 좁으면 검색 칸이 한 줄을 다 쓰므로 단추는 모두 그 뒤에 (숨긴 툴바의 ☰ 메뉴도 뒤의 것을 읽는다)
    const _isSearchWide = _isSmall || this.isNarrow || (typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 560px)').matches)
    const _front = _isHidden || _isSearchWide ? 0 : state.toolsBeforeSearch
    if (_front !== this.toolsInFront) this.placeTools(_front)
    const _isBar = _style === 'bar' || (_isHidden && _hasOthers)
    this.wrap.classList.toggle('cg-tools-bar', _isBar)
    this.wrap.classList.toggle('cg-tools-icons', _style === 'icons')
    this.wrap.classList.toggle('cg-tools-start', !this.toolbarStart.hidden)
    this.wrap.classList.remove('cg-tools-text')
    if (state.toolbarLabel === 'always' && (_isBar || _style === 'icons')) {
      // 이름까지 보이면 줄이 넘어가는 폭에서는 아이콘만 둔다
      const _height = this.viewBar.offsetHeight
      this.wrap.classList.add('cg-tools-text')
      if (this.viewBar.offsetHeight > _height + 4) this.wrap.classList.remove('cg-tools-text')
    }
    const _isTop = state.display.pagerTop
    if (_isTop && _style !== 'buttons') { if (this.viewBar.previousSibling !== this.pagerBox) this.viewBar.before(this.pagerBox) }
    else {
      const _pagerAfter = _isTop ? this.viewBar : this.status
      if (_pagerAfter.nextSibling !== this.pagerBox) _pagerAfter.after(this.pagerBox)
    }
    this.pagerBox.classList.toggle('cg-pager-top', _isTop)
  }

  /**
   * 다시 그리면 표 안 요소가 새로 만들어져 포커스가 사라진다.
   * 키보드로 체크박스·정렬 버튼을 누른 뒤에도 같은 자리에 포커스가 남게, 자리(행 키·컬럼 번호)를 기억했다가 되돌린다.
   */
  private captureFocus(): { head: boolean; self: boolean; key?: string; col?: string; filterKey?: string; caret?: number[]; group?: string } | null {
    const _active = document.activeElement
    // 묶음 제목의 접기 단추 (표·카드): 누르면 그 줄을 새로 그린다
    const _group = this.scroll.contains(_active) ? (_active as HTMLElement).closest<HTMLElement>('.cg-row-group, .cg-card-group') : null
    if (_group) return { head: false, self: false, group: _group.dataset.group }
    if (!_active || !this.table.contains(_active)) return null
    // 거르기 칸: 행이 0이 되어 머리글을 다시 만들어도 입력이 끊기지 않게
    const _filterKey = (_active as HTMLElement).dataset?.filterKey
    if (_filterKey) {
      const _input = _active instanceof HTMLInputElement ? _active : null
      return { head: true, self: false, filterKey: _filterKey, caret: _input ? [_input.selectionStart ?? 0, _input.selectionEnd ?? 0] : undefined }
    }
    const _cell = _active.closest('td,th') as HTMLElement | null
    if (!_cell) return null
    return { head: _cell.tagName === 'TH', self: _active === _cell, key: (_cell.parentElement as HTMLElement).dataset.key, col: _cell.dataset.col }
  }

  private restoreFocus(spot: { head: boolean; self: boolean; key?: string; col?: string; filterKey?: string; caret?: number[]; group?: string } | null): void {
    if (spot?.group !== undefined) {
      const _boxes = this.scroll.querySelectorAll<HTMLElement>('.cg-row-group, .cg-card-group')
      const _button = [..._boxes].find((el) => el.dataset.group === spot.group)?.querySelector<HTMLElement>('.cg-tree-toggle')
      if (_button && document.activeElement !== _button) _button.focus({ preventScroll: true })
      return
    }
    if (spot?.filterKey) {
      const _node = this.table.querySelector<HTMLElement>(`thead [data-filter-key="${CSS.escape(spot.filterKey)}"]`)
      if (_node && document.activeElement !== _node) {
        _node.focus({ preventScroll: true })
        if (_node instanceof HTMLInputElement && spot.caret) _node.setSelectionRange(spot.caret[0], spot.caret[1])
      }
      return
    }
    if (!spot || spot.col === undefined) return
    const _selector = spot.head
      ? `thead th[data-col="${spot.col}"]`
      : `tbody tr[data-key="${CSS.escape(spot.key ?? '')}"] td[data-col="${spot.col}"]`
    const _cell = this.table.querySelector<HTMLElement>(_selector)
    // 그 칸이 없어졌으면(행 삭제·되돌리기) 활성 칸으로 — 포커스가 표 밖으로 빠지면 Ctrl+Y 등 키가 안 먹는다
    const _node = !_cell && !spot.head ? this.getActiveTd() : spot.self ? _cell : _cell?.querySelector<HTMLElement>('input,button') ?? _cell
    _node?.focus({ preventScroll: true })
  }

  /** 화면 읽기에 알린다 (같은 글이어도 다시 읽게 비웠다가 넣음) */
  announce(text: string): void {
    this.live.textContent = ''
    requestAnimationFrame(() => { this.live.textContent = text })
  }

  /** 활성 셀에 포커스 (보이게 스크롤) */
  focusActive(): void {
    const _cell = this.activeCell
    if (_cell && this.virtualWindow.isOn && !this.tdOf(_cell)) {
      const _rowIndex = this.indexOfKey(_cell.rowKey)
      if (_rowIndex >= 0) this.showRow(_rowIndex)
    }
    const _td = this.getActiveTd()
    _td?.focus()
    if (_td) {
      this.showWholeCell(_td)
      this.uncover(_td)
    }
  }

  /** 페이지 스크롤에서 떠 있는 머리글과 고정 행, 합계 줄에 가려진 만큼 세로로 민다 (표 안 스크롤은 scroll-padding이 한다) */
  private uncover(td: HTMLElement): void {
    if (this.rowScroll.isInner || this.isCardMode || this.frozenRowEls.includes(td.parentElement as HTMLTableRowElement)) return
    const _cell = td.getBoundingClientRect()
    const _top = this.stickyLine() + (this.floating.header ? this.table.tHead?.offsetHeight ?? 0 : 0) + this.frozenHeight
    const _bottom = Math.min(window.innerHeight, ...(this.footShift < 0 ? [this.table.tFoot!.getBoundingClientRect().top] : []))
    // 합친 칸처럼 화면보다 긴 칸은 그대로 둔다
    if (_cell.height > _bottom - _top) return
    if (_cell.top < _top) this.scrollPage(_cell.top - _top)
    else if (_cell.bottom > _bottom) this.scrollPage(_cell.bottom - _bottom)
  }

  private scrollPage(by: number): void {
    const { scroller: _box } = this.rowScroll
    const _top = _box.scrollTop + by
    if (_box.scrollTo) _box.scrollTo({ top: _top, behavior: 'instant' })
    else _box.scrollTop = _top
  }

  /** 좌우 고정 컬럼에 가려진 만큼 가로로 민다. 이미 포커스가 있던 칸은 focus()가 스크롤하지 않는다 */
  private showWholeCell(td: HTMLElement): void {
    if (getComputedStyle(td).position === 'sticky') return
    const { scroll } = this
    const _view = scroll.getBoundingClientRect()
    const _cell = td.getBoundingClientRect()
    const _left = _view.left + scroll.clientLeft + (parseFloat(scroll.style.scrollPaddingLeft) || 0)
    const _right = _view.left + scroll.clientLeft + scroll.clientWidth - (parseFloat(scroll.style.scrollPaddingRight) || 0)
    if (_cell.right > _right) scroll.scrollLeft += Math.ceil(Math.min(_cell.right - _right, _cell.left - _left))
    else if (_cell.left < _left) scroll.scrollLeft -= Math.ceil(_left - _cell.left)
  }

  isToolbarHidden(): boolean {
    return this.wrap.classList.contains('cg-tools-none')
  }

  isCards(): boolean {
    return this.isCardMode
  }

  /** Ctrl+G. 한글 입력 상태에서는 key가 g가 아니어서 자판 자리로도 본다 */
  private readonly onGoKey = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || (event.code !== 'KeyG' && event.key.toLowerCase() !== 'g')) return
    if (!this.handlers.goRange()) return
    event.preventDefault()
    this.openGoRow()
  }

  openGoRow(fromTool = false): void {
    const _range = this.handlers.goRange()
    const _state = this.lastRender?.state
    if (!_range || !_state) return
    const _focused = document.activeElement as HTMLElement | null
    const _tool = fromTool ? this.viewBar.querySelector<HTMLElement>('.cg-tool-goRow') : null
    const _isToolShown = !!_tool?.getClientRects().length
    this.popups.goRow = openGoRow(_isToolShown ? _tool! : this.table.tHead?.querySelector('.cg-num.cg-th') ?? this.scroll, _isToolShown ? 'right' : 'left', _range, _state.goTexts, (no) => this.handlers.goToRow(no), () => _focused?.focus?.({ preventScroll: true }))
  }

  /** 보이는 높이의 1/3 자리에 오게 스크롤한다. 이미 다 보이면 그대로 둔다 */
  goToRow(key: string): void {
    this.fastScroll.release()
    const _index = this.indexOfKey(key)
    const _find = () => [...this.keptRowEls(), ...(this.table.tBodies[0]?.rows ?? [])].find((tr) => tr.dataset.key === key)
    const { scroll, rowScroll: _rows } = this
    const _isPlaced = _rows.isInner || this.virtualWindow.isOn || this.rowsShown > 0
    if (_index >= 0 && _isPlaced) {
      const _line = this.lineOfRow(_index)
      const _place = (): number => {
        const _tr = _find()
        const _view = _rows.height - (this.table.tHead?.offsetHeight ?? 0) - this.frozenHeight - (parseFloat(scroll.style.getPropertyValue('--cg-foot-height')) || 0)
        const _top = (this.virtualWindow.isOn ? this.lineHeights.offsetOf(_line) : (_tr?.offsetTop ?? 0) - (this.table.tHead?.offsetHeight ?? 0)) - this.frozenHeight
        const _height = this.virtualWindow.isOn ? this.lineHeights.heightOf(_line) : _tr?.offsetHeight ?? 0
        if (_line >= this.rowsShown && (_top < _rows.top || _top + _height > _rows.top + _view)) _rows.top = Math.max(0, _top - Math.max(0, (_view - _height) / 3))
        return _height
      }
      const { top: _before } = _rows
      const _height = _place()
      if (this.virtualWindow.isOn && _rows.top !== _before) {
        // 그리면서 잰 높이로 자리가 달라지므로 한 번 더 맞춘다
        this.redrawWindow()
        _place()
      }
      const _moved = _rows.top - _before
      if (_moved) this.fastScroll.slide(_moved / Math.max(1, _height), Math.abs(_moved))
    }
    const _tr = _find()
    if (!_isPlaced) _tr?.scrollIntoView?.({ block: 'center' })
    if (_index >= 0) this.getActiveTd()?.focus({ preventScroll: true })
    // 어디로 왔는지 보이게 잠깐 칠한다. 합친 칸은 다른 행까지 칠해지므로 뺀다
    for (const _td of _tr?.cells ?? []) if (_td.rowSpan === 1) _td.animate?.([{ backgroundColor: 'var(--cg-go-bg, #ffe9a8)' }, { backgroundColor: 'var(--cg-go-bg, #ffe9a8)', offset: 0.5 }, {}], { duration: 1400 })
  }

  destroy(): void {
    for (const _popup of Object.values(this.popups)) _popup.close()
    this.calendar?.close()
    this.corner.close()
    this.picker.destroy()
    this.columnMap?.close()
    this.cardWatch?.disconnect()
    document.removeEventListener('scroll', this.onPageScroll, { capture: true })
    window.removeEventListener('resize', this.onPageScroll)
    if (this.floatFrame) cancelAnimationFrame(this.floatFrame)
    this.searchBox.destroy()
    this.searchMarks.clear()
    this.headMenu?.close()
    for (const timer of this.filterTimers.values()) window.clearTimeout(timer)
    this.filterTimers.clear()
    this.scroll.removeEventListener('scroll', this.onScroll)
    this.fastScroll.destroy()
    this.table.removeEventListener('click', this.onClick)
    this.table.removeEventListener('keydown', this.onKey)
    this.table.removeEventListener('dblclick', this.onDblClick)
    this.table.removeEventListener('pointerdown', this.onPointerDown)
    this.table.removeEventListener('mousedown', this.onMouseDown)
    this.hold?.cancel()
    clearTimeout(this.toastTimer)
    this.toast.remove()
    this.table.removeEventListener('copy', this.onCopy)
    this.table.removeEventListener('cut', this.onCut)
    this.table.removeEventListener('paste', this.onPaste)
    this.resizeObserver?.disconnect()
    if (this.sheet?.isConnected) { this.sheet.close(); this.sheet.remove() }
    if (this.layoutFrame) cancelAnimationFrame(this.layoutFrame)
    if (this.fitFrame) cancelAnimationFrame(this.fitFrame)
    this.hideTip()
    this.wrap.remove()
    this.lastRender = null
  }

  /** 머리글 정렬: 컬럼 → 그리드 → 가운데. 'cell'이면 undefined (칸 정렬을 따른다) */
  private headAlign(state: ViewState<R>, column?: CombGridColumn<R>): Align | undefined {
    const _align = column?.headerAlign ?? state.aligns.headerAlign ?? 'center'
    return _align === 'cell' ? undefined : _align
  }

  /** 칸 가로 정렬: 컬럼 → 그리드 → 숫자·금액은 오른쪽 */
  private cellAlign(state: ViewState<R>, column: CombGridColumn<R>): Align | undefined {
    return column.align ?? state.aligns.align ?? alignOf(column)
  }

  /** 남는 자리를 받을 곳. 한 줄로 보기와 컬럼 너비를 고정한 표(table-layout: fixed)는 스스로 나눈다 */
  private spareOf(visible: ResolvedColumn<R>[], state: ViewState<R> | undefined = this.lastRender?.state): ReturnType<typeof spareWidthPlace> {
    const _place = spareWidthPlace(visible)
    return _place === 'all' || state?.display.fit || this.isFixedLayout() ? 'all' : _place
  }

  private isFixedLayout(): boolean {
    return getComputedStyle(this.table).tableLayout === 'fixed'
  }

  /**
   * 머리글. 컬럼에 group이 있으면 묶음 단계 수 + 1줄: 이어진 같은 묶음은 그 단계 줄에 한 칸(colspan), 칸 제목은 자기 묶음 아래 줄부터
   * 맨 아래까지(rowspan). 묶음이 없는 칸은 모든 줄을 차지한다
   */
  /** keptFilterRow = 떼지 않고 그대로 쓸 거르기 줄 (돌려주는 머리글에는 넣지 않는다) */
  private buildHead(state: ViewState<R>, visible: ResolvedColumn<R>[], keptFilterRow: HTMLTableRowElement | null = null): HTMLTableSectionElement {
    this.groupLevels = state.groupLevels
    const _spare = this.spareOf(visible, state)
    const _thead = document.createElement('thead')
    const _paths = visible.map((v) => this.pathOf(v))
    const _depth = Math.max(0, ..._paths.map((p) => p.length))
    const _rows = Array.from({ length: _depth + 1 }, (_, i) => {
      const _row = _thead.insertRow()
      _row.setAttribute('aria-rowindex', String(i + 1))
      return _row
    })
    this.headRowCount = _depth + 1
    this.columnHeads = []
    this.groupHeads = []
    /** 줄마다 넣을 칸 (첫 칸 번호 순서로 정렬해 넣는다) */
    const _cells: { row: number; index: number; el: HTMLTableCellElement }[] = []
    const _same = (a: string[], b: string[], length: number) => a.length >= length && b.length >= length && a.slice(0, length).every((x, i) => x === b[i])
    for (let level = 0; level < _depth; level++) {
      visible.forEach(({ column }, index) => {
        const _path = _paths[index]
        if (_path.length <= level || (index > 0 && _same(_paths[index - 1], _path, level + 1))) return
        let _last = index
        while (_last + 1 < visible.length && _same(_paths[_last + 1], _path, level + 1)) _last++
        const _group = document.createElement('th')
        _group.className = 'cg-th cg-group'
        _group.colSpan = _last - index + 1
        _group.scope = 'colgroup'
        _group.dataset.first = String(index)
        _group.dataset.last = String(_last)
        _group.dataset.level = String(level)
        if (_last < visible.length - 1) _group.classList.add('cg-inner-end')
        _group.appendChild(Object.assign(document.createElement('span'), { className: 'cg-group-name', textContent: _path[level] }))
        _group.style.textAlign = this.headAlign(state) ?? 'center'
        if (state.aligns.headerValign) _group.style.verticalAlign = state.aligns.headerValign
        // 끌기: 화면에서 숨긴 바깥 단계만큼 더해 진짜 단계로
        const _realLevel = level + (groupOf(visible[index]).length - _path.length)
        if (state.columnMove) this.bindGroupMove(_group, _path[level], index, _last, column.key, _realLevel)
        this.groupHeads.push(_group)
        _cells.push({ row: level, index, el: _group })
      })
    }
    visible.forEach(({ column: column, width }, index) => {
      const _th = document.createElement('th')
      this.columnHeads.push(_th)
      const _level = _paths[index].length
      if (_depth + 1 - _level > 1) _th.rowSpan = _depth + 1 - _level
      _cells.push({ row: _level, index, el: _th })
      _th.className = ['cg-th', column.className, column.headerClassName].filter(Boolean).join(' ')
      if (_depth > 0 && index < visible.length - 1) _th.classList.add('cg-inner-end')
      _th.dataset.col = String(index)
      if (width !== undefined && index !== _spare) _th.style.width = toCssSize(width)!
      // 숫자 너비는 줄지 않게: 칸이 모자라면 표가 옆으로 스크롤된다 (좁혀서 글자가 꺾이는 대신)
      if (typeof width === 'number') _th.style.minWidth = `${width}px`
      const _align = this.headAlign(state, column) ?? this.cellAlign(state, column)
      if (_align) _th.style.textAlign = _align
      if (_align === 'center') _th.classList.add('cg-head-center')
      const _valign = column.headerValign ?? state.aligns.headerValign
      if (_valign) _th.style.verticalAlign = _valign
      if (column.type === 'check' || column.type === 'radio') {
        _th.classList.add('cg-select')
        if (column.type === 'check') {
          const _box = document.createElement('input')
          _box.type = 'checkbox'
          _box.className = 'cg-select-all'
          _box.checked = state.selection.all === 'all'
          _box.indeterminate = state.selection.all === 'some'
          _box.disabled = !state.rows.some((r) => state.selection.isSelectable(r))
          _box.setAttribute('aria-label', column.title || state.texts.selectAll)
          _box.title = state.texts.selectAll
          _th.appendChild(_box)
        } else {
          // 라디오 컬럼: 머리글이 비면 화면 읽기에 이름이 없다 → 안 보이는 글자로
          const _label = document.createElement('span')
          _label.textContent = column.title || state.texts.selectRow
          if (!column.title) _label.className = 'cg-sr'
          _th.appendChild(_label)
        }
        return
      }
      const _sortable = state.sortableOf(column)
      if (!_sortable) {
        _th.textContent = column.title
      } else {
        const _current = state.sort.find((s) => s.key === sortKeyOf(column as CombGridColumn<AnyRow>))
        _th.classList.add('cg-sortable')
        _th.setAttribute('aria-sort', _current ? (_current.direction === 'ASC' ? 'ascending' : 'descending') : 'none')
        const _button = document.createElement('button')
        _button.type = 'button'
        _button.className = 'cg-sort'
        _button.textContent = column.title
        if (_current) _button.dataset.dir = _current.direction
        // 여러 컬럼 정렬이면 순서 번호 (1, 2…)
        if (_current && state.sort.length > 1) _button.dataset.order = String(state.sort.indexOf(_current) + 1)
        if (state.sortMode === 'page') {
          _button.classList.add('cg-sort-page')
          _button.title = state.texts.pageSortHint
        }
        _th.appendChild(_button)
      }
      const _lines = this.linesOf(state, column)
      if (_lines) {
        const _linesButton = this.buildLinesButton(column, _lines, state)
        _th.appendChild(_linesButton)
        // 잘린 칸이 없고 줄 수도 정하지 않은 컬럼에서는 숨긴다 (폭이 바뀔 수 있어 올릴 때마다 본다)
        _th.addEventListener('pointerenter', () => {
          const _isOwn = this.resolvedVisible[index]?.lines !== undefined
          _linesButton.hidden = !_isOwn && ![...this.table.querySelectorAll<HTMLElement>(`tbody > tr.cg-row > td[data-col="${index}"]`)].some((td) => this.clippedText(td))
        })
      }
      if (state.headPin || state.pinRight) {
        if (_align === 'left') _th.classList.add('cg-pin-end') // 왼쪽 맞춘 제목을 가리지 않게 오른쪽에
        _th.appendChild(this.buildPinButton(index, column))
      }
      const _hasMenu = state.columnSelect || state.freezeMenu || state.headMenu || (state.canGroup && column.groupable)
      if ((_hasMenu || this.hasMenuSettings(state)) && column.type !== 'button') {
        const _menuButton = this.buildHeadMenuButton(index, column, state)
        if (!_hasMenu) _menuButton.classList.add('cg-head-menu-tools') // [설정] 때문에만 있는 것: 툴바가 보이는 화면에서는 숨는다
        _th.appendChild(_menuButton)
      }
      if (column.required && column.editable && state.edit) {
        _th.classList.add('cg-required')
        ;(_th.querySelector('.cg-sort') ?? _th).prepend(requiredMark())
      }
      if (state.resizable && column.resizable !== false) _th.appendChild(this.buildResizeHandle(_th, column, state.texts.resizeHint))
      if (state.columnMove && column.movable !== false) this.bindColumnMove(_th, column)
    })
    _cells.sort((a, b) => a.index - b.index)
    this.leadWidth = 0
    if (state.rowNumbers) {
      const _corner = this.buildNumberCell('th', 'cg-th')
      _corner.rowSpan = _depth + 1
      _corner.style.minWidth = `${Math.min(NUMBER_DIGITS, state.rowNumbers.digits)}ch`
      _corner.title = state.texts.rowNumber
      _corner.setAttribute('aria-label', state.texts.rowNumber)
      if (state.rowPick) {
        const _all = document.createElement('button')
        _all.type = 'button'
        _all.className = 'cg-pick-all'
        _all.tabIndex = -1
        _corner.appendChild(_all)
      }
      if (this.hasCorner(state)) _corner.appendChild(this.corner.build(state.goTexts))
      _rows[0].appendChild(_corner)
    }
    for (const cell of _cells) _rows[cell.row].appendChild(cell.el)
    if (keptFilterRow) {
      keptFilterRow.setAttribute('aria-rowindex', String(this.headRowCount + 1))
      this.headRowCount += 1
      return _thead
    }
    this.filterCells = []
    if (state.filter?.shown) {
      _thead.appendChild(this.buildFilterRow(state, visible))
      this.headRowCount += 1
    }
    return _thead
  }

  /** 거르기 줄 칸 (보이는 칸마다 하나, 거르지 않는 칸은 빈 칸) */
  private filterCells: HTMLTableCellElement[] = []
  private filterTimers = new Map<string, number>()
  /** 지금 거르기 줄을 만든 조건 (같으면 그 줄을 그대로 써도 된다) */
  private filterRowSignature = ''

  private signatureOfFilterRow(state: ViewState<R>, visible: ResolvedColumn<R>[]): string {
    const _t = state.texts
    return JSON.stringify([
      visible.map(({ column }) => [column.key, column.title, state.filter?.kinds[column.key]]),
      !!state.rowNumbers, _t.filterLabel, _t.filterNumber, _t.filterDate, _t.filterText, _t.filterInvalid,
    ])
  }

  /**
   * 머리글 아래 거르기 줄. 표의 키·누름 처리(범위 선택·편집·정렬·끌기)가 닿지 않게 칸에서 이벤트를 멈춘다.
   * 글자 칸은 0.3초 쉬면 거르고(Enter = 바로, Esc = 지움), 목록 칸은 [전체 ▾]를 눌러 고른다
   */
  private buildFilterRow(state: ViewState<R>, visible: ResolvedColumn<R>[]): HTMLTableRowElement {
    const _tr = document.createElement('tr')
    _tr.className = 'cg-filter-row'
    this.filterRowSignature = this.signatureOfFilterRow(state, visible)
    if (state.rowNumbers) _tr.appendChild(this.buildNumberCell('th', 'cg-filter-cell'))
    _tr.setAttribute('aria-rowindex', String(this.headRowCount + 1))
    const _texts = state.texts
    visible.forEach(({ column }, index) => {
      const _th = document.createElement('th')
      _th.className = 'cg-filter-cell'
      _th.dataset.filterCol = String(index)
      for (const type of ['keydown', 'pointerdown', 'mousedown', 'click', 'dblclick', 'copy', 'cut', 'paste']) _th.addEventListener(type, (event) => event.stopPropagation())
      this.filterCells.push(_th)
      const _kind = state.filter!.kinds[column.key]
      _tr.appendChild(_th)
      if (!_kind) return
      const _name = _texts.filterLabel.replace('{name}', column.title)
      if (_kind === 'select') {
        const _button = document.createElement('button')
        _button.type = 'button'
        _button.className = 'cg-filter-pick'
        _button.dataset.filterKey = column.key
        _button.setAttribute('aria-label', _name)
        _button.setAttribute('aria-haspopup', 'dialog')
        _button.addEventListener('click', () => {
          const _filter = this.lastRender?.state.filter?.values[column.key]
          const _values = _filter?.values
          const _options = this.handlers.filterOptions(column.key)
          // 목록이 잘렸으면 "뺀 값" 방식: 목록 밖 값의 행은 그대로 남는다
          const _truncated = !!(_options as { truncated?: boolean }).truncated
          const _except = new Set(_filter?.except ?? [])
          // 고른 값·뺀 값은 다른 거르기로 행에서 빠졌어도 목록에 남긴다 (풀 수 있게)
          const _list = [...new Set([..._options, ...(_values ?? []), ..._except])]
          this.popups.filter = openFilterPopup(_button, {
            label: _name,
            values: _list,
            selected: _values ?? (_except.size ? _list.filter((v) => !_except.has(v)) : undefined),
            texts: _texts,
            change: (values) => {
              if (values === undefined) this.handlers.filterChange(column.key, null)
              else if (_truncated) this.handlers.filterChange(column.key, { except: _list.filter((v) => !values.includes(v)) })
              else this.handlers.filterChange(column.key, { values })
            },
          })
        })
        _th.appendChild(_button)
        return
      }
      const _input = document.createElement('input')
      _input.type = 'search'
      _input.className = 'cg-filter-input'
      _input.dataset.filterKey = column.key
      _input.dataset.kind = _kind
      _input.placeholder = _kind === 'number' ? _texts.filterNumber : _kind === 'date' ? _texts.filterDate : _texts.filterText
      _input.setAttribute('aria-label', _name)
      if (_kind !== 'text') _input.title = _texts.filterInvalid
      _input.autocomplete = 'off'
      _input.spellcheck = false
      const _apply = () => {
        window.clearTimeout(this.filterTimers.get(column.key))
        this.filterTimers.delete(column.key)
        const _text = _input.value
        const _valid = isFilterTextValid(_kind, _text)
        _input.classList.toggle('cg-filter-bad', !_valid)
        _input.setAttribute('aria-invalid', String(!_valid))
        if (!_valid) return
        this.handlers.filterChange(column.key, _text.trim() ? { text: _text } : null)
      }
      _input.addEventListener('input', () => {
        window.clearTimeout(this.filterTimers.get(column.key))
        this.filterTimers.set(column.key, window.setTimeout(_apply, 300))
      })
      _input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); _apply() }
        else if (event.key === 'Escape' && _input.value) { event.preventDefault(); _input.value = ''; _apply() }
      })
      if (_kind !== 'date') { _th.appendChild(_input); return }
      const _box = document.createElement('span')
      _box.className = 'cg-filter-date'
      const _pick = document.createElement('button')
      _pick.type = 'button'
      _pick.className = 'cg-filter-date-btn'
      _pick.title = _texts.filterDatePick
      _pick.setAttribute('aria-label', `${_name}: ${_texts.filterDatePick}`)
      _pick.setAttribute('aria-haspopup', 'dialog')
      _pick.appendChild(icon('calendar'))
      let _calendar: CalendarHandle | null = null
      const _open = () => {
        if (_calendar) { _calendar.close(); return }
        // 손가락이면 글자판이 올라와 달력을 가리므로 입력칸에 포커스를 두지 않는다
        if (!window.matchMedia?.('(pointer: coarse)').matches) _input.focus({ preventScroll: true })
        _calendar = openCalendar({ input: _input, anchor: _box, mode: 'range', texts: _texts, done: _apply, closed: () => { _calendar = null } })
        this.popups.filterDays = _calendar
      }
      _pick.addEventListener('pointerdown', (event) => event.preventDefault())
      _pick.addEventListener('click', _open)
      _input.addEventListener('keydown', (event) => { if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); _open() } })
      _box.append(_input, _pick)
      _th.appendChild(_box)
    })
    return _tr
  }

  /** 거르기 줄 값 맞추기 (지우기 단추·호스트가 바꾼 값). 입력 중인 칸은 건드리지 않는다. 걸린 칸 머리글에 표시 */
  private syncFilterRow(state: ViewState<R>): void {
    const _values = state.filter?.values ?? {}
    for (const th of this.filterCells) {
      const _input = th.querySelector<HTMLInputElement>('.cg-filter-input')
      if (_input && document.activeElement !== _input && !this.filterTimers.has(_input.dataset.filterKey!)) {
        _input.value = _values[_input.dataset.filterKey!]?.text ?? ''
        _input.classList.remove('cg-filter-bad')
        _input.removeAttribute('aria-invalid')
      }
      const _pick = th.querySelector<HTMLButtonElement>('.cg-filter-pick')
      if (_pick) {
        const _picked = _values[_pick.dataset.filterKey!]?.values
        const _except = _values[_pick.dataset.filterKey!]?.except
        _pick.textContent = _picked !== undefined
          ? _picked.length === 1 ? (_picked[0] || state.texts.filterEmptyValue) : state.texts.filterPicked.replace('{n}', String(_picked.length))
          : _except?.length ? state.texts.filterExcept.replace('{n}', String(_except.length)) : state.texts.filterAll
        _pick.classList.toggle('cg-filter-on', _picked !== undefined || !!_except?.length)
      }
    }
    const _visible = this.lastRender?.visible ?? []
    this.columnHeads.forEach((th, i) => th.classList.toggle('cg-filtered', !!_visible[i] && !!_values[_visible[i].key]))
  }

  /**
   * 머리글 끌어 컬럼 옮기기. 5px 넘게 움직여야 끌기로 본다(그 전에 떼면 보통 누름 = 정렬).
   * 끄는 동안: 머리글 모양 그림자가 따라오고, 놓일 자리에 세로선. 고정 컬럼이 있으면 고정 경계선 왼쪽에 놓으면 고정,
   * 고정 컬럼을 경계 밖으로 빼면 고정이 풀린다(고정 수 ±1). 가장자리에 가까이 가면 표가 옆으로 스크롤된다. Esc = 취소.
   * 좁은 화면이라 고정이 덜 보이는 동안(보이는 고정 수 ≠ 원하는 고정 수)에는 고정 수는 그대로 두고 순서만 바꾼다.
   */
  private bindColumnMove(th: HTMLTableCellElement, column: CombGridColumn<R>): void {
    th.classList.add('cg-movable')
    th.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary) return
      const _target = event.target as Element
      if (_target.closest('.cg-resize, input, select, textarea')) return
      const _startX = event.clientX
      const _startY = event.clientY
      let _dragging = false
      let _ghost: HTMLDivElement | null = null
      let _line: HTMLDivElement | null = null
      let _drop: { beforeIndex: number; freeze: number } | null = null
      let _scrollTimer = 0
      let _lastX = _startX
      const _heads = this.columnHeads
      const _from = _heads.indexOf(th)
      const _freezeOk = this.freezeShown === this.freezeWanted
      const _freeze = this.freezeWanted
      const _wasFrozen = _from < this.freezeShown

      const _compute = (x: number) => {
        // 놓일 자리: 머리글 가운데를 지난 첫 칸 앞 (끄는 칸 자신은 빼고 셈)
        let _before = _heads.length
        for (let i = 0; i < _heads.length; i++) {
          const _r = _heads[i].getBoundingClientRect()
          if (x < _r.left + _r.width / 2) { _before = i; break }
        }
        // 선택 컬럼(체크·라디오) 앞으로는 못 놓는다
        const _first = Math.max(0, _heads.findIndex((h) => !h.classList.contains('cg-select')))
        _before = Math.max(_before, _first)
        let _newFreeze = _freeze
        if (_freezeOk && this.freezeShown > 0) {
          const _edge = _heads[this.freezeShown - 1].getBoundingClientRect().right
          const _inside = x < _edge
          _newFreeze = _freeze - (_wasFrozen ? 1 : 0) + (_inside ? 1 : 0)
          // 놓는 자리를 고정 안/밖에 맞춘다 (끄는 칸을 뺀 순서 기준 위치로 바꿔 자른 뒤 되돌림)
          let _final = _before > _from ? _before - 1 : _before
          _final = _inside ? Math.min(_final, _newFreeze - 1) : Math.max(_final, _newFreeze)
          _before = _final >= _from ? _final + 1 : _final
        }
        return { beforeIndex: _before, freeze: Math.max(0, _newFreeze) }
      }
      const _show = (x: number) => {
        _drop = _compute(x)
        const _wrapRect = this.wrap.getBoundingClientRect()
        const _head = _heads[Math.min(_drop.beforeIndex, _heads.length - 1)].getBoundingClientRect()
        const _lineX = _drop.beforeIndex >= _heads.length ? _head.right : _head.left
        const _theadRect = this.table.tHead!.getBoundingClientRect()
        _line!.style.left = `${Math.round(_lineX - _wrapRect.left - 1)}px`
        _line!.style.top = `${Math.round(_theadRect.top - _wrapRect.top)}px`
        _line!.style.height = `${Math.round(Math.min(this.scroll.getBoundingClientRect().bottom, window.innerHeight) - _theadRect.top)}px`
        _line!.classList.toggle('cg-into-frozen', _drop.freeze > _freeze - (_wasFrozen ? 1 : 0))
        _ghost!.style.left = `${x - _wrapRect.left - _ghost!.offsetWidth / 2}px`
      }
      const _autoScroll = () => {
        const _r = this.scroll.getBoundingClientRect()
        const _step = _lastX > _r.right - 32 ? 16 : _lastX < _r.left + 32 + (this.freezeShown > 0 ? _heads[this.freezeShown - 1].getBoundingClientRect().right - _r.left : 0) ? -16 : 0
        if (_step && this.scroll.scrollWidth > this.scroll.clientWidth) {
          this.scroll.scrollLeft += _step
          _show(_lastX)
        }
      }
      const _move = (moveEvent: PointerEvent) => {
        _lastX = moveEvent.clientX
        if (!_dragging) {
          if (Math.abs(moveEvent.clientX - _startX) < 5 && Math.abs(moveEvent.clientY - _startY) < 5) return
          _dragging = true
          th.setPointerCapture(event.pointerId)
          th.classList.add('cg-moving')
          this.table.classList.add('cg-column-moving')
          _ghost = document.createElement('div')
          _ghost.className = 'cg-move-ghost'
          _ghost.textContent = column.title
          _ghost.style.width = `${Math.min(220, th.getBoundingClientRect().width)}px`
          _ghost.style.top = `${Math.round(th.getBoundingClientRect().top - this.wrap.getBoundingClientRect().top)}px`
          _line = document.createElement('div')
          _line.className = 'cg-move-line'
          this.wrap.append(_ghost, _line)
          _scrollTimer = window.setInterval(_autoScroll, 40)
        }
        moveEvent.preventDefault()
        _show(moveEvent.clientX)
      }
      const _end = (commit: boolean) => {
        window.removeEventListener('pointermove', _move)
        window.removeEventListener('pointerup', _up)
        window.removeEventListener('pointercancel', _cancel)
        window.removeEventListener('keydown', _key, true)
        if (!_dragging) return
        window.clearInterval(_scrollTimer)
        _ghost?.remove()
        _line?.remove()
        th.classList.remove('cg-moving')
        this.table.classList.remove('cg-column-moving')
        this.suppressHeadClick = true
        setTimeout(() => { this.suppressHeadClick = false }, 0)
        if (!commit || !_drop) return
        const _visible = this.resolvedVisible
        const _changed = (_drop.beforeIndex !== _from && _drop.beforeIndex !== _from + 1) || _drop.freeze !== _freeze
        if (!_changed) return
        // 놓일 자리 뒤의 보이는 컬럼 (끄는 칸 자신이면 그다음)
        let _after = _drop.beforeIndex
        if (_after === _from) _after++
        const _beforeKey = _after < _visible.length ? _visible[_after].column.key : null
        this.handlers.columnMove(column.key, _beforeKey === column.key ? null : _beforeKey, _drop.freeze)
      }
      const _up = () => _end(true)
      const _cancel = () => _end(false)
      const _key = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== 'Escape' || !_dragging) return
        keyEvent.preventDefault()
        keyEvent.stopPropagation()
        _end(false)
      }
      window.addEventListener('pointermove', _move)
      window.addEventListener('pointerup', _up)
      window.addEventListener('pointercancel', _cancel)
      window.addEventListener('keydown', _key, true)
    })
  }

  /**
   * 묶음 머리글 끌기: 묶음째 옮긴다. 놓을 자리는 칸 머리글 가운데 기준, 다른 묶음 가운데면 본체가 묶음 끝으로 고친다.
   * 고정 수는 그대로. Esc = 취소
   */
  private bindGroupMove(th: HTMLTableCellElement, name: string, first: number, last: number, firstKey: string, level: number): void {
    th.classList.add('cg-movable')
    th.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary || event.pointerType !== 'mouse') return
      const _startX = event.clientX
      let _dragging = false
      let _ghost: HTMLDivElement | null = null
      let _line: HTMLDivElement | null = null
      let _before = -1
      const _heads = this.columnHeads
      const _show = (x: number) => {
        _before = _heads.length
        for (let i = 0; i < _heads.length; i++) {
          const _r = _heads[i].getBoundingClientRect()
          if (x < _r.left + _r.width / 2) { _before = i; break }
        }
        const _first = Math.max(0, _heads.findIndex((h) => !h.classList.contains('cg-select')))
        _before = Math.max(_before, _first)
        const _wrapRect = this.wrap.getBoundingClientRect()
        const _head = _heads[Math.min(_before, _heads.length - 1)].getBoundingClientRect()
        const _theadRect = this.table.tHead!.getBoundingClientRect()
        _line!.style.left = `${Math.round((_before >= _heads.length ? _head.right : _head.left) - _wrapRect.left - 1)}px`
        _line!.style.top = `${Math.round(_theadRect.top - _wrapRect.top)}px`
        _line!.style.height = `${Math.round(Math.min(this.scroll.getBoundingClientRect().bottom, window.innerHeight) - _theadRect.top)}px`
        _ghost!.style.left = `${x - _wrapRect.left - _ghost!.offsetWidth / 2}px`
      }
      const _move = (moveEvent: PointerEvent) => {
        if (!_dragging) {
          if (Math.abs(moveEvent.clientX - _startX) < 5) return
          _dragging = true
          th.classList.add('cg-moving')
          this.table.classList.add('cg-column-moving')
          _ghost = document.createElement('div')
          _ghost.className = 'cg-move-ghost'
          _ghost.textContent = name
          _ghost.style.width = `${Math.min(260, th.getBoundingClientRect().width)}px`
          _ghost.style.top = `${Math.round(th.getBoundingClientRect().top - this.wrap.getBoundingClientRect().top)}px`
          _line = document.createElement('div')
          _line.className = 'cg-move-line'
          this.wrap.append(_ghost, _line)
        }
        moveEvent.preventDefault()
        _show(moveEvent.clientX)
      }
      const _end = (commit: boolean) => {
        window.removeEventListener('pointermove', _move)
        window.removeEventListener('pointerup', _up)
        window.removeEventListener('pointercancel', _cancel)
        window.removeEventListener('keydown', _key, true)
        if (!_dragging) return
        _ghost?.remove()
        _line?.remove()
        th.classList.remove('cg-moving')
        this.table.classList.remove('cg-column-moving')
        if (!commit || _before < 0 || (_before >= first && _before <= last + 1)) return
        const _visible = this.resolvedVisible
        this.handlers.groupMove(firstKey, _before < _visible.length ? _visible[_before].column.key : null, level)
      }
      const _up = () => _end(true)
      const _cancel = () => _end(false)
      const _key = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== 'Escape' || !_dragging) return
        keyEvent.preventDefault()
        keyEvent.stopPropagation()
        _end(false)
      }
      window.addEventListener('pointermove', _move)
      window.addEventListener('pointerup', _up)
      window.addEventListener('pointercancel', _cancel)
      window.addEventListener('keydown', _key, true)
    })
  }

  /**
   * 머리글 오른쪽 끝 손잡이: 끌면 그 자리에서 너비가 바뀌고, 놓으면 resizeEnd로 알린다.
   * 두 번 누르면(마우스 더블클릭·손가락 두 번 탭) 내용에 맞춤. 기본 너비는 컬럼 고르기 창의 [기본 너비로].
   * 손잡이 클릭은 정렬로 이어지지 않는다(handleClick에서 거름).
   */
  private buildResizeHandle(th: HTMLTableCellElement, column: CombGridColumn<R>, hint: string): HTMLElement {
    const _grip = document.createElement('span')
    _grip.className = 'cg-resize'
    _grip.title = hint
    _grip.setAttribute('aria-hidden', 'true')
    const _min = column.minWidth ?? 40
    /** 이 컬럼의 너비를 바꾼 뒤에 남는 자리를 받을 컬럼 (없으면 -1) */
    const _spareAfter = (index: number) => {
      const _place = this.spareOf(this.resolvedVisible.map((v, i) => (i === index ? { ...v, width: 1, ownWidth: 1 } : i < index ? { ...v, width: 1 } : v)))
      return typeof _place === 'number' ? _place : -1
    }
    /**
     * 너비를 바꿀 때 같이 정할 다른 칸들 (끄는 동안·맞춤 뒤에 끈 칸의 왼쪽 끝이 움직이지 않게).
     * others = 지금 폭으로 굳혀 저장할 칸: 왼쪽의 폭 없는 칸, 그리고 모든 칸이 비율대로 늘어나 있었으면 남는 자리를 받을 칸만 빼고 모두.
     * plain = 늘어나 있었지만 너비를 저장할 수 없는 왼쪽 칸(선택 칸, resizable: false)의 원래 폭. 줄어드는 만큼은 바로 왼쪽의 저장할 칸이,
     * 그런 칸이 없으면 끈 칸이(extra) 넓어져서 마우스 아래의 끝이 제자리에 있다
     */
    const _otherWidths = (index: number) => {
      const _others: Record<string, number> = {}, _plain = new Map<number, number>()
      const _result = { others: _others, plain: _plain, extra: 0 }
      // 한 줄로 보기로 늘어난 폭은 원래 폭이 아니므로 저장하지 않는다
      if (this.lastRender?.state.display.fit) return _result
      const _isStretched = isAllSized(this.resolvedVisible) && this.spareOf(this.resolvedVisible) === 'all' && !this.isFixedLayout()
      const _spare = _spareAfter(index)
      let _nearest: string | null = null
      this.columnHeads.forEach((head, i) => {
        const _resolved = this.resolvedVisible[i]
        if (!_resolved || i === index) return
        const _width = Math.round(contentWidthOf(head)), _isNumber = typeof _resolved.width === 'number'
        if (_resolved.column.resizable === false || isSelectColumn(_resolved.column)) {
          const _own = _isNumber ? _resolved.width as number : parseFloat(getComputedStyle(head).minWidth)
          if (!_isStretched || i > index || !(_width - _own > 1)) return
          _plain.set(i, _own)
          _result.extra += _width - _own
          return
        }
        const _isWider = _isStretched && _isNumber && i !== _spare && Math.abs(_width - (_resolved.width as number)) > 1
        if (!_isWider && !(i < index && !_isNumber)) return
        _others[_resolved.column.key] = _width
        if (i < index) _nearest = _resolved.column.key
      })
      if (_nearest !== null) {
        _others[_nearest] += _result.extra
        _result.extra = 0
      }
      return _result
    }
    _grip.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      const _startX = event.clientX
      // style.width는 안쪽 너비(content-box)라 바깥 폭에서 여백·테두리를 뺀다 (안 빼면 끌기 시작할 때 여백만큼 튄다)
      const _index = this.columnHeads.indexOf(th)
      const { others: _others, plain: _plain, extra: _extra } = _otherWidths(_index)
      let _startW = contentWidthOf(th) + _extra
      let _width = _startW
      const _leftOf = () => th.getBoundingClientRect().left - this.table.getBoundingClientRect().left
      const _startLeft = _leftOf()
      // 끌기는 4px 넘게 움직여야 시작한다. 누르기만 해서는 표 배치를 건드리지 않는다
      // (누르자마자 표 폭을 바꾸면 칸이 밀려 손잡이가 마우스 아래에서 비켜 가고, 손떨림 2px이 너비 변경으로 저장돼 더블클릭이 안 됐다)
      let _dragging = false
      const _restore: [HTMLTableCellElement, string, string][] = []
      const _own = [th.style.width, th.style.minWidth]
      const _startDrag = () => {
        _dragging = true
        // 한쪽으로만: 왼쪽 칸은 지금 폭으로 붙잡는다. 오른쪽에 남는 자리를 받을 칸이 있으면 그 칸이 늘고 줄고, 없으면 표 폭이 바뀐다(넘치면 가로 스크롤)
        const _spare = _spareAfter(_index)
        const _widths = this.columnHeads.map((head, i) => _others[this.resolvedVisible[i]?.column.key] ?? _plain.get(i) ?? Math.round(contentWidthOf(head)))
        this.columnHeads.forEach((head, i) => {
          if (i === _index || (i > _index && i !== _spare && _others[this.resolvedVisible[i]?.column.key] === undefined)) return
          _restore.push([head, head.style.width, head.style.minWidth])
          if (i === _spare) { head.style.width = ''; return }
          head.style.width = `${_widths[i]}px`
          head.style.minWidth = `${_widths[i]}px`
        })
        const _flexRight = _spare > _index || this.resolvedVisible.slice(_index + 1).some((v) => v.width === undefined)
        this.table.style.width = _spare > _index ? '100%' : _flexRight ? '' : 'auto'
        this.table.classList.add('cg-resizing')
        // 늘어나 있던 행 번호 칸은 제 폭으로 줄어든다. 그만큼 끈 칸이 넓어져서 마우스 아래의 끝이 제자리에 있다
        _startW += Math.round(_startLeft - _leftOf()) - _extra
      }
      const _release = () => {
        this.table.style.width = ''
        for (const [_head, _w, _min] of _restore) { _head.style.width = _w; _head.style.minWidth = _min }
        this.table.classList.remove('cg-resizing')
      }
      _grip.setPointerCapture(event.pointerId)
      const _move = (moveEvent: PointerEvent) => {
        const _dx = moveEvent.clientX - _startX
        if (!_dragging) {
          if (Math.abs(_dx) < 4) return
          _startDrag()
        }
        _width = Math.max(_min, Math.round(_startW + _dx))
        th.style.width = `${_width}px`
        th.style.minWidth = `${_width}px`
      }
      const _onPointerUp = (upEvent: PointerEvent) => {
        _grip.removeEventListener('pointermove', _move)
        _grip.removeEventListener('pointerup', _onPointerUp)
        _grip.removeEventListener('pointercancel', _onPointerUp)
        if (_dragging) {
          _release()
          _lastTap = 0
          if (upEvent.type === 'pointerup' && Math.abs(_width - _startW) >= 2) {
            this.fitted.dragged.add(column.key)
            this.handlers.resizeEnd(column, _width, _others)
          } else {
            // 제자리에 놓았거나 끌기가 끊김: 처음 폭으로
            ;[th.style.width, th.style.minWidth] = _own
          }
          return
        }
        // 끌지 않고 뗌 = 누름. 마우스 두 번 누름은 브라우저 dblclick으로 맞춘다(아래).
        // 손가락·펜은 dblclick이 안 오기도 해서 짧은 사이 두 번 탭을 직접 센다
        if (upEvent.type !== 'pointerup' || upEvent.pointerType === 'mouse') return
        const _now = upEvent.timeStamp
        if (_now - _lastTap < 400) {
          _lastTap = 0
          this.handlers.resizeEnd(column, this.computeFitWidth(th, column), _others)
        } else {
          _lastTap = _now
        }
      }
      _grip.addEventListener('pointermove', _move)
      _grip.addEventListener('pointerup', _onPointerUp)
      _grip.addEventListener('pointercancel', _onPointerUp)
    })
    let _lastTap = 0
    // 마우스 더블클릭 = 내용에 맞춤. 머리글로 올라가 다른 동작(정렬 등)이 되지 않게 막는다
    _grip.addEventListener('dblclick', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.handlers.resizeEnd(column, this.computeFitWidth(th, column), _otherWidths(this.columnHeads.indexOf(th)).others)
    })
    return _grip
  }

  /**
   * 내용에 맞춤 너비: 그 컬럼의 모든 행 글자(안 그린 행 포함)와 머리글 글자를 재고,
   * 그려진 칸의 요소(호스트 JSX·render)도 실제 폭을 잰다. 최소 minWidth, 최대 maxFitWidth
   */
  private computeFitWidth(th: HTMLTableCellElement, column: CombGridColumn<R>): number {
    return this.computeFitWidths([{ th, column }], false)[0]
  }

  fitWidth(key: string): number | null {
    const _index = this.lastRender?.visible.findIndex((c) => c.key === key) ?? -1
    const _th = this.columnHeads[_index]
    if (_index < 0 || !_th || this.isCardMode || !this.wrap.clientWidth) return null
    return this.computeFitWidth(_th, this.lastRender!.visible[_index])
  }

  /** 한 줄로 보기에서 잰 폭 (컬럼 키 → px). dragged = 켠 뒤 사용자가 끌어 정한 컬럼(그 폭을 둔다) */
  private fitted = { epoch: -1, look: '', rows: null as R[] | null, needs: new Map<string, number>(), dragged: new Set<string>(), isPending: false }
  private fitFrame = 0

  /**
   * 한 줄로 보기: 글자가 한 줄에 들어가지 않는 컬럼만 최대 폭까지 늘린다. 다시 그리지 않고 머리글 칸 폭만 바꾼다.
   * 같은 epoch에서 행이 바뀌면(쪽 넘김·편집) 늘리기만 해서 폭이 흔들리지 않게 한다
   */
  private applyFit(isLate = false): void {
    const _state = this.lastRender?.state
    const _fit = this.fitted
    _fit.isPending = false
    if (!_state?.display.fit) {
      _fit.epoch = -1
      _fit.needs.clear()
      _fit.dragged.clear()
      return
    }
    if (this.isCardMode) return
    if (!this.wrap.clientWidth) {
      _fit.isPending = true
      return
    }
    const _vars = _state.appearanceVars
    const _look = [_vars['--cg-head-font-family'], _vars['--cg-font-size'], _vars['--cg-head-font-size'], _vars['--cg-head-weight'], _vars['--cg-body-weight'], _vars['--cg-font-family'], _vars['--cg-cell-padding'], _state.maxFitWidth, _state.display.empty, _state.display.date, _state.tree?.flat].join('|')
    const _isFresh = _fit.epoch !== _state.display.fit.epoch || _fit.look !== _look
    if (_isFresh) _fit.needs.clear()
    // 끌어 정한 폭을 지운 컬럼(손잡이 두 번 누름 뒤 기본으로, 모두 처음으로 등)은 다시 맞춘다
    for (const _resolved of this.resolvedVisible) if (_resolved.ownWidth === undefined) _fit.dragged.delete(_resolved.column.key)
    const _isChanged = _isFresh || _fit.rows !== _state.rows
    _fit.epoch = _state.display.fit.epoch
    _fit.look = _look
    _fit.rows = _state.rows
    const _targets = this.resolvedVisible
      .map((resolved, i) => ({ column: resolved.column, width: resolved.width, th: this.columnHeads[i] }))
      .filter((t) => t.th && t.column.type !== 'check' && t.column.type !== 'radio' && t.column.resizable !== false && !_fit.dragged.has(t.column.key))
    const _toMeasure = _targets.filter((t) => _isChanged || !_fit.needs.has(t.column.key) || (isLate && !!t.column.render))
    this.computeFitWidths(_toMeasure, true).forEach((width, i) => {
      const _key = _toMeasure[i].column.key
      _fit.needs.set(_key, Math.max(width, _fit.needs.get(_key) ?? 0))
    })
    for (const target of _targets) {
      const _need = _fit.needs.get(target.column.key)!
      const _width = typeof target.width === 'number' ? Math.max(target.width, _need) : _need
      if (typeof target.width === 'number') target.th.style.width = `${_width}px`
      target.th.style.minWidth = `${_width}px`
    }
  }

  /** 호스트가 나중에 채우는 칸(React·Vue)이 있으면 다음 그림 때 한 번 더 잰다 */
  private queueFit(): void {
    if (this.fitFrame || !this.lastRender?.state.display.fit || !this.lastRender.visible.some((c) => c.render)) return
    this.fitFrame = requestAnimationFrame(() => {
      this.fitFrame = 0
      this.applyFit(true)
    })
  }

  /** 여러 컬럼의 맞춤 폭. isQuick이면 긴 글자만 골라 재고, 글자뿐인 칸은 그려진 상자를 재지 않는다 */
  private computeFitWidths(targets: { th: HTMLTableCellElement; column: CombGridColumn<R> }[], isQuick: boolean): number[] {
    if (!targets.length) return []
    const _cells = targets.map(({ th }) => [...this.table.querySelectorAll<HTMLTableCellElement>(`tbody > tr:is(.cg-row, .cg-row-group) > td[data-col="${th.dataset.col}"], thead > tr.cg-keep > td[data-col="${th.dataset.col}"], tfoot > tr > td[data-col="${th.dataset.col}"]`)])
    const _isTotal = (td: HTMLTableCellElement) => td.classList.contains('cg-group-sum') || !!td.closest('tfoot')
    const _measured = isQuick
      ? _cells.map((tds, i) => {
          // 합계 칸은 맨 뒤에 있어서, 행 칸 수를 자를 때 같이 빠지지 않게 따로 둔다
          const _totals = tds.filter(_isTotal)
          const _drawn = tds.filter((td) => !_isTotal(td) && (targets[i].column.render || td.firstElementChild))
          return [..._drawn.slice(0, FIT_CELL_LIMIT), ..._totals]
        })
      : _cells
    // 줄바꿈을 끄는 것은 한 번에: 컬럼마다 껐다 켜면 그때마다 표를 다시 배치한다
    this.table.classList.add('cg-fit-measuring')
    for (const _tds of _measured) for (const _td of _tds) _td.classList.add('cg-fit-cell')
    const _result = targets.map(({ th, column }, i) => this.measureColumn(th, column, _cells[i], _measured[i], isQuick))
    for (const _tds of _measured) for (const _td of _tds) _td.classList.remove('cg-fit-cell')
    this.table.classList.remove('cg-fit-measuring')
    return _result
  }

  private measureColumn(th: HTMLTableCellElement, column: CombGridColumn<R>, tds: HTMLTableCellElement[], measured: HTMLTableCellElement[], isQuick: boolean): number {
    const _context = (TableView.measureCanvas ??= document.createElement('canvas')).getContext('2d')
    // 본문 칸 + 합계 행 칸 (합계가 본문 값보다 길 수 있다)
    const _sample = tds.find((td) => td.classList.contains('cg-td')) ?? null
    const _cellStyle = getComputedStyle(_sample ?? th)
    const _cellExtra = parseFloat(_cellStyle.paddingLeft) + parseFloat(_cellStyle.paddingRight) + parseFloat(_cellStyle.borderLeftWidth) + parseFloat(_cellStyle.borderRightWidth)
    let _content = 0
    if (_context) {
      _context.font = canvasFontOf(_cellStyle)
      // 작은 선은 글자가 없으니 그려진 그림만 잰다
      const _all = column.spark ? [] : this.handlers.columnTexts(column, isQuick ? FIT_ROW_LIMIT : undefined)
      // 직접 그리는 칸이 값과 다른 글자(주소 대신 "열기" 링크 등)를 보이면 값의 길이는 상관없다: 그려진 칸만 잰다
      const _known = column.render ? new Set(_all) : null
      const _texts = !_known || measured.some((td) => !!td.textContent?.trim() && _known.has(td.textContent.trim())) ? _all : []
      const _lines = isQuick ? longestLines(_texts, FIT_TEXT_LIMIT) : _texts.flatMap((t) => t.split('\n'))
      for (const _line of _lines) _content = Math.max(_content, _context.measureText(_line).width)
    }
    // 그려진 칸(호스트 JSX·render의 배지·링크·여러 조각): 그 칸만 잠깐 줄바꿈을 끄고 내용 전체가 차지하는 폭을 잰다.
    // 요소의 scrollWidth는 <span> 같은 줄 안 요소에서 늘 0이라 쓰면 배지 하나 폭만 잡힌다
    if (measured.length) {
      const _range = document.createRange()
      // 글자는 글자 상자, 배지·단추·그림 같은 덩어리(inline-block 등)는 그 상자. 블록 요소(폭 100% 등)는 상자 대신 안을 본다
      const _collect = (node: Node, out: DOMRect[]) => {
        for (const _child of node.childNodes) {
          if (_child.nodeType === Node.TEXT_NODE) {
            if (!_child.textContent?.trim()) continue
            _range.selectNodeContents(_child)
            out.push(..._range.getClientRects())
          } else if (_child instanceof Element) {
            const _display = getComputedStyle(_child).display
            if (_display === 'none') continue
            if (_display.startsWith('inline-') || _child.matches('img, svg, button, input, select, textarea')) out.push(_child.getBoundingClientRect())
            else _collect(_child, out)
          }
        }
      }
      for (const _td of measured) {
        const _rects: DOMRect[] = []
        _collect(_td, _rects)
        if (!_rects.length) continue
        const _left = Math.min(..._rects.map((r) => r.left))
        const _right = Math.max(..._rects.map((r) => r.right))
        _content = Math.max(_content, _right - _left)
      }
    }
    // 머리글: 제목 글자 + 정렬 표시·필수 * 자리
    const _headStyle = getComputedStyle(th)
    let _head = 0
    if (_context) {
      _context.font = canvasFontOf(_headStyle)
      _head = _context.measureText(column.title).width + (this.lastRender?.state.sortableOf(column) ? 16 : 0) + (th.classList.contains('cg-required') ? 14 : 0)
    }
    const _headExtra = parseFloat(_headStyle.paddingLeft) + parseFloat(_headStyle.paddingRight) + parseFloat(_headStyle.borderLeftWidth) + parseFloat(_headStyle.borderRightWidth)
    // 바깥 폭 → style.width(안쪽 너비) 값으로
    const _width = Math.ceil(Math.max(_content + _cellExtra, _head + _headExtra) + 2 - _headExtra)
    const _max = column.maxFitWidth ?? this.lastRender?.state.maxFitWidth ?? 600
    return Math.max(column.minWidth ?? 40, Math.min(_max, _width))
  }

  private buildBody(state: ViewState<R>, visible: CombGridColumn<R>[]): HTMLTableSectionElement {
    const _tbody = document.createElement('tbody')
    if (isBlankTable(state) && state.loading) {
      this.buildSkeleton(_tbody, visible.length)
      return _tbody
    }
    if (isBlankTable(state)) {
      const _td = _tbody.insertRow().insertCell()
      _td.colSpan = Math.max(1, visible.length + this.lead)
      _td.className = ['cg-empty', state.emptyClassName].filter(Boolean).join(' ')
      // 넓은 표(가로 스크롤)에서도 보이는 자리 가운데에: 보이는 폭만큼의 상자를 왼쪽에 붙인다
      const _box = document.createElement('div')
      _box.className = 'cg-empty-box'
      _box.textContent = state.emptyText
      if (this.scroll.clientWidth > 0) _box.style.width = `${this.scroll.clientWidth - 2}px`
      _td.appendChild(_box)
      return _tbody
    }
    return _tbody // 행은 drawTable이 그릴 범위만 넣는다
  }

  /** 행 하나 그리기 */
  private buildRow(state: ViewState<R>, visible: CombGridColumn<R>[], row: R, rowIndex: number): HTMLTableRowElement {
      const _rowKey = state.rowKeyOf(row)
      const _tr = document.createElement('tr')
      const _selected = state.selection.mode !== 'none' && state.selection.isSelected(_rowKey)
      const _status = state.edit?.statusOf(_rowKey, row)
      _tr.className = ['cg-row', rowIndex % 2 ? 'cg-even' : 'cg-odd', _selected ? 'cg-selected' : '', _status ? `cg-${_status}` : '', state.struck.has(_rowKey) ? 'cg-struck' : '', state.rowClassName?.(row)].filter(Boolean).join(' ')
      _tr.dataset.row = String(rowIndex)
      _tr.dataset.key = _rowKey
      _tr.setAttribute('aria-rowindex', String(this.lineOfRow(rowIndex) + 1 + this.headRowCount)) // 머리글 줄이 1(묶음 머리글이면 1·2)
      if (state.selection.mode !== 'none') _tr.setAttribute('aria-selected', String(_selected))
      const _treeKey = state.tree ? this.treeColumnKey(state, visible) : ''
      if (state.tree && !state.tree.flat) {
        _tr.dataset.level = String(state.tree.levelOf(_rowKey))
        if (state.tree.levelOf(_rowKey)) _tr.classList.add('cg-tree-child')
      }
      if (state.rowNumbers) {
        const _number = _tr.appendChild(this.buildNumberCell('td', '', String(state.rowPick?.numbers?.[rowIndex] ?? state.rowNumbers.offset + rowIndex + 1)))
        if (state.aligns.valign) _number.style.verticalAlign = state.aligns.valign
      }
      visible.forEach((column, colIndex) => {
        const _td = _tr.insertCell()
        _td.className = ['cg-td', column.className, column.cellClassName].filter(Boolean).join(' ')
        _td.dataset.col = String(colIndex)
        _td.tabIndex = -1
        if (this.sizedKeys.has(column.key)) _td.classList.add('cg-sized')
        if (column.action) _td.classList.add('cg-action')
        if (column.type === 'check' || column.type === 'radio') {
          _td.classList.add('cg-select-cell')
          const _box = document.createElement('input')
          _box.type = column.type === 'check' ? 'checkbox' : 'radio'
          if (column.type === 'radio') _box.name = state.selection.name
          _box.checked = _selected
          _box.disabled = !state.selection.isSelectable(row)
          if (_box.disabled) _td.classList.add('cg-disabled')
          _box.setAttribute('aria-label', state.texts.selectRow)
          _td.appendChild(_box)
          return
        }
        if (column.label) _td.dataset.label = column.label
        paintFormat(_td, column)
        const _align = this.cellAlign(state, column)
        if (_align) _td.style.textAlign = _align
        const _valign = column.valign ?? state.aligns.valign
        if (_valign) _td.style.verticalAlign = _valign
        if (state.aligns.mergedTop && !column.valign) _td.classList.add('cg-merged-top')
        const _editable = !!state.edit && state.edit.canEdit(row, column)
        if (_editable) _td.classList.add('cg-editable')
        const _error = state.edit?.errorOf(_rowKey, column.key)
        if (_error) {
          _td.classList.add('cg-invalid')
          _td.title = _error
          _td.setAttribute('aria-invalid', 'true')
        }
        const _treeSum = state.tree && column.treeSum ? state.tree.sumOf(row, column) : undefined
        // 한 줄로 자르면 칸 자체가, 두세 줄이면 칸 안의 상자가 글자를 자른다
        const _lines = this.linesOf(state, column)
        let _content: HTMLElement = _td
        if (_lines === 1) _td.classList.add('cg-clip')
        else if (_lines > 1) {
          _content = document.createElement('div')
          _content.className = 'cg-lines'
          _content.style.setProperty('-webkit-line-clamp', String(_lines))
          _td.appendChild(_content)
        }
        if (column.render) {
          const _rendered = column.render({ row, rowKey: _rowKey, rowIndex, column: column, cell: _td, content: _content, rowLabel: () => state.rowLabelOf?.(row) ?? '', locale: state.locale })
          if (typeof _rendered === 'string') _content.textContent = _rendered
          else if (_rendered instanceof Node) _content.appendChild(_rendered)
        } else if (_treeSum !== undefined) {
          // 트리 합계 칸: 자식이 있는 행은 합계 (보기용, 못 고침)
          _content.textContent = formatValue(column as CombGridColumn<AnyRow>, _treeSum)
          _td.classList.add('cg-tree-sum')
        } else if (isImageColumn(column)) {
          _td.classList.add('cg-image-cell')
          fillImages(state, _content, row, _rowKey, column, 'table')
        } else if (column.spark) {
          _td.classList.add('cg-spark-cell')
          fillSpark(_content, cellValue(column, row), column.spark)
        } else {
          const _value = cellValue(column, row)
          const _bool = column.editor === 'checkbox' ? boolOf(column as CombGridColumn<AnyRow>, _value) : null
          if (column.editor === 'checkbox' && (_bool !== null || isBlank(_value))) {
            const _box = document.createElement('input')
            _box.type = 'checkbox'
            _box.className = 'cg-bool'
            _box.checked = _bool === true
            _box.disabled = !_editable
            _box.tabIndex = -1
            _box.setAttribute('aria-label', column.title)
            _td.classList.add('cg-bool-cell')
            _td.appendChild(_box)
          } else {
            const _display = state.display
            const _text = displayText(column as CombGridColumn<AnyRow>, _value, { empty: _display.empty, date: _display.date })
            _content.textContent = _text
            // 줄바꿈이 있는 값은 줄을 나눠 보인다 (한 줄로 자르는 칸은 빼고)
            if (_lines !== 1 && _text.includes('\n')) _content.classList.add('cg-breaks')
            if (_display.empty && _text === _display.empty && isBlank(_value)) _td.classList.add('cg-empty-mark')
            else if (column.link) wrapLink(_content, column, row)
            if ((numberIn(column as CombGridColumn<AnyRow>, _value) ?? 0) < 0) _td.classList.add('cg-negative')
          }
        }
        const _bar = barOptionsOf(column)
        if (_bar) paintBar(_td, barSpanOf(_treeSum ?? numberOf(column, row), state.barScaleOf(column)), _bar)
        if (state.tree && column.key === _treeKey) this.decorateTreeCell(state, _td, row, _rowKey, !column.render)
      })
      return _tr
  }

  private toggleGroupOf(box: HTMLElement): void {
    const _group = this.lastRender?.state.groups?.find((g) => g.key === box.dataset.group)
    if (_group) this.handlers.groupToggle(_group.path)
  }

  private handleClick(event: MouseEvent): void {
    if (!this.lastRender) return
    const _target = event.target as Element | null
    if (_target?.closest('.cg-resize')) return
    // 묶음 제목 줄: 어디를 눌러도 접고 펼친다
    const _groupRow = _target?.closest<HTMLElement>('tr.cg-row-group')
    if (_groupRow && this.table.contains(_groupRow)) {
      this.toggleGroupOf(_groupRow)
      return
    }
    // 트리 ▸/▾: 펼치기·접기만 (행 누름·편집으로 이어지지 않게)
    const _treeToggle = _target?.closest('.cg-tree-toggle')
    if (_treeToggle && this.table.contains(_treeToggle)) {
      const _key = (_treeToggle.closest('tr') as HTMLElement | null)?.dataset.key
      if (_key) this.handlers.treeToggle(_key)
      return
    }
    // 머리글을 끌어 옮긴 직후의 누름은 정렬로 보지 않는다
    if (this.suppressHeadClick && _target?.closest('thead')) {
      this.suppressHeadClick = false
      return
    }
    const _selectTh = _target?.closest('th.cg-select') as HTMLElement | null
    if (_selectTh && this.table.contains(_selectTh)) {
      const _box = _selectTh.querySelector('input')
      if (_box && !_box.disabled) this.handlers.selectAll(event)
      return
    }
    const _th = _target?.closest('th.cg-sortable') as HTMLElement | null
    if (_th && this.table.contains(_th)) {
      const _column = this.lastRender.visible[Number(_th.dataset.col)]
      if (_column) this.handlers.headerClick(_column, event)
      return
    }
    const _td = _target?.closest('td.cg-td') as HTMLElement | null
    const _tr = _td?.parentElement as HTMLElement | null
    if (!_td || !_tr || !this.table.contains(_td)) return
    // Alt+누름은 복사(누를 때 이미 함): 행 누름(글 열기)·링크 내려받기로 이어지지 않게
    if (event.altKey && !event.ctrlKey && !event.metaKey && this.lastPointer === 'mouse') {
      event.preventDefault()
      return
    }
    const _row = this.lastRender.state.rows[Number(_tr.dataset.row)]
    const _column = this.lastRender.visible[Number(_td.dataset.col)]
    if (_row === undefined || !_column) return
    if (this.editing?.td === _td) return
    // 링크 컬럼: 글자를 누르면 링크만 연다 (행 누름으로 이어지지 않게). Shift+누름과 끌기는 범위 고르기
    if ((_target as Element).closest('a.cg-link')) {
      if (this.lastPointer === 'mouse' && (event.shiftKey || this.isRangeDragged)) event.preventDefault()
      return
    }
    // 마우스는 누를 때(pointerdown) 이미 활성·범위를 정했다. Shift+누름은 범위 넓히기만
    if (this.lastPointer === 'mouse' && event.shiftKey && !_td.classList.contains('cg-select-cell') && !this.lastRender.state.rowSelectClick) return
    if (this.lastPointer !== 'mouse' || _td.tabIndex !== 0) this.setActive(_td as HTMLTableCellElement, false)
    // 단추 칸: 단추를 누르면 그 동작만, 빈 곳은 아무것도 (행 누름 = 글 열기로 이어지지 않게)
    const _button = (_target as Element).closest('button[data-cg-button]') as HTMLButtonElement | null
    if (_button && _td.contains(_button)) {
      if (!_button.disabled) {
        this.markButton(_td as HTMLTableCellElement, this.buttonsIn(_td).indexOf(_button))
        this.handlers.buttonPress(_row, _tr.dataset.key!, _column, _button.dataset.cgButton!, event)
      }
      return
    }
    if (_column.type === 'button') return
    if ((_target as Element).closest('button[data-cg-image]')) {
      this.handlers.imagePress(_row, _tr.dataset.key!, _column, event)
      return
    }
    // 값 체크박스 (editor: checkbox)
    if ((_target as Element).classList?.contains('cg-bool')) {
      if (this.canEditTd(_td)) this.toggleBool(_td as HTMLTableCellElement)
      return
    }
    // 고칠 수 있는 칸: 손가락 탭은 바로, 마우스는 두 번 누름(dblclick)이고 편집 모드에서는 한 번
    // 칸 안 링크·버튼(호스트 JSX)을 누르면 그 동작만 하고 편집창은 열지 않는다 (편집은 칸 빈 곳·Enter·F2·바로 입력)
    const _isHostControl = !!(_target as Element).closest(HOST_CONTROLS)
    const _isTap = this.lastPointer === 'touch' || this.lastPointer === 'pen'
    const _isOneClick = !!this.lastRender.state.editMode?.oneClick
    if (!_isHostControl && this.canEditTd(_td) && !this.isBoolTd(_td) && (_isTap || (_isOneClick && !this.isRangeDragged && !event.shiftKey && !event.ctrlKey && !event.metaKey))) {
      this.startEdit(_td as HTMLTableCellElement, undefined, !_isTap)
      if (_isOneClick) return // 편집 모드에서 고치려고 누른 것: 행 누름(글 열기)으로 이어지지 않게
    }
    // 선택 칸은 행 누름(글 열기)으로 이어지지 않는다 (선택 누름이 셀 누름을 가로채지 않게)
    if (_td.classList.contains('cg-select-cell')) {
      if (!_td.classList.contains('cg-disabled')) this.handlers.select(_row, _tr.dataset.key!, event)
      return
    }
    const _rowKey = _tr.dataset.key!
    this.handlers.cellClick(_row, _rowKey, _column, event)
    // 손가락은 올릴 수 없으니 잘린 칸을 한 번 누르면 전체 글자 (누름 처리로 다시 그렸을 수 있어 칸을 새로 찾는다)
    if (this.lastPointer !== 'mouse' && !_isHostControl) {
      const _now = this.tdOf({ rowKey: _rowKey, colKey: _column.key })
      if (_now) this.showTip(_now)
    }
  }
}

/** 칸의 안쪽 너비 (바깥 폭 - 좌우 여백·테두리): th.style.width에 넣는 값과 같은 기준. 바깥 폭으로 재는 칸(border-box)이면 바깥 폭 */
function contentWidthOf(cell: HTMLElement): number {
  const _style = getComputedStyle(cell)
  if (_style.boxSizing === 'border-box') return cell.getBoundingClientRect().width
  return cell.getBoundingClientRect().width - parseFloat(_style.paddingLeft) - parseFloat(_style.paddingRight) - parseFloat(_style.borderLeftWidth) - parseFloat(_style.borderRightWidth)
}
