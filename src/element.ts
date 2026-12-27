import { CombGrid } from './CombGrid.js'
import type { AnyRow, CombGridEvents, CombGridOptions } from './core/types.js'

/**
 * <comb-grid> 웹 컴포넌트: 핵심(CombGrid) 위의 얇은 층. 프레임워크 없이 HTML에서 쓴다.
 *
 *   <comb-grid id="list" row-key="id" settings-id="notice" card-view="600"></comb-grid>
 *   list.columns = [...]; list.rows = [...]
 *   list.addEventListener('rowclick', (e) => e.detail.row)
 *
 * - 속성(attribute): row-key, settings-id, sort-mode, card-view, max-height, height, striped, read-only, edit-mode, column-add, loading(목록을 불러오는 중)
 * - 프로퍼티: columns, rows, options(나머지 옵션 전부), grid(핵심 인스턴스: openColumnChooser·validate 등)
 * - 이벤트: 핵심 이벤트 이름을 소문자로 (rowclick, cellclick, sortchange, selectionchange, rowschange, paste, settingschange, freezechange, freezerowschange, viewchange, activecellchange, pagechange, filterchange, columnmove, markchange, treetoggle, treeviewchange, celldblclick, rowdblclick, celleditstart, celleditend, editmodechange, addedcolumnschange, cellchange, cellkeydown, cellcopy, columnresize)
 * - 그림자 DOM을 쓰지 않는다: comb-grid.css와 페이지 CSS가 그대로 먹는다
 */
export class CombGridElement<R = AnyRow> extends HTMLElement {
  static observedAttributes = ['row-key', 'settings-id', 'sort-mode', 'card-view', 'max-height', 'height', 'striped', 'read-only', 'edit-mode', 'column-add', 'loading', 'toolbar']

  private core: CombGrid<R> | null = null
  #columns: CombGridOptions<R>['columns'] = []
  #rows: R[] = []
  #options: Partial<CombGridOptions<R>> = {}

  /** 핵심 인스턴스 (붙기 전엔 null) */
  get grid(): CombGrid<R> | null {
    return this.core
  }

  get columns() { return this.#columns }
  set columns(column) { this.#columns = column ?? []; this.update({ columns: this.#columns }) }

  get rows(): R[] { return this.core ? this.core.getRows() : this.#rows }
  set rows(value: R[]) { this.#rows = value ?? []; this.update({ rows: this.#rows }) }

  /** 속성으로 못 넘기는 옵션 (함수 등). 넘긴 것만 바뀐다. columns·rows가 들어 있으면 그 프로퍼티에 넣은 것과 같다 */
  get options() { return this.#options }
  set options(value: Partial<CombGridOptions<R>>) {
    const { columns: _columns, rows: _rows, ..._rest } = value ?? {}
    this.#options = _rest as Partial<CombGridOptions<R>>
    if (_columns) this.#columns = _columns
    if (_rows) this.#rows = _rows
    this.update({ ...this.#options, ...(_columns ? { columns: _columns } : {}), ...(_rows ? { rows: _rows } : {}) })
  }

  connectedCallback(): void {
    if (this.core) return
    // 컬럼이 아직 없어도 만든다 (나중에 columns를 넣으면 그린다)
    this.core = new CombGrid<R>(this, { ...this.readAttributes(), ...this.#options, columns: this.#columns, rows: this.#rows } as CombGridOptions<R>)
    const _names: (keyof CombGridEvents<R>)[] = ['rowClick', 'cellClick', 'buttonClick', 'upload', 'imageError', 'sortChange', 'selectionChange', 'rowsChange', 'paste', 'settingsChange', 'freezeChange', 'freezeRowsChange', 'pinRightChange', 'rowPickChange', 'rowKeepChange', 'viewChange', 'activeCellChange', 'pageChange', 'filterChange', 'searchChange', 'columnMove', 'markChange', 'treeToggle', 'treeViewChange', 'groupChange', 'groupToggle','cellDblClick', 'rowDblClick', 'cellEditStart', 'cellEditEnd', 'editModeChange', 'addedColumnsChange', 'cellChange', 'cellKeyDown', 'cellCopy', 'columnResize']
    for (const _name of _names) {
      this.core.on(_name, (detail) => {
        if (_name === 'rowsChange') this.#rows = (detail as CombGridEvents<R>['rowsChange']).rows
        // 문서에서 떼었다 다시 붙이면 새로 만들므로 더한 컬럼도 기억한다
        if (_name === 'addedColumnsChange') this.#options = { ...this.#options, addedColumns: (detail as CombGridEvents<R>['addedColumnsChange']).columns }
        this.dispatchEvent(new CustomEvent(_name.toLowerCase(), { detail, bubbles: true }))
      })
    }
  }

  disconnectedCallback(): void {
    this.core?.destroy()
    this.core = null
  }

  attributeChangedCallback(name: string): void {
    // .options가 속성보다 앞선다 (붙을 때와 같은 순서). 안 그러면 속성 하나만 바꿔도 .options로 준 값이 풀린다.
    // 속성을 지우면 그 옵션도 지운다 (sort-mode → sortMode)
    const _option = name.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())
    this.update({ [_option]: undefined, ...this.readAttributes(), ...this.#options })
  }

  private update(patch: Partial<CombGridOptions<R>>): void {
    this.core?.setOptions(patch)
  }

  private readAttributes(): Partial<CombGridOptions<R>> {
    const _options: Partial<CombGridOptions<R>> = {}
    const _readAttribute = (n: string) => this.getAttribute(n)
    const _toNumber = (v: string | null) => (v === null ? undefined : /^\d+$/.test(v) ? Number(v) : v)
    if (_readAttribute('row-key') !== null) _options.rowKey = _readAttribute('row-key')!
    if (_readAttribute('settings-id') !== null) _options.settingsId = _readAttribute('settings-id')!
    if (_readAttribute('sort-mode') !== null) _options.sortMode = _readAttribute('sort-mode') as CombGridOptions<R>['sortMode']
    if (_readAttribute('card-view') !== null) _options.cardView = _readAttribute('card-view') === '' ? true : Number(_readAttribute('card-view'))
    if (_readAttribute('max-height') !== null) _options.maxHeight = _toNumber(_readAttribute('max-height'))
    if (_readAttribute('height') !== null) _options.height = _toNumber(_readAttribute('height'))
    // 줄무늬는 기본 켬: striped="false"일 때만 끔 (속성이 없으면 기본값 그대로)
    _options.striped = this.hasAttribute('striped') ? _readAttribute('striped') !== 'false' : undefined
    _options.readOnly = this.hasAttribute('read-only')
    _options.editMode = this.hasAttribute('edit-mode')
    _options.columnAdd = this.hasAttribute('column-add')
    _options.loading = this.hasAttribute('loading')
    // toolbar (빈 값 = 컬럼 단추) 또는 toolbar="columns"
    _options.toolbar = this.hasAttribute('toolbar') ? (_readAttribute('toolbar') ? (_readAttribute('toolbar')!.split(/[\s,]+/).filter(Boolean) as CombGridOptions<R>['toolbar']) : true) : undefined
    return _options
  }
}

/** <comb-grid> 등록 (이미 있으면 그대로) */
export function defineCombGridElement(tag = 'comb-grid'): void {
  if (typeof customElements !== 'undefined' && !customElements.get(tag)) customElements.define(tag, CombGridElement)
}
