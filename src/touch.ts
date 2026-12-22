/**
 * For a canvas that acts on pointerup.
 *
 * After a tap, the browser still sends mouse events and a click to whatever is then under the finger. That may be
 * a card or dialog the tap has just opened, so its links and buttons would go off unasked. A touch that began on
 * the canvas always ends on it too, so cancelling its touchend stops that click at the source and nothing else.
 */
export function ownTouches(canvas: HTMLCanvasElement) {
  canvas.addEventListener(
    'touchend',
    (e) => {
      if (e.cancelable) e.preventDefault()
    },
    { passive: false },
  )
}
