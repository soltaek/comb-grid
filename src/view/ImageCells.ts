import { cellValue } from '../core/columns.js'
import { imageCellValue, imagesOf, imageValuesOf, isAccepted, maxImagesOf, sizeText, type ImageValue } from '../core/images.js'
import type { CellError, CombGridColumn, CombGridTexts, UploadEvent } from '../core/types.js'
import { openChoice } from './ConfirmDialog.js'
import { openImageViewer, pickFiles, type ImageUploadView } from './images.js'

/** 이미지 칸이 그리드에 묻고 시키는 것 */
export interface ImageCellsHost<R> {
  /** 열어 둔 창을 취소로 닫는 함수를 넣어 둘 곳 */
  windows: Set<() => void>
  texts(): CombGridTexts
  findRow(rowKey: string): R | undefined
  canEdit(row: R, column: CombGridColumn<R>): boolean
  rowLabel(row: R): string
  /** 칸 값 넣기 (되돌리기 한 번) */
  write(rowKey: string, column: CombGridColumn<R>, value: unknown): void
  render(): void
  toast(message: string): void
  focus(): void
  notify(event: UploadEvent): void
  imageError(rowKey: string, column: CombGridColumn<R>, url: string): void
}

/** 올리는 중이거나 실패한 칸 하나 */
interface Upload<R> extends ImageUploadView {
  rowKey: string
  column: CombGridColumn<R>
  /** 아직 못 올린 파일 */
  files: File[]
  controller: AbortController
}

const idOf = (rowKey: string, colKey: string) => `${rowKey}\u0000${colKey}`

/**
 * 이미지 칸의 동작: 크게 보기·고르기·빼기, 고르자마자 올리기(진행·실패·다시 올리기).
 * 올리는 동안 행이 바뀌거나 옮겨질 수 있으므로 행은 키로 다시 찾아 값을 넣는다
 */
export class ImageCells<R> {
  private uploads = new Map<string, Upload<R>>()
  private viewer: HTMLDialogElement | null = null
  private isDestroyed = false

  constructor(private readonly host: ImageCellsHost<R>) {}

  uploadOf(rowKey: string, colKey: string): ImageUploadView | undefined {
    return this.uploads.get(idOf(rowKey, colKey))
  }

  isBusy(): boolean {
    return [...this.uploads.values()].some((u) => u.state === 'busy')
  }

  /** 저장하면 안 되는 칸: 올리는 중이거나 실패한 채인 칸 (행이 없어진 것은 뺌) */
  pendingErrors(): CellError[] {
    return [...this.uploads.values()].filter((u) => this.host.findRow(u.rowKey) !== undefined).map((u) => ({
      rowKey: u.rowKey,
      colKey: u.column.key,
      message: u.state === 'busy' ? this.host.texts().imageBusy : u.message || this.host.texts().imageFailed,
    }))
  }

  /** 올리던 것을 모두 버림 (행을 새로 불러왔을 때: 앞 자료에 고른 파일이라 새 행에 넣지 않는다) */
  clear(): void {
    for (const _upload of this.uploads.values()) this.release(_upload)
    this.uploads.clear()
  }

  /** 행 키가 바뀜: 올리던 것을 새 키로 옮긴다 (안 옮기면 다 올린 그림을 넣을 행을 못 찾는다) */
  moveKeys(keyOf: (rowKey: string) => string): void {
    const _list = [...this.uploads.values()]
    this.uploads.clear()
    for (const _upload of _list) {
      _upload.rowKey = keyOf(_upload.rowKey)
      this.uploads.set(idOf(_upload.rowKey, _upload.column.key), _upload)
    }
  }

  destroy(): void {
    this.isDestroyed = true
    this.clear()
    if (this.viewer?.isConnected) this.viewer.remove()
  }

  /** 칸을 누름: 올리는 중·실패면 어떻게 할지 묻고, 그림이 있으면 크게 보기, 없으면 파일 고르기 */
  press(row: R, rowKey: string, column: CombGridColumn<R>): void {
    const _upload = this.uploads.get(idOf(rowKey, column.key))
    if (_upload) void this.askUpload(_upload)
    else if (imagesOf(cellValue(column, row)).length) this.openViewer(row, rowKey, column)
    else if (this.canAdd(row, column)) this.pick(rowKey, column)
  }

  /** 파일 넣기: 종류·크기·개수를 보고 맞는 것만 올린다. 한 개만 넣는 칸은 바꾼다 */
  addFiles(rowKey: string, column: CombGridColumn<R>, files: File[]): void {
    const _row = this.host.findRow(rowKey)
    const _texts = this.host.texts()
    if (_row === undefined || !this.canAdd(_row, column)) return
    if (this.uploads.has(idOf(rowKey, column.key))) {
      this.host.toast(_texts.imageBusy)
      return
    }
    const _reasons: string[] = []
    const _reject = (file: File, message: string) => {
      if (!_reasons.includes(message)) _reasons.push(message)
      this.host.notify({ rowKey, colKey: column.key, state: 'rejected', file, message })
    }
    const { accept: _accept = 'image/*', maxSize: _maxSize } = column.image ?? {}
    const _max = maxImagesOf(column)
    const _room = _max > 1 ? _max - imageValuesOf(cellValue(column, _row)).length : 1
    const _accepted: File[] = []
    for (const _file of files) {
      if (!isAccepted(_file, _accept)) _reject(_file, _texts.imageWrongType.replace('{name}', () => _file.name))
      else if (_maxSize !== undefined && _file.size > _maxSize) _reject(_file, _texts.imageTooBig.replace('{name}', () => _file.name).replace('{size}', sizeText(_maxSize)))
      else if (_accepted.length >= _room) _reject(_file, _texts.imageTooMany.replace('{n}', String(_max)))
      else _accepted.push(_file)
    }
    if (_reasons.length) this.host.toast(_reasons.join('\n'))
    if (_accepted.length) void this.run(rowKey, column, _accepted)
  }

  private canAdd(row: R, column: CombGridColumn<R>): boolean {
    return !!column.image?.upload && this.host.canEdit(row, column)
  }

  private pick(rowKey: string, column: CombGridColumn<R>): void {
    pickFiles(column.image?.accept ?? 'image/*', maxImagesOf(column) > 1, (files) => {
      if (!this.isDestroyed) this.addFiles(rowKey, column, files)
    })
  }

  private async run(startKey: string, column: CombGridColumn<R>, files: File[]): Promise<void> {
    const _upload: Upload<R> = { rowKey: startKey, column, files, state: 'busy', preview: URL.createObjectURL(files[0]), controller: new AbortController() }
    // 올리는 동안 행 키가 바뀔 수 있다 (moveKeys)
    const _id = () => idOf(_upload.rowKey, column.key)
    this.uploads.set(_id(), _upload)
    this.host.render()
    const _done: { file: File; value: ImageValue; elapsed: number }[] = []
    let _failure: { file: File; message: string; elapsed: number } | null = null
    for (const _file of files) {
      const _start = Date.now()
      try {
        const { rowKey } = _upload
        const _row = this.host.findRow(rowKey)
        if (_row === undefined) break
        this.host.notify({ rowKey, colKey: column.key, state: 'start', file: _file })
        const _result = await column.image!.upload!(_file, { row: _row, rowKey, column, signal: _upload.controller.signal })
        // 그만두었거나 그리드가 없어졌다
        if (this.uploads.get(_id()) !== _upload) return
        const _value = imageValuesOf(_result)[0]
        if (!_value) throw new Error('')
        _done.push({ file: _file, value: _value, elapsed: Date.now() - _start })
      } catch (error) {
        if (this.uploads.get(_id()) !== _upload) return
        _failure = { file: _file, message: (error instanceof Error && error.message) || this.host.texts().imageFailed, elapsed: Date.now() - _start }
        break
      }
    }
    this.uploads.delete(_id())
    this.release(_upload)
    const { rowKey } = _upload
    const _row = this.host.findRow(rowKey)
    const _notify = (state: UploadEvent['state'], x: { file: File; elapsed: number }, message?: string) =>
      this.host.notify({ rowKey, colKey: column.key, state, file: x.file, elapsed: x.elapsed, ...(message ? { message } : {}) })
    if (_failure && _row !== undefined) {
      // 못 올린 파일부터 남겨 두고 다시 올릴 수 있게 한다
      const _rest = files.slice(_done.length)
      this.uploads.set(_id(), { rowKey, column, files: _rest, state: 'failed', message: _failure.message, preview: URL.createObjectURL(_rest[0]), controller: new AbortController() })
    }
    if (_done.length && _row !== undefined) {
      const _before = maxImagesOf(column) > 1 ? imageValuesOf(cellValue(column, _row)) : []
      this.host.write(rowKey, column, imageCellValue(column, [..._before, ..._done.map((x) => x.value)]))
    } else this.host.render()
    for (const _item of _done) _notify(_row === undefined ? 'dropped' : 'done', _item)
    if (_failure) {
      _notify('failed', _failure, _failure.message)
      if (_row !== undefined) this.host.toast(_failure.message)
    }
  }

  /** 올리는 중 = 그만두기, 실패 = 다시 올리기·올리지 않기 */
  private async askUpload(upload: Upload<R>): Promise<void> {
    const _texts = this.host.texts()
    const _isBusy = upload.state === 'busy'
    const _answer = await openChoice(_isBusy ? _texts.imageBusy : upload.message || _texts.imageFailed, _isBusy
      ? [{ value: 'stop', text: _texts.imageStop }]
      : [{ value: 'stop', text: _texts.imageDiscard }, { value: 'retry', text: _texts.imageRetry }], _texts.detailClose, this.host.windows)
    if (this.isDestroyed) return
    const _id = idOf(upload.rowKey, upload.column.key)
    // 묻는 동안 끝났으면 할 일이 없다
    if (_answer && this.uploads.get(_id) === upload) {
      this.uploads.delete(_id)
      this.release(upload)
      if (_answer === 'retry') void this.run(upload.rowKey, upload.column, upload.files)
      else {
        for (const _file of upload.files) this.host.notify({ rowKey: upload.rowKey, colKey: upload.column.key, state: 'stopped', file: _file })
        this.host.render()
      }
    }
    this.host.focus()
  }

  private release(upload: Upload<R>): void {
    upload.controller.abort()
    URL.revokeObjectURL(upload.preview)
  }

  private openViewer(row: R, rowKey: string, column: CombGridColumn<R>): void {
    const _texts = this.host.texts()
    const _items = imagesOf(cellValue(column, row))
    const _editable = this.host.canEdit(row, column)
    const _isMany = maxImagesOf(column) > 1
    const _canPick = this.canAdd(row, column) && (!_isMany || _items.length < maxImagesOf(column))
    this.viewer = openImageViewer(_items, {
      title: [column.title, this.host.rowLabel(row)].filter(Boolean).join(' · ') || _texts.imageOpen,
      texts: _texts,
      pick: _canPick
        ? {
            text: _isMany ? _texts.imageAdd : _texts.imageReplace,
            // 고르기를 취소하면 보던 그림이 그대로 남게, 고른 뒤에 창을 닫는다
            onPress: () => pickFiles(column.image?.accept ?? 'image/*', _isMany, (files) => {
              if (this.isDestroyed) return
              this.closeViewer()
              this.addFiles(rowKey, column, files)
            }),
          }
        : undefined,
      onRemove: _editable
        ? (index) => {
            const _now = this.host.findRow(rowKey)
            if (_now === undefined) return []
            this.host.write(rowKey, column, imageCellValue(column, imageValuesOf(cellValue(column, _now)).filter((_, i) => i !== index)))
            const _next = this.host.findRow(rowKey)
            return _next === undefined ? [] : imagesOf(cellValue(column, _next))
          }
        : undefined,
      onError: (url) => this.host.imageError(rowKey, column, url),
      onClose: () => {
        this.viewer = null
        if (!this.isDestroyed) this.host.focus()
      },
    })
  }

  private closeViewer(): void {
    const _viewer = this.viewer
    this.viewer = null
    if (!_viewer?.isConnected) return
    _viewer.close()
    _viewer.remove()
  }
}
