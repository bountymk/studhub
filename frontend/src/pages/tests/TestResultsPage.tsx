import {
  showError,
  showMaterialAccessError,
  useErrorToast,
} from '@/shared/ui/errorNoticeEvents'
import { toast } from '@/shared/ui/toasts'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BookOpen, Check, X } from 'lucide-react'
import { apiBlob, ApiError } from '@/shared/api/http'
import {
  getTest,
  getTestAttempt,
  type QuestionReview,
  type TestAnswer,
  type TestQuestion,
} from '@/shared/api/tests'
import { TestLayout } from './TestLayout'
import styles from './TestPage.module.scss'

const pointsFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 2,
})

function AnswerReview({
  question,
  review,
  answer,
}: {
  question: TestQuestion
  review: QuestionReview
  answer?: TestAnswer
}) {
  const corrections = review.corrections
  if (question.type === 'matching' && corrections.type === 'matching') {
    const matches = question.terms.map((term) => {
      const wrong = corrections.incorrect_pairs.find(
        (pair) => pair.term_id === term.id
      )
      const missed = corrections.missed_pairs.find(
        (pair) => pair.term_id === term.id
      )
      const submitted =
        answer?.type === 'matching'
          ? answer.pairs.find((pair) => pair.term_id === term.id)
          : wrong
      const answerText = question.definitions.find(
        (item) => item.id === submitted?.definition_id
      )?.text
      const correctText = question.definitions.find(
        (item) => item.id === missed?.definition_id
      )?.text
      return { term, answerText, correctText, correct: !missed && !wrong }
    })
    return (
      <>
        <p className={styles.muted}>
          Результат сопоставления:{' '}
          {matches.filter((item) => item.correct).length} из {matches.length}{' '}
          пар
        </p>
        <div role="table" aria-label="Разбор сопоставления">
          <div className={styles.reviewPairHead} role="row">
            <span role="columnheader">Элемент</span>
            <span role="columnheader">Ваш выбор</span>
            <span role="columnheader">Правильный ответ</span>
          </div>
          {matches.map(({ term, answerText, correctText, correct }) => (
            <div
              key={term.id}
              className={styles.reviewPair}
              data-correct={correct}
              role="row"
            >
              <strong role="rowheader">{term.text}</strong>
              <span role="cell">{answerText ?? (correct ? 'Верно' : '—')}</span>
              <span role="cell">{correctText ?? '✓ Верно'}</span>
            </div>
          ))}
        </div>
      </>
    )
  }
  if (question.type === 'matching' || corrections.type === 'matching')
    return null

  const submitted =
    answer && answer.type !== 'matching' ? answer.option_ids : undefined
  return (
    <ul className={styles.reviewOptions}>
      {question.options.map((option) => {
        const incorrect = corrections.incorrect_option_ids.includes(option.id)
        const missed = corrections.missed_option_ids.includes(option.id)
        const chosen = submitted?.includes(option.id)
        const correct =
          (chosen && !incorrect) || (missed && question.type === 'single')
        const wrong = incorrect || (missed && question.type === 'multiple')
        const Icon = wrong ? X : correct ? Check : null
        const comment = incorrect
          ? 'Ошибочный выбор'
          : missed
            ? 'Пропущен верный ответ'
            : correct
              ? 'Верный выбор'
              : ''
        return (
          <li
            key={option.id}
            data-status={wrong ? 'wrong' : correct ? 'correct' : undefined}
          >
            <span className={styles.reviewMark} data-type={question.type}>
              {Icon && <Icon size={14} aria-hidden="true" />}
            </span>
            {option.text}
            {comment && (
              <span className={styles.reviewLabel} data-type={question.type}>
                {comment}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

async function openSource(source: NonNullable<QuestionReview['source']>) {
  const windowRef = window.open('about:blank', '_blank')
  if (!windowRef) {
    toast.warning('Браузер заблокировал новую вкладку', {
      description: 'Разрешите всплывающие окна, чтобы открыть материал.',
    })
    return
  }
  windowRef.opener = null
  try {
    const { material_id, page } = source.section
    if (!material_id) throw new Error('Источник материала отсутствует')
    const blob = await apiBlob(
      `/materials/${encodeURIComponent(material_id)}/file`
    )
    if (blob.type !== 'application/pdf')
      throw new Error('Источник не является PDF')
    const objectUrl = URL.createObjectURL(blob)
    windowRef.location.replace(page ? `${objectUrl}#page=${page}` : objectUrl)
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  } catch (error) {
    windowRef.close()
    if (
      error instanceof ApiError &&
      (error.status === 403 || error.status === 404)
    ) {
      showMaterialAccessError(error.status)
    } else {
      showError(
        error instanceof Error ? error.message : 'Повторите попытку.',
        'Не удалось открыть материал'
      )
    }
  }
}

export function TestResultsPage() {
  const { attemptId = '' } = useParams()
  const navigate = useNavigate()
  const [selected, setSelected] = useState<{
    attemptId: string
    questionId: string
  }>()
  const attempt = useQuery({
    queryKey: ['test-attempt', attemptId],
    queryFn: ({ signal }) => getTestAttempt(attemptId, signal),
  })
  const testId = attempt.data?.test_id
  const test = useQuery({
    queryKey: ['test', testId],
    queryFn: ({ signal }) => getTest(testId!, signal),
    enabled: Boolean(testId),
  })
  useErrorToast(
    attempt.error ?? test.error,
    'Не удалось открыть результаты теста'
  )
  if (!attempt.data || !test.data) {
    return (
      <TestLayout isResult>
        <p role="status">
          {attempt.error?.message ?? test.error?.message ?? 'Загрузка…'}
        </p>
      </TestLayout>
    )
  }

  const { questions } = test.data
  const { fraction, points, max_points, review } = attempt.data.result
  const reviewById = new Map(review.map((item) => [item.question_id, item]))
  const activeId =
    selected?.attemptId === attemptId
      ? selected.questionId
      : (questions.find(
          (question) => (reviewById.get(question.id)?.fraction ?? 1) < 1
        )?.id ?? questions[0]?.id)
  const errors = questions.flatMap((question, index) => {
    const item = reviewById.get(question.id)
    return item && item.fraction < 1 ? [{ question, review: item, index }] : []
  })
  const answers = new Map(
    (attempt.data.answers ?? []).map((item) => [item.question_id, item])
  )
  const correctCount = questions.filter(
    (question) => (reviewById.get(question.id)?.fraction ?? 1) === 1
  ).length
  const score = Math.round(fraction * 100)
  const testPath = `/tests/${encodeURIComponent(test.data.id)}`

  return (
    <TestLayout test={test.data} isResult>
      <div className={styles.score}>
        <p>
          <strong>{correctCount}</strong> из <strong>{questions.length}</strong>
        </p>
        <div>
          <strong>
            {score >= 70 ? 'Хороший результат!' : 'Тест завершён'}
          </strong>
          <p className={styles.muted}>
            {score >= 70
              ? 'Поздравляем, тест успешно пройден'
              : 'Разберите ошибки и попробуйте снова'}
          </p>
        </div>
        <div>
          <strong>
            {pointsFormat.format(points)} из {pointsFormat.format(max_points)}{' '}
            баллов
          </strong>
          <p>
            {Math.round((correctCount / questions.length) * 100)}% правильных
            ответов
          </p>
        </div>
      </div>
      <h2 className={styles.sectionTitle}>Индикатор ответов</h2>
      <nav className={styles.steps} aria-label="Разбор ответов">
        {questions.map((question, index) => {
          const correct = (reviewById.get(question.id)?.fraction ?? 1) === 1
          const Icon = correct ? Check : X
          return (
            <button
              key={question.id}
              type="button"
              aria-current={question.id === activeId ? 'step' : undefined}
              aria-label={`Вопрос ${index + 1}: ${correct ? 'верно' : 'есть ошибка'}`}
              data-result={correct ? 'correct' : 'wrong'}
              onClick={() => {
                setSelected({ attemptId, questionId: question.id })
                if (!correct)
                  document
                    .getElementById(`review-question-${index}`)
                    ?.scrollIntoView({ block: 'nearest' })
              }}
            >
              {index + 1}
              <Icon size={15} aria-hidden="true" />
            </button>
          )
        })}
      </nav>
      <h2 className={styles.reviewHeading}>Разбор ошибок</h2>
      {errors.length === 0 && <p>Ошибок нет.</p>}
      <div className={styles.reviewCards}>
        {errors.map(({ question, review, index }) => (
          <section
            key={question.id}
            id={`review-question-${index}`}
            className={`${styles.card} ${styles.review}`}
          >
            <div>
              <h3>
                Вопрос {index + 1}: {question.prompt}
              </h3>
              <AnswerReview
                question={question}
                review={review}
                answer={answers.get(question.id)}
              />
            </div>
            <div>
              {review.source && (
                <div className={styles.sourceBar}>
                  <div>
                    <p className={styles.muted}>Пояснение из материалов</p>
                    <strong>{review.source.section.title}</strong>
                  </div>
                  {review.source.section.material_id && (
                    <button
                      type="button"
                      className={styles.sourceButton}
                      onClick={() => void openSource(review.source!)}
                    >
                      <BookOpen size={15} aria-hidden="true" /> Перейти к
                      материалу
                      {review.source.section.page
                        ? ` (стр. ${review.source.section.page})`
                        : ''}
                    </button>
                  )}
                </div>
              )}
              <div className={styles.explanation}>
                <BookOpen size={18} aria-hidden="true" />
                <div>
                  <p>{review.explanation}</p>
                  {review.source?.quote && (
                    <blockquote>{review.source.quote}</blockquote>
                  )}
                </div>
              </div>
            </div>
          </section>
        ))}
      </div>
      <div className={`${styles.footer} ${styles.resultFooter}`}>
        <button
          type="button"
          className={styles.button}
          onClick={() => void navigate(testPath)}
        >
          Пройти заново
        </button>
        {errors.length > 0 && (
          <Link
            className={styles.primary}
            to={`${testPath}?retry=${encodeURIComponent(attemptId)}`}
          >
            Ответить на вопросы с ошибками
          </Link>
        )}
      </div>
    </TestLayout>
  )
}
