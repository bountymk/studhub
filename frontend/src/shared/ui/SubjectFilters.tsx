import type { SubjectDto } from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import styles from './SubjectFilters.module.scss'

interface SubjectFiltersProps {
  subjects: SubjectDto[]
  selected: string
  onChange: (id: string) => void
}

export function SubjectFilters({
  subjects,
  selected,
  onChange,
}: SubjectFiltersProps) {
  return (
    <div className={styles.filters} role="group" aria-label="Предметы">
      <button
        type="button"
        className={styles.filter}
        aria-pressed={!selected}
        onClick={() => onChange('')}
      >
        Все
      </button>
      {subjects.map((subject) => {
        const { icon: Icon, theme } = subjectLook(subject.name)
        return (
          <button
            key={subject.id}
            type="button"
            className={styles.filter}
            data-subject={theme}
            aria-pressed={selected === subject.id}
            onClick={() => onChange(subject.id)}
          >
            <Icon size={15} aria-hidden="true" />
            {subject.name}
          </button>
        )
      })}
    </div>
  )
}
