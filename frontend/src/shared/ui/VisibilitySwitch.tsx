import { Lock, LockOpen } from 'lucide-react'
import styles from './VisibilitySwitch.module.scss'

interface VisibilitySwitchProps {
  isPublic: boolean
  onChange: (value: boolean) => void
  label: string
  disabled?: boolean
}

export function VisibilitySwitch({
  isPublic,
  onChange,
  label,
  disabled,
}: VisibilitySwitchProps) {
  return (
    <span className={styles.control} data-public={isPublic}>
      <LockOpen size={14} aria-hidden="true" />
      <button
        type="button"
        className={styles.toggle}
        role="switch"
        aria-label={label}
        aria-checked={isPublic}
        disabled={disabled}
        onClick={() => onChange(!isPublic)}
      />
      <Lock size={14} aria-hidden="true" />
    </span>
  )
}
