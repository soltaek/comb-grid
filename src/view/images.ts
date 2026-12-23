import { cellValue } from '../core/columns.js'
import { imageName, imagesOf, safeImageUrl, type ImageItem } from '../core/images.js'
import type { ColumnTypeDefinition, CombGridColumn, CombGridTexts } from '../core/types.js'
import { icon } from '../icons.js'
import { addSheetGrip } from './SheetGrip.js'
import type { ViewState } from './TableView.js'

/** 칸에 보일 올리기 상태 */
export interface ImageUploadView {
  state: 'busy' | 'failed'
  /** 고른 파일의 미리보기 주소 */
  preview: string
  /** 실패한 까닭 */
  message?: string
}

/** 기본 제공 타입 image: 정렬은 끄고(켜면 이름순), 카드에서는 왼쪽 그림 자리 */
export const IMAGE_TYPE: ColumnTypeDefinition<any> = {
  type: 'data',
  editor: 'image',
  image: {},
  sortable: false,
  noClip: true,
  card: 'image',
  align: 'center',
}

/** 그림 하나 (자리 크기는 부모가 정한다). 못 불러오면 대신할 아이콘으로 바꾼다 */
function buildImage(item: ImageItem, isLarge: boolean, alt: string, onError?: (url: string) => void): HTMLElement {
  const _broken = () => {
    const _box = document.createElement('span')
    _box.className = 'cg-image-broken'
    _box.appendChild(icon('imageOff'))
    if (alt) {
      _box.setAttribute('role', 'img')
      _box.setAttribute('aria-label', alt)
    }
    return _box
  }
  const _url = safeImageUrl(isLarge ? item.url : item.thumb || item.url)
  if (!_url) {
    onError?.(item.url)
    return _broken()
  }
  const _img = document.createElement('img')
  _img.alt = alt
  _img.decoding = 'async'
  _img.draggable = false
  // 화면 밖 그림은 가까이 왔을 때 불러온다 (src보다 먼저 정해야 한다)
  if (!isLarge) _img.setAttribute('loading', 'lazy')
  _img.addEventListener('error', () => {
    _img.replaceWith(_broken())
    onError?.(_url)
  }, { once: true })
  _img.src = _url
  return _img
}

/**
 * 이미지 칸 그리기. 그린 것이 있으면 true.
 * 표·카드는 첫 그림 한 칸과 나머지 수(+2), 자세히 창(detail)은 모두를 누를 수 없는 그림으로.
 * 누름은 표·카드의 누름 처리에서 data-cg-image로 받는다
 */
export function fillImages<R>(state: ViewState<R>, node: HTMLElement, row: R, rowKey: string, column: CombGridColumn<R>, place: 'table' | 'card' | 'detail'): boolean {
  const _options = column.image ?? {}
  const _items = imagesOf(cellValue(column, row))
  const _editable = place !== 'detail' && !!state.edit?.canEdit(row, column)
  const _upload = place === 'detail' ? undefined : state.images.uploadOf(rowKey, column.key)
  const _texts = state.texts
  const _onError = (url: string) => state.images.failed(rowKey, column, url)
  const _width = _options.width ?? 40
  const _height = _options.height ?? _width
  const _label = state.rowLabelOf?.(row) ?? ''
  const _tile = (tag: 'button' | 'span', kind: string, name?: string) => {
    const _node = document.createElement(tag)
    _node.className = `cg-image cg-image-${kind}${_options.fit === 'contain' ? ' cg-image-contain' : ''}`
    _node.style.setProperty('--cg-image-width', `${_width}px`)
    _node.style.setProperty('--cg-image-height', `${_height}px`)
    _node.style.setProperty('--cg-image-ratio', `${_width} / ${_height}`)
    if (tag === 'button') {
      ;(_node as HTMLButtonElement).type = 'button'
      _node.dataset.cgImage = kind
      _node.setAttribute('aria-label', [name, _label].filter(Boolean).join(': '))
      if (name) _node.title = name
      if (place === 'table') _node.tabIndex = -1
    }
    node.appendChild(_node)
    return _node
  }
  if (place === 'detail') {
    for (const _item of _items) _tile('span', 'view').appendChild(buildImage(_item, false, imageName(_item), _onError))
    return _items.length > 0
  }
  if (_upload) {
    const _node = _tile('button', _upload.state, _upload.state === 'busy' ? _texts.imageBusy : _upload.message || _texts.imageFailed)
    if (_upload.preview) _node.appendChild(buildImage({ url: _upload.preview }, false, ''))
    const _mark = document.createElement('span')
    _mark.className = 'cg-image-mark'
    if (_upload.state === 'failed') _mark.textContent = '!'
    _node.appendChild(_mark)
    return true
  }
  if (_items.length) {
    // 동작(action)을 단 칸과 크게 보기를 끈 칸은 누름을 칸에 맡긴다
    const _opens = _editable || (_options.zoom !== false && !column.action)
    const _name = imageName(_items[0])
    const _node = _opens ? _tile('button', 'open', _texts.imageOpen) : _tile('span', 'view')
    _node.appendChild(buildImage(_items[0], false, _opens ? '' : _name, _onError))
    if (_items.length > 1) _node.appendChild(Object.assign(document.createElement('span'), { className: 'cg-image-more', textContent: `+${_items.length - 1}` }))
    return true
  }
  if (_editable && _options.upload) {
    _tile('button', 'add', _texts.imageAdd).appendChild(icon('imageAdd'))
    return true
  }
  // 그림이 없는 행도 표에서는 같은 높이
  if (place === 'table') _tile('span', 'none')
  return false
}

/** 파일 고르기 창 (누름 처리 안에서 바로 불러야 브라우저가 연다). 취소하면 부르지 않는다 */
export function pickFiles(accept: string, isMultiple: boolean, onPick: (files: File[]) => void): void {
  const _input = document.createElement('input')
  _input.type = 'file'
  _input.accept = accept
  _input.multiple = isMultiple
  _input.hidden = true
  _input.className = 'cg-image-input'
  _input.addEventListener('change', () => {
    const _files = [...(_input.files ?? [])]
    _input.remove()
    if (_files.length) onPick(_files)
  })
  _input.addEventListener('cancel', () => _input.remove())
  document.body.appendChild(_input)
  _input.click()
}

export interface ImageViewerOptions {
  title: string
  texts: CombGridTexts
  /** 고르기 단추 (없으면 안 보임) */
  pick?: { text: string; onPress: () => void }
  /** 빼기 (없으면 안 보임). 뺀 뒤의 목록을 돌려준다 */
  onRemove?: (index: number) => ImageItem[]
  onError?: (url: string) => void
  onClose?: () => void
}

/** 크게 보기 창: 여러 장이면 ◀ ▶·←→로 넘기고, 고칠 수 있는 칸이면 바꾸기·빼기 */
export function openImageViewer(items: ImageItem[], options: ImageViewerOptions): HTMLDialogElement {
  const _texts = options.texts
  let _items = items
  let _index = 0
  const _dialog = document.createElement('dialog')
  _dialog.className = 'cg-sheet cg-image-dialog'
  _dialog.setAttribute('aria-label', options.title)
  const _form = document.createElement('form')
  _form.method = 'dialog'
  const _head = Object.assign(document.createElement('h2'), { className: 'cg-sheet-title', textContent: options.title })
  const _stage = Object.assign(document.createElement('div'), { className: 'cg-image-stage' })
  const _caption = Object.assign(document.createElement('p'), { className: 'cg-image-caption' })
  _caption.setAttribute('aria-live', 'polite')
  const _button = (text: string, className: string, onPress: () => void) => {
    const _node = Object.assign(document.createElement('button'), { type: 'button', className, textContent: text })
    _node.addEventListener('click', onPress)
    return _node
  }
  const _move = (step: number) => {
    if (_items.length < 2) return
    _index = (_index + step + _items.length) % _items.length
    _draw()
  }
  const _previous = _button('', 'cg-image-nav', () => _move(-1))
  const _next = _button('', 'cg-image-nav', () => _move(1))
  _previous.append(icon('chevronLeft'))
  _next.append(icon('chevronRight'))
  _previous.setAttribute('aria-label', _texts.imagePrevious)
  _next.setAttribute('aria-label', _texts.imageNext)
  const _draw = () => {
    const _item = _items[_index]
    const _name = imageName(_item)
    _stage.replaceChildren(_previous, buildImage(_item, true, _name, options.onError), _next)
    _previous.hidden = _next.hidden = _items.length < 2
    _caption.textContent = _items.length < 2 ? _name : `${_index + 1} / ${_items.length} · ${_name}`
  }
  const _close = () => {
    if (!_dialog.isConnected) return
    _dialog.close()
    _dialog.remove()
    options.onClose?.()
  }
  const _foot = Object.assign(document.createElement('div'), { className: 'cg-sheet-foot' })
  const _pick = options.pick
  if (_pick) _foot.appendChild(_button(_pick.text, 'cg-sheet-cancel', _pick.onPress))
  if (options.onRemove) {
    _foot.appendChild(_button(_texts.imageRemove, 'cg-sheet-cancel', () => {
      _items = options.onRemove!(_index)
      if (!_items.length) {
        _close()
        return
      }
      _index = Math.min(_index, _items.length - 1)
      _draw()
    }))
  }
  const _closeButton = _button(_texts.detailClose, 'cg-sheet-cancel', _close)
  _foot.appendChild(_closeButton)
  _form.append(_head, _stage, _caption, _foot)
  _dialog.appendChild(_form)
  addSheetGrip(_dialog, _close)
  _form.addEventListener('submit', (event) => { event.preventDefault(); _close() })
  _dialog.addEventListener('cancel', (event) => { event.preventDefault(); _close() })
  _dialog.addEventListener('click', (event) => { if (event.target === _dialog) _close() })
  _dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    _move(event.key === 'ArrowLeft' ? -1 : 1)
  })
  _draw()
  document.body.appendChild(_dialog)
  _dialog.showModal()
  _closeButton.focus()
  return _dialog
}
