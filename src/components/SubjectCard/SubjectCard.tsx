import { MoreHorizontal } from 'lucide-react'
import type { Subject } from '../../data/dashboard'
import styles from './SubjectCard.module.scss'

interface SubjectCardProps {
  subject: Subject
  onOpen: (subject: Subject) => void
}

export function SubjectCard({ subject, onOpen }: SubjectCardProps) {
  const Icon = subject.icon

  return (
    <article className={`${styles.card} ${styles[subject.theme]}`}>
      <button
        className={styles.cardMain}
        onClick={() => onOpen(subject)}
        aria-label={`Открыть пространство: ${subject.title}`}
      >
        <span className={styles.iconBox}>
          <Icon size={29} strokeWidth={1.9} />
        </span>

        <span className={styles.title}>{subject.title}</span>
      </button>

      <div className={styles.footer}>
        <span>
          {subject.filesCount} {subject.filesCount === 34 ? 'файла' : 'файлов'}
        </span>

        <span className={styles.actions}>
          <span className={styles.dot} />

          <button
            className={styles.more}
            aria-label={`Действия для ${subject.title}`}
            title="Действия"
            onClick={() => onOpen(subject)}
          >
            <MoreHorizontal size={17} />
          </button>
        </span>
      </div>
    </article>
  )
}
