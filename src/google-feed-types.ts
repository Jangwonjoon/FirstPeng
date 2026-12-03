export const googleMarkets = [
  { geo: 'KR', label: '한국' },
  { geo: 'US', label: '미국' },
  { geo: 'JP', label: '일본' },
  { geo: 'GB', label: '영국' },
  { geo: 'DE', label: '독일' },
  { geo: 'FR', label: '프랑스' },
  { geo: 'AU', label: '호주' },
  { geo: 'TW', label: '대만' },
  { geo: 'TH', label: '태국' },
  { geo: 'ID', label: '인도네시아' },
] as const

export type GoogleMarketCode = (typeof googleMarkets)[number]['geo']

export interface GoogleFeedItem {
  title: string
  searchVolume: string | null
  publishedAt: string | null
  sourceUrl: string
}

export interface GoogleMarketFeed {
  geo: GoogleMarketCode
  sourceUrl: string
  status: 'ready' | 'empty' | 'unavailable'
  items: GoogleFeedItem[]
}

export interface GoogleTrendsFeed {
  fetchedAt: string
  markets: GoogleMarketFeed[]
  stale?: true
}
