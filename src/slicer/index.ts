/**
 * CombGrid 슬라이서 진입점 `comb-grid/slicer` — 눌러서 거르는 버튼 상자. (시험 단계: 옵션이 바뀔 수 있음)
 *
 *   import { Slicer, SlicerSet } from 'comb-grid/slicer'
 *   const set = new SlicerSet(rows, { fields: [{ key: 'region', title: '지역' }, { key: 'state', title: '상태' }] })
 *   set.connect((rows) => grid.setOptions({ rows }))        // 표 여러 개를 이을 수 있다
 *   new Slicer(el, { set, field: 'region', columns: 2 })    // 상자 하나 = 항목 하나
 *
 * - 본체(src/의 나머지)는 이 폴더를 import하지 않는다. 쓰는 화면만 불러온다.
 * - 거른 행이 표에 들어가고, 표의 머리글 필터는 그 안에서 또 거른다.
 */
export { SlicerSet } from './SlicerSet.js'
export type { SlicerChange, SlicerField, SlicerItem, SlicerSetOptions, SlicerState } from './SlicerCore.js'
export { Slicer } from './Slicer.js'
export type { SlicerOptions } from './Slicer.js'
