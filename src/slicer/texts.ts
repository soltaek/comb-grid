/** 슬라이서 문구 */
export interface SlicerTexts {
  multiple: string
  clear: string
  search: string
  /** 값이 비어 있을 때 보일 글자 */
  blank: string
  /** 다 그리지 못했을 때. {n} = 안 보이는 개수 */
  more: string
  none: string
}

const TEXTS: Record<string, SlicerTexts> = {
  ko: { multiple: '여러 개 선택', clear: '필터 지우기', search: '검색', blank: '(빈 값)', more: '외 {n}개, 검색해 주세요', none: '결과 없음' },
  en: { multiple: 'Select multiple', clear: 'Clear filter', search: 'Search', blank: '(blank)', more: '{n} more, use search', none: 'No results' },
  zh: { multiple: '多选', clear: '清除筛选', search: '搜索', blank: '(空)', more: '还有 {n} 项，请搜索', none: '无结果' },
}

/** 그 언어의 문구 (없는 언어는 영어) */
export const slicerTexts = (locale = 'ko'): SlicerTexts => TEXTS[locale.split('-')[0]] ?? TEXTS.en
