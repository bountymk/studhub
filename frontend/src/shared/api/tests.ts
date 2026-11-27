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

interface TestReadDto {
  id: string
  space_id: string
  title: string
  questions: { id: string; type: QuestionType }[]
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
