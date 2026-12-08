import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Check, Folder, Plus } from 'lucide-react'
import { getMaterials, type MaterialDto } from '@/shared/api/materials'
import type { SpaceDto } from '@/shared/api/spaces'
import { showError } from '@/shared/ui/errorNoticeEvents'
import styles from './CatalogPage.module.scss'

interface CatalogMaterialLinkMenuProps {
  material: Pick<MaterialDto, 'id' | 'space_id'>
  spaces: SpaceDto[]
  loadingSpaces: boolean
  spacesError?: string
  retrySpaces: () => void
  linking: boolean
  onLink: (space: SpaceDto) => Promise<void>
}

export function CatalogMaterialLinkMenu({
  material,
  spaces,
  loadingSpaces,
  spacesError,
  retrySpaces,
  linking,
  onLink,
}: CatalogMaterialLinkMenuProps) {
  const formRef = useRef<HTMLFormElement>(null)
  const [selectedId, setSelectedId] = useState('')
  const titleId = `catalog-link-title-${material.id}`
  const memberships = useQueries({
    queries: spaces.map((space) => ({
      queryKey: ['catalog-space-material-ids', space.id],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const materials = await getMaterials(space.id, signal)
        return materials.map(({ id }) => id)
      },
      enabled: space.id !== material.space_id,
    })),
  })

  const options = spaces.map((space, index) => {
    const membership = memberships[index]
    return {
      space,
      membership,
      added:
        space.id === material.space_id ||
        membership.data?.includes(material.id),
    }
  })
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
            {options.map(({ space, membership, added }) =>
              added || !membership.data ? (
                <div className={styles.linkSpaceItem} key={space.id}>
                  <Folder size={17} aria-hidden="true" />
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
                  <Folder size={17} aria-hidden="true" />
                  <span className={styles.linkSpaceName}>{space.title}</span>
                  <Plus
                    className={styles.linkSelectIcon}
                    size={15}
                    aria-hidden="true"
                  />
                </label>
              )
            )}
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
