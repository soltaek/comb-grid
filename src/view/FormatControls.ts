import { FORMAT_COLORS, isFormattable } from '../core/columnFormat.js'
import { alignOf, isNumeric } from '../core/edit.js'
import type { Align, AnyRow, ColumnFormat, CombGridColumn, CombGridTexts } from '../core/types.js'
import { getLocale } from '../i18n/index.js'
import { icon, type IconName } from '../icons.js'
import { placePopup } from './popup.js'

/** 컬럼 하나의 표시 고르기 (설정 창 "컬럼"의 [설정]을 펼친 자리에 놓인다) */
export interface FormatTarget {
  /** 개발자가 정한 컬럼 (사용자 표시를 덮지 않은 것) */
  column: CombGridColumn<any>
  format: ColumnFormat | undefined
  texts: CombGridTexts
  locale?: string
  /** 표의 기본 글자 위치 (컬럼에 정한 것이 없을 때) */
  align?: Align
  /** 굵게·글자색 등 표시를 고를 수 있는지. 아니면 합치기만 */
  hasLook: boolean
  /** 합계 줄을 고를 수 있는지 */
  hasSummary: boolean
  /** 같은 값 합치기를 고를 수 있을 때만. isOn = 표 전체의 합쳐 보기가 켜져 있는지 */
  merge?: { isOn: boolean }
  change(format: ColumnFormat | undefined): void
}

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const _node = document.createElement(tag)
  _node.className = className
  _node.append(...children)
  return _node
}

/** 표시를 바꾸는 버튼들. 바꿀 것이 없는 컬럼이면 null */
export function buildFormatControls(target: FormatTarget): HTMLElement | null {
  const { column: _column, texts: _texts } = target
  if (!isFormattable(_column) || (!target.hasLook && !target.merge)) return null
  let _format: ColumnFormat = { ...target.format }
  /** 개발자가 정한 값과 같아지면 저장하지 않는다 (개발자가 나중에 바꾸면 따라가게) */
  const _set = <K extends keyof ColumnFormat>(name: K, value: ColumnFormat[K], base: ColumnFormat[K]) => {
    _format = { ..._format }
    if (value === base) delete _format[name]
    else _format[name] = value
    target.change(Object.keys(_format).length ? _format : undefined)
  }
  const _button = (name: string, title: string, child: Node, press: () => void) => {
    const _node = make('button', 'cg-fmt-tool', child)
    _node.type = 'button'
    _node.title = title
    _node.dataset.key = `${name}:${_column.key}`
    _node.setAttribute('aria-label', `${_column.title} ${title}`)
    _node.addEventListener('click', press)
    return _node
  }
  const _press = (node: HTMLElement, on: boolean) => node.setAttribute('aria-pressed', String(on))

  const _toggle = (name: 'bold' | 'italic', title: string) => {
    const _base = !!_column[name]
    const _node = _button(name, title, icon(name), () => {
      const _on = !(_format[name] ?? _base)
      _press(_node, _on)
      _set(name, _on, _base)
    })
    _press(_node, _format[name] ?? _base)
    return _node
  }
  /** 체크 하나. title = 마우스를 올리면 나오는 긴 이름 */
  const _checkbox = (name: 'comma' | 'merge', text: string, base: boolean, title = '') => {
    const _check = make('input', '')
    _check.type = 'checkbox'
    _check.checked = _format[name] ?? base
    _check.dataset.key = `${name}:${_column.key}`
    _check.setAttribute('aria-label', `${_column.title} ${title || text}`)
    _check.addEventListener('change', () => _set(name, _check.checked, base))
    const _label = make('label', 'cg-chooser-size cg-fmt-check', _check, make('span', '', text))
    if (title) _label.title = title
    return _label
  }
  const _row = make('div', 'cg-fmt-row')
  if (target.hasLook) _addLook()
  if (target.merge) {
    _row.append(_checkbox('merge', _texts.formatMerge, !!_column.mergeSame, _texts.formatMergeHint))
    if (!target.merge.isOn) _row.append(make('span', 'cg-fmt-note', _texts.formatMergeOff))
  }
  return _row

  function _addLook(): void {
    _row.append(make('span', 'cg-fmt-group', _toggle('bold', _texts.formatBold), _toggle('italic', _texts.formatItalic), ..._colorPicker()))

    const _baseAlign = _column.align ?? target.align ?? alignOf(_column) ?? 'left'
    const _aligns = ([['left', _texts.formatLeft], ['center', _texts.formatCenter], ['right', _texts.formatRight]] as const).map(([value, title]) => {
      const _icon: Record<Align, IconName> = { left: 'alignLeft', center: 'alignCenter', right: 'alignRight' }
      const _node = _button(value, title, icon(_icon[value]), () => {
        for (const node of _aligns) _press(node, node === _node)
        _set('align', value, _baseAlign)
      })
      _press(_node, (_format.align ?? _baseAlign) === value)
      return _node
    })
    const _alignGroup = make('span', 'cg-fmt-group', ..._aligns)
    _alignGroup.setAttribute('role', 'group')
    _alignGroup.setAttribute('aria-label', _texts.formatAlign)
    _row.append(_alignGroup)

    if (isNumeric(_column as CombGridColumn<AnyRow>)) _row.append(_checkbox('comma', _texts.formatComma, _column.comma !== false, _texts.formatCommaHint))
    if (target.hasSummary) _row.append(_summaryPicker())
  }

  /** 글자색: 버튼 하나. 누르면 색이 펼쳐지고, 고르면 닫힌다 */
  function _colorPicker(): HTMLElement[] {
    const _names = getLocale(target.locale).sortColors
    const _base = _column.color
    const _bar = make('i', '')
    const _open = _button('color', _texts.formatColor, make('b', '', _texts.formatLetter), () => _showPalette(!!_palette.hidden))
    _open.append(_bar)
    _open.setAttribute('aria-expanded', 'false')
    const _palette = make('div', 'cg-fmt-palette')
    _palette.hidden = true
    const _custom = make('input', '')
    _custom.type = 'color'
    _custom.setAttribute('aria-label', _texts.sortColorCustom)
    const _customBox = make('label', 'cg-fmt-custom', '+', _custom)
    _customBox.title = _texts.sortColorCustom
    const _choices = [{ name: 'text' as const, value: _base ?? '' }, ...FORMAT_COLORS.filter((c) => c.value !== _base)].map(({ name, value }) => {
      const _node = make('button', 'cg-fmt-color', _texts.formatLetter)
      _node.type = 'button'
      _node.title = _names[name]
      _node.dataset.color = value
      _node.style.color = value
      _node.setAttribute('aria-label', _names[name])
      _node.addEventListener('click', () => {
        _choose(value)
        _showPalette(false)
        _open.focus()
      })
      return _node
    })
    _custom.addEventListener('change', () => _choose(_custom.value))
    _palette.append(..._choices, _customBox)

    const _show = () => {
      const _now = _format.color ?? _base ?? ''
      _bar.style.background = _now || 'currentColor'
      for (const node of _choices) _press(node, node.dataset.color === _now)
      const _isCustom = !!_now && !_choices.some((node) => node.dataset.color === _now)
      _customBox.classList.toggle('cg-on', _isCustom)
      _custom.value = _now || FORMAT_COLORS[1].value
    }
    const _choose = (value: string) => {
      _set('color', value || undefined, _base)
      _show()
    }
    const _onOutside = (event: Event) => {
      if (event.type === 'scroll' || !(_palette.contains(event.target as Node) || _open.contains(event.target as Node))) _showPalette(false)
    }
    const _onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // 설정 창까지 닫히지 않게
      event.preventDefault()
      event.stopPropagation()
      _showPalette(false)
      _open.focus()
    }
    function _showPalette(on: boolean): void {
      if (on === !_palette.hidden) return
      _palette.hidden = !on
      _open.setAttribute('aria-expanded', String(on))
      const _change = on ? 'addEventListener' : 'removeEventListener'
      document[_change]('pointerdown', _onOutside, true)
      document[_change]('scroll', _onOutside, true)
      document[_change]('keydown', _onKey as EventListener, true)
      if (!on) {
        if (_palette.hasAttribute('popover') && _palette.isConnected) _palette.hidePopover()
        return
      }
      // 목록이 넘쳐 잘리지 않게 맨 위 층에 띄운다 (없는 브라우저는 고정 자리만)
      if (typeof _palette.showPopover === 'function') {
        _palette.setAttribute('popover', 'manual')
        _palette.showPopover()
      }
      placePopup(_palette, _open, 'left')
    }
    _show()
    return [_open, _palette]
  }

  function _summaryPicker(): HTMLElement {
    const _names = { none: _texts.summaryNone, sum: _texts.rangeSum, avg: _texts.rangeAvg, count: _texts.rangeCount }
    const _isNumber = isNumeric(_column as CombGridColumn<AnyRow>)
    const _own = _column.summary
    // 최소·최대나 함수로 정한 합계는 목록에 없으므로 "기본"으로 보인다
    const _base = !_own ? 'none' : typeof _own === 'string' && _own in _names ? (_own as keyof typeof _names) : undefined
    const _select = make('select', 'cg-chooser-lines cg-fmt-summary')
    _select.dataset.key = `summary:${_column.key}`
    _select.setAttribute('aria-label', `${_column.title} ${_texts.formatSummary}`)
    const _add = (value: string, text: string) => {
      const _option = make('option', '', text)
      _option.value = value
      _select.append(_option)
    }
    if (!_base) _add('', _texts.summaryDefault)
    for (const name of ['none', 'sum', 'avg', 'count'] as const) if (_isNumber || name === 'none' || name === 'count' || name === _base) _add(name, _names[name])
    _select.value = _format.summary ?? _base ?? ''
    _select.addEventListener('change', () => _set('summary', (_select.value || undefined) as ColumnFormat['summary'], _base))
    return make('span', 'cg-chooser-size', make('span', '', _texts.formatSummary), _select)
  }
}
