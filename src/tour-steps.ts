import type { TourStep } from './Tour'

export const homeTourSteps: readonly TourStep[] = [
  {
    target: 'pick',
    title: '오늘의 추천',
    body: ['확인된 관측값과 출처를 바탕으로 추천해요. 근거가 부족한 항목은 미확인으로 표시해요.'],
  },
  {
    target: 'stage',
    title: '한국 도착 단계',
    body: ['국내 관측 근거가 확인된 한국 도착 단계를 보여드려요.'],
  },
  {
    target: 'poll',
    title: '오늘의 예측',
    body: [
      '뜬다 또는 안 뜬다를 고르면 내 선택이 이 기기에 저장돼요.',
      '사업에 써먹고 싶다면 트렌드를 눌러 보세요',
    ],
  },
]

export function getDetailTourSteps(landing: number | null): readonly TourStep[] {
  return [
    {
      target: 'forecast',
      title: '남은 기회·도착 단계',
      body: ['국내 도착 단계와 남은 기회에 확인된 근거가 있는지 살펴봐요.'],
    },
    {
      target: 'factors',
      title: landing === null ? '상륙 지수의 근거' : `왜 ${landing}점인가요`,
      body: ['근거가 확인된 요소의 배점과 출처를 살펴봐요.'],
    },
    {
      target: 'use',
      title: '써먹기 카드',
      body: ['활용 아이디어와 더 확인해야 할 항목을 살펴봐요.'],
    },
  ]
}

export const labRequestTourSteps: readonly TourStep[] = [
  {
    target: 'lab-steps',
    title: '진행 3단계',
    body: ['의뢰하면 대상 소비자가 약 5분 써보고 답해요.'],
  },
  {
    target: 'lab-report',
    title: '예시 리포트',
    body: ['써볼 의향, 낼 의향, 적정 가격을 받아요.'],
  },
  {
    target: 'lab-price',
    title: '비용·환불',
    body: ['기준을 통과하지 못하면 돌려드려요.'],
  },
]

export const labParticipantTourSteps: readonly TourStep[] = [
  {
    target: 'lab-recruit',
    title: '모집 중인 검증',
    body: ['새 서비스를 먼저 써볼 수 있어요.'],
  },
  {
    target: 'lab-join',
    title: '참여하기',
    body: ['약 5분, 끝까지 답하면 포인트를 받아요'],
  },
]
