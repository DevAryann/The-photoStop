import { useEffect, useRef } from 'react'
import { BOOTH_IDS, type BoothId } from '@/lib/room-setup'
import cards from './setup-steps.module.css'
import styles from './booth-step.module.css'

const booths: Record<BoothId, { name: string; description: string }> = {
  classic: { name: 'Classic', description: 'Clean & bright' },
  christmas: { name: 'Christmas', description: 'Cozy Christmas night' },
  birthday: { name: 'Birthday', description: 'Party booth' },
  vintage: { name: 'Vintage', description: '1930s photo automat' },
  meme: { name: 'Meme', description: 'Recreate the classics' },
  namsan: { name: 'Namsan', description: 'Dinner at the tower' },
}

export function BoothStep({ selected, onSelect }: {
  selected: BoothId
  onSelect: (id: BoothId) => void
}) {
  const gridRef = useRef<HTMLFieldSetElement>(null)

  useEffect(() => {
    const grid = gridRef.current
    if (!grid || grid.scrollWidth <= grid.clientWidth) return
    const first = grid.querySelector<HTMLElement>('[data-booth]')
    const card = grid.querySelector<HTMLElement>(`[data-booth="${selected}"]`)
    if (first && card) grid.scrollLeft = card.offsetLeft - first.offsetLeft
  }, [selected])

  return (
    <fieldset className={styles.grid} ref={gridRef}>
      <legend className="sr-only">Booth</legend>
      {BOOTH_IDS.map((id) => (
        <label key={id} className={`${cards.option} ${styles.card}`} data-booth={id}>
          <input
            className="sr-only"
            type="radio"
            name="booth"
            value={id}
            checked={selected === id}
            onChange={() => onSelect(id)}
          />
          <span className={styles.scene} aria-hidden="true">
            <span className={styles.strip}><i /><i /><i /><i /></span>
          </span>
          <span className={styles.label}>
            <span className={cards.name}>{booths[id].name}</span>
            <span className={cards.description}>{booths[id].description}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
