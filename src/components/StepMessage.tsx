import React from 'react'
import { holds } from '../core/target'
import type { StepMessageData } from '../core/types'
import { renderMarkdown, translate } from '../core/utils'

interface StepMessageProps {
  data: StepMessageData
  onDoIt?: () => void
  onContinue?: () => void
  onValidationFail?: (message: string) => void
  validationRule?: unknown
  validationErrorMessage?: string
  translateFn?: (text: string) => string
}

export function StepMessage({
  data,
  onDoIt,
  onContinue,
  onValidationFail,
  validationRule,
  validationErrorMessage,
  translateFn,
}: StepMessageProps) {
  const __ = (t: string) => translate(t, translateFn)
  const actionableTypes = ['click', 'navigate', 'set_value', 'submit_form']
  const showDoIt = data.has_execute_actions && actionableTypes.includes(data.action_type)
  const showContinue = !data.has_wait_condition || data.is_checkpoint

  const handleContinue = (e: React.MouseEvent) => {
    // the second click of a double click lands on the next step's button: it is not a second Continue
    if (e.detail > 1) return
    if (validationRule && !holds(validationRule)) {
      onValidationFail?.(validationErrorMessage || __('Please complete this step first.'))
      return
    }
    onContinue?.()
  }

  return (
    <div className="nora-ls-step-message" style={{ animation: 'nora-lp-fadeIn 0.3s ease' }}>
      {/* the step's number is the card's head (`.nora-lp-step`): not written a second time */}
      <div
        className="nora-ls-step-text"
        dangerouslySetInnerHTML={{ __html: renderMarkdown(data.explanation) }}
      />
      {(showDoIt || showContinue) && (
        // the buttons come with their step: every Continue answers at once (they came 2 s after it)
        <div className="nora-ls-step-buttons">
          {showDoIt && (
            <button className="nora-ls-btn nora-ls-do-it" onClick={onDoIt}>
              {__('Do it for me')}
            </button>
          )}
          {showContinue && (
            <button className="nora-ls-btn nora-ls-continue" onClick={handleContinue}>
              {__('Continue')} →
            </button>
          )}
        </div>
      )}
    </div>
  )
}
