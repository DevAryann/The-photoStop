const PHOTO_FILTER_PRESETS = {
  original: { label: 'Original', css: 'none' },
  mono: { label: 'Mono', css: 'grayscale(100%)' },
  retro: { label: 'Retro', css: 'sepia(35%) saturate(85%) contrast(92%) brightness(106%)' },
  film: { label: 'Film', css: 'contrast(108%) saturate(88%) sepia(12%)' },
  cool: { label: 'Cool', css: 'saturate(105%) hue-rotate(-8deg) brightness(102%)' },
  peach: { label: 'Peach', css: 'sepia(18%) saturate(118%) hue-rotate(-10deg) brightness(104%)' },
  automat: { label: 'Automat', css: 'contrast(115%) saturate(110%) brightness(96%)' },
  tower: { label: 'Tower Glow', css: 'sepia(10%) saturate(120%) hue-rotate(8deg) brightness(108%)' },
} as const

const LEGACY_PHOTO_FILTERS = {
  original: PHOTO_FILTER_PRESETS.original,
  vintage: { label: 'Vintage', css: PHOTO_FILTER_PRESETS.retro.css },
  grayscale: { label: 'Grayscale', css: PHOTO_FILTER_PRESETS.mono.css },
  warm: { label: 'Warm', css: 'sepia(18%) saturate(118%) hue-rotate(-8deg) brightness(103%)' },
} as const

export const PHOTO_FILTERS = { ...PHOTO_FILTER_PRESETS, ...LEGACY_PHOTO_FILTERS } as const
export type PhotoFilter = keyof typeof PHOTO_FILTERS

export const PHOTO_FILTER_PRESET_IDS = Object.keys(PHOTO_FILTER_PRESETS) as readonly (keyof typeof PHOTO_FILTER_PRESETS)[]
export const LEGACY_PHOTO_FILTER_IDS = Object.keys(LEGACY_PHOTO_FILTERS) as readonly (keyof typeof LEGACY_PHOTO_FILTERS)[]
export const PHOTO_FILTER_CSS = Object.fromEntries(
  Object.entries(PHOTO_FILTERS).map(([id, { css }]) => [id, css]),
) as Readonly<Record<PhotoFilter, string>>
