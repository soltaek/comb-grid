/**
 * 슬라이서 파일 하나 (dist/comb-grid.slicer.iife.js): 본체 스크립트 다음에 붙인다.
 *   <script src="comb-grid.iife.min.js"></script>
 *   <script src="comb-grid.slicer.iife.js"></script>
 *   const set = new CombGridSlicer.SlicerSet(rows, { fields: ['region'] })
 *   new CombGridSlicer.Slicer(el, { set, field: 'region' })
 * 언어와 정렬은 이미 붙은 본체(window.CombGridLib)의 것을 쓴다. 값을 import하면 본체가 한 번 더 들어간다.
 */
import type { AnyRow } from '../core/types.js'
import type * as Lib from '../index.js'
import { Slicer } from './Slicer.js'
import { SlicerCore, type SlicerBody, type SlicerSetOptions } from './SlicerCore.js'

const globalScope = globalThis as Record<string, unknown>
const lib = globalScope.CombGridLib as typeof Lib | undefined
if (!lib) throw new Error('CombGrid: load comb-grid.iife.min.js before comb-grid.slicer.iife.js')

const BODY: SlicerBody = {
  currentLocale: lib.currentLocale,
  onLocaleChange: lib.onLocaleChange,
  formatNumber: (value) => value.toLocaleString(lib.getLocale().intl),
  defaultCompare: lib.defaultCompare,
  isBlank: lib.isBlank,
}

class SlicerSet<R = AnyRow> extends SlicerCore<R> {
  constructor(rows: readonly R[], options: SlicerSetOptions<R>) {
    super(rows, options, BODY)
  }
}

globalScope.CombGridSlicer = { Slicer, SlicerSet }
