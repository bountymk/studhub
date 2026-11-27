import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { FileText, X } from 'lucide-react'
import { getMaterials, type MaterialDto } from '@/shared/api/materials'
import { getSpace, type SpaceDto } from '@/shared/api/spaces'
import { MaterialPreview } from './MaterialPreview'
import { Modal } from './Modal'
import styles from './Preview.module.scss'

export function SpacePreview({
  space,
  subject,
  onClose,
  onAdd,
}: {
  space: SpaceDto
  subject?: string
  onClose: () => void
  onAdd?: () => Promise<void>
}) {
  const [material, setMaterial] = useState<MaterialDto | null>(null)
  const [adding, setAdding] = useState(false)
  const details = useQuery({
    queryKey: ['space', space.id],
    queryFn: ({ signal }) => getSpace(space.id, signal),
  })
  const files = useQuery({
    queryKey: ['space-materials', space.id],
    queryFn: ({ signal }) => getMaterials(space.id, signal),
  })
  const summary = details.data?.space_summary?.summary.content

  return (
    <>
      <Modal
        isOpen
        title={`Предпросмотр: ${space.title}`}
        onClose={onClose}
        className={styles.dialog}
      >
        <div className={styles.spaceContent}>
          <div className={styles.toolbar}>
            <div className={styles.metadata}>
              <strong>{space.title}</strong>
              {subject && <span>{subject}</span>}
            </div>
            {onAdd && (
              <button
                type="button"
                disabled={adding}
                onClick={async () => {
                  setAdding(true)
                  try {
                    await onAdd()
                  } finally {
                    setAdding(false)
                  }
                }}
              >
                Добавить к себе в пространство
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть предпросмотр пространства"
            >
              <X size={18} />
            </button>
          </div>
          {(details.isError || files.isError) && (
            <p role="status">
              {details.error?.message ?? files.error?.message}
            </p>
          )}
          <section>
            <h3>
              Прикреплённые файлы{files.data ? ` (${files.data.length})` : ''}
            </h3>
            {files.isPending ? (
              <p>Загрузка…</p>
            ) : files.data?.length ? (
              <ul className={styles.files}>
                {files.data.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setMaterial(item)}>
                      <FileText size={18} />
                      {item.title}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              !files.isError && <p>Прикреплённых файлов пока нет.</p>
            )}
          </section>
          {summary && (
            <section>
              <h3>ИИ-выжимка</h3>
              <p className={styles.summary}>{summary}</p>
            </section>
          )}
          {!!details.data?.tests.length && (
            <section>
              <h3>Тесты для тренировки ({details.data.tests.length})</h3>
              <ul className={styles.testList}>
                {details.data.tests.map((test) => (
                  <li key={test.id}>
                    <Link
                      className={styles.link}
                      to={`/tests/${encodeURIComponent(test.id)}`}
                    >
                      {test.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className={styles.spaceFooter}>
            <button type="button" onClick={onClose}>
              Закрыть
            </button>
          </div>
        </div>
      </Modal>
      {material && (
        <MaterialPreview
          material={material}
          onClose={() => setMaterial(null)}
        />
      )}
    </>
  )
}
