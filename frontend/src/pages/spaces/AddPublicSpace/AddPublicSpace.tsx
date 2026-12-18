import { DialogCloseButton } from '@/shared/ui/Modal/DialogCloseButton'
import { Suspense, useState, useMemo, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Globe, Search } from 'lucide-react'
import {
  getPublicSpacePreview,
  type SpaceDto,
  type SubjectDto,
} from '@/shared/api/spaces'
import { spaceFileCount, subjectLook } from '@/shared/subjects'
import { SubjectFilters } from '@/shared/ui/SubjectFilters'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { SpacePreview } from '@/shared/ui/lazyDialogs'
import {
  publicSpacesQuery,
  spaceMaterialsQuery,
} from '@/shared/workspaceQueries'
import styles from './AddPublicSpace.module.scss'

interface AddPublicSpaceProps {
  isOpen: boolean
  subjects: SubjectDto[]
  // уже есть в списке пользователя: свои и те, на которые он подписан
  hiddenIds: string[]
  onClose: () => void
}

const pluralRules = new Intl.PluralRules('ru')

function countLabel(
  count: number | undefined,
  forms: [string, string, string]
) {
  if (count === undefined) return '— ' + forms[2]
  const form = pluralRules.select(count)
  return count + ' ' + forms[form === 'one' ? 0 : form === 'few' ? 1 : 2]
}

export function AddPublicSpace({
  isOpen,
  subjects,
  hiddenIds,
  onClose,
}: AddPublicSpaceProps) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('')
  const [preview, setPreview] = useState<SpaceDto | null>(null)
  const resultsRef = useRef<HTMLDivElement>(null)

  const {
    data: publicSpaces,
    isPending: loading,
    error,
  } = useQuery({
    queryKey: ['public-space-cards'],
    enabled: isOpen,
    queryFn: async () => {
      const spaces = await queryClient.fetchQuery(publicSpacesQuery)
      return Promise.all(
        spaces.map(async (space) => {
          try {
            const details = await getPublicSpacePreview(space.id)
            return {
              ...space,
              files: details.materials.total,
              tests: details.tests.length,
              summaries:
                (details.summaries?.length ?? 0) +
                (details.space_summary ? 1 : 0),
            }
          } catch {
            return {
              ...space,
              files: (
                await queryClient.fetchQuery(spaceMaterialsQuery(space.id))
              ).length,
              tests: undefined,
              summaries: undefined,
            }
          }
        })
      )
    },
  })
  useErrorToast(
    isOpen ? error : null,
    'Не удалось загрузить публичные пространства'
  )

  useEffect(() => {
    resultsRef.current?.scrollTo({ top: 0 })
  }, [search, activeFilter])

  const subjectNames = useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  )

  const filteredSpaces = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')
    const hidden = new Set(hiddenIds)

    return (publicSpaces ?? [])
      .filter((space) => !hidden.has(space.id))
      .map((space) => {
        const subject = subjectNames.get(space.subject_id) ?? ''
        return { ...space, subject, ...subjectLook(subject) }
      })
      .filter((space) => {
        const matchesFilter = !activeFilter || space.subject_id === activeFilter

        const matchesSearch =
          !normalizedSearch ||
          space.title.toLocaleLowerCase('ru').includes(normalizedSearch) ||
          space.subject.toLocaleLowerCase('ru').includes(normalizedSearch)

        return matchesFilter && matchesSearch
      })
  }, [search, activeFilter, publicSpaces, hiddenIds, subjectNames])

  function closePreview() {
    setPreview(null)
    onClose()
  }

  const showEmptyResults = !loading && !error && filteredSpaces.length === 0
  const statusText = loading ? 'Загрузка…' : error?.message

  if (!isOpen) return null

  return (
    <>
      <div
        hidden={Boolean(preview)}
        className={styles.overlay}
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      >
        <section
          className={styles.modal}
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-space-title"
        >
          <header className={styles.header}>
            <h2 id="public-space-title">
              <Globe size={24} aria-hidden="true" />
              Добавление публичного пространства
            </h2>
            <DialogCloseButton onClick={onClose} aria-label="Закрыть" />
          </header>

          <div className={styles.content}>
            <div className={styles.filtersWrapper}>
              <div className={styles.search}>
                <Search size={18} />
                <input
                  type="text"
                  placeholder="Поиск по названию пространства или предмету..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              <div className={styles.tags}>
                <SubjectFilters
                  subjects={subjects}
                  selected={activeFilter}
                  onChange={setActiveFilter}
                />
              </div>
            </div>

            <div
              className={styles.results}
              ref={resultsRef}
              role="region"
              aria-label="Список публичных пространств"
              tabIndex={0}
            >
              {showEmptyResults ? (
                <div className={styles.emptyList}>
                  <SearchEmptyState description="Публичные пространства по выбранному предмету не найдены" />
                </div>
              ) : (
                <div className={styles.list}>
                  <h3 className={styles.listTitle}>Доступные пространства</h3>

                  {filteredSpaces.map((space) => (
                    <div
                      key={space.id}
                      className={`${styles.card} ${styles[space.theme]}`}
                    >
                      <button
                        type="button"
                        className={styles.cardPreview}
                        aria-label={`Предпросмотр пространства ${space.title}`}
                        onClick={() => setPreview(space)}
                      />
                      <span className={styles.avatar} aria-hidden="true">
                        <space.icon size={22} />
                      </span>
                      <div className={styles.cardInfo}>
                        <p
                          className={styles.cardTitle}
                          data-subject={space.theme}
                        >
                          {space.title}
                          <span className={styles.subjectTag}>
                            <space.icon size={14} aria-hidden="true" />
                            {space.subject}
                          </span>
                        </p>
                        <span className={styles.cardMeta}>
                          Автор: Не указан
                        </span>
                        <span className={styles.cardDetails}>
                          {spaceFileCount(space.files)},{' '}
                          {countLabel(space.tests, ['тест', 'теста', 'тестов'])}
                          ,{' '}
                          {countLabel(space.summaries, [
                            'выжимка',
                            'выжимки',
                            'выжимок',
                          ])}
                        </span>
                      </div>

                      <button
                        type="button"
                        className={styles.addButton}
                        onClick={() => setPreview(space)}
                      >
                        Добавить к себе
                      </button>
                    </div>
                  ))}

                  {statusText && (
                    <p className={styles.empty} role="status">
                      {statusText}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <footer className={styles.footer}>
            <button
              type="button"
              className={styles.cancelButton}
              onClick={onClose}
            >
              Отмена
            </button>
          </footer>
        </section>
      </div>
      <Suspense fallback={null}>
        {preview && (
          <SpacePreview
            key={preview.id}
            space={preview}
            subject={subjectNames.get(preview.subject_id)}
            canSubscribe
            onBack={() => setPreview(null)}
            onClose={closePreview}
            onSubscribed={closePreview}
          />
        )}
      </Suspense>
    </>
  )
}
