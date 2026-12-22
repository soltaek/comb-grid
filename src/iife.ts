/**
 * 빌드 도구 없는 페이지용 파일 하나 (dist/comb-grid.iife.js): <script src="comb-grid.iife.js"></script> 만으로 쓴다.
 * window.CombGrid (본체 클래스), window.CombGridLib (전부), <comb-grid> 웹 컴포넌트가 등록된다. React 부품은 들어 있지 않다.
 */
import * as lib from './index.js'
import { defineCombGridElement } from './element.js'

const globalScope = window as unknown as Record<string, unknown>
globalScope.CombGridLib = lib
globalScope.CombGrid = lib.CombGrid
defineCombGridElement()
