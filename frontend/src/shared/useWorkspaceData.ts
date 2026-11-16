import { useCallback, useEffect, useState } from 'react'
import {
  DATA_CHANGED_EVENT,
  getCatalog,
  getMaterials,
  type MaterialDto,
} from './api/materials'
import {
  getMySpaces,
  getSubjects,
  getSubscribedSpaces,
  type SpaceDto,
  type SubjectDto,
} from './api/spaces'

export interface WorkspaceSpace extends SpaceDto {
  isOwn: boolean
  filesCount: number
}

export function useWorkspaceData() {
  const [spaces, setSpaces] = useState<WorkspaceSpace[]>([])
  const [subjects, setSubjects] = useState<SubjectDto[]>([])
  const [materials, setMaterials] = useState<MaterialDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => {
    setLoading(true)
    setRevision((value) => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal
    Promise.all([
      getMySpaces(signal),
      getSubscribedSpaces(signal),
      getSubjects(signal),
      getMaterials(undefined, signal),
    ])
      .then(async ([own, subscribed, subjectList, materialList]) => {
        const allSpaces = [
          ...own.map((space) => ({ ...space, isOwn: true })),
          ...subscribed.map((space) => ({ ...space, isOwn: false })),
        ]
        const withCounts = await Promise.all(
          allSpaces.map(async (space) => ({
            ...space,
            filesCount: (
              await getCatalog({ space_id: space.id, limit: 1 }, signal)
            ).total,
          }))
        )
        if (signal.aborted) return
        setSpaces(withCounts)
        setSubjects(subjectList)
        setMaterials(materialList)
        setError('')
      })
      .catch((reason) => {
        if (!signal.aborted)
          setError(
            reason instanceof Error
              ? reason.message
              : 'Не удалось загрузить данные'
          )
      })
      .finally(() => {
        if (!signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [revision])

  useEffect(() => {
    window.addEventListener(DATA_CHANGED_EVENT, reload)
    return () => window.removeEventListener(DATA_CHANGED_EVENT, reload)
  }, [reload])

  return { spaces, subjects, materials, loading, error, reload }
}
