import styles from './wizard-shell.module.css'

const steps = ['Frame', 'Shoot', 'Pick', 'Style', 'Done'] as const

export type WizardStep = (typeof steps)[number]

export function StepRail({ current, completed = [] }: {
  current?: WizardStep
  completed?: readonly WizardStep[]
}) {
  return (
    <ol className={styles.rail} role="list" aria-label="Photobooth steps">
      {steps.map((step) => {
        const isCurrent = step === current
        const isComplete = !isCurrent && completed.includes(step)

        return (
          <li
            key={step}
            className={styles.step}
            aria-current={isCurrent ? 'step' : undefined}
            data-state={isCurrent ? 'current' : isComplete ? 'complete' : undefined}
          >
            <span className={styles.node} aria-hidden="true">
              {isComplete && (
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                  <path d="m3.5 8 3 3 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span>{step}{isComplete && <span className="sr-only">, complete</span>}</span>
          </li>
        )
      })}
    </ol>
  )
}
