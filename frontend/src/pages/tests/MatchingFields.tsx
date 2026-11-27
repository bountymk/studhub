import { useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { MatchPair, MatchingQuestion } from '@/shared/api/tests'
import styles from './TestPage.module.scss'

export function MatchingFields({
  question,
  pairs,
  onChange,
}: {
  question: MatchingQuestion
  pairs: MatchPair[]
  onChange: (pairs: MatchPair[]) => void
}) {
  const [openTermId, setOpenTermId] = useState<string | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)

  function select(termId: string, definitionId: string) {
    const remainingPairs = pairs.filter(
      (pair) => pair.term_id !== termId && pair.definition_id !== definitionId
    )
    onChange([
      ...remainingPairs,
      { term_id: termId, definition_id: definitionId },
    ])
    setOpenTermId(null)
    trigger.current?.focus()
  }

  return (
    <div className={styles.matching}>
      <div className={styles.matchingHead}>
        <span>Элемент</span>
        <span>Вариант ответа</span>
      </div>
      {question.terms.map((term, index) => {
        const selectedId = pairs.find(
          (pair) => pair.term_id === term.id
        )?.definition_id
        const selected = question.definitions.find(
          (definition) => definition.id === selectedId
        )
        const isOpen = openTermId === term.id
        const optionsId = `matching-options-${index}`
        return (
          <div className={styles.matchingRow} key={term.id}>
            <div className={styles.term}>
              <span>{index + 1}</span>
              {term.text}
            </div>
            <div
              className={styles.dropdown}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget))
                  setOpenTermId(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && isOpen) {
                  event.stopPropagation()
                  setOpenTermId(null)
                  trigger.current?.focus()
                }
              }}
            >
              <button
                type="button"
                className={styles.dropdownTrigger}
                aria-label={`${term.text}: ${selected?.text ?? 'Выбрать вариант'}`}
                aria-expanded={isOpen}
                aria-controls={isOpen ? optionsId : undefined}
                onClick={(event) => {
                  trigger.current = event.currentTarget
                  setOpenTermId(isOpen ? null : term.id)
                }}
              >
                {selected?.text ?? 'Выбрать вариант'}
                <ChevronDown size={17} />
              </button>
              {isOpen && (
                <ul className={styles.dropdownOptions} id={optionsId}>
                  {question.definitions.map((definition) => (
                    <li key={definition.id}>
                      <button
                        type="button"
                        aria-pressed={definition.id === selectedId}
                        onClick={() => select(term.id, definition.id)}
                      >
                        {definition.text}
                        {definition.id === selectedId && (
                          <Check size={15} aria-hidden="true" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
