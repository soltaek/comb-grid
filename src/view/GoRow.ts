import type { CombGridTexts } from '../core/types.js'
import { formatNumber } from '../i18n/index.js'
import { placePopup, showPopup } from './popup.js'

/**
 * 행 번호로 이동: 번호를 넣고 Enter를 누르면 그 행으로 간다 (Ctrl+G, 행 번호의 오른쪽 클릭 메뉴).
 */

/** 갈 수 있는 번호 */
export interface GoRange {
  from: number
  to: number
}

/** 적은 글에서 행 번호. 쉼표와 전각 숫자도 받고, 범위를 넘으면 끝 번호로. 숫자가 없으면 null */
export function parseRowNumber(text: string, range: GoRange): number | null {
  const _digits = text.normalize('NFKC').replace(/[,\s]/g, '')
  if (!/^\d+$/.test(_digits)) return null
  return Math.min(range.to, Math.max(range.from, Number(_digits)))
}

let openBox: { close(): void } | null = null

export function closeGoRow(): void {
  openBox?.close()
}

/** anchor 아래에 입력칸을 띄운다 (align = anchor의 어느 끝에 맞출지). 닫으면 focusBack으로 포커스를 돌려준다 */
export function openGoRow(anchor: Element, align: 'left' | 'right', range: GoRange, texts: CombGridTexts, go: (no: number) => void, focusBack: () => void): void {
  openBox?.close()
  const _box = document.createElement('form')
  _box.className = 'cg-go'
  _box.setAttribute('role', 'dialog')
  _box.setAttribute('aria-label', texts.rowGo)
  const _input = document.createElement('input')
  _input.className = 'cg-go-input'
  _input.type = 'text'
  _input.inputMode = 'numeric'
  _input.autocomplete = 'off'
  _input.placeholder = `${formatNumber(range.from)} ~ ${formatNumber(range.to)}`
  _input.setAttribute('aria-label', `${texts.rowGo}, ${_input.placeholder}`)
  const _button = document.createElement('button')
  _button.type = 'submit'
  _button.className = 'cg-go-button'
  _button.textContent = texts.rowGoButton
  _box.append(Object.assign(document.createElement('span'), { className: 'cg-go-label', textContent: texts.rowGoLabel }), _input, _button)

  let _isClosed = false
  const _close = () => {
    if (_isClosed) return
    _isClosed = true
    document.removeEventListener('pointerdown', _onDown, true)
    _box.remove()
    if (openBox === _handle) openBox = null
  }
  const _onDown = (event: PointerEvent) => {
    if (!_box.contains(event.target as Node)) _close()
  }
  const _handle = { close: _close }
  _input.addEventListener('input', () => _input.removeAttribute('aria-invalid'))
  _box.addEventListener('submit', (event) => {
    event.preventDefault()
    const _no = parseRowNumber(_input.value, range)
    if (_no === null) {
      _input.setAttribute('aria-invalid', 'true')
      _input.focus()
      return
    }
    _close()
    go(_no)
  })
  // Esc는 이 칸만 닫는다 (표가 든 사이트 창까지 닫히지 않게)
  _box.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.key !== 'Escape' || event.isComposing) return
    event.preventDefault()
    _close()
    focusBack()
  })
  showPopup(_box, anchor)
  placePopup(_box, anchor, align)
  document.addEventListener('pointerdown', _onDown, true)
  openBox = _handle
  _input.focus({ preventScroll: true })
}
