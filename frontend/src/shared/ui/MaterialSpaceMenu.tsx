import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { ApiError } from '@/shared/api/http'
import {
  linkCatalogMaterial,
  notifyDataChanged,
  type MaterialDto,
} from '@/shared/api/materials'
import { getSubjects } from '@/shared/api/spaces'
import { SpaceLabel } from './SpaceLabel'
import type { SpaceDto } from '@/shared/api/spaces'
import { useSession } from '@/shared/auth/useSession'
import { useMaterialSpaceMembership } from '@/shared/useMaterialSpaceMembership'
import {
  ownSpacesQueryOptions,
  spaceMaterialsQuery,
} from '@/shared/workspaceQueries'
import { notifyMaterialAdded, toast } from './toasts'
import { useErrorToast } from './errorNoticeEvents'
import styles from './MaterialPreview.module.scss'
import menuStyles from './SpaceMenu.module.scss'

export function MaterialSpaceMenu({
  id,
  open,
  material,
  onAdd,
  linking,
}: {
  id: string
  open: boolean
  material: MaterialDto
  onAdd?: (space: SpaceDto) => Promise<void>
  linking?: boolean
}) {
  const { session, loading } = useSession()
  const queryClient = useQueryClient()
  const [addingId, setAddingId] = useState<string>()
  const [error, setError] = useState('')
  const spaces = useQuery({
    ...ownSpacesQueryOptions(session?.user.id),
    enabled: open && Boolean(session),
  })
  const subjects = useQuery({
    queryKey: ['subjects'],
    queryFn: ({ signal }) => getSubjects(signal),
    enabled: open && Boolean(session),
  })
  useErrorToast(
    open ? spaces.error : null,
    'Не удалось загрузить личные пространства'
  )
  const options = useMaterialSpaceMembership(
    material,
    open ? (spaces.data ?? []) : []
  )

  async function add(space: SpaceDto) {
    setAddingId(space.id)
    setError('')
    try {
      if (onAdd) {
        await onAdd(space)
        return
      }

      try {
        await linkCatalogMaterial(space.id, material.id)
        notifyMaterialAdded(space.title)
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 409) throw reason
        toast.warning('Материал уже есть в пространстве', {
          description: space.title,
        })
      }

      const { queryKey } = spaceMaterialsQuery(space.id)
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData(queryKey, (current) =>
        current && !current.some(({ id }) => id === material.id)
          ? [...current, material]
          : current
      )
      notifyDataChanged()
    } catch (reason) {
      const message =
        reason instanceof Error ? reason.message : 'Попробуйте ещё раз'
      setError(message)
      toast.error('Не удалось добавить материал', { description: message })
    } finally {
      setAddingId(undefined)
    }
  }

  return (
    <div
      id={id}
      hidden={!open}
      className={`${styles.spaceMenu} ${menuStyles.panel}`}
      aria-label="Личные пространства"
      role="group"
    >
      {(loading || spaces.isLoading) && (
        <p role="status">Загрузка пространств…</p>
      )}
      {spaces.isError && options.length === 0 && (
        <p role="alert">
          Не удалось загрузить пространства.{' '}
          <button type="button" onClick={() => void spaces.refetch()}>
            Повторить
          </button>
        </p>
      )}
      {spaces.isSuccess && options.length === 0 && (
        <p>Сначала создайте своё пространство</p>
      )}
      {options.map(({ space, added, membership }) => {
        const checking = !added && !membership.data
        const unavailable = added || Boolean(addingId) || linking
        return (
          <button
            type="button"
            key={space.id}
            className={menuStyles.option}
            data-added={added}
            aria-disabled={unavailable || (checking && !membership.isError)}
            onClick={() => {
              if (unavailable) return
              if (membership.isError && checking) void membership.refetch()
              else if (!checking) void add(space)
            }}
          >
            <SpaceLabel
              title={space.title}
              subject={
                subjects.data?.find(
                  (subject) => subject.id === space.subject_id
                )?.name
              }
            />
            {added ? (
              <span className={menuStyles.added} aria-label="Добавлено">
                <Check size={17} aria-hidden="true" />
              </span>
            ) : membership.isError && checking ? (
              <small>Повторить</small>
            ) : checking || addingId === space.id ? (
              <small>{checking ? 'Проверяем…' : 'Добавляем…'}</small>
            ) : (
              <Plus className={menuStyles.plus} size={16} aria-hidden="true" />
            )}
          </button>
        )
      })}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
