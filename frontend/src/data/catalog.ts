export type CatalogSubject =
  | 'Математика'
  | 'Компьютерные науки'
  | 'Биология'
  | 'Физика'
  | 'Английский язык'

export interface CatalogItem {
  id: number
  format: 'PDF' | 'DOCX' | 'TXT'
  author: string
  title: string
  subject: CatalogSubject
  pages: number
}

export const catalogSubjects: CatalogSubject[] = [
  'Математика',
  'Компьютерные науки',
  'Биология',
  'Физика',
  'Английский язык',
]

export const catalogItems: CatalogItem[] = [
  {
    id: 1,
    format: 'PDF',
    author: 'Алексей П.',
    title: 'Дифференциальные уравнения (лекция 4).pdf',
    subject: 'Математика',
    pages: 24,
  },
  {
    id: 2,
    format: 'PDF',
    author: 'Алексей П.',
    title: 'Дифференциальные уравнения (лекция 3).pdf',
    subject: 'Математика',
    pages: 18,
  },
  {
    id: 3,
    format: 'PDF',
    author: 'Алексей П.',
    title: 'Дифференциальные уравнения (лекция 2).pdf',
    subject: 'Математика',
    pages: 12,
  },
  {
    id: 4,
    format: 'DOCX',
    author: 'Алексей П.',
    title: 'Дифференциальные уравнения (лекция 2).docx',
    subject: 'Математика',
    pages: 12,
  },
  {
    id: 5,
    format: 'PDF',
    author: 'Иван В.',
    title: 'Органическая химия.pdf',
    subject: 'Биология',
    pages: 32,
  },
  {
    id: 6,
    format: 'PDF',
    author: 'Алексей П.',
    title: 'Квантовая физика.pdf',
    subject: 'Физика',
    pages: 45,
  },
]
