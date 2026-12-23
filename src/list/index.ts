/**
 * CombGrid 목록 진입점 `comb-grid/list` — 아직 자리만 잡아 둔 상태.
 *
 * - 읽는 목록에 맞춘 기능(바둑판 배치, 목록 상태 기억 등)을 여기에 둔다. 칸 편집 표에는 필요 없는 것들이다.
 * - 본체(src/의 나머지)는 이 폴더를 import하지 않는다 (test/model.test.mjs가 검사). 쓰는 화면만 불러오므로
 *   안 쓰는 화면의 번들 크기는 그대로다.
 *
 * 쓰는 법 (지금은 표에 표시만 붙음):
 *   import { list } from 'comb-grid/list'
 *   new CombGrid(el, { ..., plugins: [list()] })
 */
import type { CombGrid } from '../CombGrid.js'
import type { AnyRow, CombGridPlugin } from '../core/types.js'

/** 플러그인 이름 (grid.hasPlugin(LIST_PLUGIN)) */
export const LIST_PLUGIN = 'list'

/** 목록 플러그인. 지금은 표 상자에 `cg-list` 표시만 붙이고, 뗄 때 지운다 */
export function list<R = AnyRow>(): CombGridPlugin<R> {
  return {
    name: LIST_PLUGIN,
    install(_grid: CombGrid<R>, host: HTMLElement) {
      host.classList.add('cg-list')
      return () => host.classList.remove('cg-list')
    },
  }
}
