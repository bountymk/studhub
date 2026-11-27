import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { BookOpen, Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { apiBlob } from '@/shared/api/http'
import {
  getTest,
  getTestAttempt,
  type QuestionReview,
  type TestAnswer,
  type TestQuestion,
} from '@/shared/api/tests'
import { TestLayout } from './TestLayout'
import styles from './TestPage.module.scss'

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
    toast.error('Разрешите открытие новой вкладки для просмотра материала')
    return
  }
  windowRef.opener = null
  try {
    const { material_id, page, url } = source.section
    if (!material_id) {
      windowRef.location.replace(url)
      return
    }
    const blob = await apiBlob(
      `/materials/${encodeURIComponent(material_id)}/file`
    )
    const objectUrl = URL.createObjectURL(blob)
    windowRef.location.replace(page ? `${objectUrl}#page=${page}` : objectUrl)
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000)
  } catch {
    windowRef.close()
    toast.error('Не удалось открыть материал')
  }
}

export function TestResultsPage() {
  const { attemptId = '' } = useParams()
  const { state } = useLocation()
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
  const { fraction, review } = attempt.data.result
  const reviewById = new Map(review.map((item) => [item.question_id, item]))
  const activeId =
    selected?.attemptId === attemptId
      ? selected.questionId
      : (questions.find(
          (question) => (reviewById.get(question.id)?.fraction ?? 1) < 1
        )?.id ?? questions[0]?.id)
  const activeQuestion = questions.find((question) => question.id === activeId)
  const activeReview = activeId ? reviewById.get(activeId) : undefined
  const answers: TestAnswer[] =
    state?.attemptId === attemptId
      ? state.answers
      : (attempt.data.answers ?? [])
  const matchingAnswer = answers.find(
    (answer) => answer.question_id === activeId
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
        <strong>{score}% набранных баллов</strong>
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
              onClick={() =>
                setSelected({ attemptId, questionId: question.id })
              }
            >
              {index + 1}
              <Icon size={15} aria-hidden="true" />
            </button>
          )
        })}
      </nav>
      <h2 className={styles.reviewHeading}>Разбор ошибок</h2>
      {activeQuestion && !activeReview && (
        <section className={styles.card}>
          <h3>
            Вопрос {questions.indexOf(activeQuestion) + 1}:{' '}
            {activeQuestion.prompt}
          </h3>
          <p>Ответ верный</p>
        </section>
      )}
      {activeQuestion && activeReview && (
        <section className={`${styles.card} ${styles.review}`}>
          <div>
            <h3>
              Вопрос {questions.indexOf(activeQuestion) + 1}:{' '}
              {activeQuestion.prompt}
            </h3>
            <AnswerReview
              question={activeQuestion}
              review={activeReview}
              answer={matchingAnswer}
            />
          </div>
          <div>
            {activeReview.source && (
              <div className={styles.sourceBar}>
                <div>
                  <p className={styles.muted}>Пояснение из материалов</p>
                  <strong>{activeReview.source.section.title}</strong>
                </div>
                <button
                  type="button"
                  className={styles.sourceButton}
                  onClick={() => void openSource(activeReview.source!)}
                >
                  <BookOpen size={15} aria-hidden="true" /> Перейти к материалу
                  {activeReview.source.section.page
                    ? ` (стр. ${activeReview.source.section.page})`
                    : ''}{' '}
                  ↗
                </button>
              </div>
            )}
            <div className={styles.explanation}>
              <BookOpen size={18} aria-hidden="true" />
              <p>{activeReview.explanation}</p>
            </div>
          </div>
        </section>
      )}
      <div className={`${styles.footer} ${styles.resultFooter}`}>
        <button
          type="button"
          className={styles.button}
          onClick={() => void navigate(testPath)}
        >
          Пройти заново
        </button>
        {activeReview && activeReview.fraction < 1 && (
          <button
            type="button"
            className={styles.primary}
            onClick={() =>
              void navigate(testPath, {
                state: {
                  retry: {
                    testId,
                    questionId: activeId,
                    answers: answers.filter(
                      (answer) => answer.question_id !== activeId
                    ),
                  },
                },
              })
            }
          >
            Ответить на ошибку
          </button>
        )}
      </div>
    </TestLayout>
  )
}
