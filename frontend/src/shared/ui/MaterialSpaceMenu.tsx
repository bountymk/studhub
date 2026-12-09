import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { ApiError } from '@/shared/api/http'
import {
  linkCatalogMaterial,
  notifyDataChanged,
  type MaterialDto,
} from '@/shared/api/materials'
import { getMySpaces, type SpaceDto } from '@/shared/api/spaces'
import { useSession } from '@/shared/auth/useSession'
import {
  materialSpaceQueryKey,
  useMaterialSpaceMembership,
} from '@/shared/useMaterialSpaceMembership'
import { toast } from './toasts'
import styles from './MaterialPreview.module.scss'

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
    queryKey: ['catalog-own-spaces', session?.user.id],
    queryFn: ({ signal }) => getMySpaces(signal),
    enabled: open && Boolean(session),
  })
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
        toast.success('Материал добавлен в пространство', {
          description: space.title,
        })
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 409) throw reason
      }

      const key = materialSpaceQueryKey(space.id)
      await queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<string[]>(key, (ids) =>
        ids && !ids.includes(material.id) ? [...ids, material.id] : ids
      )
      notifyDataChanged()
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'Не удалось добавить материал'
      )
    } finally {
      setAddingId(undefined)
    }
  }

  return (
    <div
      id={id}
      hidden={!open}
      className={styles.spaceMenu}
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
            className={styles.spaceOption}
            data-added={added}
            aria-disabled={unavailable || (checking && !membership.isError)}
            onClick={() => {
              if (unavailable) return
              if (membership.isError && checking) void membership.refetch()
              else if (!checking) void add(space)
            }}
          >
            <span>{space.title}</span>
            {added ? (
              <span className={styles.added} aria-label="Добавлено">
                <Check size={17} aria-hidden="true" />
              </span>
            ) : membership.isError && checking ? (
              <small>Повторить</small>
            ) : checking || addingId === space.id ? (
              <small>{checking ? 'Проверяем…' : 'Добавляем…'}</small>
            ) : (
              <Plus className={styles.plus} size={16} aria-hidden="true" />
            )}
          </button>
        )
      })}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
