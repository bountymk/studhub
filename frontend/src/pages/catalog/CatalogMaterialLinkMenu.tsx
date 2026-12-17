import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Folder, Plus } from 'lucide-react'
import type { MaterialDto } from '@/shared/api/materials'
import type { SpaceDto } from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import { showError, useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { useMaterialSpaceMembership } from '@/shared/useMaterialSpaceMembership'
import styles from './CatalogPage.module.scss'

interface CatalogMaterialLinkMenuProps {
  material: Pick<MaterialDto, 'id' | 'space_id'>
  spaces: SpaceDto[]
  subjectNames: ReadonlyMap<string, string>
  loadingSpaces: boolean
  spacesError?: string
  retrySpaces: () => void
  linking: boolean
  onLink: (space: SpaceDto) => Promise<void>
}

export function CatalogMaterialLinkMenu({
  material,
  spaces,
  subjectNames,
  loadingSpaces,
  spacesError,
  retrySpaces,
  linking,
  onLink,
}: CatalogMaterialLinkMenuProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [selectedId, setSelectedId] = useState('')
  const titleId = `catalog-link-title-${material.id}`
  const options = useMaterialSpaceMembership(material, spaces)
  useErrorToast(spacesError, 'Не удалось загрузить личные пространства')
  const target = options.find(
    ({ space, membership, added }) =>
      space.id === selectedId && membership.data && !added
  )

  useEffect(() => {
    formRef.current?.focus({ preventScroll: true })
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!target || linking) return

    try {
      await onLink(target.space)
      setSelectedId('')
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
      aria-labelledby={titleId}
      aria-busy={linking}
      className={styles.linkDropdown}
      tabIndex={-1}
      onSubmit={submit}
    >
      <strong id={titleId} className={styles.linkDropdownTitle}>
        Добавить в пространство
      </strong>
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
          <p className={styles.linkMessage}>
            Сначала создайте своё пространство
          </p>
        ))}
      {spaces.length > 0 && (
        <>
          <fieldset className={styles.linkSpaces} aria-labelledby={titleId}>
            {options.map(({ space, membership, added }) => {
              const { icon, theme } = subjectLook(
                subjectNames.get(space.subject_id)
              )
              const SpaceIcon = theme === 'math' ? icon : Folder

              return added || !membership.data ? (
                <div className={styles.linkSpaceItem} key={space.id}>
                  <SpaceIcon size={17} aria-hidden="true" />
                  <span className={styles.linkSpaceName}>{space.title}</span>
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
                <label key={space.id} className={styles.linkSpaceItem}>
                  <input
                    type="radio"
                    name="space"
                    value={space.id}
                    checked={selectedId === space.id}
                    disabled={linking}
                    onChange={() => setSelectedId(space.id)}
                  />
                  <SpaceIcon size={17} aria-hidden="true" />
                  <span className={styles.linkSpaceName}>{space.title}</span>
                  <Plus
                    className={styles.linkSelectIcon}
                    size={15}
                    aria-hidden="true"
                  />
                </label>
              )
            })}
          </fieldset>
          <div className={styles.linkFooter}>
            <button
              type="submit"
              className={styles.linkSubmit}
              disabled={!target || linking}
            >
              {linking ? 'Добавляем…' : 'Добавить'}
            </button>
          </div>
        </>
      )}
    </form>
  )
}
