import { isBlank } from '../core/edit.js'
import { defaultCompare } from '../core/sort.js'
import type { AnyRow } from '../core/types.js'
import { currentLocale, formatNumber, onLocaleChange } from '../i18n/index.js'
import { SlicerCore, type SlicerBody, type SlicerSetOptions } from './SlicerCore.js'

const BODY: SlicerBody = { currentLocale, onLocaleChange, formatNumber, defaultCompare, isBlank }

/** 원본 행과 고른 값을 들고 거른 행을 돌려준다. 표와 슬라이서 상자를 여러 개 이을 수 있다 */
export class SlicerSet<R = AnyRow> extends SlicerCore<R> {
  constructor(rows: readonly R[], options: SlicerSetOptions<R>) {
    super(rows, options, BODY)
  }
}
