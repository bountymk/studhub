import { lazy } from 'react'

export const UploadModal = lazy(() =>
  import('./UploadModal').then(({ UploadModal }) => ({ default: UploadModal }))
)

export const MaterialPreview = lazy(() =>
  import('./MaterialPreview').then(({ MaterialPreview }) => ({
    default: MaterialPreview,
  }))
)

export const SpacePreview = lazy(() =>
  import('./SpacePreview').then(({ SpacePreview }) => ({
    default: SpacePreview,
  }))
)
