import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import type { MaterialDto } from '@/shared/api/materials'
import type { SpaceDto, SubjectDto } from '@/shared/api/spaces'
import { SpaceLabel } from '@/shared/ui/SpaceLabel'
import { showError, useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { useMaterialSpaceMembership } from '@/shared/useMaterialSpaceMembership'
import styles from './CatalogPage.module.scss'

interface CatalogMaterialLinkMenuProps {
  material: Pick<MaterialDto, 'id' | 'space_id'>
  spaces: SpaceDto[]
  subjects: SubjectDto[]
  loadingSpaces: boolean
  spacesError?: string
  retrySpaces: () => void
  linking: boolean
  onLink: (space: SpaceDto) => Promise<void>
}

export function CatalogMaterialLinkMenu({
  material,
  spaces,
  subjects,
  loadingSpaces,
  spacesError,
  retrySpaces,
  linking,
  onLink,
}: CatalogMaterialLinkMenuProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [selectedId, setSelectedId] = useState('')
  const options = useMaterialSpaceMembership(material, spaces)
  const isEmpty = !spaces.length && !loadingSpaces && !spacesError
  useErrorToast(spacesError, 'Не удалось загрузить личные пространства')

  useEffect(() => {
    formRef.current?.focus({ preventScroll: true })
  }, [])

  useLayoutEffect(() => {
    const form = formRef.current
    const anchor = form?.parentElement
    const list = form?.closest<HTMLElement>('[data-catalog-scroll]')
    if (!form || !anchor || !list) return

    function placeMenu() {
      if (!form || !anchor || !list) return
      const bounds = list.getBoundingClientRect()
      const trigger = anchor.getBoundingClientRect()
      const header = list.querySelector('thead')?.getBoundingClientRect()
      const below = bounds.bottom - trigger.bottom - 4
      const above =
        trigger.top - Math.max(bounds.top, header?.bottom ?? bounds.top) - 4
      const placement =
        below < form.scrollHeight && above > below ? 'above' : 'below'
      form.dataset.placement = placement
      form.style.maxHeight =
        Math.max(0, placement === 'above' ? above : below) + 'px'
    }

    placeMenu()
    const observer = new ResizeObserver(placeMenu)
    observer.observe(list)
    observer.observe(form)
    list.addEventListener('scroll', placeMenu)
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', placeMenu)
    }
  }, [])

  async function add(space: SpaceDto) {
    if (linking) return

    try {
      await onLink(space)
      setSelectedId('')
      formRef.current?.focus({ preventScroll: true })
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Повторите попытку',
        'Не удалось добавить материал'
      )
    }
  }

  return (
    <form
      ref={formRef}
      id={`catalog-link-${material.id}`}
      aria-label="Добавить в пространство"
      aria-busy={linking}
      className={`${styles.linkDropdown} ${isEmpty ? styles.linkDropdownEmpty : ''}`}
      tabIndex={-1}
      onSubmit={(event) => event.preventDefault()}
    >
      {!spaces.length &&
        (loadingSpaces ? (
          <p className={styles.linkMessage} role="status">
            Загрузка пространств…
          </p>
        ) : spacesError ? (
          <div className={styles.linkMessage} role="alert">
            Не удалось загрузить пространства.
            <button
              type="button"
              className={styles.linkRetry}
              onClick={retrySpaces}
            >
              Повторить
            </button>
          </div>
        ) : (
          <>
            <strong>У вас пока нет пространств</strong>
            <p>Создайте пространство для добавления файла</p>
          </>
        ))}
      {spaces.length > 0 && (
        <fieldset className={styles.linkSpaces} aria-label="Ваши пространства">
          {options.map(({ space, membership, added }) =>
            added || !membership.data ? (
              <div
                className={`${styles.linkSpaceItem} ${styles.linkSpaceStatus}`}
                key={space.id}
              >
                <SpaceLabel
                  title={space.title}
                  subject={
                    subjects.find((subject) => subject.id === space.subject_id)
                      ?.name
                  }
                />
                {added ? (
                  <span className={styles.linkAdded}>
                    <Check size={14} aria-hidden="true" /> Добавлено
                  </span>
                ) : membership.isError ? (
                  <button
                    type="button"
                    className={styles.linkRetry}
                    aria-label={`Повторить проверку пространства «${space.title}»`}
                    onClick={() => void membership.refetch()}
                  >
                    Повторить
                  </button>
                ) : (
                  <span className={styles.linkChecking} role="status">
                    Проверяем…
                  </span>
                )}
              </div>
            ) : (
              <div key={space.id} className={styles.linkSpaceItem}>
                <label className={styles.linkSpaceChoice}>
                  <input
                    type="radio"
                    name="space"
                    value={space.id}
                    checked={selectedId === space.id}
                    disabled={linking}
                    onChange={() => setSelectedId(space.id)}
                  />
                  <SpaceLabel
                    title={space.title}
                    subject={
                      subjects.find(
                        (subject) => subject.id === space.subject_id
                      )?.name
                    }
                  />
                </label>
                <button
                  type="button"
                  className={styles.linkSubmit}
                  aria-label={`Добавить в «${space.title}»`}
                  onClick={() => void add(space)}
                  disabled={linking}
                >
                  <Plus size={15} aria-hidden="true" />
                </button>
              </div>
            )
          )}
        </fieldset>
      )}
    </form>
  )
}
