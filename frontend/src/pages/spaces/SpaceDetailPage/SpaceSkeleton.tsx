
import styles from './SpaceDetailPage.module.scss'

export function SpaceSkeleton() {
  return (
    <div className={styles.skeletonPage}>
      <div className={styles.skeletonTopBar}>
        <div className={styles.skeletonBack} />
        <div className={styles.skeletonIcon} />
        <div className={styles.skeletonHeading} />
        <div className={styles.skeletonActions} />
      </div>

      <div className={styles.skeletonCarousel}>
        {Array.from({ length: 3 }).map((_, index) => (
          <div className={styles.skeletonCard} key={index}>
            <div className={styles.skeletonLine} />
            <div className={styles.skeletonLineShort} />
            <div className={styles.skeletonAuthor} />
          </div>
        ))}
      </div>

      <div className={styles.skeletonSection}>
        <div className={styles.skeletonTitle} />
        <div className={styles.skeletonSummary}>
          <div className={styles.skeletonLine} />
          <div className={styles.skeletonLine} />
          <div className={styles.skeletonLineShort} />
        </div>
      </div>

      <div className={styles.skeletonSection}>
        <div className={styles.skeletonTitle} />
        <div className={styles.skeletonTest} />
        <div className={styles.skeletonTest} />
      </div>
    </div>
  )
}
