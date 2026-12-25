import { camelize, defineComponent, h, onMounted, onUnmounted, onUpdated, ref, shallowRef, Teleport, toRaw, type PropType, type VNode } from 'vue'
import { CombGrid as Core } from '../CombGrid.js'
import type { AnyRow, CombGridColumn, CombGridOptions } from '../core/types.js'

/**
 * CombGrid Vue 3 부품. 핵심(comb-grid)을 감싼 얇은 층이다 (React 부품과 같은 방식).
 *
 *   <CombGrid :columns="columns" v-model:rows="rows" row-key="id" :read-only="true" @row-click="open">
 *     <template #cell-status="{ row }"><MyBadge :value="row.status" /></template>
 *   </CombGrid>
 *
 * - columns·rows 말고 옵션은 속성으로 그대로 준다 (row-key → rowKey). 값 없는 속성(read-only)은 true.
 * - 이벤트는 핵심 옵션의 onXxx와 같은 이름: @rows-change = onRowsChange, @row-click = onRowClick …
 * - v-model:rows: 편집하면 update:rows로 새 행을 돌려준다.
 * - 셀에 Vue 부품을 넣으려면 슬롯 #cell-<컬럼 키>="{ row, rowKey }".
 * - 툴바 왼쪽에 제목·업무 단추를 넣으려면 슬롯 #toolbar-start.
 * - 핵심 인스턴스: ref로 받아 getGrid(), 또는 :grid-ref="(grid) => …".
 * - 부모가 다시 그려도 바뀐 값만 핵심에 넘긴다 (rows·columns는 같은 배열이면 넘기지 않음).
 */

interface PortalItem {
  key: string
  cell: HTMLElement
  row: unknown
  rowKey: string
}

type Input = Record<string, unknown>

/** 글자를 받는 옵션: ''를 true로 바꾸지 않는다 */
const TEXT_OPTIONS = new Set(['rowKey', 'emptyText', 'emptyClassName', 'tableClassName', 'toolbarStart', 'settingsId', 'appearanceGroup', 'locale', 'theme', 'groupBy', 'height', 'maxHeight', 'rowsVersion'])

/** Vue 반응형 프록시를 벗긴다: 행 1만 건을 프록시로 넘기면 느리고, 편집 뒤 돌려받은 배열과 같은지 비교할 수 없다 */
const unwrap = <T>(value: T): T => (value && typeof value === 'object' ? toRaw(value) : value)

export const CombGrid = defineComponent({
  name: 'CombGrid',
  inheritAttrs: false,
  props: {
    columns: { type: Array as PropType<CombGridColumn<AnyRow>[]>, required: true },
    rows: { type: Array as PropType<AnyRow[]>, default: undefined },
  },
  emits: ['update:rows'],
  setup(props, { attrs, slots, expose, emit }) {
    const _host = ref<HTMLDivElement | null>(null)
    let _grid: Core<AnyRow> | null = null
    let _pending: PortalItem[] = []
    const _portals = shallowRef<PortalItem[]>([])
    let _last: Input = {}
    let _columnCache: { source: unknown; slotKeys: string; core: CombGridColumn<AnyRow>[] } | null = null

    /** 슬롯이 있는 컬럼은 render로 칸 DOM을 받아 Teleport로 그린다 */
    const _toCoreColumns = (columns: CombGridColumn<AnyRow>[]): CombGridColumn<AnyRow>[] => {
      const _slotKeys = Object.keys(slots).filter((n) => n.startsWith('cell-')).sort().join('|')
      if (_columnCache && _columnCache.source === columns && _columnCache.slotKeys === _slotKeys) return _columnCache.core
      const _core = columns.map((column): CombGridColumn<AnyRow> => {
        if (!slots[`cell-${column.key}`]) return column
        return {
          ...column,
          render: (context) => {
            _pending.push({ key: `${context.rowKey}\u0000${column.key}`, cell: context.content ?? context.cell, row: context.row, rowKey: context.rowKey })
          },
        }
      })
      _columnCache = { source: columns, slotKeys: _slotKeys, core: _core }
      return _core
    }

    /** 슬롯 #toolbar-start를 그려 넣을 상자 (핵심이 툴바 안으로 옮긴다). 서버에서 그릴 때는 document가 없어 화면에 붙은 뒤에만 만든다 */
    const _startBox = shallowRef<HTMLElement | null>(null)
    const _getStartBox = (): HTMLElement => {
      if (!_startBox.value) {
        const _box = document.createElement('div')
        _box.style.display = 'contents'
        _startBox.value = _box
      }
      return _startBox.value!
    }

    /** 지금 받은 값 (속성 이름은 camelCase, 프록시는 벗김) */
    const _readInput = (): Input => {
      const _input: Input = {}
      for (const [_name, _value] of Object.entries(attrs)) {
        if (_name === 'class' || _name === 'style' || _name === 'gridRef' || _name === 'grid-ref' || _name === 'onUpdate:rows') continue
        // 값 없는 속성(<CombGrid read-only>)은 ''로 온다. 글자를 받는 옵션은 빈 글자 그대로
        const _option = _name.startsWith('on') ? _name : camelize(_name)
        _input[_option] = _value === '' && !TEXT_OPTIONS.has(_option) ? true : unwrap(_value)
      }
      _input.columns = unwrap(props.columns)
      if (props.rows !== undefined) _input.rows = unwrap(props.rows)
      if (slots['toolbar-start']) _input.toolbarStart = _getStartBox()
      return _input
    }

    // 이벤트는 핵심에 고정 함수로 넘기고, 부를 때 지금 받은 함수를 찾는다: 부모가 그릴 때마다 새 함수를 줘도 핵심은 다시 그리지 않는다
    const _handlers = new Map<string, (...args: unknown[]) => unknown>()
    const _handler = (name: string) => {
      let _fn = _handlers.get(name)
      if (!_fn) {
        _fn = (...args: unknown[]) => {
          if (name === 'onRowsChange') emit('update:rows', args[0] as AnyRow[])
          return (_last[name] as ((...a: unknown[]) => unknown) | undefined)?.(...args)
        }
        _handlers.set(name, _fn)
      }
      return _fn
    }
    const _isHandler = (name: string, value: unknown) => /^on[A-Z]/.test(name) && typeof value === 'function'

    /** 받은 값 → 핵심 옵션 (columns 바꾸기, 이벤트 고정 함수, v-model:rows 잇기) */
    const _toCore = (input: Input): Partial<CombGridOptions<AnyRow>> => {
      const _options: Input = {}
      for (const [_name, _value] of Object.entries(input)) _options[_name] = _isHandler(_name, _value) ? _handler(_name) : _value
      if ('columns' in input) _options.columns = _toCoreColumns(input.columns as CombGridColumn<AnyRow>[])
      if ('rows' in input) _options.onRowsChange = _handler('onRowsChange')
      return _options as Partial<CombGridOptions<AnyRow>>
    }

    const _onRender = () => {
      const _list = _pending
      _pending = []
      // 핵심은 바뀐 행만 다시 그린다: 문서에 붙어 있는 칸의 Teleport는 남기고 새로 그린 칸만 바꾼다
      const _keys = new Set(_list.map((p) => p.key))
      _portals.value = [..._portals.value.filter((p) => p.cell.isConnected && !_keys.has(p.key)), ..._list]
    }

    onMounted(() => {
      _last = _readInput()
      _grid = new Core<AnyRow>(_host.value!, { ..._toCore(_last), onRender: _onRender } as CombGridOptions<AnyRow>)
      ;(attrs.gridRef as ((grid: Core<AnyRow> | null) => void) | undefined)?.(_grid)
    })

    // 부모가 다시 그리거나 Teleport가 바뀌어 다시 그려질 때: 바뀐 값만 넘긴다 (얕은 비교)
    onUpdated(() => {
      if (!_grid) return
      const _next = _readInput()
      const _patch: Input = {}
      for (const _name of new Set([...Object.keys(_last), ...Object.keys(_next)])) {
        if (_next[_name] === _last[_name]) continue
        // 이벤트 함수만 바뀐 것은 넘기지 않는다 (고정 함수가 부를 때 _last에서 찾음)
        if (_isHandler(_name, _next[_name]) && _isHandler(_name, _last[_name])) continue
        _patch[_name] = _next[_name]
      }
      // 슬롯이 새로 생기거나 없어지면 columns를 다시 만든다
      if (!('columns' in _patch) && _toCoreColumns(_next.columns as CombGridColumn<AnyRow>[]) !== _columnCache?.core) _patch.columns = _next.columns
      _last = _next
      if (Object.keys(_patch).length === 0) return
      _grid.setOptions(_toCore(_patch))
    })

    onUnmounted(() => {
      _grid?.destroy()
      _grid = null
      ;(attrs.gridRef as ((grid: Core<AnyRow> | null) => void) | undefined)?.(null)
    })

    expose({ getGrid: () => _grid })

    return (): VNode => {
      // attrs를 읽어 두어야 속성이 바뀔 때 다시 그려지고 onUpdated가 불린다
      void Object.keys(attrs).length
      return h(
        'div',
        { ref: _host, class: ['cg-host', attrs.class], style: attrs.style as string | undefined },
        [
          ..._portals.value.map((p) => {
            const _column = p.key.slice(p.key.indexOf('\u0000') + 1)
            return h(Teleport, { to: p.cell, key: p.key }, slots[`cell-${_column}`]?.({ row: p.row, rowKey: p.rowKey }) ?? [])
          }),
          ...(_startBox.value && slots['toolbar-start'] ? [h(Teleport, { to: _startBox.value, key: 'toolbar-start' }, slots['toolbar-start']())] : []),
        ],
      )
    }
  },
})

export type { CombGridColumn, CombGridOptions } from '../core/types.js'
export type { CombGrid as CombGridCore } from '../CombGrid.js'
