import type { LucideIcon } from 'lucide-react'
import { Atom, Dna, Languages, Monitor, Percent } from 'lucide-react'

export interface Subject {
  id: string
  title: string
  filesCount: number
  icon: LucideIcon
  theme:
    | 'math'
    | 'computer'
    | 'computer-science'
    | 'programming'
    | 'biology'
    | 'physics'
    | 'english'
    | 'english-language'
    | 'chemistry'
    | 'engineering'
    | 'economics'
    | 'business'
    | 'law'
    | 'history'
    | 'philosophy'
    | 'psychology'
    | 'medicine'
    | 'other'
  isOwn?: boolean
}

export interface Summary {
  id: string
  title: string
  subtitle: string
  format: 'PDF' | 'DOCX' | 'TXT' | '—'
  subject: string
  addedAt: string
  pages: number | '—'
}

export const subjects: Subject[] = [
  {
    id: 'math',
    title: 'Математика',
    filesCount: 34,
    icon: Percent,
    theme: 'math',
  },
  {
    id: 'computer',
    title: 'Компьютерные науки',
    filesCount: 34,
    icon: Monitor,
    theme: 'computer',
  },
  {
    id: 'biology',
    title: 'Биология',
    filesCount: 46,
    icon: Dna,
    theme: 'biology',
  },
  {
    id: 'physics',
    title: 'Физика',
    filesCount: 33,
    icon: Atom,
    theme: 'physics',
  },
  {
    id: 'english',
    title: 'Английский язык',
    filesCount: 28,
    icon: Languages,
    theme: 'english',
  },
]

export const summaries: Summary[] = [
  {
    id: '1',
    title: 'Обзор квантовой механики',
    subtitle: 'Physics',
    format: 'PDF',
    subject: 'Физика',
    addedAt: '1 час назад',
    pages: 8,
  },
  {
    id: '2',
    title: 'Digital Marketing Strategies',
    subtitle: 'Business',
    format: 'PDF',
    subject: 'Бизнес',
    addedAt: '3 часа назад',
    pages: 8,
  },
  {
    id: '3',
    title: 'Neural Networks Explained',
    subtitle: 'Computer Science',
    format: 'PDF',
    subject: 'Компьютерные науки',
    addedAt: '3 часа назад',
    pages: 8,
  },
]
