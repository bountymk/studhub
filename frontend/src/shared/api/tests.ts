import { api } from './http'

export type QuestionType = 'single' | 'multiple' | 'matching'
export type TestDifficulty = 'easy' | 'medium' | 'hard'

export interface SpaceTestMetadataDto {
  id: string
  space_id: string
  material_id: string | null
  title: string
  created_at: string
  questions_count: number | null
  difficulty: TestDifficulty | null
}

interface TestOption {
  id: string
  text: string
}

interface ChoiceQuestion {
  id: string
  type: 'single' | 'multiple'
  prompt: string
  options: TestOption[]
}

export interface MatchingQuestion {
  id: string
  type: 'matching'
  prompt: string
  terms: TestOption[]
  definitions: TestOption[]
}

export type TestQuestion = ChoiceQuestion | MatchingQuestion

export interface MatchPair {
  term_id: string
  definition_id: string
}

export type TestAnswer =
  | { question_id: string; type: 'single' | 'multiple'; option_ids: string[] }
  | { question_id: string; type: 'matching'; pairs: MatchPair[] }

export interface TestReadDto {
  id: string
  space_id: string
  title: string
  questions: TestQuestion[]
}

export interface QuestionReview {
  question_id: string
  fraction: number
  explanation: string
  source: {
    quote: string
    section: {
      title: string
      url: string
      page: number | null
      material_id: string | null
    }
  } | null
  corrections:
    | {
        type: 'single' | 'multiple'
        missed_option_ids: string[]
        incorrect_option_ids: string[]
      }
    | {
        type: 'matching'
        missed_pairs: MatchPair[]
        incorrect_pairs: MatchPair[]
      }
}

interface TestAttemptDto {
  id: string
  test_id: string
  answers?: TestAnswer[]
  result: {
    fraction: number
    points: number
    max_points: number
    review: QuestionReview[]
  }
}

export interface GenerateTestDto {
  material_ids: string[]
  count: number
  types: QuestionType[]
  difficulty: TestDifficulty
}

export function generateSpaceTest(spaceId: string, options: GenerateTestDto) {
  return api<TestReadDto>(
    `/api/v1/spaces/${encodeURIComponent(spaceId)}/tests/generate`,
    {
      method: 'POST',
      body: JSON.stringify(options),
    }
  )
}

export function getTest(testId: string, signal?: AbortSignal) {
  return api<TestReadDto>(`/api/v1/tests/${encodeURIComponent(testId)}`, {
    signal,
  })
}

export function copyTest(testId: string, spaceId: string) {
  return api<TestReadDto>(`/api/v1/tests/${encodeURIComponent(testId)}/copy`, {
    method: 'POST',
    body: JSON.stringify({ space_id: spaceId }),
  })
}

export function submitTest(testId: string, answers: TestAnswer[]) {
  return api<TestAttemptDto>(
    `/api/v1/tests/${encodeURIComponent(testId)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }
  )
}

export function getTestAttempt(attemptId: string, signal?: AbortSignal) {
  return api<TestAttemptDto>(
    `/api/v1/test-attempts/${encodeURIComponent(attemptId)}`,
    { signal }
  )
}
