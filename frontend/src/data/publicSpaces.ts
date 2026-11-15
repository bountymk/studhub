export interface PublicSpace {
  id: number
  title: string
  author: string
  subject: string
  files: number
  tests: number
  summaries: number
  theme: string
}

export const publicSpaces: PublicSpace[] = [
  {
    id: 1,
    title: 'Квантовая физика',
    author: 'Алексей П.',
    subject: 'Физика',
    files: 33,
    tests: 5,
    summaries: 2,
    theme: 'physics',
  },
  {
    id: 2,
    title: 'Линейная алгебра',
    author: 'Ольга С.',
    subject: 'Математика',
    files: 18,
    tests: 3,
    summaries: 1,
    theme: 'math',
  },
  {
    id: 3,
    title: 'Органическая химия',
    author: 'Иван В.',
    subject: 'Биология',
    files: 24,
    tests: 4,
    summaries: 1,
    theme: 'biology',
  },
  {
    id: 4,
    title: 'Алгоритмы и структуры данных',
    author: 'Дмитрий К.',
    subject: 'Компьютерные науки',
    files: 42,
    tests: 8,
    summaries: 3,
    theme: 'computer',
  },
  {
    id: 5,
    title: 'Английский для IT',
    author: 'Анна М.',
    subject: 'Английский язык',
    files: 15,
    tests: 2,
    summaries: 1,
    theme: 'english',
  },
]
