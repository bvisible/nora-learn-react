import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import type { NoraLearnConfig, StepData } from '../core/types'
import { setCsrfToken } from '../core/api'
import { LearnSession, appOfPath } from '../core/session'
import { findVisibleElement } from '../core/browser-actions'
import { useLearnSession } from '../hooks/useLearnSession'
import { useAvailableLearns } from '../hooks/useAvailableLearns'
import { useRouteChange } from '../hooks/useRouteChange'
import { LearnSidebar } from './LearnSidebar'
import { LearnPopup } from './LearnPopup'
import { StepPopover } from './StepPopover'
import { StepVeil } from './StepVeil'
import { PrerequisiteDialog } from './PrerequisiteDialog'

interface NoraLearnContextType {
  startLearn: (name: string, skipPrerequisites?: boolean) => Promise<boolean>
  stopLearn: () => void
  isActive: boolean
}

const NoraLearnContext = createContext<NoraLearnContextType>({
  startLearn: async () => false,
  stopLearn: () => {},
  isActive: false,
})

export function useNoraLearn() {
  return useContext(NoraLearnContext)
}

interface NoraLearnProviderProps {
  config?: NoraLearnConfig
  children: React.ReactNode
}

export function NoraLearnProvider({ config = {}, children }: NoraLearnProviderProps) {
  const [currentRoute, setCurrentRoute] = useState(() =>
    (config.getCurrentRoute || (() => window.location.pathname))()
  )
  const [showPopup, setShowPopup] = useState(false)
  const popupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [prereqDialog, setPrereqDialog] = useState<{
    open: boolean
    prerequisites: Array<{ name: string; title: string }>
    learnName: string
  }>({ open: false, prerequisites: [], learnName: '' })

  // Set CSRF token
  useEffect(() => {
    if (config.csrfToken) setCsrfToken(config.csrfToken)
    else if (window.csrf_token) setCsrfToken(window.csrf_token)
  }, [config.csrfToken])

  // Session hook
  const session = useLearnSession(config)

  // Available learns hook
  const { matchingLearns, snoozeRoute, refreshLearns } =
    useAvailableLearns(currentRoute)

  // Route change detection
  useRouteChange(
    useCallback(
      (path: string) => {
        setCurrentRoute(path)
        setShowPopup(false)
        // Show popup after delay (2s) if learns match
        if (popupTimerRef.current) clearTimeout(popupTimerRef.current)
        popupTimerRef.current = setTimeout(() => {
          setShowPopup(true)
        }, 2000)
      },
      []
    )
  )

  // Initial popup after mount
  useEffect(() => {
    const timer = setTimeout(() => setShowPopup(true), 2000)
    return () => clearTimeout(timer)
  }, [])

  // Auto-resume from localStorage: only a tour this app saved (the desk's player keeps its own under the same key, and
  // keeps it: it is not cleared from here)
  useEffect(() => {
    const saved = LearnSession.getSavedState()
    // the app by the browser's address, as the session saved it (an app's own router may give a path without it)
    const here = appOfPath(window.location.pathname)
    if (saved && saved.app && saved.app === here && !session.isActive) {
      session.resumeLearn(saved.learn_name).then((ok) => {
        if (!ok) LearnSession.clearSavedState()
      })
    }
    // the list of tours read fresh: the desk's boot is kept a while, and a tour finished a moment ago was offered again
    refreshLearns()
    // Only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Start learn handler
  const handleStartLearn = useCallback(
    async (name: string, skipPrerequisites = false) => {
      setShowPopup(false)
      // a tour in progress is taken up where the person left it (« Reprendre »), not started again
      const inProgress = matchingLearns.some((learn) => learn.name === name && learn.in_progress)
      const ok = (inProgress && !skipPrerequisites && (await session.resumeLearn(name))) ||
        (await session.startLearn(name, skipPrerequisites))

      // Check for recommended prerequisites after start
      if (ok && session.state?.recommended_prerequisites?.length && !skipPrerequisites) {
        setPrereqDialog({
          open: true,
          prerequisites: session.state.recommended_prerequisites,
          learnName: name,
        })
      }

      return ok
    },
    [session, matchingLearns]
  )

  const handleStopLearn = useCallback(() => {
    session.stopLearn()
  }, [session])

  const handleNextLearn = useCallback(
    async (name: string) => {
      session.resetCompleted()
      await handleStartLearn(name, true)
    },
    [session, handleStartLearn]
  )

  const handleValidationFail = useCallback(
    (message: string) => {
      const showAlert = config.showAlert || ((msg: string) => console.warn('[Nora Learn]', msg))
      showAlert(message, 'warning')
    },
    [config.showAlert]
  )

  const handleComplete = useCallback(() => {
    const showAlert = config.showAlert || ((msg: string) => console.log('[Nora Learn]', msg))
    showAlert('Learn completed!', 'success')
    refreshLearns()
  }, [config.showAlert, refreshLearns])

  // Watch for completion
  useEffect(() => {
    if (session.isCompleted) {
      handleComplete()
    }
  }, [session.isCompleted, handleComplete])

  // The bubble is the current step's: the session sets it (`popover`) just before the step itself (`step`), with the
  // same object, and a step that points at nothing never sets it, so a bubble left from a former step is not shown.
  const showStepPopover = !!(
    session.isActive &&
    session.popoverElement &&
    session.popoverStep &&
    session.popoverStep === session.currentStep &&
    session.popoverStep.highlight_actions?.length
  )
  const [bubbleRect, setBubbleRect] = useState<DOMRect | null>(null)
  // the step's target as it is on the page now: a list that draws its rows again (a virtual list, scrolled) takes the
  // first node out; the step's selector finds its row again (27.11: the window stayed where the row had been)
  const liveTarget = useLiveTarget(
    showStepPopover ? session.popoverElement : null,
    session.popoverStep?.highlight_actions?.[0]?.selector
  )
  // The veil: around the bubble's target, or over the whole page for a step that points at nothing
  const pointsAtNothing = !!session.currentStep && !session.currentStep.highlight_actions?.length

  // Sidebar title
  const sidebarTitle = decodeEntities(session.state?.title || session.state?.learn_title || '')

  return (
    <NoraLearnContext.Provider
      value={{
        startLearn: handleStartLearn,
        stopLearn: handleStopLearn,
        isActive: session.isActive,
      }}
    >
      {children}

      {/* Auto-proposal popup */}
      {showPopup && !session.isActive && !session.isCompleted && matchingLearns.length > 0 && (
        <LearnPopup
          learns={matchingLearns}
          routeStr={currentRoute}
          translateFn={config.translate}
          onStart={(name) => handleStartLearn(name)}
          onSnooze={snoozeRoute}
        />
      )}

      {/* Sidebar */}
      <LearnSidebar
        isOpen={session.isActive || session.isCompleted}
        title={sidebarTitle}
        learnName={session.state?.learn_name || ''}
        stepIndex={session.stepIndex}
        totalSteps={session.totalSteps}
        currentStep={session.currentStep}
        highlightRect={session.highlightRect}
        bubbleShown={showStepPopover}
        bubbleRect={showStepPopover ? bubbleRect : null}
        isCompleted={session.isCompleted}
        nextLearn={session.nextLearn}
        nextLearnTitle={session.nextLearnTitle}
        noraIconUrl={config.noraIconUrl}
        translateFn={config.translate}
        onClose={handleStopLearn}
        onFinish={() => session.session?.['_onComplete']?.call(session.session)}
        onRestart={session.restartLearn}
        onDoIt={session.executeStep}
        onContinue={session.advanceStep}
        onNextLearn={handleNextLearn}
        onValidationFail={handleValidationFail}
      />

      {/* The veil over the page while a tour plays */}
      {session.isActive && (
        <StepVeil element={liveTarget} whole={pointsAtNothing} />
      )}

      {/* Step popover: the step's words and its buttons */}
      {showStepPopover && (
        <StepPopover
          key={session.stepIndex}
          element={liveTarget}
          step={session.popoverStep!}
          stepIndex={session.stepIndex}
          totalSteps={session.totalSteps}
          noraIconUrl={config.noraIconUrl}
          translateFn={config.translate}
          onContinue={session.advanceStep}
          onDoIt={session.executeStep}
          onValidationFail={handleValidationFail}
          onPlaced={setBubbleRect}
        />
      )}

      {/* Prerequisite dialog */}
      <PrerequisiteDialog
        isOpen={prereqDialog.open}
        prerequisites={prereqDialog.prerequisites}
        translateFn={config.translate}
        onContinue={() => setPrereqDialog((p) => ({ ...p, open: false }))}
        onDoPrerequisite={(name) => {
          setPrereqDialog((p) => ({ ...p, open: false }))
          handleStartLearn(name, true)
        }}
      />
    </NoraLearnContext.Provider>
  )
}

/** A title the server gave escaped (« Découvrir l&amp;#39;interface »), read back as the text a person reads. */
function decodeEntities(text: string): string {
  if (!text || text.indexOf('&') < 0 || typeof document === 'undefined') return text
  const area = document.createElement('textarea')
  let out = text
  // twice escaped at most: « &amp;#39; » → « &#39; » → « ' »
  for (let i = 0; i < 2 && out.indexOf('&') >= 0; i++) {
    area.innerHTML = out
    out = area.value
  }
  return out
}

/** The element a step points at, found again by the step's selector when the page took it out (it re-rendered). */
function useLiveTarget(element: HTMLElement | null, selector: string | undefined): HTMLElement | null {
  const [live, setLive] = useState<HTMLElement | null>(element)
  useEffect(() => {
    setLive(element)
    if (!element || !selector) return
    const watch = window.setInterval(() => {
      setLive((current) => {
        if (current && current.isConnected) return current
        return findVisibleElement(selector) || current
      })
    }, 250)
    return () => window.clearInterval(watch)
  }, [element, selector])
  return live
}
