import { useLayoutEffect, useRef } from 'react'
import type { SubjectDto } from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import styles from './SubjectFilters.module.scss'

interface SubjectFiltersProps {
  subjects: SubjectDto[]
  selected: string
  onChange: (id: string) => void
  fill?: boolean
}

const visibleSubjects = 5

export function SubjectFilters({
  subjects,
  selected,
  onChange,
  fill = false,
}: SubjectFiltersProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (fill) return

    const list = viewport.current!
    const items = row.current!
    const visible = Array.from(items.children).slice(0, visibleSubjects)
    const last = visible.at(-1)
    if (!last) return

    const measure = () => {
      const width =
        last.getBoundingClientRect().right - items.getBoundingClientRect().left
      list.style.setProperty('--subject-filter-width', `${Math.ceil(width)}px`)
    }

    measure()
    const observer = new ResizeObserver(measure)
    visible.forEach((item) => observer.observe(item))
    return () => observer.disconnect()
  }, [fill, subjects])

  useLayoutEffect(() => {
    const list = viewport.current!

    function scrollSubjects(event: WheelEvent) {
      if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY)
        return

      let step = event.deltaY
      if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) step *= 16
      if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE)
        step *= list.clientWidth
      const previous = list.scrollLeft
      list.scrollLeft += step
      if (list.scrollLeft !== previous) event.preventDefault()
    }

    list.addEventListener('wheel', scrollSubjects, { passive: false })
    return () => list.removeEventListener('wheel', scrollSubjects)
  }, [])

  return (
    <div
      className={fill ? `${styles.filters} ${styles.fill}` : styles.filters}
      role="group"
      aria-label="Предметы"
    >
      <button
        type="button"
        className={styles.filter}
        aria-pressed={!selected}
        onClick={() => onChange('')}
      >
        Все
      </button>
      <div
        ref={viewport}
        className={styles.viewport}
        role="group"
        aria-label="Список предметов"
        hidden={subjects.length === 0}
        tabIndex={0}
      >
        <div ref={row} className={styles.row}>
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
      </div>
    </div>
  )
}
