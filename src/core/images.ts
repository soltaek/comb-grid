import type { AnyRow, CombGridColumn } from './types.js'

/**
 * 이미지 칸의 값 규칙 (DOM 없음).
 * 값은 주소 글자, { url, thumb, name } 한 개, 또는 그 배열. 고칠 때 값 객체의 다른 필드(id 등)는 그대로 둔다.
 */

/** 이미지 한 장 */
export interface ImageItem {
  /** 크게 볼 때의 주소 */
  url: string
  /** 칸에 보일 작은 그림 주소 (없으면 url) */
  thumb?: string
  /** 파일 이름: 대체 글자·복사·엑셀·필터에 쓴다 (없으면 주소의 끝부분) */
  name?: string
}

/** 이미지 한 장의 값: 주소만 적어도 된다 */
export type ImageValue = string | (ImageItem & Record<string, unknown>)

/** 올리기 함수가 받는 것 */
export interface UploadContext<R = AnyRow> {
  row: R
  rowKey: string
  column: CombGridColumn<R>
  /** 사용자가 그만두거나 그리드가 없어지면 끊긴다 (fetch의 signal에 넘김) */
  signal: AbortSignal
}

/** 이미지 칸 옵션 (type: 'image' 컬럼의 image) */
export interface ImageOptions<R = AnyRow> {
  /** 표에 보일 너비 px (기본 40). 불러오기 전에도 이 자리를 비워 둔다 */
  width?: number
  /** 표에 보일 높이 px (기본 width와 같음) */
  height?: number
  /** 자리에 맞추는 방식: cover = 꽉 채우고 넘치면 자름(기본), contain = 다 보이게 */
  fit?: 'cover' | 'contain'
  /** 누르면 크게 보기 (기본 true). false면 다른 칸처럼 행 누름으로 이어진다. 고칠 수 있는 칸은 늘 열린다 */
  zoom?: boolean
  /** 한 칸에 넣을 수 있는 개수 (기본 1). 2 이상이면 값은 배열 */
  max?: number
  /** 고를 수 있는 종류: input accept와 같은 글 (기본 'image/*') */
  accept?: string
  /** 파일 하나의 최대 크기 (byte) */
  maxSize?: number
  /**
   * 고른 파일을 올리는 함수. 고르자마자 부르고, 돌려준 값을 칸에 넣는다. 실패는 throw(문구가 사용자에게 보임).
   * editable이어도 이 함수가 없으면 빼기만 할 수 있다. 저장하지 않아 남은 파일은 서버가 치운다
   */
  upload?: (file: File, context: UploadContext<R>) => Promise<ImageValue>
}

/** 이미지 칸인지 */
export const isImageColumn = (column: CombGridColumn<any>): boolean => column.editor === 'image'

/** 한 칸에 넣을 수 있는 개수 */
export const maxImagesOf = (column: CombGridColumn<any>): number => Math.max(1, column.image?.max ?? 1)

/** 칸 값 → 값 목록 (원래 모양 그대로, 빈 것은 뺌) */
export function imageValuesOf(value: unknown): ImageValue[] {
  return (Array.isArray(value) ? value : [value]).filter((v): v is ImageValue =>
    typeof v === 'string' ? v.trim() !== '' : !!v && typeof v === 'object' && typeof (v as ImageItem).url === 'string' && (v as ImageItem).url.trim() !== '')
}

/** 칸 값 → 이미지 목록 (imageValuesOf와 순서가 같다) */
export function imagesOf(value: unknown): ImageItem[] {
  return imageValuesOf(value).map((v) => (typeof v === 'string' ? { url: v } : { url: v.url, thumb: v.thumb, name: v.name }))
}

/** 값 목록 → 칸 값 (한 개만 넣는 칸은 값 하나나 null, 여러 개 칸은 배열) */
export function imageCellValue(column: CombGridColumn<any>, values: ImageValue[]): unknown {
  return maxImagesOf(column) > 1 ? values : values[0] ?? null
}

/** 그림으로 불러도 되는 주소인지: http(s)·blob·data:image·상대 주소만. 아니면 '' */
export function safeImageUrl(url: string | undefined): string {
  // 브라우저는 주소 앞뒤와 사이의 제어 글자를 무시하므로 같은 모양으로 만들어 본다
  const _url = (url ?? '').replace(/[\u0000-\u001f]/g, '').trim()
  const _scheme = /^([a-z][a-z0-9+.-]*):/i.exec(_url)?.[1].toLowerCase()
  if (!_scheme || _scheme === 'http' || _scheme === 'https' || _scheme === 'blob') return _url
  return _scheme === 'data' && /^data:image\//i.test(_url) ? _url : ''
}

/** 이미지 이름: name → 주소의 끝부분 → 'image' */
export function imageName(item: ImageItem): string {
  if (item.name) return item.name
  if (/^(data|blob):/i.test(item.url)) return 'image'
  const _last = item.url.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').pop() ?? ''
  try {
    return decodeURIComponent(_last) || 'image'
  } catch {
    return _last || 'image'
  }
}

/** 칸 값 → 글자 (복사·엑셀·필터·정렬): 이름을 쉼표로 이음 */
export const imageText = (value: unknown): string => imagesOf(value).map(imageName).join(', ')

/** 고를 수 있는 종류인지 (accept: 'image/*', 'image/png', '.jpg'를 쉼표로) */
export function isAccepted(file: { name: string; type: string }, accept: string): boolean {
  const _rules = accept.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
  if (!_rules.length) return true
  const _type = file.type.toLowerCase()
  const _name = file.name.toLowerCase()
  return _rules.some((rule) => (rule.startsWith('.') ? _name.endsWith(rule) : rule.endsWith('/*') ? _type.startsWith(rule.slice(0, -1)) : _type === rule))
}

/** 크기 글자: 5242880 → '5MB' */
export function sizeText(bytes: number): string {
  const _round = (n: number) => String(Math.round(n * 10) / 10)
  return bytes >= 1024 * 1024 ? `${_round(bytes / 1024 / 1024)}MB` : `${_round(bytes / 1024)}KB`
}
