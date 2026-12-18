import { subjectLook } from '@/shared/subjects'
import styles from './SpaceLabel.module.scss'

export function SpaceLabel({
  title,
  subject,
}: {
  title: string
  subject?: string
}) {
  const { icon: Icon, theme } = subjectLook(subject)
  return (
    <span className={styles.label} data-subject={theme}>
      <Icon size={15} aria-hidden="true" />
      <span>{title}</span>
    </span>
  )
}
