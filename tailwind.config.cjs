const colors = Object.fromEntries([
  'ink', 'paper', 'surface', 'line', 'line-soft', 'chip-border', 'line-strong',
  'text-2', 'text-3', 'on-dark-1', 'on-dark-2',
  'brand', 'brand-tint', 'brand-on-dark', 'rise', 'fall', 'rise-on-dark', 'fall-on-dark',
  'badge-bg', 'badge-text', 'poll-other',
  'topic-all', 'topic-food', 'topic-fashion', 'topic-life', 'topic-it', 'topic-meme', 'topic-mkt',
  'before', 'soon', 'early', 'spread', 'peak',
  'stage-before', 'stage-soon', 'stage-early', 'stage-spread', 'stage-peak',
].map((name) => [name, `var(--${name})`]))

const typography = {
  'page-title': [1.375, '1.3'],
  'detail-title': [1.625, '1.25'],
  'section-title': [1.25, '1.3'],
  'card-title': [1.0625, '1.4'],
  'item-title': [1, '1.45'],
  body: [0.9375, '1.6'],
  'body-sm': [0.875, '1.6'],
  caption: [0.8125, '1.5'],
  micro: [0.75, '1.4'],
  'num-xl': [1.875, '1'],
  'num-lg': [1.875, '1.2'],
  'num-md': [1.125, '1'],
}

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors,
      backgroundImage: { 'grad-participate': 'var(--grad-participate)' },
      fontFamily: {
        sans: ['var(--font-sans)'],
        num: ['var(--font-num)'],
        logo: ['var(--font-logo)'],
      },
      fontSize: Object.fromEntries(
        Object.entries(typography).map(([name, [size, lineHeight]]) => [
          name, [`calc(${size}rem * var(--font-scale))`, { lineHeight }],
        ]),
      ),
      borderRadius: {
        pill: '999px',
        card: '20px',
        'card-sm': '16px',
        thumb: '12px',
        sm: '10px',
        tag: '6px',
      },
      maxWidth: { content: '80rem' },
    },
  },
}
