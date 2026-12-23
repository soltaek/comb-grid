/**
 * 엑셀·CSV 저장: 화면에 보이는 그대로(고른 칸·순서·폭·정렬·묶음 머리글·같은 값 병합·틀 고정·합계 행) 표 한 장으로 정리한다.
 * DOM을 쓰지 않는다. 표(ExportTable) → toCsv / toXlsx(xlsx.ts).
 * 서버에서 만들 때는 모양(ExportLayout)만 서버로 보내면 된다(JSON 그대로 보낼 수 있음).
 */
import { cellValue } from './columns.js'
import { optionLabel } from './edit.js'
import { imageText } from './images.js'
import { sparkText } from './cellCharts.js'
import type { Align, AnyRow, CombGridColumn, SortItem, SummaryKind } from './types.js'

import { groupPath } from './columnOrder.js'
import { formatNumber } from '../i18n/index.js'

/** 칸 값 종류: 엑셀에서 숫자·날짜는 계산·정렬이 되는 값으로 넣는다 */
export type ExportKind = 'text' | 'number' | 'money' | 'date'

/** 저장할 칸 한 개 (보이는 순서) */
export interface ExportColumn {
  key: string
  title: string
  /** 묶음 머리글 이름 (이어진 같은 group은 위에 한 칸). 두 단계면 안쪽 이름 */
  group?: string
  /** 두 단계 묶음일 때 바깥 → 안쪽 경로 (한 단계면 없음) */
  groups?: string[]
  /** 화면 폭 px (머리글 칸 바깥 폭) */
  width: number
  align?: Align
  kind: ExportKind
  /** number·money 소수 자릿수 (없으면 값대로) */
  decimals?: number
  /** number: 천 단위 쉼표 (기본 true) */
  comma?: boolean
  /** 같은 값 세로 병합 */
  mergeSame?: boolean
  /** 병합 조건에 더할 칸 키 (그 칸 값도 같아야 병합) */
  mergeBy?: string[]
  /** 합계 행에 넣을 계산 ('sum' 등, 서버가 전체 합계를 낼 때 씀) */
  summary?: SummaryKind
}

/** 지금 보는 모양 (서버 생성에 넘김: 검색 조건과 함께 서버로 보내면 서버가 이 모양대로 만든다) */
export interface ExportLayout {
  /** 파일 이름 (확장자 없음) */
  fileName: string
  /** 시트 이름 */
  sheetName: string
  columns: ExportColumn[]
  /** 머리글 줄 수 (묶음 머리글이 있으면 2) */
  headerRows: number
  /** 왼쪽 고정 칸 수 (저장하는 칸 기준) */
  freeze: number
  sort: SortItem[]
  /** 행 묶음: 묶은 컬럼 키 (바깥 → 안쪽) */
  groupBy?: string[]
  /** 머리글 배경·글자색 (#rrggbb, 화면 테마) */
  headerFill?: string
  headerColor?: string
}

/** 칸 하나: value = 엑셀에 넣을 값(숫자·날짜는 그 값), text = 화면 글자 (CSV에 씀) */
export interface ExportCell {
  value: string | number | null
  text: string
  /** date: 'YYYY-MM-DD' 또는 'YYYY-MM-DD HH:mm(:ss)' 글자일 때 */
  date?: boolean
}

/** 세로 병합 한 덩어리 (본문 기준 줄·칸 번호, 0부터) */
export interface ExportMerge {
  row: number
  col: number
  rowSpan: number
}

export interface ExportTable extends ExportLayout {
  body: ExportCell[][]
  /** 합계 행 (첫 칸에 이름) */
  foot: ExportCell[][]
  merges: ExportMerge[]
  /** 트리: 본문 행마다 깊이 (엑셀 행 개요 수준·들여쓰기) */
  rowLevels?: number[]
  /** 트리: 들여 쓸 칸 번호 (저장 칸 기준) */
  treeColumn?: number
  /** 행 묶음: 제목 줄인 본문 줄 번호 */
  groupRows?: number[]
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/

/** 칸 정의 → 저장 칸 종류 */
export function exportKindOf(column: CombGridColumn<AnyRow>): ExportKind {
  if (column.editor === 'money') return 'money'
  if (column.editor === 'number') return 'number'
  if (column.editor === 'date') return 'date'
  return 'text'
}

/** 칸 값 한 개 → 저장 칸 */
export function exportCellOf<R>(column: CombGridColumn<R>, row: R): ExportCell {
  const _custom = column.exportValue
  // value로 꾸민 칸(금액에 쉼표 등)도 원래 값이 숫자·날짜면 그 값으로 (정렬과 같은 규칙): 엑셀에서 계산되게
  const _raw = (row as Record<string, unknown> | null)?.[column.key]
  const _useRaw = !_custom && !!column.value && (typeof _raw === 'number' || _raw instanceof Date)
  const _value = _custom ? _custom(row) : _useRaw ? _raw : cellValue(column, row)
  if (_value === null || _value === undefined || _value === '') return { value: null, text: '' }
  if (!_custom && column.editor === 'select') {
    const _label = optionLabel(column as CombGridColumn<AnyRow>, _value)
    return { value: _label, text: _label }
  }
  if (!_custom && column.spark) {
    const _numbers = sparkText(_value)
    return { value: _numbers || null, text: _numbers }
  }
  if (!_custom && column.editor === 'image') {
    const _names = imageText(_value)
    return { value: _names || null, text: _names }
  }
  if (typeof _value === 'boolean') {
    const _text = _value ? 'Y' : 'N'
    return { value: _text, text: _text }
  }
  if (typeof _value === 'number' && Number.isFinite(_value)) {
    const _kind = exportKindOf(column as CombGridColumn<AnyRow>)
    const _comma = _kind === 'money' || (_kind === 'number' && column.comma !== false)
    return { value: _value, text: _comma ? formatNumber(_value, { maximumFractionDigits: column.decimals ?? 10 }) : String(_value) }
  }
  if (_value instanceof Date && !Number.isNaN(_value.getTime())) {
    const _text = dateText(_value)
    return { value: _text, text: _text, date: true }
  }
  // number·money 칸인데 글자로 온 값(쉼표 포함)은 숫자로
  const _text = String(_value)
  const _kind = exportKindOf(column as CombGridColumn<AnyRow>)
  if ((_kind === 'number' || _kind === 'money') && /^[-+]?[\d,]*\.?\d+$/.test(_text.trim())) {
    const _number = Number(_text.replace(/,/g, ''))
    if (Number.isFinite(_number)) return { value: _number, text: _text }
  }
  if (DATE_RE.test(_text)) return { value: _text, text: _text, date: true }
  return { value: _text, text: _text }
}

const pad = (n: number) => String(n).padStart(2, '0')
function dateText(date: Date): string {
  const _day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
  const _time = date.getHours() || date.getMinutes() || date.getSeconds() ? ` ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` : ''
  return _day + _time
}

/** 저장할 칸인지: 선택(체크·라디오)·단추 칸과 exportable: false는 뺀다 */
/** 저장 칸의 묶음 경로 (바깥 → 안쪽) */
export const exportPath = (c: ExportColumn): string[] => c.groups ?? (c.group ? [c.group] : [])

export function isExportable<R>(column: CombGridColumn<R>): boolean {
  if (column.exportable === false) return false
  return column.type !== 'check' && column.type !== 'radio' && column.type !== 'button'
}

/** 묶음 제목 줄 하나: 이름, 단계(0 = 바깥), 컬럼별 묶음 합계 */
export interface ExportRowGroup {
  before: number
  level: number
  label: string
  values: Record<string, unknown>
  texts: Record<string, string>
}

/**
 * 표 만들기. columns =보이는 순서의 칸 정의(선택·단추 칸이 섞여 있어도 됨), widths = 화면 폭(px),
 * allColumns = mergeBy가 가리키는 숨은 칸도 찾을 수 있게 전체 칸
 */
export function buildExportTable<R>(input: {
  layout: Omit<ExportLayout, 'columns' | 'headerRows'>
  columns: CombGridColumn<R>[]
  allColumns: CombGridColumn<R>[]
  widths: Record<string, number>
  rows: R[]
  /** 합계 행: 이름과 칸별 값(숫자면 숫자 칸) */
  summaryRows?: { label: string; values: Record<string, unknown>; texts: Record<string, string> }[]
  /** 보일 묶음 단계 수 (화면 머리글 줄 수 - 1, 바깥부터 숨김). 없으면 모두 */
  groupLevels?: number
  /** 사용자가 옮긴 묶음 (컬럼 키 → 바깥·안쪽 이름). 없는 컬럼은 정의대로 */
  groups?: Record<string, string[]>
  /** 트리: rows와 같은 순서의 깊이 + 들여 쓸 칸 키 */
  rowLevels?: number[]
  treeColumnKey?: string
  /** 트리 합계 칸이 보이는 값 (자식이 있는 행만, 아니면 undefined) */
  treeSumOf?: (row: R, column: CombGridColumn<R>) => number | undefined
  /** 행 묶음: rows의 before번째 앞에 넣을 제목 줄 (순서대로) */
  rowGroups?: ExportRowGroup[]
}): ExportTable {
  const _defs = input.columns.filter(isExportable)
  const _columns: ExportColumn[] = _defs.map((c) => {
    const _kind = exportKindOf(c as CombGridColumn<AnyRow>)
    const _width = input.widths[c.key] || (typeof c.width === 'number' ? c.width : 0) || 100
    const _column: ExportColumn = { key: c.key, title: c.title, width: Math.round(_width), kind: _kind }
    const _fullPath = input.groups?.[c.key] ?? groupPath(c.group)
    const _path = input.groupLevels === undefined ? _fullPath : input.groupLevels <= 0 ? [] : _fullPath.slice(-input.groupLevels)
    if (_path.length) _column.group = _path[_path.length - 1]
    if (_path.length > 1) _column.groups = _path
    const _align = c.align ?? (_kind === 'number' || _kind === 'money' ? 'right' : undefined)
    if (_align) _column.align = _align
    if (c.decimals !== undefined) _column.decimals = c.decimals
    else if (_kind === 'money') _column.decimals = 0
    // 쉼표: 숫자·금액 칸, 또는 value로 꾸민 칸(화면에 쉼표로 보였을 것). 그냥 숫자 칸(번호·연도)은 쉼표 없이
    if (c.comma === false || (_kind === 'text' && !c.value)) _column.comma = false
    if (c.mergeSame && !c.editable) {
      _column.mergeSame = true
      if (c.mergeBy !== undefined) _column.mergeBy = Array.isArray(c.mergeBy) ? [...c.mergeBy] : [c.mergeBy]
    }
    if (typeof c.summary === 'string') _column.summary = c.summary
    return _column
  })
  const _groups = input.rowGroups ?? []
  const _groupStarts = new Set(_groups.map((g) => g.before))
  const _cells = input.rows.map((row) => _defs.map((c) => {
    const _sum = c.exportValue ? undefined : input.treeSumOf?.(row, c)
    return exportCellOf(_sum === undefined ? c : { ...c, exportValue: () => _sum }, row)
  }))

  // 같은 값 세로 병합: 화면과 같은 규칙(빈 값은 안 합침, mergeBy 칸 값도 같아야)
  const _merges: ExportMerge[] = []
  _defs.forEach((column, colIndex) => {
    if (!_columns[colIndex].mergeSame) return
    const _by = column.mergeBy === undefined ? [] : Array.isArray(column.mergeBy) ? column.mergeBy : [column.mergeBy]
    const _byColumns = _by.map((key) => input.allColumns.find((c) => c.key === key)).filter((c): c is CombGridColumn<R> => !!c)
    const _keyOf = (row: R) => {
      const _value = cellValue(column, row)
      if (_value === null || _value === undefined || _value === '') return null
      return [_value, ..._byColumns.map((c) => cellValue(c, row))].map((v) => String(v ?? '')).join('\u0001')
    }
    let _start = 0
    let _startKey: string | null = null
    const _close = (end: number) => {
      if (_startKey !== null && end - _start > 1) _merges.push({ row: _start, col: colIndex, rowSpan: end - _start })
    }
    input.rows.forEach((row, i) => {
      const _key = _keyOf(row)
      if (i > 0 && _key !== null && _key === _startKey && !_groupStarts.has(i)) return // 묶음 제목 줄을 넘어 합치지 않는다
      _close(i)
      _start = i
      _startKey = _key
    })
    _close(input.rows.length)
  })

  const _foot = (input.summaryRows ?? []).map((summary) => {
    let _labelPlaced = false
    return _defs.map((c, i) => {
      const _value = summary.values[c.key]
      const _text = summary.texts[c.key] ?? ''
      if (typeof _value === 'number' && Number.isFinite(_value)) return { value: _value, text: _text }
      if (_text) return { value: _text, text: _text }
      if (!_labelPlaced && i === 0) { _labelPlaced = true; return { value: summary.label, text: summary.label } }
      return { value: null, text: '' }
    })
  })

  // 묶음 제목 줄 끼우기: 이름은 합계가 없는 첫 칸에 (모두 합계 칸이면 첫 칸)
  const _body: ExportCell[][] = []
  const _groupRows: number[] = []
  const _groupLevels: number[] = []
  const _at: number[] = [] // 자료 행 번호 → 본문 줄 번호
  if (_groups.length) {
    const _depth = 1 + _groups.reduce((max, g) => Math.max(max, g.level), 0)
    let _next = 0
    _cells.forEach((cells, i) => {
      for (; _next < _groups.length && _groups[_next].before <= i; _next++) {
        const _group = _groups[_next]
        const _labelAt = Math.max(0, _defs.findIndex((c) => !_group.texts[c.key]))
        _groupRows.push(_body.length)
        _groupLevels.push(_group.level)
        _body.push(_defs.map((c, index) => {
          if (index === _labelAt) return { value: _group.label, text: _group.label }
          const _value = _group.values[c.key]
          const _text = _group.texts[c.key] ?? ''
          return typeof _value === 'number' && Number.isFinite(_value) ? { value: _value, text: _text } : { value: _text || null, text: _text }
        }))
      }
      _at.push(_body.length)
      _groupLevels.push(_depth)
      _body.push(cells)
    })
    for (const _merge of _merges) _merge.row = _at[_merge.row]
  } else for (const _row of _cells) _body.push(_row)

  // 고정 칸 수: 저장하는 칸 기준으로 다시 셈 (선택·단추 칸이 빠지므로)
  const _frozenKeys = new Set(input.columns.slice(0, input.layout.freeze).map((c) => c.key))
  const _freeze = _defs.filter((c) => _frozenKeys.has(c.key)).length
  return {
    ...input.layout,
    freeze: _freeze,
    columns: _columns,
    headerRows: 1 + Math.max(0, ..._columns.map((c) => exportPath(c).length)),
    body: _body,
    foot: _foot,
    merges: _merges,
    ...(_groupRows.length ? { groupRows: _groupRows, rowLevels: _groupLevels } : {}),
    ...(input.rowLevels && input.rowLevels.some((n) => n > 0) ? { rowLevels: input.rowLevels, treeColumn: Math.max(0, _defs.findIndex((c) => c.key === input.treeColumnKey)) } : {}),
  }
}

/** 모양만 (서버로 보낼 것) */
export function exportLayoutOf(table: ExportTable): ExportLayout {
  const { body: _body, foot: _foot, merges: _merges, rowLevels: _levels, treeColumn: _treeColumn, groupRows: _groupRows, ...layout } = table
  return layout
}

/**
 * CSV 글: 엑셀에서 한글이 안 깨지게 BOM, 줄은 CRLF, 머리글 한 줄(묶음이 있으면 "묶음 칸이름").
 * 글자 칸이 = + - @ 로 시작하면 앞에 '를 붙인다(엑셀이 수식으로 실행하는 것 막기 — CSV injection)
 */
export function toCsv(table: ExportTable): string {
  const _quote = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)
  const _safe = (cell: ExportCell) => {
    if (typeof cell.value === 'number') return String(cell.value)
    const _text = cell.text
    return /^[=+\-@\t\r]/.test(_text) && !/^[-+]?\d[\d,]*\.?\d*$/.test(_text) ? `'${_text}` : _text
  }
  const _lines: string[] = []
  _lines.push(table.columns.map((c) => _quote([...exportPath(c), c.title].join(' '))).join(','))
  // 묶음 제목 줄은 뺀다: CSV는 자료로 다시 읽는 일이 많고, 묶는 값은 행마다 있다
  const _groupRows = new Set(table.groupRows)
  table.body.forEach((row, i) => { if (!_groupRows.has(i)) _lines.push(row.map((cell) => _quote(_safe(cell))).join(',')) })
  for (const row of table.foot) _lines.push(row.map((cell) => _quote(_safe(cell))).join(','))
  return '\uFEFF' + _lines.join('\r\n') + '\r\n'
}
