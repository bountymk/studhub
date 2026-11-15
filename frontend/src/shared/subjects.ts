import type { LucideIcon } from 'lucide-react'
import { Atom, Calculator, Dna, Globe, Languages, Monitor } from 'lucide-react'
import type { Subject } from '@/data/dashboard'

interface SubjectLook {
  icon: LucideIcon
  theme: Subject['theme']
}

// иконка и цвет карточки по названию предмета из GET /subjects
const looks: Record<string, SubjectLook> = {
  математика: { icon: Calculator, theme: 'math' },
  физика: { icon: Atom, theme: 'physics' },
  'компьютерные науки': { icon: Monitor, theme: 'computer' },
  программирование: { icon: Monitor, theme: 'computer' },
  биология: { icon: Dna, theme: 'biology' },
  'английский язык': { icon: Languages, theme: 'english' },
}

const fallback: SubjectLook = { icon: Globe, theme: 'computer' }

export function subjectLook(name: string | undefined): SubjectLook {
  return (name && looks[name.trim().toLocaleLowerCase('ru')]) || fallback
}
