const historyLimit = 100

const storageKey = (userId: string) => `studyhub:visited-spaces:${userId}`

export function getVisitedSpaceIds(userId: string | undefined): string[] {
  if (!userId) return []

  try {
    const stored: unknown = JSON.parse(
      localStorage.getItem(storageKey(userId)) ?? '[]'
    )
    return Array.isArray(stored)
      ? stored
          .filter((id): id is string => typeof id === 'string')
          .slice(0, historyLimit)
      : []
  } catch {
    return []
  }
}

export function recordSpaceVisit(userId: string, spaceId: string) {
  const history = getVisitedSpaceIds(userId)
  if (history[0] === spaceId) return

  const recent = [spaceId, ...history.filter((id) => id !== spaceId)]
  try {
    localStorage.setItem(
      storageKey(userId),
      JSON.stringify(recent.slice(0, historyLimit))
    )
  } catch {
    // В браузере может быть отключено локальное хранилище.
  }
}
