import type { LucideIcon } from 'lucide-react'
import {
  Atom,
  BookA,
  CodeXml,
  Dna,
  Languages,
  Monitor,
  Percent,
  FlaskConical,
  Cpu,
  ChartLine,
  BriefcaseBusiness,
  Scale,
  Landmark,
  BookOpen,
  Brain,
  Stethoscope,
  Shapes,
  Terminal,
} from 'lucide-react'
import type { Subject } from '@/data/dashboard'

interface SubjectLook {
  icon: LucideIcon
  theme: Subject['theme']
}

// Иконка и цвет карточки по названию предмета.
const looks: Record<string, SubjectLook> = {
  математика: { icon: Percent, theme: 'math' },
  физика: { icon: Atom, theme: 'physics' },
  'программирование / ит': { icon: CodeXml, theme: 'computer' },
  'компьютерные науки': { icon: Monitor, theme: 'computer-science' },
  программирование: { icon: Terminal, theme: 'programming' },
  биология: { icon: Dna, theme: 'biology' },
  'английский язык': { icon: BookA, theme: 'english-language' },
  'иностранные языки': { icon: Languages, theme: 'english' },
  химия: { icon: FlaskConical, theme: 'chemistry' },
  'инженерия и электроника': { icon: Cpu, theme: 'engineering' },
  'экономика и финансы': { icon: ChartLine, theme: 'economics' },
  'менеджмент и бизнес': { icon: BriefcaseBusiness, theme: 'business' },
  'право и юриспруденция': { icon: Scale, theme: 'law' },
  'история и политология': { icon: Landmark, theme: 'history' },
  'философия и социология': { icon: BookOpen, theme: 'philosophy' },
  'психология и педагогика': { icon: Brain, theme: 'psychology' },
  'медицина и анатомия': { icon: Stethoscope, theme: 'medicine' },
  другое: { icon: Shapes, theme: 'other' },
}

const fallback: SubjectLook = looks.другое

export function subjectLook(name: string | undefined): SubjectLook {
  return (name && looks[name.trim().toLocaleLowerCase('ru')]) || fallback
}

const filePlural = new Intl.PluralRules('ru')
const fileForms = { one: 'файл', few: 'файла' }

export function spaceFileCount(count: number) {
  const form = filePlural.select(count)
  return `${count} ${form === 'one' || form === 'few' ? fileForms[form] : 'файлов'}`
}
