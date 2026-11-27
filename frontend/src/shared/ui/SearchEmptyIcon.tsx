import { Search } from 'lucide-react'

export function SearchEmptyIcon({
  prominent = false,
}: {
  prominent?: boolean
}) {
  return (
    <Search
      aria-hidden="true"
      size={prominent ? 76 : 20}
      strokeWidth={prominent ? 1.5 : 2}
      color="#4B5563"
      style={
        prominent ? undefined : { marginInlineEnd: 8, verticalAlign: 'middle' }
      }
    />
  )
}
