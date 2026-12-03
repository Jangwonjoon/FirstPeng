import type { FactorKey } from './types.js'

export const landingFactors = [
  { key: 'momentum', label: '해외 성장 모멘텀', weight: 25 },
  { key: 'fit', label: '국내 소비자 적합성', weight: 20 },
  { key: 'similarity', label: '과거 성공 사례 유사도', weight: 20 },
  { key: 'early', label: '국내 초기 반응', weight: 15 },
  { key: 'viral', label: '바이럴 확산성', weight: 10 },
  { key: 'localize', label: '현지화 가능성', weight: 10 },
] as const satisfies readonly { key: FactorKey; label: string; weight: number }[]
