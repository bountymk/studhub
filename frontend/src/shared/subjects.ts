import type { LucideIcon } from 'lucide-react'
import { Atom, Dna, Globe, Languages, Monitor, Percent } from 'lucide-react'
import type { Subject } from '@/data/dashboard'

interface SubjectLook {
  icon: LucideIcon
  theme: Subject['theme']
}

// Иконка и цвет карточки по названию предмета.
const looks: Record<string, SubjectLook> = {
  математика: { icon: Percent, theme: 'math' },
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

const filePlural = new Intl.PluralRules('ru')
const fileForms = { one: 'файл', few: 'файла' }

export function spaceFileCount(count: number) {
  const form = filePlural.select(count)
  return `${count} ${form === 'one' || form === 'few' ? fileForms[form] : 'файлов'}`
}
