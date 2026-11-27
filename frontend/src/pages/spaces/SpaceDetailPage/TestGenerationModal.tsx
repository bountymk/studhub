import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { X, FileText } from 'lucide-react'
import { Modal } from '@/shared/ui/Modal'
import type { MaterialDto } from '@/shared/api/materials'
import type { SpaceDto } from '@/shared/api/spaces'
import styles from './TestGenerationModal.module.scss'

export type QuestionType =
    | 'single'
    | 'multiple'
    | 'text'
    | 'matching'

export type TestDifficulty = 'easy' | 'medium' | 'hard'

export interface TestGenerationSettings {
    sourceMode: 'all' | 'selected'
    materialIds: string[]
    questionsCount: number
    questionTypes: QuestionType[]
    difficulty: TestDifficulty
}

interface TestGenerationModalProps {
    isOpen: boolean
    onClose: () => void
    materials: MaterialDto[]
    isGenerating: boolean
    onGenerate: (settings: TestGenerationSettings) => void
}

const QUESTION_COUNTS = [5, 10, 15, 20, 25, 30]

const QUESTION_TYPES: {
    value: QuestionType
    label: string
}[] = [
    {
        value: 'single',
        label: 'Одиночный выбор (радиокнопки)',
    },
    {
        value: 'multiple',
        label: 'Множественный выбор (чекбоксы)',
    },
    {
        value: 'matching',
        label: 'Сопоставление элементов (Matching)',
    },
]

const DIFFICULTIES: {
    value: TestDifficulty
    label: string
}[] = [
    { value: 'easy', label: 'Лёгкий' },
    { value: 'medium', label: 'Средний' },
    { value: 'hard', label: 'Сложный' },
]

export function TestGenerationModal({
    isOpen,
    onClose,
    materials,
    isGenerating,
    onGenerate,
}: TestGenerationModalProps) {
    const { id } = useParams<{ id: string }>()
    const queryClient = useQueryClient()

    const space = queryClient.getQueryData<SpaceDto>(['space', id])
    const spaceName = space?.title

    const [sourceMode, setSourceMode] = useState<'all' | 'selected'>('all')
    const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>([])
    const [questionsCount, setQuestionsCount] = useState(15)
    const [questionTypes, setQuestionTypes] = useState<QuestionType[]>([
        'single',
        'multiple',
    ])
    const [difficulty, setDifficulty] = useState<TestDifficulty>('medium')
    const [validationError, setValidationError] = useState('')

    useEffect(() => {
        if (isOpen) {
            setSourceMode('all')
            setSelectedMaterialIds([])
            setQuestionsCount(15)
            setQuestionTypes(['single', 'multiple'])
            setDifficulty('medium')
            setValidationError('')
        }
    }, [isOpen])

    function handleClose() {
        if (isGenerating) return
        onClose()
    }

    function handleSourceModeChange(mode: 'all' | 'selected') {
        setSourceMode(mode)
        setValidationError('')

        if (mode === 'selected' && selectedMaterialIds.length === 0) {
            setSelectedMaterialIds(materials.map((material) => material.id))
        }

        if (mode === 'all') {
            setSelectedMaterialIds([])
        }
    }

    function handleMaterialChange(materialId: string) {
        setSelectedMaterialIds((current) => {
            if (current.includes(materialId)) {
                return current.filter((id) => id !== materialId)
            }

            return [...current, materialId]
        })

        setValidationError('')
    }

    function handleQuestionTypeChange(type: QuestionType) {
        setQuestionTypes((current) => {
            if (current.includes(type)) {
                return current.filter((item) => item !== type)
            }

            return [...current, type]
        })

        setValidationError('')
    }

    function handleGenerate() {
        if (materials.length === 0) {
            setValidationError('В пространстве нет материалов для теста')
            return
        }

        if (
            sourceMode === 'selected' &&
            selectedMaterialIds.length === 0
        ) {
            setValidationError('Выберите хотя бы один материал')
            return
        }

        if (questionTypes.length === 0) {
            setValidationError('Выберите хотя бы один тип вопросов')
            return
        }

        const settings: TestGenerationSettings = {
            sourceMode,
            materialIds:
                sourceMode === 'all'
                    ? materials.map((material) => material.id)
                    : selectedMaterialIds,
            questionsCount,
            questionTypes,
            difficulty,
        }

        setValidationError('')
        onGenerate(settings)
    }

    return (
        <Modal
            isOpen={isOpen}
            title="Генерация теста"
            onClose={handleClose}
            className={styles.modalWidth}
        >
            <div className={styles.content}>
                <div className={styles.heading}>
                    <button
                        type="button"
                        className={styles.closeButton}
                        onClick={handleClose}
                        disabled={isGenerating}
                        aria-label="Закрыть окно"
                    >
                        <X size={20} />
                    </button>

                    <p className={styles.description}>
                        Настройте параметры теста по предмету/разделу
                        {spaceName ? ` «${spaceName}»` : ''}.
                    </p>
                </div>

                {/* Материалы для теста */}

                <section className={styles.formSection}>
                    <h3>Материалы для теста</h3>

                    <label className={styles.checkboxRow}>
                        <input
                            type="checkbox"
                            checked={sourceMode === 'all'}
                            onChange={() => handleSourceModeChange('all')}
                            disabled={isGenerating}
                        />

                        <span>
                            Все материалы пространства ({materials.length}{' '}
                            файлов)
                        </span>
                    </label>

                    <label className={styles.checkboxRow}>
                        <input
                            type="checkbox"
                            checked={sourceMode === 'selected'}
                            onChange={() => handleSourceModeChange('selected')}
                            disabled={isGenerating || materials.length === 0}
                        />

                        <span>Выбрать конкретные файлы</span>
                    </label>

                    {sourceMode === 'selected' && (
                        <div className={styles.materialList}>
                            {materials.map((material) => (
                                <label
                                    key={material.id}
                                    className={styles.materialRow}
                                >
                                    <input
                                        type="checkbox"
                                        checked={selectedMaterialIds.includes(
                                            material.id,
                                        )}
                                        onChange={() =>
                                            handleMaterialChange(material.id)
                                        }
                                        disabled={isGenerating}
                                    />

                                    <FileText size={16} />

                                    <span title={material.title}>
                                        {material.title}
                                    </span>
                                </label>
                            ))}
                        </div>
                    )}
                </section>

                {/* Количество вопросов */}

                <section className={styles.formSection}>
                    <div className={styles.countHeader}>
                        <h3>Количество вопросов:</h3>

                        <div
                            className={styles.countOptions}
                            role="group"
                            aria-label="Количество вопросов"
                        >
                            {QUESTION_COUNTS.map((count) => (
                                <button
                                    key={count}
                                    type="button"
                                    className={
                                        questionsCount === count
                                            ? styles.countActive
                                            : styles.countButton
                                    }
                                    onClick={() => setQuestionsCount(count)}
                                    disabled={isGenerating}
                                    aria-pressed={questionsCount === count}
                                >
                                    {count}
                                </button>
                            ))}
                        </div>
                    </div>
                </section>

                {/* Типы вопросов */}

                <section className={styles.formSection}>
                    <h3>Типы вопросов</h3>

                    <div className={styles.questionTypes}>
                        {QUESTION_TYPES.map((type) => (
                            <label
                                key={type.value}
                                className={styles.checkboxRow}
                            >
                                <input
                                    type="checkbox"
                                    checked={questionTypes.includes(type.value)}
                                    onChange={() =>
                                        handleQuestionTypeChange(type.value)
                                    }
                                    disabled={isGenerating}
                                />

                                <span>{type.label}</span>
                            </label>
                        ))}
                    </div>
                </section>

                {/* Сложность */}

                <section className={styles.formSection}>
                    <h3>Сложность теста</h3>

                    <div className={styles.difficultyOptions}>
                        {DIFFICULTIES.map((item) => (
                            <button
                                key={item.value}
                                type="button"
                                className={
                                    difficulty === item.value
                                        ? styles.difficultyActive
                                        : styles.difficultyButton
                                }
                                onClick={() => setDifficulty(item.value)}
                                disabled={isGenerating}
                                aria-pressed={difficulty === item.value}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </section>

                {validationError && (
                    <p className={styles.validationError} role="alert">
                        {validationError}
                    </p>
                )}

                {/* Кнопки */}

                <div className={styles.actions}>
                    <button
                        type="button"
                        className={styles.cancelButton}
                        onClick={handleClose}
                        disabled={isGenerating}
                    >
                        Отмена
                    </button>

                    <button
                        type="button"
                        className={styles.generateButton}
                        onClick={handleGenerate}
                        disabled={isGenerating || materials.length === 0}
                    >
                        {isGenerating
                            ? 'Генерация...'
                            : 'Сгенерировать тест'}
                    </button>
                </div>
            </div>
        </Modal>
    )
}