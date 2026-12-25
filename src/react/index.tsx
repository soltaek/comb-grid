import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CombGrid as Core } from '../CombGrid.js'
import type { AnyRow, CombGridColumn as CoreColumn, CombGridOptions } from '../core/types.js'

/** React용 컬럼: 핵심의 CombGridColumn에 cell을 더한 것. cell(row)이 React 노드를 돌려주면 핵심이 만든 칸에 포털로 넣는다 */
export interface CombGridColumn<R = AnyRow> extends CoreColumn<R> {
  cell?: (row: R, rowKey: string) => ReactNode
}

export interface CombGridProps<R = AnyRow> extends Omit<CombGridOptions<R>, 'columns' | 'onRender' | 'toolbarStart'> {
  columns: CombGridColumn<R>[]
  /** 툴바 왼쪽 자리: 제목(글자)이나 업무 단추(JSX) */
  toolbarStart?: ReactNode
  /** 그리드를 감싸는 div의 클래스 */
  className?: string
  /** 핵심 인스턴스 받기 (설정 창·다시 그리기 등 직접 부를 때) */
  gridRef?: (grid: Core<R> | null) => void
}

/** React가 무언가 그리는 값인지 (null·false·'' 등은 아무것도 안 그림) */
const hasNode = (node: ReactNode): boolean => node !== undefined && node !== null && typeof node !== 'boolean' && node !== ''

interface PortalItem {
  key: string
  cell: HTMLElement
  node: ReactNode
}

/**
 * CombGrid React 부품. 핵심(comb-grid)을 감싼 얇은 층이다.
 * 핵심은 마운트 때 한 번 만들고, 부모가 다시 그릴 때(props가 바뀔 때)만 옵션을 넘긴다.
 */
export function CombGrid<R = AnyRow>(props: CombGridProps<R>) {
  const _hostRef = useRef<HTMLDivElement>(null)
  const _gridRef = useRef<Core<R> | null>(null)
  const _pending = useRef<PortalItem[]>([])
  const _propsRef = useRef(props)
  _propsRef.current = props
  const [_portals, _setPortals] = useState<PortalItem[]>([])
  // 서버에서 그릴 때는 document가 없다: 툴바 왼쪽 JSX는 화면에 붙은 뒤에 그린다
  const [_isMounted, _setMounted] = useState(false)
  // 부모가 같은 columns 배열을 주면 바꾼 컬럼도 그대로 쓴다: 새 배열이면 그리드가 표 전체를 다시 그려
  // 방금 누른 칸이 바뀌어 포커스를 잃는다 (예: activeCellChange에서 부모가 state를 바꿔 다시 그릴 때)
  const _columnCache = useRef<{ source: CombGridColumn<R>[]; core: CombGridOptions<R>['columns'] } | null>(null)

  /** 툴바 왼쪽 JSX를 그려 넣을 상자 (핵심이 툴바 안으로 옮긴다). display: contents라 배치는 툴바가 정한다 */
  const _startBox = useRef<HTMLElement | null>(null)
  const _getStartBox = (): HTMLElement => {
    if (!_startBox.current) {
      _startBox.current = document.createElement('div')
      _startBox.current.style.display = 'contents'
    }
    return _startBox.current
  }

  const _toCoreColumns = (columns: CombGridColumn<R>[]): CombGridOptions<R>['columns'] => {
    if (_columnCache.current?.source === columns) return _columnCache.current.core
    const _core = columns.map((column): CoreColumn<R> => {
        if (!column.cell) return column
        const { cell: _cell, ..._column } = column
        return {
          ..._column,
          render: (context) => {
            _pending.current.push({ key: `${context.rowKey}\u0000${column.key}`, cell: context.content ?? context.cell, node: _cell(context.row, context.rowKey) })
          },
        }
      })
    _columnCache.current = { source: columns, core: _core }
    return _core
  }

  const _toCore = (gridProps: CombGridProps<R>): CombGridOptions<R> => {
    const { columns: _columns, className: _unusedClassName, gridRef: _unusedGridRef, toolbarStart: _start, ..._rest } = gridProps
    return {
      ..._rest,
      toolbarStart: typeof _start === 'string' ? _start : hasNode(_start) ? _getStartBox() : undefined,
      columns: _toCoreColumns(_columns),
      onRender: () => {
        const _list = _pending.current
        _pending.current = []
        // 그리드는 바뀐 행만 다시 그린다: 그대로 둔 칸(아직 문서에 붙어 있는 칸)의 포털은 남기고 새로 그린 칸만 바꾼다
        const _keys = new Set(_list.map((p) => p.key))
        _setPortals((prev) => [...prev.filter((p) => p.cell.isConnected && !_keys.has(p.key)), ..._list])
      },
    }
  }

  useLayoutEffect(() => {
    const _grid = new Core<R>(_hostRef.current!, _toCore(_propsRef.current))
    _gridRef.current = _grid
    _setMounted(true)
    _propsRef.current.gridRef?.(_grid)
    return () => {
      _grid.destroy()
      _gridRef.current = null
      _propsRef.current.gridRef?.(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // props 객체는 부모가 다시 그릴 때만 바뀐다 (포털 state로 이 부품만 다시 그릴 때는 그대로)
  const _last = useRef<CombGridProps<R> | null>(null)
  useLayoutEffect(() => {
    const _before = _last.current
    _last.current = props
    if (!_before) return
    // 이번에 빠진 prop은 undefined로 넘겨 기본값으로 되돌린다
    const _removed = Object.fromEntries(Object.keys(_before).filter((name) => !(name in props)).map((name) => [name, undefined]))
    _gridRef.current?.setOptions({ ..._removed, ..._toCore(props) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props])

  return (
    <div ref={_hostRef} className={['cg-host', props.className].filter(Boolean).join(' ')}>
      {_portals.map((p) => createPortal(p.node, p.cell, p.key))}
      {_isMounted && typeof props.toolbarStart !== 'string' && hasNode(props.toolbarStart) && createPortal(props.toolbarStart, _getStartBox(), 'toolbar-start')}
    </div>
  )
}

export type { CombGridOptions } from '../core/types.js'
