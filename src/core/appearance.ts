import { isKnownFont } from '../i18n/index.js'
/**
 * 보기 설정: 테마·항목별 색·글자 크기·글꼴·행 높이·줄무늬·정렬 표시·떠 있는 머리글·틀 고정·지금 행 표시.
 * 표마다 고른 값은 그 표 설정(GridSettings.appearance)에 있고, 여기 저장소에는 사용자의 기본값과 세팅 목록이 있다.
 * 겹치는 순서는 layers.ts. 개발자가 appearanceGroup으로 화면 묶음을 나누면 묶음마다 따로.
 * 기본 저장소는 localStorage, 개발자가 서버 저장소를 주면 서버가 원본 + localStorage는 빠른 사본(열 때 깜빡임 없게).
 * DOM 없음(localStorage만 있으면 씀).
 */
import { noSettingsStore } from './settings.js'
import type { PagingStyle, SettingsStore, ToolbarItem } from './types.js'

/** site = 표를 넣은 자리의 글자 크기 그대로 (아무것도 안 골랐을 때와 같음) */
export type FontSize = 'site' | 'small' | 'normal' | 'large' | 'xlarge' | 'xxlarge' | 'huge'
/** 고정 손잡이 크기 */
export type HandleSize = 'small' | 'normal' | 'large'
/** 툴바 모양: bar = 표와 한 상자, icons = 표 위 작은 아이콘, buttons = 표 밖 글자 단추 */
export type ToolbarStyle = 'bar' | 'icons' | 'buttons' | 'none'
/** 사용자가 보이고 숨길 수 있는 것: 단추와 결과 내 검색 칸 (보기 설정 단추는 숨기면 되돌릴 길이 없어 뺌) */
export type PickableTool = Exclude<ToolbarItem, 'settings'> | 'search'
export const PICKABLE_TOOLS: PickableTool[] = ['search', 'filter', 'oneLine', 'expand', 'columns', 'goRow', 'excel', 'csv']

/** 툴바에서 자리를 옮길 수 있는 것: 단추 모두와 결과 내 검색 칸 */
export type ToolSlot = ToolbarItem | 'search'

/** 사용자가 정한 순서로 놓는다. 순서에 없는 것(나중에 생긴 단추)은 원래 바로 앞에 있던 것 뒤에 */
export function orderTools(items: ToolSlot[], order: ToolSlot[] | undefined): ToolSlot[] {
  if (!order) return items
  const _result = order.filter((item) => items.includes(item))
  items.forEach((item, i) => { if (!_result.includes(item)) _result.splice(i ? _result.indexOf(items[i - 1]) + 1 : 0, 0, item) })
  return _result
}
export type Density = 'compact' | 'normal' | 'comfortable'
/** 색 항목: 머리글·두 번째 줄(줄무늬)·마우스 올림·지금 행·선택 행 */
export type ColorItem = 'head' | 'even' | 'hover' | 'current' | 'selected'
export const COLOR_ITEMS: ColorItem[] = ['head', 'even', 'hover', 'current', 'selected']

export interface Appearance {
  v: 1
  /** 테마 이름 (없으면 개발자 기본 테마) */
  theme?: string
  /** 항목별 색 (테마 위에 덮음) */
  colors?: Partial<Record<ColorItem, string>>
  fontSize?: FontSize | number
  /** 글꼴 CSS 값 ('' = 사이트 글꼴) */
  font?: string
  density?: Density
  /** 행의 최소 높이 px (20~200, 0 = 안 정함). 글자가 여러 줄이면 이보다 높아진다 */
  rowHeight?: number
  striped?: boolean
  sortIndicator?: 'active' | 'always'
  floatingHeader?: boolean
  /** 칸 고정 사용 (끄면 좌우 손잡이가 사라지고 고정이 풀림, 고정 칸 수는 남겨 둠). 없으면 씀 */
  freezable?: boolean
  /** 오른쪽 고정을 쓰는지 (끄면 메뉴와 핀이 사라진다) */
  rightFreeze?: boolean
  /** 행 고정 사용 (손잡이를 아래로 끌기, 표 안 스크롤일 때만). 없으면 안 씀 (개발자 defaultFreezeRows가 있으면 씀) */
  rowFreeze?: boolean
  /** 고정 손잡이 크기 (없으면 보통). 손가락 화면에서는 작게를 골라도 누를 수 있는 크기까지만 작아진다 */
  handleSize?: HandleSize
  /** 툴바 모양 (없으면 bar). 좁은 화면·손가락 화면·카드 보기는 늘 글자 단추 */
  toolbarStyle?: ToolbarStyle
  /** bar·icons의 버튼 이름: hover = 아이콘만 두고 올리면 이름이 뜬다(없으면 이것), always = 아이콘 옆에 늘 보인다 (폭이 모자라면 아이콘만) */
  toolbarLabel?: 'hover' | 'always'
  /** 툴바에 보일 단추: 사용자가 바꾼 것만 (없는 단추 = 개발자가 toolbar에 적은 대로) */
  tools?: Partial<Record<PickableTool, boolean>>
  /** 툴바 단추와 검색 칸의 순서 (없으면 검색 칸, 그다음 개발자가 적은 순서). 여기 없는 것은 원래 앞에 있던 것 뒤에 온다. 좁은 화면의 검색 칸은 늘 맨 앞 */
  toolOrder?: ToolSlot[]
  /** 스크롤: page = 페이지 전체, inner = 표 안(화면 높이에 맞춤). 없으면 개발자가 정한 대로 (height·maxHeight가 있으면 표 안) */
  scrollMode?: 'page' | 'inner'
  /** 합계 줄 자리: end = 표 맨 끝(같이 스크롤). 없으면 아래에 고정(표 안 스크롤은 표 아래, 페이지 스크롤은 화면 아래에 떠 있음) */
  summaryPosition?: 'stick' | 'end'
  /** 지금 보는 행(마지막에 누른 행)을 옅게 칠함 */
  currentRow?: boolean
  /** 칸 선: rows = 가로선만, none = 선 없음 (없으면 모두) */
  gridLines?: 'all' | 'inner' | 'ticks' | 'rows' | 'none'
  /** 표 모서리: 0 = 각지게, 4 = 기본, 8 = 둥글게 */
  radius?: 0 | 4 | 8
  /** 정렬 표시 모양 */
  sortIcon?: 'arrow' | 'tri' | 'both'
  /** 행 번호 모양: 번호만, 번호와 체크 표시, 번호와 네모 */
  rowMark?: 'plain' | 'check' | 'box'
  /** 선 진하기 (없으면 보통) */
  lineTone?: 'light' | 'normal' | 'strong'
  /** 긴 글자: clip = 한 줄로 자르고 … (없으면 칸 안에서 줄바꿈) */
  cellText?: 'wrap' | 'clip'
  /** 한 줄로 보기: 글자가 한 줄에 들어가게 모자란 컬럼을 최대 폭까지 늘림. 그래도 넘치면 cellText대로 */
  oneLine?: boolean
  /** 내용에 맞춤·한 줄로 보기의 최대 폭 px (없으면 개발자 maxFitWidth). 컬럼에 따로 정한 maxFitWidth가 이김 */
  fitMax?: number
  /** 머리글 글자 굵기 (normal = 보통, 없으면 굵게) */
  headWeight?: 'bold' | 'normal'
  /** 머리글 글자 크기. same = 목록과 같게 */
  headFontSize?: 'same' | number
  /** 머리글 글꼴. same = 목록과 같게, 빈 글자 = 사이트 글꼴 */
  headFont?: string
  /** 목록 글자 굵기 */
  bodyWeight?: 'bold' | 'normal'
  /** 긴 머리글 줄바꿈 (없으면 한 줄) */
  headWrap?: boolean
  /** 음수 숫자는 빨간색 */
  negativeRed?: boolean
  /** 빈 값 표시: dash = '-', none = '(없음)' (없으면 빈칸). 표에서만 (카드는 빈 칸을 숨김) */
  emptyMark?: 'blank' | 'dash' | 'none'
  /** 날짜 모양 (값이 2026-12-20 꼴인 날짜 칸): dot 2026.12.20 · slash 2026/12/20 · short 26.12.20 (없으면 iso 2026-12-20) */
  dateFormat?: 'iso' | 'dot' | 'slash' | 'short'
  /** 고친 뒤 Enter로 갈 곳: right = 오른쪽, stay = 그대로 (없으면 아래, 엑셀과 같음) */
  enterMove?: 'down' | 'right' | 'stay'
  /** false = 지우기 같은 단추 누를 때 묻지 않음 (개발자가 confirmAlways로 늘 묻게 한 단추는 물음) */
  askConfirm?: boolean
  /** 쪽 넘김 줄 자리 (top = 표 위, 없으면 아래) */
  pagerPosition?: 'bottom' | 'top'
  /** 쪽 번호 모양 (없으면 개발자 paging.style) */
  pagingStyle?: PagingStyle
  /** 카드 폭: narrow 260px · wide 420px (없으면 320px). 넓은 화면에서 여러 장 깔 때 */
  cardSize?: 'narrow' | 'normal' | 'wide'
  /** 카드의 값 앞에 컬럼 이름 (기본 켬). label을 적은 컬럼은 꺼도 보이고, label을 빈 글자로 두면 늘 안 보인다 */
  cardLabel?: boolean
  /** 정렬 표시(▲▼) 색 (없으면 머리글 글자색) */
  sortColor?: SortColor
  /** 넓은 화면(PC)에서도 [카드로 보기] 단추 보이기 (기본 끔, cardView를 켠 표에서만) */
  viewSwitch?: boolean
  /** 맨 왼쪽에 행 번호 (없으면 개발자 rowNumbers) */
  rowNumbers?: boolean
  /** 사용자가 설정 창에서 고른 언어 (모든 표 공통 보기 설정에만 저장) */
  locale?: string
}

/** 이름을 붙여 저장한 세팅 (보기 설정 한 벌). 표에 적용하면 값이 복사된다 */
export interface AppearancePreset {
  id: string
  name: string
  /** 고른 항목만 (없는 항목 = 개발자가 정한 값) */
  values: Appearance
}

/** 사용자 한 명의 기본값(항목들)과 세팅 목록. star가 있으면 항목들은 그 세팅의 값과 같다 */
export interface SharedAppearance extends Appearance {
  presets?: AppearancePreset[]
  /** 기본값으로 쓰는 세팅의 id */
  star?: string
}

/** 표 하나에서 고른 보기 설정 */
export interface TableAppearance extends Appearance {
  /** 사용자 기본값을 건너뛰고 개발자가 정한 값을 쓰는 항목 (세팅을 적용했을 때 그 세팅에 없던 항목) */
  dev?: AppearanceKey[]
}

/** 표마다 고를 수 있는 항목 (언어는 페이지 공통이라 뺌) */
export type AppearanceKey = Exclude<keyof Appearance, 'v' | 'locale'>

/**
 * 정렬 표시 색 고르기. 표시는 SVG 모양을 CSS 마스크로 잘라
 * 색을 칠하는 방식이라 그림을 따로 만들지 않고 색 값만 바꾼다. text = 머리글 글자색(기본)
 */
export type SortColorName =
  | 'text' | 'accent' | 'navy' | 'blue' | 'sky' | 'teal' | 'green' | 'lime'
  | 'ochre' | 'orange' | 'red' | 'pink' | 'purple' | 'brown' | 'gray' | 'black'
/** 미리 정한 색 이름 또는 직접 고른 색('#rrggbb') */
export type SortColor = SortColorName | `#${string}`
/** 고르기에 보이는 색. 나머지는 전에 고른 사람에게만 보인다 */
export const SORT_COLOR_CHOICES: SortColorName[] = ['text', 'gray', 'blue', 'green', 'orange', 'red', 'purple']
export const SORT_COLORS: { name: SortColorName; value: string }[] = [
  { name: 'text', value: '' },
  { name: 'accent', value: 'var(--cg-accent, #4a7cf7)' },
  { name: 'navy', value: '#1f3a68' },
  { name: 'blue', value: '#2f6fdb' },
  { name: 'sky', value: '#1a9bd7' },
  { name: 'teal', value: '#12938a' },
  { name: 'green', value: '#2e9d5b' },
  { name: 'lime', value: '#6a9a1f' },
  { name: 'ochre', value: '#c08a00' },
  { name: 'orange', value: '#e07b18' },
  { name: 'red', value: '#d64545' },
  { name: 'pink', value: '#d63a87' },
  { name: 'purple', value: '#7b4fd6' },
  { name: 'brown', value: '#8a5a35' },
  { name: 'gray', value: '#8a919c' },
  { name: 'black', value: '#222831' },
]

/** 정렬 표시 색 값 (직접 고른 색은 그대로, 이름은 표에서, text면 빈 값 = 글자색) */
export function sortColorValue(color: SortColor | undefined): string {
  if (!color) return ''
  if (color.startsWith('#')) return color
  return SORT_COLORS.find((c) => c.name === color)?.value ?? ''
}

/** 보기 설정 색 이름 키 (보일 이름은 언어 파일 i18n/*.ts의 colors) */
export type ColorName =
  | 'white'
  | 'noneWhite'
  | 'palestGray'
  | 'lightGray'
  | 'gray'
  | 'darkGray'
  | 'palestSlate'
  | 'lightSlate'
  | 'slate'
  | 'darkSlate'
  | 'palestSage'
  | 'lightSage'
  | 'sage'
  | 'darkSage'
  | 'lightGreen'
  | 'green'
  | 'darkGreen'
  | 'palestBeige'
  | 'lightBeige'
  | 'beige'
  | 'darkBeige'
  | 'sand'
  | 'palestNavy'
  | 'lightNavy'
  | 'navy'
  | 'ink'
  | 'lightBlue'
  | 'blue'
  | 'lightYellow'
  | 'vividBlue'
  | 'vividSky'
  | 'vividPurple'
  | 'vividLavender'
  | 'vividMint'
  | 'vividTeal'
  | 'vividLime'
  | 'vividGreen'
  | 'vividYellow'
  | 'vividLemon'
  | 'vividApricot'
  | 'vividOrange'
  | 'vividRed'

/** 색 칸 하나 */
export interface ColorChoice {
  /** 색 이름 키 — 보일 이름은 언어 파일(colors) */
  name: ColorName
  value: string
  /** 진한 머리글의 글씨 색 */
  text?: string
  /** 묶음: 테마가 어울리는 묶음의 칸만 보인다 */
  family: 'white' | 'gray' | 'blue' | 'green' | 'beige' | 'dark' | 'vivid'
}

/** 테마 = 이름 + 기본 색 한 벌 + 어울리는 색 묶음 */
export interface GridTheme {
  name: string
  label: string
  /** 기본 색: 항목 → 색 */
  colors: Record<ColorItem, string>
  /** 그 밖의 CSS 변수 (강조색·선·머리글 글씨) */
  vars?: Record<string, string>
  /** 항목별 색 칸에 보일 묶음 */
  families: ColorChoice['family'][]
}

/**
 * 색 칸 목록 (임시 색 고르기 판에서 고른 것). 단계 규칙: 바탕 < 줄무늬 < 머리글 < 올림 < 지금 행 < 선택.
 * 넓은 면(줄무늬·올림)은 선명한 묶음도 연하게, 강한 색은 머리글에만
 */
export const COLOR_CHOICES: Record<ColorItem, ColorChoice[]> = {
  head: [
    { name: 'white', value: '#ffffff', family: 'white' },
    { name: 'palestGray', value: '#f8f9fa', family: 'gray' },
    { name: 'gray', value: '#f1f3f5', family: 'gray' },
    { name: 'darkGray', value: '#e9ecef', family: 'gray' },
    { name: 'lightSlate', value: '#f3f6fa', family: 'blue' },
    { name: 'slate', value: '#edf1f6', family: 'blue' },
    { name: 'darkSlate', value: '#e2e8f0', family: 'blue' },
    { name: 'lightSage', value: '#f4f6f3', family: 'green' },
    { name: 'sage', value: '#eff2ee', family: 'green' },
    { name: 'darkSage', value: '#e4eae1', family: 'green' },
    { name: 'lightBeige', value: '#f8f6f1', family: 'beige' },
    { name: 'beige', value: '#f5f3ee', family: 'beige' },
    { name: 'darkBeige', value: '#ece7dc', family: 'beige' },
    { name: 'navy', value: '#34405a', text: '#ffffff', family: 'dark' },
    { name: 'darkGreen', value: '#3f5a3b', text: '#ffffff', family: 'dark' },
    { name: 'ink', value: '#3b3f46', text: '#ffffff', family: 'dark' },
    { name: 'vividBlue', value: '#1c7ed6', text: '#ffffff', family: 'vivid' },
    { name: 'vividPurple', value: '#7048e8', text: '#ffffff', family: 'vivid' },
    { name: 'vividTeal', value: '#0c9c8a', text: '#ffffff', family: 'vivid' },
    { name: 'vividGreen', value: '#2f9e44', text: '#ffffff', family: 'vivid' },
    { name: 'vividRed', value: '#e03131', text: '#ffffff', family: 'vivid' },
    { name: 'vividOrange', value: '#f76707', text: '#ffffff', family: 'vivid' },
    { name: 'vividYellow', value: '#fcc419', family: 'vivid' },
  ],
  even: [
    { name: 'noneWhite', value: '#ffffff', family: 'white' },
    { name: 'palestGray', value: '#fafbfc', family: 'gray' },
    { name: 'lightGray', value: '#f5f6f8', family: 'gray' },
    { name: 'palestSlate', value: '#f7f9fc', family: 'blue' },
    { name: 'lightSlate', value: '#f1f5fb', family: 'blue' },
    { name: 'palestSage', value: '#f8f9f7', family: 'green' },
    { name: 'lightSage', value: '#f2f5f0', family: 'green' },
    { name: 'palestBeige', value: '#fbfaf7', family: 'beige' },
    { name: 'lightBeige', value: '#f7f5ef', family: 'beige' },
    { name: 'palestNavy', value: '#f5f7fa', family: 'dark' },
    { name: 'vividSky', value: '#e7f5ff', family: 'vivid' },
    { name: 'vividLavender', value: '#f3f0ff', family: 'vivid' },
    { name: 'vividMint', value: '#e6fcf5', family: 'vivid' },
    { name: 'vividLime', value: '#ebfbee', family: 'vivid' },
    { name: 'vividApricot', value: '#fff4e6', family: 'vivid' },
    { name: 'vividLemon', value: '#fff9db', family: 'vivid' },
  ],
  hover: [
    { name: 'lightGray', value: '#f1f3f5', family: 'gray' },
    { name: 'gray', value: '#e9ecef', family: 'gray' },
    { name: 'lightSlate', value: '#edf2f9', family: 'blue' },
    { name: 'slate', value: '#e5ecf6', family: 'blue' },
    { name: 'lightSage', value: '#eef1ed', family: 'green' },
    { name: 'sage', value: '#e8ece6', family: 'green' },
    { name: 'lightBeige', value: '#f2eee5', family: 'beige' },
    { name: 'beige', value: '#ece6d8', family: 'beige' },
    { name: 'lightNavy', value: '#e9edf3', family: 'dark' },
    { name: 'lightYellow', value: '#fdf8e4', family: 'white' },
    { name: 'vividSky', value: '#d0ebff', family: 'vivid' },
    { name: 'vividLavender', value: '#e5dbff', family: 'vivid' },
    { name: 'vividMint', value: '#c3fae8', family: 'vivid' },
    { name: 'vividLime', value: '#d3f9d8', family: 'vivid' },
    { name: 'vividApricot', value: '#ffe8cc', family: 'vivid' },
  ],
  current: [
    { name: 'gray', value: '#e6e9ed', family: 'gray' },
    { name: 'slate', value: '#e1e8f3', family: 'blue' },
    { name: 'sage', value: '#e3e9e0', family: 'green' },
    { name: 'beige', value: '#e9e2d2', family: 'beige' },
    { name: 'navy', value: '#e2e8f1', family: 'dark' },
    { name: 'lightYellow', value: '#fbf3d0', family: 'white' },
    { name: 'vividSky', value: '#c5e4fb', family: 'vivid' },
    { name: 'vividLavender', value: '#dcd0ff', family: 'vivid' },
    { name: 'vividMint', value: '#b4f5df', family: 'vivid' },
  ],
  selected: [
    { name: 'gray', value: '#dde1e6', family: 'gray' },
    { name: 'lightBlue', value: '#eaf1ff', family: 'blue' },
    { name: 'blue', value: '#dce7fa', family: 'blue' },
    { name: 'lightGreen', value: '#eef4ec', family: 'green' },
    { name: 'green', value: '#dbe8d6', family: 'green' },
    { name: 'sand', value: '#f3e6c7', family: 'beige' },
    { name: 'navy', value: '#d6e0f0', family: 'dark' },
    { name: 'lightYellow', value: '#fff6d6', family: 'white' },
    { name: 'vividBlue', value: '#a5d8ff', family: 'vivid' },
    { name: 'vividPurple', value: '#d0bfff', family: 'vivid' },
    { name: 'vividMint', value: '#96f2d7', family: 'vivid' },
    { name: 'vividLime', value: '#b2f2bb', family: 'vivid' },
    { name: 'vividYellow', value: '#ffec99', family: 'vivid' },
  ],
}

/** 기본 테마 6개 (첫 번째가 CombGrid 기본) */
export const THEMES: GridTheme[] = [
  { name: 'basic', label: 'Basic', colors: { head: '#edf1f6', even: '#f7f9fc', hover: '#e5ecf6', current: '#e1e8f3', selected: '#dce7fa' }, families: ['white', 'blue', 'gray'] },
  { name: 'gray', label: 'Calm gray', colors: { head: '#f1f3f5', even: '#fafbfc', hover: '#e9ecef', current: '#e6e9ed', selected: '#dde1e6' }, vars: { '--cg-accent': '#5b6472' }, families: ['white', 'gray'] },
  { name: 'nature', label: 'Nature', colors: { head: '#eff2ee', even: '#f8f9f7', hover: '#e8ece6', current: '#e3e9e0', selected: '#dbe8d6' }, vars: { '--cg-accent': '#3f7a3a', '--cg-line': '#eef0ee', '--cg-border': '#e4e6e4' }, families: ['white', 'green', 'gray'] },
  { name: 'warm', label: 'Warm', colors: { head: '#f5f3ee', even: '#fbfaf7', hover: '#f2eee5', current: '#e9e2d2', selected: '#f3e6c7' }, vars: { '--cg-accent': '#a8742a', '--cg-line': '#efece5', '--cg-border': '#e6e1d6' }, families: ['white', 'beige', 'gray'] },
  { name: 'navy', label: 'Dark header', colors: { head: '#34405a', even: '#f5f7fa', hover: '#e9edf3', current: '#e2e8f1', selected: '#d6e0f0' }, vars: { '--cg-accent': '#34405a' }, families: ['dark', 'blue', 'gray'] },
  { name: 'vivid', label: 'Vivid', colors: { head: '#1c7ed6', even: '#e7f5ff', hover: '#d0ebff', current: '#c5e4fb', selected: '#a5d8ff' }, vars: { '--cg-accent': '#1c7ed6' }, families: ['vivid', 'white'] },
]

/** 글자 크기 px */
/** 고를 수 있는 글자 크기(px). 이름으로 저장한 예전 값도 읽는다 */
export const FONT_SIZE_CHOICES = Array.from({ length: 12 }, (_, i) => i + 9)
const isFontPx = (value: unknown): value is number => typeof value === 'number' && FONT_SIZE_CHOICES.includes(value)
/** 글자 크기 값 → px (사이트 크기면 undefined) */
export const fontSizePx = (size: Appearance['fontSize']): number | undefined => (typeof size === 'number' ? size : size && size !== 'site' ? FONT_SIZES[size] : undefined)
export const FONT_SIZES: Record<Exclude<FontSize, 'site'>, number> = { small: 12, normal: 13, large: 14, xlarge: 16, xxlarge: 18, huge: 20 }

/** 글꼴 고르기 후보는 언어 파일(i18n/*.ts의 fonts)에 있다 */

/** 행 높이: 칸 여백 */
export const DENSITY_PADDING: Record<Density, string> = { compact: '4px 8px', normal: '7px 10px', comfortable: '11px 12px' }

/** 행 최소 높이 고르기 후보 px (0 = 안 정함) */
export const ROW_HEIGHT_CHOICES = [0, 28, 32, 36, 40, 48, 60]

/** 고정 손잡이 지름 px */
export const HANDLE_SIZES: Record<HandleSize, number> = { small: 18, normal: 24, large: 30 }

/** 최대 폭 고르기 후보 px */
export const FIT_MAX_CHOICES = [300, 400, 600, 800]

/** 저장 값 다듬기 (모르는 값은 버림) */
export function normalizeAppearance(raw: unknown): Appearance {
  const _result: Appearance = { v: 1 }
  if (!raw || typeof raw !== 'object') return _result
  const _object = raw as Record<string, unknown>
  if (typeof _object.theme === 'string') _result.theme = _object.theme
  if (_object.colors && typeof _object.colors === 'object') {
    const _colors: Partial<Record<ColorItem, string>> = {}
    for (const item of COLOR_ITEMS) {
      const _value = (_object.colors as Record<string, unknown>)[item]
      if (typeof _value === 'string' && /^#[0-9a-f]{6}$/i.test(_value)) _colors[item] = _value
    }
    if (Object.keys(_colors).length) _result.colors = _colors
  }
  if (isFontPx(_object.fontSize)) _result.fontSize = _object.fontSize
  if (_object.headFontSize === 'same' || isFontPx(_object.headFontSize)) _result.headFontSize = _object.headFontSize
  if (typeof _object.fontSize === 'string' && (_object.fontSize === 'site' || Object.keys(FONT_SIZES).includes(_object.fontSize))) _result.fontSize = _object.fontSize as FontSize
  if (Number.isInteger(_object.rowHeight) && (_object.rowHeight === 0 || ((_object.rowHeight as number) >= 20 && (_object.rowHeight as number) <= 200))) _result.rowHeight = _object.rowHeight as number
  if (typeof _object.font === 'string' && (_object.font === '' || isKnownFont(_object.font))) _result.font = _object.font
  if (typeof _object.headFont === 'string' && (['', 'same'].includes(_object.headFont) || isKnownFont(_object.headFont))) _result.headFont = _object.headFont
  if (_object.density === 'compact' || _object.density === 'normal' || _object.density === 'comfortable') _result.density = _object.density
  for (const key of ['striped', 'floatingHeader', 'freezable', 'rightFreeze', 'rowFreeze', 'currentRow', 'viewSwitch', 'rowNumbers'] as const) if (typeof _object[key] === 'boolean') _result[key] = _object[key] as boolean
  if (_object.sortIndicator === 'active' || _object.sortIndicator === 'always') _result.sortIndicator = _object.sortIndicator
  if (typeof _object.sortColor === 'string' && (/^#[0-9a-f]{6}$/i.test(_object.sortColor) || SORT_COLORS.some((c) => c.name === _object.sortColor))) _result.sortColor = _object.sortColor as SortColor
  const _pick = <K extends keyof Appearance>(key: K, allowed: readonly unknown[]) => { if (allowed.includes(_object[key])) (_result as unknown as Record<string, unknown>)[key] = _object[key] }
  _pick('gridLines', ['all', 'inner', 'ticks', 'rows', 'none'])
  _pick('radius', [0, 4, 8])
  _pick('sortIcon', ['arrow', 'tri', 'both'])
  _pick('rowMark', ['plain', 'check', 'box'])
  _pick('lineTone', ['light', 'normal', 'strong'])
  _pick('cellText', ['wrap', 'clip'])
  _pick('oneLine', [true, false])
  _pick('fitMax', FIT_MAX_CHOICES)
  _pick('headWeight', ['bold', 'normal'])
  _pick('bodyWeight', ['bold', 'normal'])
  _pick('headWrap', [true, false])
  _pick('negativeRed', [true, false])
  _pick('emptyMark', ['blank', 'dash', 'none'])
  _pick('dateFormat', ['iso', 'dot', 'slash', 'short'])
  _pick('enterMove', ['down', 'right', 'stay'])
  _pick('askConfirm', [true, false])
  _pick('pagerPosition', ['bottom', 'top'])
  _pick('pagingStyle', ['block', 'slide', 'ellipsis'])
  _pick('handleSize', ['small', 'normal', 'large'])
  _pick('toolbarStyle', ['bar', 'icons', 'buttons', 'none'])
  _pick('toolbarLabel', ['hover', 'always'])
  if (_object.tools && typeof _object.tools === 'object') {
    const _tools = _object.tools as Record<string, unknown>
    const _known = PICKABLE_TOOLS.filter((item) => typeof _tools[item] === 'boolean')
    if (_known.length) _result.tools = Object.fromEntries(_known.map((item) => [item, _tools[item]])) as Appearance['tools']
  }
  if (Array.isArray(_object.toolOrder)) {
    const _known: string[] = ['settings', ...PICKABLE_TOOLS]
    const _order = [...new Set(_object.toolOrder as ToolSlot[])].filter((item) => _known.includes(item))
    if (_order.length) _result.toolOrder = _order
  }
  _pick('cardSize', ['narrow', 'normal', 'wide'])
  _pick('cardLabel', [true, false])
  _pick('scrollMode', ['page', 'inner'])
  _pick('summaryPosition', ['stick', 'end'])
  if (typeof _object.locale === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(_object.locale)) _result.locale = _object.locale
  return _result
}

/** 세팅 개수·이름 길이 상한 */
export const PRESET_LIMIT = 30
export const PRESET_NAME_LIMIT = 40

/** 사용자 기본값 + 세팅 목록 다듬기 */
export function normalizeSharedAppearance(raw: unknown): SharedAppearance {
  const _result: SharedAppearance = normalizeAppearance(raw)
  const _object = (raw ?? {}) as Record<string, unknown>
  if (!Array.isArray(_object.presets)) return _result
  const _used = new Set<string>()
  const _presets: AppearancePreset[] = []
  for (const each of _object.presets as unknown[]) {
    const _preset = (each ?? {}) as Record<string, unknown>
    if (typeof _preset.id !== 'string' || !_preset.id || _used.has(_preset.id) || typeof _preset.name !== 'string') continue
    _used.add(_preset.id)
    const { locale: _locale, ..._values } = normalizeAppearance(_preset.values)
    _presets.push({ id: _preset.id, name: _preset.name.slice(0, PRESET_NAME_LIMIT), values: _values })
    if (_presets.length >= PRESET_LIMIT) break
  }
  _result.presets = _presets
  if (typeof _object.star === 'string' && _used.has(_object.star)) _result.star = _object.star
  return _result
}

/** 테마 찾기 (없으면 첫 테마) */
export function themeOf(name: string | undefined, themes: GridTheme[] = THEMES): GridTheme {
  return themes.find((t) => t.name === name) ?? themes[0]
}

/** 색이 진한지 (머리글 글씨를 흰색으로) */
export function isDark(hex: string): boolean {
  const _match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!_match) return false
  const [r, g, b] = [_match[1], _match[2], _match[3]].map((v) => parseInt(v, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4
}

/**
 * 보기 설정 → CSS 변수 (표 바깥 상자에 넣음). 테마를 고르지 않았고 항목 색도 없으면 빈 값
 * (호스트 CSS·colors 옵션이 그대로 이김 — 개발자 테마를 사용자가 건드리기 전까지 존중)
 */
export function appearanceVars(appearance: Appearance, developerTheme: string | undefined, themes: GridTheme[] = THEMES): Record<string, string> {
  const _vars: Record<string, string> = {}
  const _themeName = appearance.theme ?? developerTheme
  const _colors: Partial<Record<ColorItem, string>> = {}
  if (_themeName) {
    const _theme = themeOf(_themeName, themes)
    Object.assign(_colors, _theme.colors)
    Object.assign(_vars, _theme.vars ?? {})
  }
  Object.assign(_colors, appearance.colors ?? {})
  const _names: Record<ColorItem, string> = { head: '--cg-head-bg', even: '--cg-even-bg', hover: '--cg-hover-bg', current: '--cg-current-bg', selected: '--cg-selected-bg' }
  for (const item of COLOR_ITEMS) if (_colors[item]) _vars[_names[item]] = _colors[item]!
  if (_colors.head) {
    // 진한 머리글: 흰 글씨, 머리글 선은 흰 반투명 (어두운 반투명 선은 진한 바탕에 묻힘)
    const _dark = isDark(_colors.head)
    const _choice = COLOR_CHOICES.head.find((c) => c.value === _colors.head)
    if (_dark || _choice?.text) {
      _vars['--cg-head-color'] = _choice?.text ?? '#ffffff'
      _vars['--cg-head-line'] = 'rgba(255, 255, 255, 0.18)'
      _vars['--cg-head-border'] = 'rgba(255, 255, 255, 0.25)'
      // 거르기 줄·합계 줄은 머리글 색을 섞어 만드는데, 진한 머리글이면 글씨가 묻히므로 옅게
      _vars['--cg-filter-bg'] = `color-mix(in srgb, ${_colors.head} 10%, #fff)`
      _vars['--cg-summary-bg'] = `color-mix(in srgb, ${_colors.head} 12%, #fff)`
    } else if (_themeName || appearance.colors?.head) {
      _vars['--cg-head-color'] = '#3c4352'
    }
  }
  // 칸 선 진하기·보이기
  if (appearance.lineTone === 'light') Object.assign(_vars, { '--cg-line': '#f4f6f8', '--cg-line-v': '#f1f3f6', '--cg-line-tick': '#dde1e7' })
  if (appearance.lineTone === 'strong') Object.assign(_vars, { '--cg-line': '#d3d9e1', '--cg-line-v': '#d3d9e1', '--cg-line-tick': '#98a1ae' })
  if (appearance.radius !== undefined) _vars['--cg-radius'] = `${appearance.radius}px`
  if (appearance.gridLines === 'rows' || appearance.gridLines === 'ticks' || appearance.gridLines === 'none') _vars['--cg-line-v'] = 'transparent'
  if (appearance.gridLines === 'none') _vars['--cg-line'] = 'transparent'
  if (appearance.headFontSize && appearance.headFontSize !== 'same') _vars['--cg-head-font-size'] = `${appearance.headFontSize}px`
  if (appearance.bodyWeight === 'bold') _vars['--cg-body-weight'] = '600'
  if (appearance.headWeight === 'normal') _vars['--cg-head-weight'] = '400'
  if (appearance.cardSize && appearance.cardSize !== 'normal') _vars['--cg-card-min'] = appearance.cardSize === 'narrow' ? '260px' : '420px'
  const _sortColor = sortColorValue(appearance.sortColor)
  if (_sortColor) _vars['--cg-sort-color'] = _sortColor
  if (fontSizePx(appearance.fontSize)) _vars['--cg-font-size'] = `${fontSizePx(appearance.fontSize)}px`
  if (appearance.rowHeight) _vars['--cg-row-height'] = `${appearance.rowHeight}px`
  if (appearance.handleSize) _vars['--cg-handle-size'] = `${HANDLE_SIZES[appearance.handleSize]}px`
  if (appearance.font) _vars['--cg-font-family'] = appearance.font
  if (appearance.headFont !== undefined && appearance.headFont !== 'same') _vars['--cg-head-font-family'] = appearance.headFont || 'inherit'
  if (appearance.density && appearance.density !== 'normal') _vars['--cg-cell-padding'] = DENSITY_PADDING[appearance.density]
  return _vars
}

// ------------------------------------------------------------------ 저장소 (화면의 모든 그리드가 함께 씀)

type Listener = (appearance: SharedAppearance) => void
interface Shared {
  value: SharedAppearance
  listeners: Set<Listener>
  server?: SettingsStore
  loaded: boolean
  /** 이 화면에서 바꿨는지 (늦게 온 서버 값으로 덮지 않게) */
  touched?: boolean
}
const shared = new Map<string, Shared>()
const LOCAL_PREFIX = 'comb-grid:appearance'

const localKey = (group: string) => (group ? `${LOCAL_PREFIX}:${group}` : LOCAL_PREFIX)
const serverId = (group: string) => (group ? `appearance:${group}` : 'appearance')

function readLocal(group: string): SharedAppearance {
  try {
    const _text = globalThis.localStorage?.getItem(localKey(group))
    return _text ? normalizeSharedAppearance(JSON.parse(_text)) : { v: 1 }
  } catch {
    return { v: 1 }
  }
}

function writeLocal(group: string, value: Appearance): void {
  try {
    globalThis.localStorage?.setItem(localKey(group), JSON.stringify(value))
  } catch {
    // 저장 못 해도 화면은 계속
  }
}

/**
 * 보기 설정 구독: 지금 값을 돌려주고, 바뀌면(이 화면의 다른 그리드가 바꿔도) listener를 부른다. 끝낼 때 unsubscribe.
 * server가 있으면 처음 한 번 서버 값을 받아 다르면 바꾼다
 */
export function subscribeAppearance(group: string, listener: Listener, server?: SettingsStore): { value: SharedAppearance; unsubscribe(): void } {
  let _entry = shared.get(group)
  if (!_entry) {
    _entry = { value: readLocal(group), listeners: new Set(), loaded: false }
    shared.set(group, _entry)
  }
  const _shared = _entry
  _shared.listeners.add(listener)
  if (server && server !== noSettingsStore && !_shared.server) _shared.server = server
  if (_shared.server && !_shared.loaded) {
    _shared.loaded = true
    try {
      void Promise.resolve(_shared.server.load(serverId(group)))
        .then((raw) => {
          if (raw === null || raw === undefined || _shared.touched) return
          const _value = normalizeSharedAppearance(raw)
          if (JSON.stringify(_value) === JSON.stringify(_shared.value)) return
          _shared.value = _value
          writeLocal(group, _value)
          for (const each of _shared.listeners) each(_value)
        })
        .catch(() => {})
    } catch {
      // 서버 저장소 오류는 무시 (사본으로 계속)
    }
  }
  return { value: _shared.value, unsubscribe: () => _shared.listeners.delete(listener) }
}

/**
 * 사용자 기본값 바꾸기 (null = 세팅 목록까지 모두 지움). 사본·서버에 저장하고 이 화면의 모든 그리드에 알린다.
 * presets를 안 주면 목록은 그대로 두고, 기본값으로 쓰는 세팅의 값만 같이 바꾼다.
 * isKept가 false면 이 페이지에서만 바꾸고 사본·서버에는 쓰지 않는다
 */
export function saveAppearance(group: string, value: SharedAppearance | null, isKept = true): SharedAppearance {
  const _value = normalizeSharedAppearance(value ?? { v: 1 })
  let _shared = shared.get(group)
  const _before = _shared?.value ?? readLocal(group)
  if (value && !value.presets && _before.presets) {
    const { locale: _locale, presets: _none, star: _noStar, ..._items } = _value
    const _star = _before.star
    _value.presets = _before.presets.map((p) => (p.id === _star ? { ...p, values: _items } : p))
    if (_star) _value.star = _star
  }
  if (!_shared) {
    _shared = { value: _value, listeners: new Set(), loaded: true }
    shared.set(group, _shared)
  }
  _shared.value = _value
  _shared.touched = true
  if (isKept) writeLocal(group, _value)
  if (isKept && _shared.server) {
    try {
      void Promise.resolve(_shared.server.save(serverId(group), Object.keys(_value).length > 1 ? (_value as never) : null)).catch(() => {})
    } catch {
      // 무시
    }
  }
  for (const each of _shared.listeners) each(_value)
  return _value
}
