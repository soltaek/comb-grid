/**
 * CombGrid 스프레드시트 진입점 `comb-grid/sheet` — 아직 자리만 잡아 둔 상태.
 *
 * - CombGrid 기본은 범용 그리드. 수식·셀 병합·자유 편집 같은 스프레드시트 기능은 여기에만 둔다.
 * - 본체(src/의 나머지)는 이 폴더를 import하지 않는다 (test/model.test.mjs가 검사). 쓰는 화면만 불러오므로
 *   안 쓰는 화면의 번들 크기는 그대로다.
 *
 * 쓰는 법 (지금은 표에 표시만 붙음):
 *   import { sheet } from 'comb-grid/sheet'
 *   new CombGrid(el, { ..., plugins: [sheet()] })
 */
import type { CombGrid } from '../CombGrid.js'
import type { AnyRow, CombGridPlugin } from '../core/types.js'

/** 스프레드시트 옵션 (앞으로 수식·병합 등이 들어온다) */
export interface SheetOptions {
  /** 아직 쓰는 곳 없음 — 자리 표시 */
  formulas?: boolean
}

/** 플러그인 이름 (grid.hasPlugin(SHEET_PLUGIN)) */
export const SHEET_PLUGIN = 'sheet'

/** 스프레드시트 플러그인. 지금은 표 상자에 `cg-spreadsheet` 표시만 붙이고, 뗄 때 지운다 */
export function sheet<R = AnyRow>(options: SheetOptions = {}): CombGridPlugin<R> {
  return {
    name: SHEET_PLUGIN,
    install(_grid: CombGrid<R>, host: HTMLElement) {
      void options
      host.classList.add('cg-spreadsheet')
      return () => host.classList.remove('cg-spreadsheet')
    },
  }
}
