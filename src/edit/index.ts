/**
 * CombGrid 편집 모드 진입점 `comb-grid/edit`: 평소에는 보기만 하다가 켜고 고쳐서 한꺼번에 저장하는 표.
 *
 *   import { CombGrid } from 'comb-grid'
 *   import { edit } from 'comb-grid/edit'
 *   new CombGrid(el, {
 *     rowKey: 'id', rows, columns,
 *     plugins: [edit({ rowEdit: true, columnAdd: true, onSave: (changes) => api.save(changes) })],
 *   })
 *
 * - 툴바에 [편집 모드] 버튼이 생긴다. 켜면 셀을 한 번 눌러 고치고, 툴바 위에 편집 줄(긴 입력창과 [저장] [취소])이 나온다. 고친 것은 [저장]까지 모은다
 * - 어느 컬럼을 고칠 수 있는지는 본체와 같이 컬럼의 editable로 정한다. 플러그인을 넣지 않은 표는 본체의 간단한 편집 그대로다
 * - 코드로 켜고 끄고 저장하려면 editOf(grid)
 * - 본체(src/의 나머지)는 이 폴더를 import하지 않는다 (test/model.test.mjs가 검사)
 */
import type { CombGrid } from '../CombGrid.js'
import type { AnyRow, CombGridPlugin } from '../core/types.js'
import type { AddedColumn, AddedColumnType } from './addedColumns.js'
import { EditMode, type EditOptions } from './EditMode.js'

export type { AddedColumn, AddedColumnType } from './addedColumns.js'
export type { AddedColumnsReason } from './ColumnTools.js'
export type { EditChanges, EditOptions, EditSaveResult } from './EditMode.js'
export type { EditModeTexts } from './texts.js'

/** 플러그인 이름 (grid.hasPlugin(EDIT_PLUGIN)) */
export const EDIT_PLUGIN = 'edit'

/** 코드에서 편집 모드를 다루는 함수 */
export interface EditControl {
  isOn(): boolean
  /** 켠다. 이미 켜져 있거나 읽기 전용이면 false */
  start(): boolean
  /** 끈다. 저장하지 않은 것이 있으면 끄지 않고 false (먼저 save나 cancel) */
  stop(): boolean
  /**
   * 바뀐 것을 저장한다 ([저장] 버튼과 같다). 편집 모드는 켜진 채로 둔다. 바뀐 행에 틀린 셀이 있으면 그 셀로 옮기고 false,
   * onSave가 저장하지 못했다고 알려도 false. onSave가 던진 오류는 그대로 던진다. 어느 때나 고친 내용은 남는다
   */
  save(): Promise<boolean>
  /** 켰을 때(저장했으면 그때)로 되돌린다. 묻지 않는다. 편집 모드는 켜진 채로 둔다 */
  cancel(): boolean
  hasChanges(): boolean
  getAddedColumns(): AddedColumn[]
  /** 저장해 둔 목록으로 바꾼다 (onAddedColumnsChange는 부르지 않는다) */
  setAddedColumns(columns: AddedColumn[]): void
  /** 컬럼을 더하고 키를 돌려준다. after = 이 컬럼 바로 뒤 (null이면 맨 앞, 기본은 보이는 마지막 컬럼 뒤). 키를 안 주면 col1, col2 … */
  addColumn(column: { title: string; type?: AddedColumnType; key?: string; after?: string | null }): string
  /** 더한 컬럼의 이름을 바꾼다. 개발자가 정한 컬럼이면 false */
  renameColumn(key: string, title: string): boolean
  /** 더한 컬럼을 지운다. 행에 적은 값은 행에 그대로 남는다. 개발자가 정한 컬럼이면 false */
  removeColumn(key: string): boolean
}

/** 그리드 → 붙은 편집 모드 */
const modes = new WeakMap<object, EditMode<AnyRow>>()
/** 플러그인 → 만들 때 준 옵션 (다시 그리며 새로 만들어 넘기면 붙은 쪽이 새 옵션을 읽는다) */
const given = new WeakMap<object, EditOptions<AnyRow>>()

/** 편집 모드 플러그인 */
export function edit<R = AnyRow>(options: EditOptions<R>): CombGridPlugin<R> {
  const _plugin: CombGridPlugin<R> = {
    name: EDIT_PLUGIN,
    install(grid: CombGrid<R>, host: HTMLElement) {
      const _mode = new EditMode<R>(grid, host, options)
      modes.set(grid, _mode)
      grid.setEditMode(_mode)
      return () => {
        modes.delete(grid)
        _mode.destroy()
      }
    },
    update(next: CombGridPlugin<R>, grid: CombGrid<R>) {
      const _options = given.get(next)
      if (_options) modes.get(grid)?.setOptions(_options)
    },
  }
  given.set(_plugin, options)
  return _plugin
}

/** 이 그리드의 편집 모드. 플러그인을 넣지 않았으면 null */
export function editOf<R = AnyRow>(grid: CombGrid<R> | null | undefined): EditControl | null {
  const _mode = grid ? modes.get(grid) as EditMode<R> | undefined : undefined
  if (!_mode) return null
  const _columns = _mode.columnTools
  return {
    isOn: () => _mode.isOn(),
    start: () => _mode.start(),
    stop: () => _mode.stop(),
    save: () => _mode.save(),
    cancel: () => _mode.cancel(),
    hasChanges: () => _mode.hasChanges(),
    getAddedColumns: () => _columns.list(),
    setAddedColumns: (columns) => _mode.setAddedColumns(columns),
    addColumn: (column) => _columns.add(column),
    renameColumn: (key, title) => _columns.rename(key, title),
    removeColumn: (key) => _columns.remove(key),
  }
}
