import type { Topic } from './engine/types'

export const forecastArt = {
  food: 'mini-dessert',
  fashion: 'running-goods',
  life: 'home-cafe',
  it: 'ai-assistant',
  meme: 'slow-spending',
  mkt: 'popup-store',
} satisfies Record<Topic, string>
