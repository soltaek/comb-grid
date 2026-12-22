/**
 * 디버그 모드 파일 하나 (dist/comb-grid.debug.iife.js): 본체 스크립트 다음에 붙인다.
 *   <script src="comb-grid.iife.min.js"></script>
 *   <script src="comb-grid.debug.iife.js"></script>
 *   new CombGrid(el, { ..., plugins: [CombGridDebug.debug()] })
 * window.CombGridDebug = 콘솔 명령(on·off·dump·copy·list) + debug(플러그인 만들기)
 */
import { CombGridDebug, debug } from './index.js'

;(globalThis as Record<string, unknown>).CombGridDebug = Object.assign(CombGridDebug, { debug })
