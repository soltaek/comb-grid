import { formatNumber } from '../i18n/index.js'
import { toNumber } from './summary.js'
import type { CombGridColumn } from './types.js'

/**
 * 칸 안의 작은 그림 계산 (DOM 없음): 칸 막대(bar)와 작은 선(spark).
 * 그리기는 view/cellCharts.ts
 */

/** 칸 막대: 숫자 뒤에 크기만큼 깔리는 연한 막대 */
export interface BarOptions {
  /** 눈금의 끝 값. 없으면 그리드가 가진 행에서 가장 큰 값 (서버 쪽 넘김이면 쪽마다 달라지므로 정해 주는 것이 좋다) */
  max?: number
  /** 눈금의 시작 값. 없으면 0, 음수가 있으면 가장 작은 값 */
  min?: number
  /** 막대 색 (기본 CSS 변수 --cg-bar) */
  color?: string
}

/** 작은 선: 숫자 배열을 칸 안의 선이나 작은 기둥으로 */
export interface SparkOptions {
  /** line(기본) = 흐름, bar = 기둥(0부터) */
  shape?: 'line' | 'bar'
  /**
   * 선의 눈금에 0을 넣을지 (기본 true). 넣지 않으면 조금만 달라도 크게 출렁이는 것처럼 보인다.
   * 온도·환율처럼 0이 뜻이 없는 값은 false로 자기 값의 범위에 맞춘다
   */
  zero?: boolean
  /** 눈금. 없으면 줄마다 자기 값에 맞춘다: 모양을 보는 그림이라 줄끼리 높이를 견줄 수 없다. 견주려면 min·max를 정한다 */
  min?: number
  max?: number
  /** 그림 크기 px (기본 100 × 24) */
  width?: number
  height?: number
  /** 값마다의 이름 (마우스를 올리면 "1월 1,200"처럼 보임) */
  labels?: string[]
  /** 선·기둥 색 (기본 CSS 변수 --cg-spark) */
  color?: string
}

export interface BarScale { min: number; max: number }
/** 막대 자리: 칸 너비에 대한 % */
export interface BarSpan { left: number; width: number; negative: boolean }

/** 칸 막대의 눈금. 그릴 것이 없으면 null */
export function barScaleOf(values: Iterable<number | null>, options: BarOptions = {}): BarScale | null {
  let _min = 0
  let _max = 0
  for (const v of values) {
    if (v === null) continue
    if (v < _min) _min = v
    if (v > _max) _max = v
  }
  const _scale = { min: options.min ?? _min, max: options.max ?? _max }
  return _scale.max > _scale.min ? _scale : null
}

/** 값 → 막대 자리. 0에서 시작하고(음수는 왼쪽으로) 눈금 밖은 끝에서 멈춘다 */
export function barSpanOf(value: number | null, scale: BarScale | null): BarSpan | null {
  if (value === null || !scale) return null
  const _at = (v: number) => Math.min(1, Math.max(0, (v - scale.min) / (scale.max - scale.min))) * 100
  const _zero = _at(0)
  const _end = _at(value)
  const _width = Math.abs(_end - _zero)
  return _width > 0 ? { left: Math.min(_zero, _end), width: _width, negative: value < 0 } : null
}

/** 칸 값 → 숫자들. 배열이 아니면 빈 배열, 숫자가 아닌 항목은 null(선이 끊김) */
export const sparkValues = (value: unknown): (number | null)[] => (Array.isArray(value) ? value.map(toNumber) : [])

export const isSparkColumn = (column: CombGridColumn<any>): boolean => !!column.spark

/** 글자로 쓸 때 (복사·엑셀·거르기·화면 읽기): "1,200 / 1,500 / 900" */
export const sparkText = (value: unknown): string => {
  const _values = sparkValues(value)
  return _values.some((v) => v !== null) ? _values.map((v) => (v === null ? '-' : formatNumber(v))).join(' / ') : ''
}

/** 마우스를 올리면 보일 글: 이름이 있으면 줄마다 "이름 값" */
export function sparkTitle(value: unknown, options: SparkOptions): string {
  if (!options.labels?.length) return sparkText(value)
  return sparkValues(value).map((v, i) => `${options.labels![i] ?? i + 1}  ${v === null ? '-' : formatNumber(v)}`).join('\n')
}

export interface SparkShape {
  width: number
  height: number
  /** 선 (line). 빈 값에서 끊긴다 */
  path: string
  /** 마지막 값의 점 (line) */
  dot: { x: number; y: number } | null
  /** 기둥 (bar) */
  bars: { x: number; y: number; width: number; height: number; negative: boolean; last: boolean }[]
}

const round = (n: number) => Math.round(n * 10) / 10

/** 숫자들 → 그릴 모양. 값이 하나도 없으면 null */
export function sparkShapeOf(values: (number | null)[], options: SparkOptions = {}): SparkShape | null {
  const _numbers = values.filter((v): v is number => v !== null)
  if (!_numbers.length) return null
  const _width = options.width ?? 100
  const _height = options.height ?? 24
  const _isBar = options.shape === 'bar'
  // 기둥은 길이로 읽으므로 늘 0을 넣는다
  const _hasZero = _isBar || options.zero !== false
  const _low = _numbers.reduce((a, b) => Math.min(a, b), _hasZero ? 0 : Infinity)
  const _high = _numbers.reduce((a, b) => Math.max(a, b), _hasZero ? 0 : -Infinity)
  const _min = options.min ?? _low
  const _max = options.max ?? _high
  const _ratio = (v: number) => (_max > _min ? Math.min(1, Math.max(0, (v - _min) / (_max - _min))) : _isBar ? 0 : 0.5)
  const _shape: SparkShape = { width: _width, height: _height, path: '', dot: null, bars: [] }
  if (_isBar) {
    const _slot = _width / values.length
    const _gap = Math.min(2, _slot * 0.25)
    const _y = (v: number) => 1 + (1 - _ratio(v)) * (_height - 2)
    const _zero = _y(0)
    values.forEach((v, i) => {
      if (v === null) return
      const _end = _y(v)
      // 0이 아닌데 너무 작은 값도 있다는 것은 보이게 1px은 그린다
      const _size = v === 0 ? 0 : Math.max(1, Math.abs(_end - _zero))
      _shape.bars.push({ x: round(i * _slot + _gap / 2), y: round(v < 0 ? _zero : _zero - _size), width: round(_slot - _gap), height: round(_size), negative: v < 0, last: i === values.length - 1 })
    })
    return _shape
  }
  // 끝 점이 잘리지 않게 둘레를 비운다
  const _pad = 4
  const _step = values.length > 1 ? (_width - _pad * 2) / (values.length - 1) : 0
  const _point = (v: number, i: number) => ({ x: round(values.length > 1 ? _pad + i * _step : _width / 2), y: round(_pad + (1 - _ratio(v)) * (_height - _pad * 2)) })
  let _isOpen = false
  values.forEach((v, i) => {
    if (v === null) { _isOpen = false; return }
    const { x: _x, y: _y } = _point(v, i)
    // 앞뒤가 모두 빈 값인 하나짜리도 점으로 보이게 제자리 선을 긋는다
    _shape.path += _isOpen ? `L${_x} ${_y}` : `M${_x} ${_y}h0`
    _isOpen = true
    _shape.dot = i === values.length - 1 ? { x: _x, y: _y } : null
  })
  return _shape
}

/** bar 옵션이 켜진 컬럼의 설정 (꺼져 있으면 null) */
export const barOptionsOf = (column: CombGridColumn<any>): BarOptions | null => (column.bar === true ? {} : column.bar || null)
