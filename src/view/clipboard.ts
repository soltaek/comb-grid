import { popupLayer } from './popup.js'

/**
 * 클립보드에 글 쓰기.
 * navigator.clipboard는 보안 주소(https·localhost)에서만 된다 → http 주소는
 * 숨은 textarea + execCommand('copy')로 대신한다. 둘 다 사용자 동작(누름·키) 직후에 불러야 한다
 * (누른 뒤 몇 초까지는 브라우저가 사용자 동작으로 인정해서 길게 누르기 타이머 안에서도 된다).
 */
export async function writeClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof window !== 'undefined' && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 권한이 막혔으면 아래 방법으로
    }
  }
  return copyWithTextarea(text)
}

function copyWithTextarea(text: string): boolean {
  if (typeof document === 'undefined') return false
  const _active = document.activeElement as HTMLElement | null
  const _selection = document.getSelection()
  const _ranges = _selection ? Array.from({ length: _selection.rangeCount }, (_, i) => _selection.getRangeAt(i)) : []
  const _box = document.createElement('textarea')
  _box.value = text
  _box.setAttribute('readonly', '')
  _box.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none'
  // 열린 창의 바깥은 포커스를 받지 못해 복사되지 않는다: 포커스를 받는 곳에 붙인다 (메뉴에서 고르면 포커스가 이미 사라져 있다)
  for (const _layer of [popupLayer(_active), ...Array.from(document.querySelectorAll<HTMLElement>('dialog[open]')).reverse()]) {
    _layer.appendChild(_box)
    _box.focus({ preventScroll: true })
    if (document.activeElement === _box) break
  }
  _box.select()
  let _ok = false
  try {
    _ok = document.execCommand('copy')
  } catch {
    _ok = false
  }
  _box.remove()
  // 원래 포커스·글자 선택을 되돌린다 (칸 글자 전체 선택이 복사 뒤에도 남게)
  _active?.focus?.({ preventScroll: true })
  if (_selection) {
    _selection.removeAllRanges()
    for (const _range of _ranges) _selection.addRange(_range)
  }
  return _ok
}
