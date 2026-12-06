import { FRAME_IDS, type FrameId } from '@/lib/room-setup'
import cards from './setup-steps.module.css'
import styles from './frame-step.module.css'

export function FrameStep({ selected, onSelect }: {
  selected: FrameId
  onSelect: (id: FrameId) => void
}) {
  return (
    <fieldset className={styles.grid}>
      <legend className="sr-only">Frame colour</legend>
      {FRAME_IDS.map((id) => (
        <label key={id} className={`${cards.option} ${styles.card}`}>
          <input
            className="sr-only"
            type="radio"
            name="frame"
            value={id}
            checked={selected === id}
            onChange={() => onSelect(id)}
          />
          <span className={styles.strip} data-frame={id} aria-hidden="true"><i /><i /><i /><i /></span>
          <span className={styles.name}>{id}</span>
        </label>
      ))}
    </fieldset>
  )
}
