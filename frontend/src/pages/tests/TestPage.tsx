import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Clock } from 'lucide-react'
import {
  getTest,
  getTestAttempt,
  submitTest,
  type TestAnswer,
  type TestReadDto,
} from '@/shared/api/tests'
import { MatchingFields } from './MatchingFields'
import { DialogCloseButton } from '@/shared/ui/Modal/DialogCloseButton'
import { showError, useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { dismissToast, toast } from '@/shared/ui/toasts'
import { TestLayout } from './TestLayout'
import styles from './TestPage.module.scss'

function ElapsedTime() {
  const [startedAt] = useState(Date.now)
  const [seconds, setSeconds] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000
    )
    return () => window.clearInterval(timer)
  }, [startedAt])
  const time = [Math.floor(seconds / 60), seconds % 60]
    .map((value) => String(value).padStart(2, '0'))
    .join(':')
  return (
    <span className={styles.time}>
      <Clock size={14} aria-hidden="true" /> Прошло {time}
    </span>
  )
}

function TestSession({
  test,
  retry,
}: {
  test: TestReadDto
  retry?: Awaited<ReturnType<typeof getTestAttempt>>
}) {
  const errorIds = new Set(
    retry?.result.review
      .filter((item) => item.fraction < 1)
      .map((item) => item.question_id)
  )
  const questions = retry
    ? test.questions.filter((item) => errorIds.has(item.id))
    : test.questions
  const retainedAnswers =
    retry?.answers?.filter((item) => !errorIds.has(item.question_id)) ?? []
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, TestAnswer>>({})
  const confirmation = useRef<HTMLDialogElement>(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const submission = useMutation({
    mutationFn: (submitted: TestAnswer[]) => submitTest(test.id, submitted),
    onMutate: () => toast.info('Проверяем ответы'),
    onError: (error, _, noticeId) => {
      if (noticeId !== undefined) dismissToast(noticeId)
      showError(error.message, 'Не удалось отправить ответы')
    },
    onSuccess: (attempt, _, noticeId) => {
      if (noticeId !== undefined) dismissToast(noticeId)
      queryClient.setQueryData(['test-attempt', attempt.id], attempt)
      toast.success('Тест завершён', { description: 'Результат сохранён.' })
      void navigate(`/test-attempts/${encodeURIComponent(attempt.id)}`, {
        replace: true,
      })
    },
  })
  const question = questions[index]
  if (!question) {
    return (
      <TestLayout test={test}>
        <p role="status">Нет вопросов для повторного прохождения.</p>
      </TestLayout>
    )
  }
  const answer = answers[question.id]
  const optionIds =
    answer && answer.type !== 'matching' ? answer.option_ids : []
  const isLast = index === questions.length - 1
  const finish = () => confirmation.current?.showModal()
  const answeredCount = questions.filter((item) => {
    const saved = answers[item.id]
    if (!saved) return false
    return saved.type === 'matching' && item.type === 'matching'
      ? saved.pairs.length === item.terms.length
      : saved.type !== 'matching' && saved.option_ids.length > 0
  }).length

  function changeAnswer(value: TestAnswer) {
    setAnswers((current) => ({ ...current, [value.question_id]: value }))
  }

  return (
    <TestLayout
      test={test}
      actions={
        <>
          <ElapsedTime />
          <button
            type="button"
            className={styles.finish}
            disabled={submission.isPending}
            onClick={finish}
          >
            {submission.isPending ? 'Проверяем ответы…' : 'Завершить тест'}
          </button>
        </>
      }
    >
      <progress
        className={styles.progress}
        aria-label="Отвечено вопросов"
        value={answeredCount}
        max={questions.length}
      />
      <nav className={styles.steps} aria-label="Вопросы теста">
        {questions.map((item, number) => {
          const saved = answers[item.id]
          const answered =
            saved?.type === 'matching' && item.type === 'matching'
              ? saved.pairs.length === item.terms.length
              : saved?.type !== 'matching' && Boolean(saved?.option_ids.length)
          return (
            <button
              key={item.id}
              type="button"
              aria-current={number === index ? 'step' : undefined}
              data-answered={answered || undefined}
              disabled={submission.isPending}
              onClick={() => setIndex(number)}
            >
              {number + 1}
            </button>
          )
        })}
      </nav>
      <section
        key={question.id}
        className={`${styles.card} ${styles.questionCard}`}
        aria-labelledby="test-question"
      >
        <p className={styles.muted}>
          Вопрос {index + 1} из {questions.length}
        </p>
        <h2 id="test-question">{question.prompt}</h2>
        <fieldset
          className={styles.fields}
          disabled={submission.isPending}
          aria-labelledby="test-question"
        >
          {question.type === 'matching' ? (
            <MatchingFields
              key={question.id}
              question={question}
              pairs={answer?.type === 'matching' ? answer.pairs : []}
              onChange={(pairs) =>
                changeAnswer({
                  question_id: question.id,
                  type: 'matching',
                  pairs,
                })
              }
            />
          ) : (
            <>
              {question.options.map((option) => {
                const checked = optionIds.includes(option.id)
                return (
                  <label
                    className={styles.choice}
                    key={option.id}
                    data-type={question.type}
                  >
                    <input
                      type={question.type === 'single' ? 'radio' : 'checkbox'}
                      name={question.id}
                      checked={checked}
                      onChange={() => {
                        const option_ids =
                          question.type === 'single'
                            ? [option.id]
                            : checked
                              ? optionIds.filter((id) => id !== option.id)
                              : [...optionIds, option.id]
                        changeAnswer({
                          question_id: question.id,
                          type: question.type,
                          option_ids,
                        })
                      }}
                    />
                    {option.text}
                  </label>
                )
              })}
              {question.type === 'multiple' && optionIds.length > 0 && (
                <p className={styles.count}>
                  Выбрано вариантов: {optionIds.length}
                </p>
              )}
            </>
          )}
        </fieldset>
      </section>
      <div className={styles.footer}>
        <button
          type="button"
          className={styles.button}
          disabled={index === 0 || submission.isPending}
          onClick={() => setIndex(index - 1)}
        >
          ← Назад
        </button>
        <button
          type="button"
          className={styles.primary}
          disabled={submission.isPending}
          onClick={isLast ? finish : () => setIndex(index + 1)}
        >
          {isLast ? 'Завершить тест' : 'Следующий вопрос →'}
        </button>
      </div>
      <dialog
        ref={confirmation}
        className={styles.confirmation}
        aria-labelledby="finish-test-title"
      >
        <header className={styles.confirmationHeader}>
          <h2 id="finish-test-title">Завершить тест?</h2>
          <DialogCloseButton onClick={() => confirmation.current?.close()} />
        </header>
        <p>
          Отвечено на {answeredCount} из {questions.length} вопросов.
        </p>
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.button}
            onClick={() => confirmation.current?.close()}
          >
            Продолжить тест
          </button>
          <button
            type="button"
            className={styles.finish}
            onClick={() => {
              confirmation.current?.close()
              submission.mutate([...retainedAnswers, ...Object.values(answers)])
            }}
          >
            Отправить ответы
          </button>
        </div>
      </dialog>
    </TestLayout>
  )
}

export function TestPage() {
  const { testId = '' } = useParams()
  const [params] = useSearchParams()
  const retryId = params.get('retry')
  const retry = useQuery({
    queryKey: ['test-attempt', retryId],
    queryFn: ({ signal }) => getTestAttempt(retryId!, signal),
    enabled: Boolean(retryId),
  })
  const test = useQuery({
    queryKey: ['test', testId],
    queryFn: ({ signal }) => getTest(testId, signal),
  })
  useErrorToast(test.error ?? retry.error, 'Не удалось открыть тест')
  if (!test.data?.questions.length) {
    return (
      <TestLayout>
        <p role="status">
          {test.error?.message ??
            (test.isPending ? 'Загрузка…' : 'В тесте нет вопросов.')}
        </p>
      </TestLayout>
    )
  }
  if (retryId && retry.data?.test_id !== testId) {
    return (
      <TestLayout test={test.data}>
        <p role="status">
          {retry.isPending
            ? 'Загрузка…'
            : (retry.error?.message ?? 'Попытка не относится к этому тесту.')}
        </p>
      </TestLayout>
    )
  }
  return (
    <TestSession
      key={`${testId}:${retryId ?? ''}`}
      test={test.data}
      retry={retryId ? retry.data : undefined}
    />
  )
}
