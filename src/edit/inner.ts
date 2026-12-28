import type { CombGrid } from '../CombGrid.js'
import type { AnyRow, CellAddress, CellError, CombGridColumn, CombGridOptions, GridSettings, RowsChangeReason, SortItem } from '../core/types.js'
import type { View } from '../view/TableView.js'

/** 그리드 안쪽 (같은 패키지라 이름을 안다). 편집 모드가 쓰는 것만 */
export interface Inner<R = AnyRow> {
  options: CombGridOptions<R>
  sourceColumns: CombGridColumn<R>[]
  settings: GridSettings | null
  view: View<R> & {
    lastRender: { visible: CombGridColumn<R>[]; state: { display: { enterMove: 'down' | 'right' | 'stay' } } } | null
  }
  openWindows: Set<() => void>
  images: { clear(): void; pendingErrors(): CellError[] }
  /** 칸 오류: 행 키 + \u0000 + 컬럼 키 → 문구 */
  errors: Map<string, string>
  baseline: Map<string, R>
  undoStack: R[][]
  redoStack: R[][]
  activeCell: CellAddress | null
  cellAnchor: CellAddress | null
  arrangedRows: R[]
  filteredRows: R[]
  /** 행 묶음 (묶지 않았으면 null) */
  grouped: unknown
  isDestroyed: boolean
  rowKeyOf(row: R): string
  canEdit(row: R, column: CombGridColumn<R>): boolean
  textOf(row: R, column: CombGridColumn<R>): string
  copyTextOf(row: R, column: CombGridColumn<R>): string
  expand(columns: CombGridColumn<R>[]): CombGridColumn<R>[]
  saveSettings(settings: GridSettings): void
  changeSort(sort: SortItem[]): void
  addRowsNear(keys: string[], place: 'below' | 'above' | 'copy'): R[]
  applyRows(next: R[], reason: RowsChangeReason, before?: R[], moved?: Map<string, string>): void
  checkRows(rows: R[]): CellError[]
  rowsInOrder(): R[]
  showInvalid(list: CellError[]): CellError[]
  isBlankRow(row: R): boolean
  resetBaseline(): void
  pruneErrors(): void
  render(): void
}

export const innerOf = <R>(grid: CombGrid<R>) => grid as unknown as Inner<R>
