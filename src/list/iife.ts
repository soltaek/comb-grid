/**
 * 목록 파일 하나 (dist/comb-grid.list.iife.js): 본체 스크립트 다음에 붙인다.
 *   <script src="comb-grid.iife.min.js"></script>
 *   <script src="comb-grid.list.iife.js"></script>
 *   new CombGrid(el, CombGridList.listOptions({ rowKey: 'id', rows, columns }))
 */
import * as list from './index.js'

;(globalThis as Record<string, unknown>).CombGridList = list
