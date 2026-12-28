import type { CombGridTexts } from '../core/types.js'
import { expandDateRange, normalizeDateText, parseRange } from '../core/filter.js'
import { intlCode } from '../i18n/index.js'
import { placePopup, showPopup } from './popup.js'

export type CalendarTexts = Pick<CombGridTexts, 'datePick' | 'calPrev' | 'calNext' | 'calToday' | 'calClear' | 'calDone' | 'calTime' | 'calThisMonth' | 'calLastMonth' | 'calThisYear' | 'calRangeStart' | 'calRangeEnd'>

/**
 * 달력: 날짜 칸을 고칠 때와 날짜 필터에서 쓴다.
 * 포커스는 입력칸에 그대로 있고 달력은 입력칸의 글자를 따라간다. 그래서 글자로 적기와 고르기를 섞어 쓸 수 있고, 편집도 끝나지 않는다.
 * 화살표 = 하루·한 주, PageUp·PageDown = 한 달, Enter = 고르기, Esc = 달력만 닫기.
 */
export interface CalendarOptions {
  /** 이 입력칸의 글자를 읽고 쓴다 */
  input: HTMLInputElement
  /** 이 아래에 놓는다. 안을 눌러도 닫히지 않는다 */
  anchor: HTMLElement
  /** datetime = 날짜를 고른 뒤 시각도 적는다. range = 시작일과 종료일 */
  mode: 'date' | 'datetime' | 'range'
  texts: CalendarTexts
  /** 다 골랐다. 입력칸에는 이미 들어 있다 */
  done(): void
  /** 달력 안의 시각 칸에서 표의 다른 곳이나 바깥으로 포커스가 나갔다 */
  left?(to: Node | null): void
  /** 닫혔다 (고르고 닫을 때는 done보다 먼저) */
  closed?(): void
}

export interface CalendarHandle {
  close(): void
  contains(node: Node | null): boolean
}

interface Day { y: number; m: number; d: number }

const YEARS = 12
const two = (n: number) => String(n).padStart(2, '0')
const textOf = ({ y, m, d }: Day) => `${String(y).padStart(4, '0')}-${two(m)}-${two(d)}`
const utc = ({ y, m, d }: Day) => { const _date = new Date(Date.UTC(2000, m - 1, d)); _date.setUTCFullYear(y, m - 1, d); return _date }
const dayOf = (date: Date): Day => ({ y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() })
const lastDay = (y: number, m: number) => utc({ y, m: m + 1, d: 0 }).getUTCDate()
const addDays = (day: Day, n: number) => dayOf(utc({ ...day, d: day.d + n }))
/** 그 달에 없는 날이면 말일로 (1월 31일 → 2월 28일) */
const addMonths = (day: Day, n: number): Day => {
  const { y, m } = dayOf(utc({ y: day.y, m: day.m + n, d: 1 }))
  return { y, m, d: Math.min(day.d, lastDay(y, m)) }
}
const clampYear = (day: Day): Day => (day.y < 1 ? { y: 1, m: 1, d: 1 } : day.y > 9999 ? { y: 9999, m: 12, d: 31 } : day)

function today(): Day {
  const _now = new Date()
  return { y: _now.getFullYear(), m: _now.getMonth() + 1, d: _now.getDate() }
}

/** 적은 글자의 날짜와 시각. 없는 날짜면 null */
export function parseDay(text: string): { day: Day; time: string } | null {
  const _match = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?.*)?$/.exec(normalizeDateText(text.trim().replace(/^(\d{4})(\d{2})(\d{2})(?=\s|$)/, '$1-$2-$3').replace(/\s*([-./])\s*/g, '$1').replace(/\.$/, '')))
  if (!_match) return null
  const _day = { y: Number(_match[1]), m: Number(_match[2]), d: Number(_match[3]) }
  if (_day.m < 1 || _day.m > 12 || _day.d < 1 || _day.d > lastDay(_day.y, _day.m)) return null
  return { day: _day, time: _match[4] && Number(_match[4]) < 24 && Number(_match[5]) < 60 ? `${two(Number(_match[4]))}:${_match[5]}${_match[6] ? `:${_match[6]}` : ''}` : '' }
}

/** 필터 글자의 첫날과 끝날 ('2026-02' = 2월 1일부터 28일까지). 한쪽이 없으면 null */
export function parseDays(text: string): { from: Day | null; to: Day | null } | null {
  const _part = (part: string) => { const _text = normalizeDateText(part); return /^\d{4}(-\d{2}){0,2}( .*)?$/.test(_text) ? _text.slice(0, 10) : null }
  const _range = parseRange(expandDateRange(text), _part)
  if (!_range) return null
  const _from = (part: string) => parseDay(part.length === 4 ? `${part}-01-01` : part.length === 7 ? `${part}-01` : part)?.day ?? null
  const _to = (part: string) => {
    if (part.length > 7) return _from(part)
    const _day = _from(part.length === 4 ? `${part}-12` : part)
    return _day && { ..._day, d: lastDay(_day.y, _day.m) }
  }
  if (_range.equal !== undefined) return { from: _from(_range.equal), to: _to(_range.equal) }
  return { from: _range.min === undefined ? null : _from(_range.min), to: _range.max === undefined ? null : _to(_range.max) }
}

let serial = 0
let opened: CalendarHandle | null = null

export function closeCalendar(): void {
  opened?.close()
}

export function openCalendar(options: CalendarOptions): CalendarHandle {
  opened?.close()
  const { input: _input, mode: _mode, texts: _texts } = options
  const _id = `cg-cal-${++serial}`
  const _before = _input.value
  const _now = today()
  let _level: 'day' | 'month' | 'year' = 'day'
  let _cursor: Day = _now
  /** 필터에서 먼저 고른 끝 */
  let _first: Day | null = null
  /** 필터: 끝을 고르는 동안 마우스가 있는 날 */
  let _hover: Day | null = null
  let _isTyped = false
  let _isOwn = false

  const _pop = document.createElement('div')
  _pop.className = 'cg-cal'
  _pop.setAttribute('role', 'dialog')
  _pop.setAttribute('aria-label', _texts.datePick)
  const _button = (className: string, text: string, press: () => void, label?: string) => {
    const _el = Object.assign(document.createElement('button'), { type: 'button', className, textContent: text, tabIndex: -1 })
    if (label) _el.setAttribute('aria-label', label)
    _el.addEventListener('click', press)
    return _el
  }

  // ------------------------------------------------------------------ 글자와 맞추기

  const _follow = () => {
    const _day = _mode === 'range' ? parseDays(_input.value)?.from ?? parseDays(_input.value)?.to : parseDay(_input.value)?.day
    if (_day) _cursor = _day
  }
  const _write = (text: string) => {
    if (_input.value === text) return
    _isOwn = true
    _input.value = text
    _input.dispatchEvent(new Event('input', { bubbles: true }))
    _isOwn = false
  }
  /** 날짜를 바꿔도 적혀 있던 시각은 남긴다 */
  const _withTime = (day: Day) => { const _time = _mode === 'datetime' ? parseDay(_input.value)?.time : ''; return textOf(day) + (_time ? ` ${_time}` : '') }

  const _finish = () => { _close(); options.done() }

  const _pick = (day: Day) => {
    _cursor = day
    if (_mode === 'range') {
      if (!_first) { _first = day; _hover = null; _draw(); return }
      const [_from, _to] = [textOf(_first), textOf(day)].sort()
      _write(_from === _to ? _from : `${_from}~${_to}`)
      return _finish()
    }
    _write(_withTime(day))
    if (_mode === 'date') return _finish()
    _draw()
    _input.focus()
  }

  // ------------------------------------------------------------------ 그리기

  const _head = document.createElement('div')
  _head.className = 'cg-cal-head'
  const _prev = _button('cg-cal-move', '', () => _turn(-1), _texts.calPrev)
  const _title = _button('cg-cal-title', '', () => { _level = _level === 'day' ? 'month' : 'year'; _draw() })
  _title.setAttribute('aria-live', 'polite')
  const _next = _button('cg-cal-move cg-cal-next', '', () => _turn(1), _texts.calNext)
  _head.append(_prev, _title, _next)
  const _body = document.createElement('div')
  _body.id = _id
  _pop.append(_head, _body)

  const _turn = (step: number) => {
    _cursor = clampYear(addMonths(_cursor, step * (_level === 'day' ? 1 : _level === 'month' ? 12 : 12 * YEARS)))
    _draw()
  }
  const _format = (day: Day, form: Intl.DateTimeFormatOptions) => utc(day).toLocaleDateString(intlCode(), { ...form, timeZone: 'UTC' })
  /** 한 주의 첫 요일 (0 = 일요일). 그 언어의 관례대로 */
  const _weekStart = (() => {
    try {
      const _locale = new Intl.Locale(intlCode()) as Intl.Locale & { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } }
      return ((_locale.getWeekInfo?.() ?? _locale.weekInfo)?.firstDay ?? 7) % 7
    } catch { return 0 }
  })()

  const _drawDays = () => {
    const _table = document.createElement('table')
    _table.className = 'cg-cal-days'
    _table.setAttribute('role', 'grid')
    const _start = addDays({ ..._cursor, d: 1 }, -((utc({ ..._cursor, d: 1 }).getUTCDay() - _weekStart + 7) % 7))
    const _weekend = (day: Day) => { const _no = utc(day).getUTCDay(); return _no === 0 ? ' cg-cal-sun' : _no === 6 ? ' cg-cal-sat' : '' }
    const _names = _table.createTHead().insertRow()
    for (let i = 0; i < 7; i++) {
      const _day = addDays(_start, i)
      const _th = Object.assign(document.createElement('th'), { scope: 'col', textContent: _format(_day, { weekday: 'short' }), className: _weekend(_day).trim() })
      _th.setAttribute('aria-label', _format(_day, { weekday: 'long' }))
      _names.append(_th)
    }
    const _range = _mode === 'range' ? (_first ? { from: _first, to: _hover ?? _cursor } : parseDays(_input.value)) : null
    const _ends = _range ? [_range.from && textOf(_range.from), _range.to && textOf(_range.to)] : []
    if (_first && _ends[0]! > _ends[1]!) _ends.reverse()
    const _chosen = _mode === 'range' ? _ends : [parseDay(_input.value) && textOf(parseDay(_input.value)!.day)]
    const _rows = _table.createTBody()
    // 늘 여섯 줄: 달을 넘길 때 창의 높이가 바뀌지 않는다
    for (let w = 0; w < 6; w++) {
      const _row = _rows.insertRow()
      for (let i = 0; i < 7; i++) {
        const _day = addDays(_start, w * 7 + i)
        const _text = textOf(_day)
        const _cell = _row.insertCell()
        const _isIn = _mode === 'range' && _range && (!_ends[0] || _text >= _ends[0]) && (!_ends[1] || _text <= _ends[1])
        if (_isIn) _cell.className = 'cg-cal-in'
        if (_day.y < 1 || _day.y > 9999) continue
        const _el = _button(`cg-cal-day${_weekend(_day)}${_day.m === _cursor.m ? '' : ' cg-cal-other'}`, String(_day.d), () => _pick(_day), _format(_day, { dateStyle: 'full' } as Intl.DateTimeFormatOptions))
        _el.dataset.day = _text
        if (_text === textOf(_now)) { _el.classList.add('cg-cal-today'); _el.setAttribute('aria-current', 'date') }
        if (_chosen.includes(_text)) _el.classList.add('cg-cal-on')
        _cell.setAttribute('role', 'gridcell')
        _cell.setAttribute('aria-selected', String(_chosen.includes(_text) || !!_isIn))
        if (_text === textOf(_cursor)) { _el.id = `${_id}-at`; _el.classList.add('cg-cal-at') }
        _cell.append(_el)
      }
    }
    return _table
  }

  /** 월 고르기와 연도 고르기 */
  const _drawList = () => {
    const _box = Object.assign(document.createElement('div'), { className: 'cg-cal-list' })
    const _isMonth = _level === 'month'
    const _from = _isMonth ? 1 : yearPage(_cursor.y)
    for (let n = _from; n < _from + 12; n++) {
      if (n > 9999) break
      const _day: Day = _isMonth ? { y: _cursor.y, m: n, d: 1 } : { y: n, m: 1, d: 1 }
      const _el = _button('cg-cal-item', _isMonth ? _format(_day, { month: 'short' }) : String(n), () => _choose(n))
      if (n === (_isMonth ? _cursor.m : _cursor.y)) { _el.id = `${_id}-at`; _el.classList.add('cg-cal-at') }
      if (_isMonth ? _cursor.y === _now.y && n === _now.m : n === _now.y) _el.classList.add('cg-cal-today')
      _box.append(_el)
    }
    return _box
  }
  const _choose = (n: number) => {
    if (_level === 'month') { _cursor = { y: _cursor.y, m: n, d: Math.min(_cursor.d, lastDay(_cursor.y, n)) }; _level = 'day' }
    else { _cursor = { y: n, m: _cursor.m, d: Math.min(_cursor.d, lastDay(n, _cursor.m)) }; _level = 'month' }
    _draw()
  }

  let _time: HTMLInputElement | null = null
  let _hint: HTMLElement | null = null
  const _draw = () => {
    const _from = yearPage(_cursor.y)
    _title.textContent = _level === 'day' ? _format({ ..._cursor, d: 1 }, { year: 'numeric', month: 'long' }) : _level === 'month' ? _format({ ..._cursor, d: 1 }, { year: 'numeric' }) : `${_from} ~ ${Math.min(9999, _from + YEARS - 1)}`
    _title.disabled = _level === 'year'
    _body.replaceChildren(_level === 'day' ? _drawDays() : _drawList())
    _input.setAttribute('aria-activedescendant', `${_id}-at`)
    if (_time && document.activeElement !== _time) {
      const _text = parseDay(_input.value)?.time ?? ''
      _time.step = _text.length > 5 ? '1' : '60'
      _time.value = _text
    }
    if (_hint) _hint.textContent = _first ? _texts.calRangeEnd : _texts.calRangeStart
  }

  // ------------------------------------------------------------------ 아래쪽

  const _foot = document.createElement('div')
  _foot.className = 'cg-cal-foot'
  const _clear = _button('cg-cal-button', _texts.calClear, () => { _write(''); _finish() })
  if (_mode === 'range') {
    _hint = Object.assign(document.createElement('p'), { className: 'cg-cal-hint' })
    _hint.setAttribute('role', 'status')
    _pop.insertBefore(_hint, _head)
    const _month = (day: Day) => textOf(day).slice(0, 7)
    const _quick = (text: string, value: string) => _button('cg-cal-button', text, () => { _write(value); _finish() })
    _foot.append(_quick(_texts.calThisMonth, _month(_now)), _quick(_texts.calLastMonth, _month(addMonths(_now, -1))), _quick(_texts.calThisYear, textOf(_now).slice(0, 4)), _clear)
  } else {
    if (_mode === 'datetime') {
      const _label = Object.assign(document.createElement('label'), { className: 'cg-cal-time' })
      _time = Object.assign(document.createElement('input'), { type: 'time' })
      _label.append(Object.assign(document.createElement('span'), { textContent: _texts.calTime }), _time)
      _time.addEventListener('input', () => _write(textOf(parseDay(_input.value)?.day ?? _cursor) + (_time!.value ? ` ${_time!.value}` : '')))
      _time.addEventListener('keydown', (event) => {
        event.stopPropagation()
        if (event.key === 'Enter') { event.preventDefault(); _finish() }
        else if (event.key === 'Escape') { event.preventDefault(); _cancel(); _input.focus() }
      })
      _time.addEventListener('blur', (event) => {
        const _to = event.relatedTarget as Node | null
        if (_isClosed || _to === _input || _pop.contains(_to) || (!_to && !document.hasFocus())) return
        options.left?.(_to)
      })
      _pop.append(_label)
    }
    _foot.append(_button('cg-cal-button', _texts.calToday, () => { _level = 'day'; _pick(today()) }), _clear)
    if (_mode === 'datetime') _foot.append(_button('cg-cal-button cg-cal-done', _texts.calDone, _finish))
  }
  _pop.append(_foot)

  // ------------------------------------------------------------------ 키와 닫기

  /** Esc: 화살표로 바꾼 것은 되돌리고 달력만 닫는다. 손으로 적은 것은 둔다 */
  const _cancel = () => { if (!_isTyped) _write(_before); _close() }

  const _step = (event: KeyboardEvent): Day | null => {
    const _unit = _level === 'day' ? null : _level === 'month' ? 1 : 12
    switch (event.key) {
      case 'ArrowLeft': return _unit ? addMonths(_cursor, -_unit) : addDays(_cursor, -1)
      case 'ArrowRight': return _unit ? addMonths(_cursor, _unit) : addDays(_cursor, 1)
      case 'ArrowUp': return _unit ? addMonths(_cursor, -4 * _unit) : addDays(_cursor, -7)
      case 'ArrowDown': return _unit ? addMonths(_cursor, 4 * _unit) : addDays(_cursor, 7)
      case 'PageUp': return addMonths(_cursor, event.shiftKey || _level !== 'day' ? -12 : -1)
      case 'PageDown': return addMonths(_cursor, event.shiftKey || _level !== 'day' ? 12 : 1)
    }
    return null
  }
  const _onKey = (event: KeyboardEvent) => {
    if (event.isComposing || event.ctrlKey || event.metaKey) return
    const _eat = () => { event.preventDefault(); event.stopImmediatePropagation() }
    if (event.key === 'Escape') {
      _eat()
      if (_level !== 'day') { _level = 'day'; _draw() }
      else _cancel()
      return
    }
    if (event.key === 'Tab') return _close()
    if (event.key === 'Enter') {
      if (_level !== 'day') { _eat(); _choose(_level === 'month' ? _cursor.m : _cursor.y); return }
      if (_mode === 'range') {
        if (_isTyped) return _close()
        _eat()
        return _pick(_cursor)
      }
      // 빈 칸에서 연 채로 Enter = 보이는 날. 그 밖에는 적힌 글자 그대로 넘긴다
      if (!_isTyped && !_input.value.trim()) _write(_withTime(_cursor))
      return _close()
    }
    const _to = _step(event)
    if (!_to) return
    _eat()
    _cursor = clampYear(_to)
    if (_mode !== 'range' && _level === 'day') _write(_withTime(_cursor))
    else _isTyped = false
    _draw()
  }
  const _onInput = () => {
    if (_isOwn) return
    _isTyped = true
    _first = null
    _level = 'day'
    _follow()
    _draw()
  }
  const _onDown = (event: PointerEvent) => {
    const _target = event.target as Node
    if (_pop.contains(_target) || options.anchor.contains(_target)) return
    // 시각 칸에 있었으면 입력칸의 blur가 이미 지나갔으므로 나간 것을 직접 알린다
    const _isInTime = !!_time && document.activeElement === _time
    _close()
    if (_isInTime) options.left?.(_target)
  }
  const _place = () => { if (options.anchor.isConnected) placePopup(_pop, options.anchor, 'left'); else _close() }
  const _onScroll = (event: Event) => {
    const _area = event.target as Node
    if (_pop.contains(_area)) return
    // 표를 굴려 칸이 가려지면 달력만 떠 있지 않게 닫는다
    if (_area instanceof Element && _area.contains(options.anchor)) {
      const _cell = options.anchor.getBoundingClientRect(), _view = _area.getBoundingClientRect()
      if (_cell.bottom <= _view.top || _cell.top >= _view.bottom || _cell.right <= _view.left || _cell.left >= _view.right) return _close()
    }
    _place()
  }

  let _isClosed = false
  const _close = () => {
    if (_isClosed) return
    _isClosed = true
    _pop.remove()
    for (const _name of ['aria-expanded', 'aria-controls', 'aria-activedescendant']) _input.removeAttribute(_name)
    _input.removeEventListener('keydown', _onKey, true)
    _input.removeEventListener('input', _onInput)
    document.removeEventListener('pointerdown', _onDown, true)
    window.removeEventListener('scroll', _onScroll, true)
    window.removeEventListener('resize', _place)
    if (opened === _handle) opened = null
    options.closed?.()
  }
  // 눌러도 입력칸의 포커스를 뺏지 않는다 (시각 칸만 포커스를 받는다)
  _pop.addEventListener('pointerdown', (event) => { if (event.target !== _time) event.preventDefault() })
  _pop.addEventListener('mousedown', (event) => { if (event.target !== _time) event.preventDefault() })
  _body.addEventListener('pointerover', (event) => {
    const _day = (event.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day
    if (!_first || !_day || (_hover && textOf(_hover) === _day)) return
    _hover = parseDay(_day)!.day
    const [_from, _to] = [textOf(_first), _day].sort()
    for (const _el of _body.querySelectorAll<HTMLElement>('[data-day]')) {
      _el.parentElement!.classList.toggle('cg-cal-in', _el.dataset.day! >= _from && _el.dataset.day! <= _to)
      _el.classList.toggle('cg-cal-on', _el.dataset.day === _from || _el.dataset.day === _to)
    }
  })
  _input.addEventListener('keydown', _onKey, true)
  _input.addEventListener('input', _onInput)
  document.addEventListener('pointerdown', _onDown, true)
  window.addEventListener('scroll', _onScroll, true)
  window.addEventListener('resize', _place)
  const _handle: CalendarHandle = { close: _close, contains: (node) => !!node && _pop.contains(node) }
  opened = _handle
  _follow()
  _draw()
  showPopup(_pop, options.anchor)
  _place()
  _input.setAttribute('aria-expanded', 'true')
  _input.setAttribute('aria-controls', _id)
  return _handle
}

/** 연도 고르기의 첫 해: 열두 해씩 */
const yearPage = (year: number) => Math.floor((year - 1) / YEARS) * YEARS + 1
