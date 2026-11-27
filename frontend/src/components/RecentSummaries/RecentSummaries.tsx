import { Eye, Share2, FileText } from 'lucide-react'
import { SearchEmptyIcon } from '@/shared/ui/SearchEmptyIcon'
import type { Summary } from '../../data/dashboard'
import styles from './RecentSummaries.module.scss'

interface RecentSummariesProps {
  items: Summary[]
  showSearchEmptyIcon: boolean
  onPreview: (item: Summary) => void
  onShare: (item: Summary) => void
}

export function RecentSummaries({
  items,
  showSearchEmptyIcon,
  onPreview,
  onShare,
}: RecentSummariesProps) {
  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>Последние учебные материалы</h2>

      <div className={styles.tableWrapper}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Документ</th>
              <th>Тема</th>
              <th>Связанное</th>
              <th>Страницы</th>
              <th>
                <span className={styles.visuallyHidden}>Действия</span>
              </th>
            </tr>
          </thead>

          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td>
                  <div className={styles.document}>
                    <span className={styles.fileIcon}>
                      <FileText size={23} />
                      <span>{item.format}</span>
                    </span>

                    <span className={styles.documentInfo}>
                      <span className={styles.documentTitle}>{item.title}</span>
                      <span className={styles.subtitle}>{item.subtitle}</span>
                    </span>
                  </div>
                </td>

                <td>
                  <span className={styles.tag}>{item.subject}</span>
                </td>

                <td className={styles.muted}>{item.addedAt}</td>

                <td className={styles.muted}>{item.pages} стр.</td>

                <td>
                  <div className={styles.rowActions}>
                    <button
                      aria-label={`Просмотреть ${item.title}`}
                      title="Предпросмотр материала"
                      onClick={() => onPreview(item)}
                    >
                      <Eye size={20} />
                    </button>

                    <button
                      aria-label={`Поделиться ${item.title}`}
                      title="Поделиться"
                      onClick={() => onShare(item)}
                    >
                      <Share2 size={20} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}

            {items.length === 0 && (
              <tr>
                <td colSpan={5} className={styles.empty}>
                  {showSearchEmptyIcon && <SearchEmptyIcon />}
                  Документы не найдены
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
