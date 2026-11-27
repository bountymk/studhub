import { showError } from '@/shared/ui/errorNoticeEvents'
import { useState } from 'react'
import { Download, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Header } from '@/components/Header/Header'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { useSession } from '@/shared/auth/useSession'
import { useWorkspaceData } from '@/shared/useWorkspaceData'
import {
  downloadMaterial,
  materialFormat,
  notifyDataChanged,
  uploadMaterial,
} from '@/shared/api/materials'
import { subjectLook } from '@/shared/subjects'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { UploadModal } from '@/shared/ui/UploadModal'
import styles from './MyMaterialsPage.module.scss'

export function MyMaterialsPage() {
  const { session } = useSession()
  const { spaces, materials, subjects, loading, error } = useWorkspaceData()
  const [search, setSearch] = useState('')
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [subjectId, setSubjectId] = useState('')
  const [visibility, setVisibility] = useState<'all' | 'public' | 'private'>(
    'all'
  )
  const ownMaterials = materials.filter(
    (material) => material.user_id === session?.user.id
  )
  const spacesById = new Map(spaces.map((space) => [space.id, space]))
  const subjectsById = new Map(
    subjects.map((subject) => [subject.id, subject.name])
  )
  const publicCount = ownMaterials.filter(
    (material) => spacesById.get(material.space_id)?.is_public
  ).length
  const needle = search.trim().toLocaleLowerCase('ru')
  const visible = ownMaterials.filter((material) => {
    const isPublic = Boolean(spacesById.get(material.space_id)?.is_public)
    return (
      (!subjectId || material.subject_id === subjectId) &&
      (visibility === 'all' || isPublic === (visibility === 'public')) &&
      [
        material.title,
        material.authors,
        material.description,
        subjectsById.get(material.subject_id),
      ].some((value) => value?.toLocaleLowerCase('ru').includes(needle))
    )
  })
  const visibilityOptions = [
    { value: 'all', name: 'Все', count: ownMaterials.length },
    { value: 'public', name: 'Публичные', count: publicCount },
    {
      value: 'private',
      name: 'Приватные',
      count: ownMaterials.length - publicCount,
    },
  ] as const

  return (
    <div className={styles.layout}>
      <Sidebar />
      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={setSearch}
          showGreeting={false}
          searchPlaceholder="Поиск по моим материалам, автору, темам..."
        />
        <div className={styles.title}>
          <h1>Мои материалы</h1>
          <button type="button" onClick={() => setIsUploadOpen(true)}>
            <Plus size={17} aria-hidden="true" /> Загрузить материал
          </button>
        </div>
        <div className={styles.filters}>
          <div role="group" aria-label="Видимость материалов">
            {visibilityOptions.map(({ value, name, count }) => (
              <button
                key={value}
                type="button"
                aria-pressed={visibility === value}
                onClick={() => setVisibility(value)}
              >
                {name} ({count})
              </button>
            ))}
          </div>
          <div role="group" aria-label="Предметы">
            <button
              type="button"
              aria-pressed={!subjectId}
              onClick={() => setSubjectId('')}
            >
              Все предметы
            </button>
            {subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                data-subject={subjectLook(subject.name).theme}
                aria-pressed={subjectId === subject.id}
                onClick={() => setSubjectId(subject.id)}
              >
                {subject.name}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.table}>
          <div className={styles.columns}>
            <span>Формат</span>
            <span>Название материала и автор</span>
            <span>Предмет / раздел</span>
            <span>Пространство</span>
            <span>Статус приватности</span>
            <span>Кол-во добавлений</span>
            <span>Действия</span>
          </div>
          {loading || error ? (
            <p role="status">{loading ? 'Загрузка…' : error}</p>
          ) : visible.length === 0 ? (
            <div className={styles.empty}>
              <SearchEmptyState description="В вашем каталоге пока нет материалов, соответствующих критериям поиска" />
            </div>
          ) : (
            visible.map((material) => {
              const space = spacesById.get(material.space_id)
              return (
                <div className={styles.row} key={material.id}>
                  <span>{materialFormat(material.file_type)}</span>
                  <span>
                    <strong>{material.title}</strong>
                    {material.authors && <small>{material.authors}</small>}
                  </span>
                  <span>{subjectsById.get(material.subject_id) ?? '—'}</span>
                  <span>{space?.title ?? '—'}</span>
                  <span>{space?.is_public ? 'Публичный' : 'Приватный'}</span>
                  <span>—</span>
                  <button
                    type="button"
                    aria-label={`Скачать ${material.title}`}
                    onClick={() =>
                      void downloadMaterial(material).catch(() =>
                        showError('Не удалось скачать материал')
                      )
                    }
                  >
                    <Download size={18} aria-hidden="true" />
                  </button>
                </div>
              )
            })
          )}
        </div>
        <UploadModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          onUpload={async (data) => {
            await uploadMaterial(data)
            notifyDataChanged()
            setIsUploadOpen(false)
            toast.success(`Материал «${data.title}» успешно загружен`)
          }}
        />
      </main>
    </div>
  )
}
