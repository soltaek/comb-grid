/**
 * 편집 모드 파일 하나 (dist/comb-grid.edit.iife.js): 본체 스크립트 다음에 붙인다.
 *   <script src="comb-grid.iife.min.js"></script>
 *   <script src="comb-grid.edit.iife.js"></script>
 *   new CombGrid(el, { rowKey: 'id', rows, columns, plugins: [CombGridEdit.edit({ onSave })] })
 */
import * as edit from './index.js'

;(globalThis as Record<string, unknown>).CombGridEdit = edit
