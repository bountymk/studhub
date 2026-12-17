import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { ProfileButton } from '@/components/Header/Header'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { getSpacePreview } from '@/shared/api/spaces'
import { useSession } from '@/shared/auth/useSession'
import type { TestReadDto } from '@/shared/api/tests'
import styles from './TestPage.module.scss'

export function TestLayout({
  test,
  isResult = false,
  actions,
  children,
}: {
  test?: TestReadDto
  isResult?: boolean
  actions?: ReactNode
  children: ReactNode
}) {
  const { session } = useSession()
  const { data: space } = useQuery({
    queryKey: ['space-preview', test?.space_id],
    queryFn: ({ signal }) => getSpacePreview(test!.space_id, signal),
    enabled: Boolean(test?.space_id),
  })
  const title = [space?.title, test?.title].filter(Boolean).join(' • ')
  const returnPath = test
    ? space && space.user_id !== session?.user.id
      ? `/catalog?space_id=${encodeURIComponent(test.space_id)}&preview=space`
      : `/spaces/${encodeURIComponent(test.space_id)}`
    : '/spaces'

  return (
    <div className={styles.layout}>
      <Sidebar showUpload={!isResult} />
      <main className={styles.main}>
        <header className={styles.toolbar}>
          <Link className={styles.button} to={returnPath}>
            <ArrowLeft size={18} aria-hidden="true" />
            {isResult ? 'Пространство' : 'Выйти из теста'}
          </Link>
          {isResult && title && (
            <span className={styles.breadcrumb}>{title}</span>
          )}
          <div className={styles.actions}>
            {actions}
            <ProfileButton />
          </div>
        </header>
        <h1>
          {isResult ? 'Результаты тестирования' : title || 'Тестирование'}
        </h1>
        {children}
      </main>
    </div>
  )
}
