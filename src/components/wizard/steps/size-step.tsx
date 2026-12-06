import { type SizeId } from '@/lib/room-setup'
import cards from './setup-steps.module.css'
import styles from './size-step.module.css'

type SizeOption = {
  name: string
  description: string
  slots: number
} & ({ id: SizeId; soon?: false } | { id: '2x2' | '2cut'; soon: true })

const sizes: SizeOption[] = [
  { id: '4cut', name: '4 cut', description: 'The classic strip', slots: 4 },
  { id: '2x2', name: '2 × 2', description: 'Four, on a card', slots: 4, soon: true },
  { id: '2cut', name: '2 cut', description: 'Two big photos', slots: 2, soon: true },
  { id: 'polaroid', name: 'Polaroid', description: 'One shot', slots: 1 },
]

export function SizeStep({ selected, onSelect }: {
  selected: SizeId
  onSelect: (id: SizeId) => void
}) {
  return (
    <fieldset className={styles.grid}>
      <legend className="sr-only">Size</legend>
      {sizes.map((size) => (
        <label key={size.id} className={`${cards.option} ${styles.card}`}>
          <input
            className="sr-only"
            type="radio"
            name="size"
            value={size.id}
            checked={selected === size.id}
            disabled={size.soon}
            onChange={() => { if (!size.soon) onSelect(size.id) }}
          />
          <span className={styles.preview} aria-hidden="true">
            <span className={styles.diagram} data-size={size.id}>
              {Array.from({ length: size.slots }, (_, index) => <i key={index} />)}
            </span>
          </span>
          <span className={cards.name}>{size.name}</span>
          <span className={cards.description}>{size.description}</span>
          {size.soon && <span className={styles.soon}>Soon</span>}
        </label>
      ))}
    </fieldset>
  )
}
