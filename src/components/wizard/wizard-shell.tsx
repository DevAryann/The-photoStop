import type { ReactNode } from 'react'
import { BackPill, type BackPillProps } from './back-pill'
import { StepRail, type WizardStep } from './step-rail'
import { TimerPill } from './timer-pill'
import styles from './wizard-shell.module.css'

interface WizardShellProps {
  children: ReactNode
  expiresAt?: string
  currentStep?: WizardStep
  completedSteps?: readonly WizardStep[]
  back?: BackPillProps
}

export function WizardShell({
  children,
  expiresAt,
  currentStep,
  completedSteps,
  back = { href: '/', label: 'Back to home' },
}: WizardShellProps) {
  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <BackPill {...back} />
        {expiresAt && <TimerPill expiresAt={expiresAt} />}
        <StepRail current={currentStep} completed={completedSteps} />
      </header>
      <div className={styles.content}>{children}</div>
    </main>
  )
}
