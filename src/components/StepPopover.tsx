import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { holds } from '../core/target'
import type { StepData } from '../core/types'
import { renderMarkdown, translate } from '../core/utils'

// The bubble of a step: Nora's orb and the step's number, the words, then the step's buttons. Continue sits beside what
// the step shows (27.11, the desk's player first: « Continuer » sat in the card, far from the bubble it answered, and
// the step's number was written three times; the same look here, in the apps built with React).

interface StepPopoverProps {
  element: HTMLElement | null
  step: StepData
  stepIndex: number
  totalSteps: number
  noraIconUrl?: string
  translateFn?: (text: string) => string
  onContinue?: () => void
  onDoIt?: () => void
  onValidationFail?: (message: string) => void
  /** The bubble's box once placed: the card keeps clear of it. */
  onPlaced?: (rect: DOMRect | null) => void
}

// Continue pressed from the keyboard (a click without a pointer): the next step's Continue takes the focus.
let pressedByKeyboard = false

export function StepPopover({
  element,
  step,
  stepIndex,
  totalSteps,
  noraIconUrl = '/assets/nora/images/nora-orb.svg',
  translateFn,
  onContinue,
  onDoIt,
  onValidationFail,
  onPlaced,
}: StepPopoverProps) {
  const __ = (t: string) => translate(t, translateFn)
  const popRef = useRef<HTMLDivElement>(null)
  const continueRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const pop = popRef.current
    if (!pop || !element) return
    let queued = false
    const place = () => {
      queued = false
      if (!element.isConnected) return
      positionPopover(pop, element)
      onPlaced?.(pop.getBoundingClientRect())
    }
    place()
    if (pressedByKeyboard) continueRef.current?.focus({ preventScroll: true })
    // the bubble follows its target when the page scrolls or the screen changes size
    const follow = () => {
      if (queued) return
      queued = true
      requestAnimationFrame(place)
    }
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', follow)
    // and when its target moves without a scroll event the page sees (a list that scrolls itself, a row redrawn): read
    // again four times a second (27.11: the bubble stayed while the rows of a list moved under it)
    const watch = window.setInterval(follow, 250)
    return () => {
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', follow)
      window.clearInterval(watch)
      onPlaced?.(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [element, step])

  if (!element) return null

  const badge = `${__('Step')} ${stepIndex + 1}/${totalSteps}`
  const actionableTypes = ['click', 'navigate', 'set_value', 'submit_form']
  const showDoIt = !!step.execute_actions?.length && actionableTypes.includes(step.action_type)
  const showContinue = !step.wait_condition || !!step.is_checkpoint

  const handleContinue = (e: React.MouseEvent) => {
    // the second click of a double click lands on the next step's button: it is not a second Continue
    if (e.detail > 1) return
    pressedByKeyboard = e.detail === 0
    if (step.validation_rule && !holds(step.validation_rule)) {
      onValidationFail?.(step.on_error_message || __('Please complete this step first.'))
      return
    }
    onContinue?.()
  }

  const popover = (
    <div
      ref={popRef}
      id="nora-step-popover"
      className="nora-pop-bottom"
      role="dialog"
      aria-label={badge}
      // a click in the bubble is not a click on the page
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="nora-pop-arrow" />
      <div className="nora-pop-head">
        <img className="nora-pop-orb" src={noraIconUrl} alt="" />
        <span className="nora-pop-badge">{badge}</span>
      </div>
      <div
        className="nora-pop-text"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(step.explanation || '') }}
      />
      {(showDoIt || showContinue) && (
        <div className="nora-pop-actions">
          {showDoIt && (
            <button type="button" className="nora-ls-btn nora-ls-do-it" onClick={onDoIt}>
              {__('Do it for me')}
            </button>
          )}
          {showContinue && (
            <button ref={continueRef} type="button" className="nora-ls-btn nora-ls-continue" onClick={handleContinue}>
              {__('Continue')} →
            </button>
          )}
        </div>
      )}
    </div>
  )

  return createPortal(popover, document.body)
}

const DIALOG = '.modal.show .modal-dialog, .modal.in .modal-dialog, [role="dialog"][data-state="open"]'

function positionPopover(pop: HTMLElement, element: HTMLElement): void {
  const rect = element.getBoundingClientRect()
  const gap = 12
  const vpW = window.innerWidth
  const vpH = window.innerHeight
  const height = pop.offsetHeight || 200

  const isLarge = rect.height > 200
  const refTop = rect.top
  const refBottom = isLarge ? Math.min(rect.top + 80, rect.bottom) : rect.bottom
  const refCenterY = (refTop + refBottom) / 2

  pop.classList.remove('nora-pop-top', 'nora-pop-bottom', 'nora-pop-left', 'nora-pop-right')

  let top: number
  let left: number
  let posClass: string
  let maxWidth: number | null = null

  const spaceAbove = refTop
  const spaceBelow = vpH - refBottom
  const spaceRight = vpW - rect.right
  // whether the bubble, as tall as it is, fits under or over its target (27.11: judged on 180 px, a bubble of 261 px was
  // pushed back up over the row it pointed at)
  const fitsBelow = spaceBelow >= height + gap + 8
  const fitsAbove = spaceAbove >= height + gap + 8

  const isInput = element.matches('input, textarea, select, [contenteditable]') ||
    !!element.closest('.frappe-control')?.querySelector('input, select')
  const dialog = (document.querySelector(DIALOG) as HTMLElement | null)
  const inDialog = !!dialog && dialog.contains(element)
  const dialogRect = inDialog ? dialog!.getBoundingClientRect() : null

  if (isInput && dialogRect && vpW - dialogRect.right >= 360) {
    // beside the dialog, when the screen has room for a bubble of 330 px at least
    top = rect.top
    left = dialogRect.right + gap
    posClass = 'nora-pop-right'
    maxWidth = vpW - left - 16
  } else if (isInput && dialogRect && refTop - gap >= height + 8) {
    // above the field: it covers what is filled already, and the list the field opens below stays free
    top = refTop - gap
    left = Math.max(8, rect.left)
    posClass = 'nora-pop-top'
  } else if (isInput && spaceRight >= 300) {
    top = rect.top
    left = rect.right + gap
    posClass = 'nora-pop-right'
  } else if (isLarge && spaceRight >= 450) {
    // a tall target (a menu, a whole panel): its bubble at its side, not over it
    top = refTop
    left = rect.right + gap
    posClass = 'nora-pop-right'
  } else if (fitsBelow) {
    top = refBottom + gap
    left = rect.left
    posClass = 'nora-pop-bottom'
  } else if (fitsAbove) {
    top = refTop - gap
    left = rect.left
    posClass = 'nora-pop-top'
  } else if (spaceRight >= 450) {
    top = refTop
    left = rect.right + gap
    posClass = 'nora-pop-right'
  } else if (spaceAbove > spaceBelow) {
    top = refTop - gap
    left = rect.left + rect.width / 2 - 210
    posClass = 'nora-pop-top'
  } else {
    top = refBottom + gap
    left = rect.left + rect.width / 2 - 210
    posClass = 'nora-pop-bottom'
  }

  // Clamp to the screen by the bubble's own width
  const width = maxWidth ? Math.min(420, maxWidth) : 420
  left = Math.max(8, Math.min(left, vpW - width - 20))
  top = Math.max(8, Math.min(top, vpH - 100))
  const narrowed = maxWidth ? `max-width:${maxWidth}px;` : ''

  pop.classList.add(posClass)
  if (posClass === 'nora-pop-top') {
    pop.style.cssText = `position:fixed;bottom:${vpH - top}px;left:${left}px;${narrowed}`
  } else {
    // the bubble ends above the bottom edge of the screen
    if (top + height > vpH - 8) top = Math.max(8, vpH - 8 - height)
    pop.style.cssText = `position:fixed;top:${top}px;left:${left}px;${narrowed}`
  }

  // The arrow points at the target's middle; a bubble laid inside its target has none
  const placedTop = posClass === 'nora-pop-top' ? top - height : top
  const popWidth = pop.offsetWidth || width
  const inside = placedTop >= rect.top && placedTop + height <= rect.bottom && left >= rect.left && left + popWidth <= rect.right
  pop.classList.toggle('nora-pop-inside', inside)
  if (posClass === 'nora-pop-top' || posClass === 'nora-pop-bottom') {
    const x = rect.left + rect.width / 2 - left
    pop.style.setProperty('--nora-pop-arrow-x', `${Math.max(24, Math.min(popWidth - 24, x))}px`)
  } else {
    const y = refCenterY - top
    pop.style.setProperty('--nora-pop-arrow-y', `${Math.max(22, Math.min(height - 22, y))}px`)
  }
}
