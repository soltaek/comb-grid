/**
 * CombGrid 디버그 모드 `comb-grid/debug` — 오류를 정확히 재현·확인하기 위한 플러그인.
 *
 *   import { debug } from 'comb-grid/debug'
 *   new CombGrid(el, { ..., plugins: [debug()] })
 *
 * - 본체는 고치지 않는다. 붙이지 않으면 번들에 0바이트.
 * - 조작마다 콘솔에 한 줄, 최근 기록(기본 100개)을 보관, 오류가 나면 직전 기록과 함께 보여 준다.
 * - 본체 안의 판단(비교 기준을 새로 잡음·편집·붙여넣기 계획·키 문제)도 찍는다: 그리드 인스턴스의 내부 함수를 감싼다.
 * - 콘솔 명령: CombGridDebug.on() / off() / dump(이름?) / copy(이름?) / list()
 * - 슬라이서는 그리드에 붙지 않으므로 debugSlicer(set, { name })로 잇는다. 같은 콘솔 명령을 쓴다.
 * - 배포된 화면에서 켜기: localStorage['cg-debug'] = '1' 후 새로 고침 ('0'이면 옵션과 상관없이 끔)
 * - 셀 값은 기본으로 찍지 않는다(values: true일 때만, 가짜 데이터 시험용). 행 키는 maskKeys로 가린다.
 */
import type { CombGrid } from '../CombGrid.js'
import type { SlicerChange, SlicerCore } from '../slicer/SlicerCore.js'
import type { AnyRow, CellAddress, CellChange, ColumnSetting, CombGridOptions, CombGridPlugin, PasteResult, UploadEvent } from '../core/types.js'

export interface DebugOptions {
  /** 처음 켬 (기본 true). 실행 중에는 CombGridDebug.on()/off(), localStorage 'cg-debug'가 이긴다 */
  enabled?: boolean
  /** 콘솔에 보일 이름 (기본: 표 상자 id, 없으면 grid1, grid2 …) */
  name?: string
  /** 셀 값·입력 글도 찍기 (기본 false — 개인정보. 가짜 데이터 시험에서만) */
  values?: boolean
  /** 행 키 가리기 (기본 false) */
  maskKeys?: boolean
  /** 보관할 최근 기록 수 (기본 100) */
  limit?: number
}

/** 기록 한 줄 */
export interface DebugEntry {
  time: string
  kind: string
  text: string
}

/** 콘솔 명령 (window.CombGridDebug) */
export interface DebugConsole {
  on(): void
  off(): void
  /** 기록·지금 상태를 콘솔 표로 (이름 없으면 모든 그리드) */
  dump(name?: string): void
  /** 기록·상태를 글로 만들어 클립보드에 (버그 리포트에 붙이기용). 만든 글을 돌려준다 */
  copy(name?: string): string
  /** 붙은 그리드 이름 */
  list(): string[]
}

export const DEBUG_PLUGIN = 'debug'
const STORAGE_KEY = 'cg-debug'
/** 너무 잦아서 찍지 않는 이벤트 (느린 그리기는 따로 찍는다) */
const SKIP_EVENTS = new Set<string>(['render', 'cellKeyDown'])
/** 그리기가 이보다 오래 걸리면 찍는다 (ms) */
const SLOW_RENDER = 50

// 그리드 안쪽 (같은 패키지라 이름을 안다. 이름이 바뀌면 시험이 잡는다)
interface Inner<R> {
  options: CombGridOptions<R>
  lastEmitted: R[] | null
  rowsDecision: 'load' | 'first' | 'keep' | 'same' | null
  /** 지금 화면에 그린 행 (필터·페이지를 거친 뒤) */
  displayedRows: R[]
  events: { emit(name: string, payload: unknown): void }
  render(): void
  barScales(): (column: CombGridOptions<R>['columns'][number]) => { min: number; max: number } | null
  rowKeyOf(row: R): string
  setOptions(patch: Partial<CombGridOptions<R>>): void
  acceptChanges(): void
  editCell(cell: CellAddress, text: string): void
  editRow(rowKey: string, changes: Record<string, string>): void
  pasteText(text: string): PasteResult | null
  commitRows(next: R[], reason: string): void
}

interface Entry {
  name: string
  /** 지금 상태 (dump·copy에 붙는다) */
  state: () => Record<string, unknown>
  options: DebugOptions
  trail: DebugEntry[]
  /** 마지막으로 낸 키 경고 (같으면 다시 안 냄) */
  lastKeyWarn: string
}

const grids = new Map<string, Entry>()
let runtime: boolean | null = null
let seq = 0
let listening = false

function storageFlag(): boolean | null {
  try {
    const _value = globalThis.localStorage?.getItem(STORAGE_KEY)
    return _value === '1' ? true : _value === '0' ? false : null
  } catch {
    return null
  }
}

const isOn = (entry: Entry) => storageFlag() ?? runtime ?? entry.options.enabled !== false

const clock = () => {
  const _d = new Date()
  const _pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${_pad(_d.getHours())}:${_pad(_d.getMinutes())}:${_pad(_d.getSeconds())}.${_pad(_d.getMilliseconds(), 3)}`
}

function record(entry: Entry, kind: string, text: string, level: 'log' | 'warn' | 'error' = 'log'): void {
  if (!isOn(entry)) return
  entry.trail.push({ time: clock(), kind, text })
  if (entry.trail.length > (entry.options.limit ?? 100)) entry.trail.shift()
  console[level](`%c[CombGrid ${entry.name}]%c ${kind}%c ${text}`, 'color:#888', 'font-weight:600', 'font-weight:normal')
}

// ---------------------------------------------------------------- 글 만들기 (값은 숨김이 기본)

function keyText(entry: Entry, key: string | null | undefined): string {
  if (key === null || key === undefined) return '-'
  return entry.options.maskKeys ? '***' : key
}

function valueText(entry: Entry, value: unknown): string {
  const _type = value === null ? 'null' : Array.isArray(value) ? 'array' : value instanceof Date ? 'Date' : typeof value
  if (!entry.options.values) return _type === 'string' ? `string(${String(value).length}자)` : _type
  return `${_type} ${JSON.stringify(value instanceof Date ? value.toISOString() : value)}`
}

function cellText(entry: Entry, cell: CellAddress | null | undefined): string {
  return cell ? `${keyText(entry, cell.rowKey)}/${cell.colKey}` : '-'
}

function filtersText(entry: Entry, filters: Record<string, { text?: string; values?: string[]; except?: string[] }>): string {
  const _parts = Object.entries(filters).map(([key, f]) => {
    if (f.values) return `${key}=고름 ${f.values.length}개${entry.options.values ? ` ${JSON.stringify(f.values.slice(0, 5))}` : ''}`
    if (f.except) return `${key}=뺌 ${f.except.length}개${entry.options.values ? ` ${JSON.stringify(f.except.slice(0, 5))}` : ''}`
    return `${key}=글 ${entry.options.values ? JSON.stringify(f.text ?? '') : `${(f.text ?? '').length}자`}`
  })
  return _parts.length ? _parts.join(', ') : '없음'
}

const UPLOAD_WORDS: Record<UploadEvent['state'], string> = {
  start: '시작', done: '넣음', failed: '실패', stopped: '그만둠', rejected: '올리지 않음', dropped: '버림(그 행이 이제 없음)',
}

/** 올리기 한 줄. 파일 이름은 개인정보일 수 있어 종류와 크기만 */
function uploadText(entry: Entry, upload: UploadEvent): string {
  const { file: _file } = upload
  const _name = entry.options.values ? `${_file.name} ` : ''
  const _message = upload.message ? ` · ${entry.options.values ? upload.message : upload.message.split(_file.name).join('(파일 이름)')}` : ''
  return `${UPLOAD_WORDS[upload.state]} · ${keyText(entry, upload.rowKey)}/${upload.colKey} · ${_name}${_file.type || '종류 모름'} ${Math.ceil(_file.size / 1024)}KB${upload.elapsed === undefined ? '' : ` · ${upload.elapsed}ms`}${_message}`
}

/** 못 불러온 그림 주소: 서버 이름까지만 (뒤쪽에 이름·토큰이 있을 수 있다) */
function urlText(entry: Entry, url: string): string {
  if (entry.options.values) return url
  const _origin = /^(https?:)?\/\/[^/?#]+/i.exec(url)?.[0]
  return `${_origin ? `${_origin}/…` : /^[a-z][a-z0-9+.-]*:/i.exec(url)?.[0] ?? '상대 주소'} (${url.length}자)`
}

function eventText(entry: Entry, name: string, payload: Record<string, unknown>): string {
  switch (name) {
    case 'rowsChange': return `${payload.reason} · ${(payload.rows as unknown[]).length}행`
    case 'paste': {
      const _r = payload as unknown as PasteResult
      return `행 ${_r.rows} · 새 행 ${_r.added} · 칸 ${_r.cells} · 오류 ${_r.errors} · 버림 ${_r.dropped}${_r.header ? ' · 머리글로 맞춤' : ''}`
    }
    case 'sortChange': return JSON.stringify(payload.sort)
    case 'filterChange': return filtersText(entry, payload.filters as Record<string, { text?: string }>)
    case 'pageChange': return `${payload.page}페이지 · 페이지당 ${payload.pageSize}`
    case 'selectionChange': return `${(payload.keys as string[]).length}개 선택`
    case 'activeCellChange': return cellText(entry, payload.cell as CellAddress | null)
    case 'rowClick': return `행 ${keyText(entry, payload.rowKey as string)}`
    case 'cellClick': return `칸 ${keyText(entry, payload.rowKey as string)}/${(payload.column as { key: string }).key}`
    case 'buttonClick': return `${payload.name} · 행 ${keyText(entry, payload.rowKey as string)}`
    case 'settingsChange': {
      if (!payload.settings) return '초기화'
      const _regrouped = ((payload.settings as { columns?: ColumnSetting[] }).columns ?? []).filter((c) => c.group)
      return `저장 · ${Object.keys(payload.settings).filter((k) => k !== 'v').join(', ')}${_regrouped.length ? ` · 묶음 옮긴 컬럼 ${_regrouped.map((c) => `${c.key} → ${c.group!.join(' › ') || '묶음 없음'}`).join(', ')}` : ''}`
    }
    case 'markChange': return `취소선 ${(payload.strike as string[]).length}행, 색 ${Object.keys(payload.color as object).length}행`
    case 'rowPickChange': return `행 번호로 ${(payload.keys as string[]).length}행 고름${(payload.keys as string[]).length ? `: ${(payload.keys as string[]).slice(0, 5).join(', ')}${(payload.keys as string[]).length > 5 ? ' …' : ''}` : ''}`
    case 'rowKeepChange': return `모아 둔 행 ${(payload.keys as string[]).join(', ') || '없음'}`
    case 'pinRightChange': return `오른쪽 고정 ${(payload.keys as string[]).join(', ') || '없음'}`
    case 'treeToggle': return `${keyText(entry, payload.rowKey as string)} ${payload.expanded ? '펼침' : '접음'}`
    case 'groupChange': return (payload.groupBy as string[]).join(' › ') || '묶지 않음'
    case 'groupToggle': return `${(payload.path as string[]).map((t) => valueText(entry, t)).join(' › ')} ${payload.expanded ? '펼침' : '접음'}`
    case 'upload': return uploadText(entry, payload as unknown as UploadEvent)
    case 'imageError': return `그림을 못 불러옴 · ${keyText(entry, payload.rowKey as string)}/${(payload.column as { key: string }).key} · ${urlText(entry, payload.url as string)}`
    case 'cellEditStart': return `${keyText(entry, payload.rowKey as string)}/${(payload.column as { key: string }).key} · 값 ${valueText(entry, payload.value)}`
    case 'cellEditEnd': return `${keyText(entry, payload.rowKey as string)}/${(payload.column as { key: string }).key} · ${payload.cancelled ? '취소' : '확정'}`
    case 'addedColumnsChange': return `${payload.reason} · ${(payload.columns as { key: string; title: string; type: string }[]).map((c) => `${c.key}(${c.title}, ${c.type})`).join(', ') || '없음'}`
    case 'editModeChange': {
      const _changes = payload.changes as { added: unknown[]; modified: unknown[]; removed: unknown[] } | undefined
      return payload.editing ? '편집 시작' : _changes ? `저장 · 추가 ${_changes.added.length}, 고침 ${_changes.modified.length}, 지움 ${_changes.removed.length}` : '취소'
    }
    case 'cellDblClick': return `칸${keyText(entry, payload.rowKey as string)}/${(payload.column as { key: string }).key}`
    case 'rowDblClick': return `행 ${keyText(entry, payload.rowKey as string)}`
    case 'cellChange': {
      const _changes = payload.changes as CellChange[]
      return `${payload.reason} · ${_changes.length}칸 · ${_changes.slice(0, 5).map((c) => `${keyText(entry, c.rowKey)}/${c.column.key} ${valueText(entry, c.oldValue)} → ${valueText(entry, c.value)}`).join(', ')}${_changes.length > 5 ? ' …' : ''}`
    }
    case 'cellCopy': return `${payload.cut ? '잘라내기' : '복사'} ${valueText(entry, payload.text)}`
    case 'viewChange': return `${payload.wide ? '넓은 화면' : '좁은 화면'} → ${payload.view}`
    case 'note': return `${payload.text}${payload.rowKey === undefined ? '' : ` · 행 ${keyText(entry, payload.rowKey as string)}`}`
    case 'columnResize': return `${payload.key} → ${payload.width === null ? '기본 너비' : `${payload.width}px`}`
    default: return JSON.stringify(payload)
  }
}

// ---------------------------------------------------------------- 키 점검 (빈 키·겹친 키·숫자 키)

function checkKeys(entry: Entry, inner: Inner<AnyRow>): { empty: number; duplicate: string[]; numeric: number } {
  const _rowKey = inner.options.rowKey
  const _seen = new Set<string>()
  const _duplicate = new Set<string>()
  let _empty = 0
  let _numeric = 0
  for (const row of inner.options.rows ?? []) {
    const _raw = typeof _rowKey === 'function' ? _rowKey(row) : (row as Record<string, unknown>)[_rowKey]
    if (_raw === null || _raw === undefined || _raw === '') _empty++
    else if (typeof _raw === 'number') _numeric++
    const _key = inner.rowKeyOf(row)
    if (_seen.has(_key)) _duplicate.add(keyText(entry, _key))
    _seen.add(_key)
  }
  return { empty: _empty, duplicate: [..._duplicate], numeric: _numeric }
}

function warnKeys(entry: Entry, inner: Inner<AnyRow>): void {
  const _check = checkKeys(entry, inner)
  // 같은 경고를 편집할 때마다 되풀이하지 않는다
  const _sign = `${_check.empty}|${_check.duplicate.join(',')}`
  if (_sign === entry.lastKeyWarn) return
  entry.lastKeyWarn = _sign
  if (_check.empty) record(entry, '키 경고', `빈 키 ${_check.empty}행 (rowKey 값이 null·undefined·''): 그리드 안에서만 임시 키(~new-n)로 구분한다`, 'warn')
  if (_check.duplicate.length) record(entry, '키 경고', `겹친 키 ${_check.duplicate.length}개: ${_check.duplicate.slice(0, 10).join(', ')}`, 'warn')
}

// ---------------------------------------------------------------- 내부 함수 감싸기

function wrap<T extends object, K extends keyof T>(target: T, name: K, around: (original: T[K]) => T[K]): () => void {
  const _had = Object.prototype.hasOwnProperty.call(target, name)
  const _own = target[name]
  target[name] = around(_own)
  return () => {
    if (_had) target[name] = _own
    else delete target[name]
  }
}

function failed(entry: Entry, where: string, error: unknown): void {
  if (!isOn(entry)) return
  const _message = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  record(entry, '오류', `${where} 안에서 ${_message}`, 'error')
  console.groupCollapsed(`%c[CombGrid ${entry.name}]%c 오류 직전 기록 ${entry.trail.length}개`, 'color:#888', 'color:#c00;font-weight:600')
  console.table(entry.trail)
  if (error instanceof Error && error.stack) console.log(error.stack)
  console.groupEnd()
}

function instrument(entry: Entry, inner: Inner<AnyRow>): () => void {
  const _undo: (() => void)[] = []
  const _guard = <K extends 'setOptions' | 'acceptChanges' | 'editCell' | 'editRow' | 'pasteText' | 'commitRows'>(name: K, before?: (...args: Parameters<Inner<AnyRow>[K]>) => void, after?: (result: ReturnType<Inner<AnyRow>[K]>, ...args: Parameters<Inner<AnyRow>[K]>) => void) => {
    _undo.push(wrap(inner, name, (original) => function (this: Inner<AnyRow>, ...args: unknown[]) {
      try {
        before?.(...(args as Parameters<Inner<AnyRow>[K]>))
        const _result = (original as (...a: unknown[]) => unknown).apply(this, args)
        after?.(_result as ReturnType<Inner<AnyRow>[K]>, ...(args as Parameters<Inner<AnyRow>[K]>))
        return _result
      } catch (error) {
        failed(entry, name, error)
        throw error
      }
    } as Inner<AnyRow>[K]))
  }

  _guard('setOptions', (patch) => {
    const _other = Object.keys(patch).filter((k) => k !== 'rows' && k !== 'rowsVersion')
    if (_other.length) record(entry, 'setOptions', _other.join(', '))
  }, (_result, patch) => {
    const _rows = inner.options.rows?.length ?? 0
    switch (inner.rowsDecision) {
      case 'load': record(entry, '비교 기준', `새로 잡음 — 새로 불러옴(setRows reset·rowsVersion) · ${_rows}행`); break
      case 'first': record(entry, '비교 기준', `새로 잡음 — 처음 들어온 행 · ${_rows}행`); break
      case 'keep': record(entry, '비교 기준', `그대로 — rows가 그리드가 낸 배열이 아님(가공한 새 배열·새 조회) · ${_rows}행. 새로 조회한 것이면 setRows(rows, { reset: true }) 또는 rowsVersion을 바꿀 것 (안 하면 바뀐 행으로 잡힌다)`); break
      case 'same': record(entry, 'setRows', `그리드가 낸 배열 그대로 · ${_rows}행 (바뀐 행 표시 유지)`); break
    }
    if ('rows' in patch) warnKeys(entry, inner)
  })
  _guard('acceptChanges', () => record(entry, '비교 기준', 'acceptChanges() — 지금 행을 새 기준으로'))
  _guard('editCell', (cell, text) => {
    const _row = (inner.options.rows ?? []).find((r) => inner.rowKeyOf(r) === cell.rowKey)
    const _old = _row ? (_row as Record<string, unknown>)[cell.colKey] : undefined
    record(entry, '편집 확정', `${cellText(entry, cell)} · 이전 ${valueText(entry, _old)} → 입력 ${valueText(entry, text)}`)
  })
  _guard('editRow', (rowKey, changes) => record(entry, '카드 편집', `${keyText(entry, rowKey)} · 칸 ${Object.keys(changes).join(', ')}`))
  _guard('pasteText', (text) => {
    const _lines = text.replace(/\r\n?/g, '\n').split('\n')
    const _blank = _lines.filter((l, i) => i < _lines.length - 1 && l.trim() === '').length
    record(entry, '붙여넣기', `받은 글 ${_lines.length}줄(가운데 빈 줄 ${_blank}) · 시작 칸 ${cellText(entry, ((inner as unknown as CombGrid<AnyRow>) as CombGrid<AnyRow>).getActiveCell())}${entry.options.values ? ` · ${JSON.stringify(text.slice(0, 200))}` : ''}`)
  })
  // 행 바뀜 자체는 rowsChange 이벤트가 찍는다. 여기서는 키 점검만
  _guard('commitRows', undefined, () => warnKeys(entry, inner))
  // 이벤트는 구독하지 않고 내보내는 함수를 감싼다: 구독하면 그리드가 호스트가 듣는 줄 알고 동작을 바꾼다(카드 자세히 창 등)
  _undo.push(wrap(inner.events, 'emit', (original) => function (this: Inner<AnyRow>['events'], name: string, payload: unknown) {
    // 플러그인 기록(note)은 그 종류를 이름으로
    if (!SKIP_EVENTS.has(name) && isOn(entry)) record(entry, name === 'note' ? (payload as { kind: string }).kind : name, eventText(entry, name, payload as Record<string, unknown>))
    original.call(this, name, payload)
  }))
  let _shown = -1
  let _lastSource: AnyRow[] | undefined
  let _loadingFrom: number | null = null
  let _lastCharts = ''
  const _noteCharts = () => {
    const _charts = chartText(entry, inner)
    if (_charts === _lastCharts) return
    if (_charts) record(entry, '칸 그림', _charts, _charts.includes('못 그림') ? 'warn' : undefined)
    _lastCharts = _charts
  }
  // 첫 그리기는 플러그인이 붙기 전에 끝나 있다
  if (isOn(entry)) _noteCharts()
  let _lastLook = JSON.stringify((inner as unknown as CombGrid<AnyRow>).getAppearance())
  _undo.push(wrap(inner, 'render', (original) => function (this: Inner<AnyRow>) {
    const _start = performance.now()
    original.call(this)
    if (!isOn(entry)) return
    const _elapsed = Math.round(performance.now() - _start)
    const _rows = inner.displayedRows.length
    // 불러오는 중: 켜고 끈 때와 걸린 시간 (끄는 것을 잊으면 "끝"이 안 찍힌다)
    if (!!inner.options.loading !== (_loadingFrom !== null)) {
      record(entry, '불러오는 중', inner.options.loading ? `시작 · 있던 행 ${inner.options.rows?.length ?? 0}` : `끝 · ${Math.round(_start - _loadingFrom!)}ms · 받은 행 ${inner.options.rows?.length ?? 0}`)
      _loadingFrom = inner.options.loading ? _start : null
    }
    // 모양 설정이 바뀜 (어느 단계에서 정한 값이든 지금 쓰는 값으로)
    const _look = JSON.stringify((inner as unknown as CombGrid<AnyRow>).getAppearance())
    if (_look !== _lastLook) {
      const _before = JSON.parse(_lastLook) as Record<string, unknown>
      const _now = JSON.parse(_look) as Record<string, unknown>
      const _changed = [...new Set([...Object.keys(_before), ...Object.keys(_now)])].filter((k) => JSON.stringify(_before[k]) !== JSON.stringify(_now[k]))
      record(entry, '보기 설정', _changed.map((k) => `${k} ${JSON.stringify(_before[k]) ?? '기본'} → ${JSON.stringify(_now[k]) ?? '기본'}`).join(' · '))
      _lastLook = _look
    }
    // 칸 막대·작은 선: 안 그려질 때 까닭을 알 수 있게 (바뀔 때만)
    _noteCharts()
    if (_elapsed > SLOW_RENDER) record(entry, '느린 그리기', `${_elapsed}ms · 보이는 행 ${_rows}`, 'warn')
    // 피벗(comb-grid/pivot)이 만든 행이면 무엇을 얼마로 묶었는지 한 번 (진입점을 불러오지 않고 표시만 읽는다)
    const _source = inner.options.rows
    if (_source !== _lastSource) {
      _lastSource = _source
      const _pivot = (_source as unknown as Record<symbol, Record<string, number> | undefined> | undefined)?.[Symbol.for('comb-grid.pivot')]
      if (_pivot) record(entry, '피벗', `원본 ${_pivot.sourceRows}행 → ${_pivot.rows}행 × ${_pivot.columns}열 · ${_pivot.elapsed}ms${_pivot.others ? ` · 기타로 묶은 값 ${_pivot.others}` : ''}${_pivot.hiddenColumns ? ` · 안 그린 열 묶음 ${_pivot.hiddenColumns}` : ''}`, _pivot.hiddenColumns ? 'warn' : undefined)
    }
    if (_rows !== _shown) record(entry, '보이는 행', `${_rows}행 (받은 행 ${inner.options.rows?.length ?? 0})`)
    _shown = _rows
  }))
  return () => { for (const undo of _undo.reverse()) undo() }
}

/** 칸 막대의 눈금과 작은 선의 값 상태. 숫자는 셀 값이라 values를 켰을 때만 */
function chartText(entry: Entry, inner: Inner<AnyRow>): string {
  const _rows = inner.options.rows ?? []
  if (!_rows.length) return ''
  const _scaleOf = inner.barScales()
  return inner.options.columns.flatMap((column) => {
    if (column.bar) {
      const _scale = _scaleOf(column)
      return [`${column.key} 막대 ${!_scale ? '못 그림 (숫자가 없거나 모두 0)' : entry.options.values ? `${_scale.min} ~ ${_scale.max}` : '그림'}`]
    }
    if (!column.spark) return []
    const _bad = _rows.filter((row) => { const _value = column.value ? column.value(row) : row[column.key]; return _value !== null && _value !== undefined && !Array.isArray(_value) }).length
    return [`${column.key} 작은 선 ${_bad ? `못 그림 (값이 배열이 아닌 행 ${_bad})` : '그림'}`]
  }).join(' · ')
}

// ---------------------------------------------------------------- 상태

function snapshot(entry: Entry, _grid: CombGrid<AnyRow>): Record<string, unknown> {
  const _inner = _grid as unknown as Inner<AnyRow>
  const _changes = _grid.getChanges()
  const _keys = checkKeys(entry, _inner)
  return {
    이름: entry.name,
    rowKey: typeof _inner.options.rowKey === 'function' ? '(함수)' : _inner.options.rowKey,
    칸: _grid.getColumns().filter((c) => c.visible).map((c) => c.column.key).join(', '),
    행: _grid.getRows().length,
    보이는행: _inner.displayedRows.length,
    편집모드: _inner.options.editMode ? (_grid.isEditing() ? '편집 중' : '보는 중') : '안 씀',
    더한컬럼: _grid.getAddedColumns().map((c) => `${c.key}(${c.type})`).join(', ') || '없음',
    고칠칸: _inner.options.readOnly ? '없음 (readOnly)' :_grid.getColumns().filter((c) => c.column.editable).map((c) => `${c.column.key}(${c.column.editor ?? 'text'})`).join(', ') || '없음',
    불러오는중: _grid.isLoading() ? '예' : '아니요',
    보기설정: JSON.stringify(_grid.getAppearance()),
    올리는중: _grid.isUploading() ? '있음' : '없음',
    읽은설정: Object.keys(_grid.getSettings() ?? {}).filter((k) => k !== 'v').join(', ') || '없음',
    바뀐것: `추가 ${_changes.added.length} · 수정 ${_changes.modified.length} · 삭제 ${_changes.removed.length}`,
    오류칸: _grid.getErrors().map((e) => cellText(entry, e)).join(', ') || '없음',
    정렬: JSON.stringify(_grid.getSort()),
    필터: filtersText(entry, _grid.getFilters() as Record<string, { text?: string }>),
    페이지: `${_grid.getPage()} · 페이지당 ${_grid.getPageSize()}`,
    활성칸: cellText(entry, _grid.getActiveCell()),
    선택: _grid.getSelected().length,
    보기: `좁은 화면 ${_grid.getView()} · 넓은 화면 ${_grid.getWideView()} · 고를 수 있는 보기 ${_grid.getViews().join(', ') || '없음'}`,
    키: `빈 ${_keys.empty} · 겹침 ${_keys.duplicate.length} · 숫자 ${_keys.numeric}`,
    화면: `${globalThis.innerWidth ?? '?'}×${globalThis.innerHeight ?? '?'} · ${globalThis.navigator?.userAgent ?? ''}`,
  }
}

function pick(name?: string): Entry[] {
  return name === undefined ? [...grids.values()] : [...grids.values()].filter((e) => e.name === name)
}

const debugConsole: DebugConsole = {
  on() {
    runtime = true
    if (storageFlag() === false) console.warn("[CombGrid] localStorage['cg-debug'] = '0' 이라 꺼진 채다. 지우거나 '1'로")
  },
  off() { runtime = false },
  dump(name) {
    for (const entry of pick(name)) {
      console.group(`[CombGrid ${entry.name}] 기록 ${entry.trail.length}개`)
      console.table(entry.trail)
      console.table(entry.state())
      console.groupEnd()
    }
  },
  copy(name) {
    const _text = pick(name).map((entry) => [
      `## CombGrid ${entry.name}`,
      ...Object.entries(entry.state()).map(([k, v]) => `- ${k}: ${v}`),
      '',
      ...entry.trail.map((t) => `${t.time} ${t.kind} ${t.text}`),
    ].join('\n')).join('\n\n')
    globalThis.navigator?.clipboard?.writeText(_text).catch(() => undefined)
    return _text
  },
  list: () => [...grids.keys()],
}

function listenGlobalErrors(): void {
  if (listening || typeof window === 'undefined') return
  listening = true
  const _report = (error: unknown) => {
    // 그리드 밖 오류도 직전 그리드 조작과 같이 보이게 (어느 쪽 문제인지 가르기 쉽게)
    for (const entry of grids.values()) if (entry.trail.length) failed(entry, '페이지', error)
  }
  window.addEventListener('error', (e) => _report(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => _report(e.reason))
}

/** 기록할 곳을 만들고 콘솔 명령을 켠다. 이름이 겹치면 뒤에 +를 붙인다 */
function register(name: string, options: DebugOptions, state: Entry['state']): Entry {
  let _name = name
  while (grids.has(_name)) _name = `${_name}+`
  const entry: Entry = { name: _name, state, options, trail: [], lastKeyWarn: '0|' }
  grids.set(_name, entry)
  ;(globalThis as { CombGridDebug?: DebugConsole }).CombGridDebug = debugConsole
  listenGlobalErrors()
  return entry
}

const SLICER_KINDS: Record<SlicerChange['reason'], string> = { select: '고름', clear: '지움', rows: '원본바꿈', state: '되살림' }

/**
 * 슬라이서 기록: 고름·지움·원본 바꿈·되살림마다 항목 이름, 고른 개수, 행 수, 걸린 시간. 끊는 함수를 돌려준다.
 *   const stop = debugSlicer(set, { name: 'sales-slicer' })
 */
export function debugSlicer<R = AnyRow>(set: SlicerCore<R>, options: Pick<DebugOptions, 'enabled' | 'name' | 'limit'> = {}): () => void {
  const entry = register(options.name ?? `slicer${++seq}`, options, () => ({
    이름: entry.name,
    항목: set.fields.map((f) => `${f.key} ${set.itemsOf(f.key).length}가지`).join(', '),
    고른것: Object.entries(set.getState()).map(([key, values]) => `${key} ${values.length}개`).join(', ') || '없음',
    거른행: set.rows.length,
  }))
  record(entry, '붙음', `항목 ${set.fields.length} · 행 ${set.rows.length}`)
  const _stop = set.subscribe((c) => record(entry, SLICER_KINDS[c.reason], `${c.field ?? '모두'} · 고른 값 ${c.selected} · 행 ${c.rows}/${c.total} · ${c.elapsed.toFixed(1)}ms`))
  return () => {
    _stop()
    grids.delete(entry.name)
  }
}

/** 디버그 플러그인 */
export function debug<R = AnyRow>(options: DebugOptions = {}): CombGridPlugin<R> {
  return {
    name: DEBUG_PLUGIN,
    install(grid: CombGrid<R>, host: HTMLElement) {
      const entry = register(options.name ?? (host.id || `grid${++seq}`), options, () => snapshot(entry, grid as unknown as CombGrid<AnyRow>))
      const _inner = grid as unknown as Inner<AnyRow>
      const _unwrap = instrument(entry, _inner)
      record(entry, '붙음', `행 ${grid.getRows().length} · 칸 ${grid.getColumns().length} · 끄기 CombGridDebug.off(), 기록 CombGridDebug.dump()`)
      warnKeys(entry, _inner)
      return () => {
        _unwrap()
        grids.delete(entry.name)
      }
    },
  }
}

/** 콘솔 명령 (import해서 코드로 쓸 때) */
export const CombGridDebug = debugConsole
