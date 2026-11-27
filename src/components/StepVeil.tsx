import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// The page dims while a tour plays, and what the step shows stays bright (27.11, as in the desk's player): one veil, a
// window cut in its shadow around the target; it takes no click, so the target and the page still answer. A step with
// nothing to point at dims the whole page under the card (`element` null, `whole`). Never over an open dialog (its own
// backdrop dims the page), nor around a field to type in (the lists a field opens are drawn outside its box).

interface StepVeilProps {
  element: HTMLElement | null
  whole: boolean
}

const DIALOG = '.modal.show, .modal.in, [role="dialog"][data-state="open"]'
const PAD = 6

function typedIn(el: HTMLElement): boolean {
  return el.matches('input, textarea, select, [contenteditable], .frappe-control, [data-fieldname]') ||
    !!el.closest('.frappe-control')
}

export function StepVeil({ element, whole }: StepVeilProps) {
  const [rect, setRect] = useState<DOMRect | null>(null)

  useEffect(() => {
    if (!element) { setRect(null); return }
    let queued = false
    const read = () => {
      queued = false
      if (element.isConnected) setRect(element.getBoundingClientRect())
    }
    read()
    const follow = () => {
      if (queued) return
      queued = true
      requestAnimationFrame(read)
    }
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    // the window follows a target that moves without a scroll event the page sees (as the bubble does)
    const watch = window.setInterval(follow, 250)
    return () => {
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
      window.clearInterval(watch)
    }
  }, [element])

  if (typeof document === 'undefined' || document.querySelector(DIALOG)) return null
  if (element && typedIn(element)) return null
  if (!element && !whole) return null
  if (element && !rect) return null

  const style: React.CSSProperties = element && rect
    ? { top: rect.top - PAD, left: rect.left - PAD, width: rect.width + 2 * PAD, height: rect.height + 2 * PAD }
    : { top: '50%', left: '50%', width: 0, height: 0 }

  return createPortal(
    <div id="nora-learn-veil" className={element ? '' : 'nora-veil-whole'} style={style} aria-hidden="true" />,
    document.body
  )
}
