import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Clock } from 'lucide-react'
import {
  getTest,
  submitTest,
  type TestAnswer,
  type TestReadDto,
} from '@/shared/api/tests'
import { MatchingFields } from './MatchingFields'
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

function TestSession({ test }: { test: TestReadDto }) {
  const { state } = useLocation()
  const retry = state?.retry?.testId === test.id ? state.retry : undefined
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      test.questions.findIndex((question) => question.id === retry?.questionId)
    )
  )
  const [answers, setAnswers] = useState<Record<string, TestAnswer>>(() =>
    Object.fromEntries(
      (retry?.answers as TestAnswer[] | undefined)?.map((answer) => [
        answer.question_id,
        answer,
      ]) ?? []
    )
  )
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const submission = useMutation({
    mutationFn: (submitted: TestAnswer[]) => submitTest(test.id, submitted),
    onSuccess: (attempt, submitted) => {
      queryClient.setQueryData(['test-attempt', attempt.id], attempt)
      void navigate(`/test-attempts/${encodeURIComponent(attempt.id)}`, {
        replace: true,
        state: { attemptId: attempt.id, answers: submitted },
      })
    },
  })
  const question = test.questions[index]
  const answer = answers[question.id]
  const optionIds =
    answer && answer.type !== 'matching' ? answer.option_ids : []
  const isLast = index === test.questions.length - 1
  const finish = () => submission.mutate(Object.values(answers))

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
      <nav className={styles.steps} aria-label="Вопросы теста">
        {test.questions.map((item, number) => {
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
      <section className={styles.card} aria-labelledby="test-question">
        <p className={styles.muted}>
          Вопрос {index + 1} из {test.questions.length}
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
      {submission.isError && (
        <p className={styles.error} role="alert">
          {submission.error.message}
        </p>
      )}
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
    </TestLayout>
  )
}

export function TestPage() {
  const { testId = '' } = useParams()
  const test = useQuery({
    queryKey: ['test', testId],
    queryFn: ({ signal }) => getTest(testId, signal),
  })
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
  return <TestSession key={testId} test={test.data} />
}
