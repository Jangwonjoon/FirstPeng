import type { Category, Cost, RemainingOpportunity, Stage, Time, Use } from './types.js'

export const topicLabels: Record<Category, string> = {
  all: '전체',
  food: '푸드',
  fashion: '패션·뷰티',
  life: '라이프스타일',
  it: 'IT·AI',
  meme: '밈·콘텐츠',
  mkt: '마케팅',
}

export const topics = (Object.keys(topicLabels) as Category[]).map((id) => ({ id, label: topicLabels[id] }))

export const stageLabels: Record<Stage, string> = {
  before: '도착 전',
  soon: '도착 직전',
  early: '초기',
  spread: '확산',
  peak: '정점·하락',
}

export const useLabels: Record<Use, string> = {
  app: '바이브코딩(앱·웹)',
  menu: '메뉴·디저트',
  sourcing: '상품 소싱',
  shortform: '숏폼·콘텐츠',
  marketing: '마케팅 캠페인',
  popup: '팝업·모임',
}

export const timeLabels: Record<Time, string> = {
  0: '하루',
  1: '주말',
  2: '1~2주',
  3: '한 달 이상',
}

export const costLabels: Record<Cost, string> = {
  0: '0원',
  1: '50만 원 이하',
  2: '300만 원 이하',
  3: '300만 원 초과',
}

export function remainLabel(remain: RemainingOpportunity) {
  if (remain === 'spread') return '이미 퍼졌어요'
  if (remain === 'soon-over') return '기회가 얼마 남지 않았어요'
  return `${remain.from}~${remain.to}개월`
}
