/** 제목 표시의 설명 (화면 읽기·마우스 올림) */
export interface ListTexts {
  isNew: string
  locked: string
  file: string
  reply: string
  /** {n} = 개수 */
  count: string
}

const TEXTS: Record<string, ListTexts> = {
  ko: { isNew: '새 글', locked: '비공개', file: '첨부 파일 있음', reply: '답글', count: '댓글 {n}개' },
  en: { isNew: 'New', locked: 'Private', file: 'Has attachments', reply: 'Reply', count: '{n} comments' },
  zh: { isNew: '新内容', locked: '私密', file: '有附件', reply: '回复', count: '{n} 条评论' },
}

/** 그 언어의 문구 (없는 언어는 영어). 언어 등록소를 import하지 않는다: 파일 하나로 묶으면 본체와 따로 놀아 언어가 안 바뀐다 */
export const listTexts = (locale = 'ko'): ListTexts => TEXTS[locale.split('-')[0]] ?? TEXTS.en
