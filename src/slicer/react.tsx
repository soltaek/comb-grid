/**
 * CombGrid 슬라이서의 React 부품 `comb-grid/slicer/react`. (시험 단계: 옵션이 바뀔 수 있음)
 *
 *   const { set, rows } = useSlicerSet(sales, { fields: [{ key: 'region', title: '지역' }] })
 *   <Slicer set={set} field="region" columns={2} />
 *   <CombGrid rows={rows} columns={columns} rowKey="id" />
 */
import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { AnyRow } from '../core/types.js'
import { Slicer as Core, type SlicerOptions } from './Slicer.js'
import type { SlicerCore, SlicerSetOptions } from './SlicerCore.js'
import { SlicerSet } from './SlicerSet.js'

/** 거른 행. 고른 값이 바뀌면 부품을 다시 그린다 */
export function useSlicerRows<R = AnyRow>(set: SlicerCore<R>): R[] {
  const _subscribe = useCallback((listener: () => void) => set.subscribe(listener), [set])
  const _read = () => set.rows
  return useSyncExternalStore(_subscribe, _read, _read)
}

/**
 * SlicerSet을 한 번 만들고 거른 행을 함께 돌려준다.
 * rows 배열이 바뀌면 고른 값은 두고 원본만 바꾼다. fields는 처음 받은 것을 계속 쓴다.
 */
export function useSlicerSet<R = AnyRow>(rows: readonly R[], options: SlicerSetOptions<R>): { set: SlicerSet<R>; rows: R[] } {
  const [_set] = useState(() => new SlicerSet<R>(rows, options))
  const _source = useRef(rows)
  useLayoutEffect(() => {
    if (_source.current === rows) return
    _source.current = rows
    _set.setRows(rows)
  }, [_set, rows])
  return { set: _set, rows: useSlicerRows(_set) }
}

export interface SlicerProps<R = AnyRow> extends SlicerOptions<R> {
  /** 상자를 감싸는 div의 클래스 */
  className?: string
}

/** 슬라이서 상자 하나. 고른 값은 set이 들고 있어서, 옵션이 바뀌어 상자를 새로 만들어도 남는다 */
export function Slicer<R = AnyRow>(props: SlicerProps<R>) {
  const { className: _className, set, field, title, columns, maxHeight, search, showCount, hideEmpty, multiple } = props
  const _hostRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const _box = new Core<R>(_hostRef.current!, { set, field, title, columns, maxHeight, search, showCount, hideEmpty, multiple })
    return () => _box.destroy()
  }, [set, field, title, columns, maxHeight, search, showCount, hideEmpty, multiple])
  return <div ref={_hostRef} className={_className} />
}

export { SlicerSet } from './SlicerSet.js'
export type { SlicerOptions } from './Slicer.js'
export type { SlicerChange, SlicerField, SlicerItem, SlicerSetOptions, SlicerState } from './SlicerCore.js'
