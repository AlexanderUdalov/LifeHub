import { onBeforeUnmount, onDeactivated, ref } from 'vue'

// Shared by task lists and navigation preferences: pointer handles work on touch and mouse.
export function usePointerReorder() {
  const dropIndex = ref(0)
  const dragging = ref(false)
  let cleanup: (() => void) | undefined
  const cancel = () => cleanup?.()
  onBeforeUnmount(cancel)
  onDeactivated(cancel)

  function start(event: PointerEvent, options: {
    container: Element
    rowSelector: string
    fromIndex: number
    onDrop: (from: number, insertion: number) => void | Promise<void>
    onFinish?: () => void
  }) {
    cancel()
    if (event.button !== 0 || !event.isPrimary) return false
    const rows = Array.from(options.container.querySelectorAll<HTMLElement>(options.rowSelector))
    if (!rows[options.fromIndex]) return false
    const previousCursor = document.body.style.cursor
    const previousTouchAction = document.body.style.touchAction
    const pointerId = event.pointerId
    const targetIndex = (y: number) => {
      const index = rows.findIndex(row => {
        const rect = row.getBoundingClientRect()
        return y < rect.top + rect.height / 2
      })
      return index === -1 ? rows.length : index
    }
    function move(e: PointerEvent) {
      if (e.pointerId === pointerId) dropIndex.value = targetIndex(e.clientY)
    }
    function finish() {
      document.removeEventListener('pointermove', move)
      document.removeEventListener('pointerup', up)
      document.removeEventListener('pointercancel', pointerCancel)
      window.removeEventListener('blur', finish)
      document.body.style.cursor = previousCursor
      document.body.style.touchAction = previousTouchAction
      dragging.value = false
      cleanup = undefined
      options.onFinish?.()
    }
    function pointerCancel(e: PointerEvent) { if (e.pointerId === pointerId) finish() }
    function up(e: PointerEvent) {
      if (e.pointerId !== pointerId) return
      const insertion = targetIndex(e.clientY)
      finish()
      if (insertion !== options.fromIndex && insertion !== options.fromIndex + 1) {
        void options.onDrop(options.fromIndex, insertion)
      }
    }
    cleanup = finish
    dragging.value = true
    dropIndex.value = options.fromIndex
    document.body.style.cursor = 'grabbing'
    document.body.style.touchAction = 'none'
    document.addEventListener('pointermove', move)
    document.addEventListener('pointerup', up)
    document.addEventListener('pointercancel', pointerCancel)
    window.addEventListener('blur', finish)
    return true
  }
  return { start, cancel, dropIndex, dragging }
}
