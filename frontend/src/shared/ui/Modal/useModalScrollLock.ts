import { useEffect } from 'react'

const modalSelector =
  'dialog:modal, [aria-modal="true"]:not(dialog, [hidden], [hidden] *)'

export function useModalScrollLock() {
  useEffect(() => {
    const root = document.documentElement
    const unlock = () => {
      delete root.dataset.modalScrollLock
    }

    const sync = () => {
      const hasModal = document.querySelector(modalSelector) !== null
      if (!hasModal) {
        if (root.hasAttribute('data-modal-scroll-lock')) unlock()
        return
      }

      if (!root.hasAttribute('data-modal-scroll-lock')) {
        const hasScrollbar = window.innerWidth > root.clientWidth
        root.dataset.modalScrollLock = hasScrollbar ? 'stable' : 'auto'
      }
    }

    const observer = new MutationObserver(sync)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'aria-modal'],
    })
    sync()

    return () => {
      observer.disconnect()
      unlock()
    }
  }, [])
}
