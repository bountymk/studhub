import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sidebar } from '../../components/Sidebar/Sidebar'
import { Header } from '../../components/Header/Header'
import { SubjectCard } from '../../components/SubjectCard/SubjectCard'
import { RecentSummaries } from '../../components/RecentSummaries/RecentSummaries'
import { getSpace } from '@/shared/api/spaces'
import { useWorkspaceData } from '@/shared/useWorkspaceData'
import { subjectLook } from '@/shared/subjects'
import {
  downloadMaterial,
  materialFormat,
  shareMaterial,
} from '@/shared/api/materials'
import type { Subject, Summary } from '../../data/dashboard'
import styles from './Home.module.scss'

export function Home() {
  const navigate = useNavigate()
  const {
    spaces,
    subjects: subjectList,
    materials,
    loading,
    error,
  } = useWorkspaceData()
  const [search, setSearch] = useState('')

  const normalizedSearch = search.trim().toLocaleLowerCase('ru')
  const subjectNames = useMemo(
    () => new Map(subjectList.map((item) => [item.id, item.name])),
    [subjectList]
  )
  const filteredSubjects = useMemo(
    () =>
      spaces
        .filter((space) =>
          space.title.toLocaleLowerCase('ru').includes(normalizedSearch)
        )
        .map((space): Subject => ({
          id: space.id,
          title: space.title,
          filesCount: space.filesCount,
          isOwn: space.isOwn,
          ...subjectLook(subjectNames.get(space.subject_id)),
        })),
    [spaces, subjectNames, normalizedSearch]
  )
  const filteredSummaries = useMemo(
    () =>
      materials
        .filter((item) =>
          [
            item.title,
            item.authors ?? '',
            item.description ?? '',
            subjectNames.get(item.subject_id) ?? '',
          ].some((value) =>
            value.toLocaleLowerCase('ru').includes(normalizedSearch)
          )
        )
        .slice(0, 10)
        .map((item): Summary => ({
          id: item.id,
          title: item.title,
          subtitle: item.description ?? '',
          format: materialFormat(item.file_type),
          subject: subjectNames.get(item.subject_id) ?? '—',
          addedAt: new Date(item.created_at).toLocaleDateString('ru-RU'),
          pages: item.page_count ?? '—',
        })),
    [materials, subjectNames, normalizedSearch]
  )

  async function handleOpenSubject(subject: Subject) {
    try {
      if (subject.isOwn) await getSpace(subject.id)
      navigate(`/catalog?space_id=${encodeURIComponent(subject.id)}`)
    } catch (reason) {
      window.alert(
        reason instanceof Error
          ? reason.message
          : 'Не удалось открыть пространство'
      )
    }
  }

  async function handlePreview(item: Summary) {
    const material = materials.find((row) => row.id === item.id)
    if (!material) return
    try {
      await downloadMaterial(material)
    } catch (reason) {
      window.alert(
        reason instanceof Error ? reason.message : 'Не удалось скачать материал'
      )
    }
  }

  async function handleShare(item: Summary) {
    try {
      await shareMaterial(item.id)
    } catch (reason) {
      window.alert(
        reason instanceof Error ? reason.message : 'Не удалось получить ссылку'
      )
    }
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header search={search} onSearchChange={setSearch} />

        <div className={styles.content}>
          <section className={styles.subjectSection}>
            <h1 className={styles.sectionTitle}>
              Ваши предметные пространства
            </h1>

            <div className={styles.subjectGrid}>
              {filteredSubjects.map((subject) => (
                <SubjectCard
                  key={subject.id}
                  subject={subject}
                  onOpen={handleOpenSubject}
                />
              ))}
            </div>

            {(loading || error || filteredSubjects.length === 0) && (
              <p className={styles.empty}>
                {loading
                  ? 'Загрузка…'
                  : error || 'Предметные пространства не найдены.'}
              </p>
            )}
          </section>

          <RecentSummaries
            items={filteredSummaries}
            onPreview={handlePreview}
            onShare={handleShare}
          />
        </div>
      </main>
    </div>
  )
}
