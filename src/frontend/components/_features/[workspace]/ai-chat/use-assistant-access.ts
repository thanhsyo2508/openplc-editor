/** Whether the assistant may use the cloud service, and how a refused request changes that. */

import { useCallback, useEffect, useState } from 'react'

import type { EdgeAccountPort } from '../../../../../middleware/shared/ports/edge-account-port'
import type { PlatformCapabilities } from '../../../../../middleware/shared/ports/platform-capabilities'
import { useEdgeAccount } from '../../../../hooks/use-edge-account'

/** The status the AI routes answer a missing or refused session with. */
const SIGN_IN_STATUS = 401

export interface AssistantAccess {
  needsSignIn: boolean
  usingCustomProvider: boolean
  /** The account is known good (or the build has none), so reads that need a session may run. */
  ready: boolean
  reason: 'expired' | 'signed-out'
  /** Record a refused request. True when it was a sign-in refusal and the gate now shows. */
  noteRefusal: (status: number | undefined) => boolean
  /** `sessionRestored`: the account hook already re-read on the session's restoration. */
  signedIn: (sessionRestored?: boolean) => void
}

export function useAssistantAccess(capabilities: PlatformCapabilities, account?: EdgeAccountPort): AssistantAccess {
  const gated = capabilities.hasEdgeAccount && account !== undefined
  const { status, signedOutReason, refresh } = useEdgeAccount(gated, account)
  const [refused, setRefused] = useState(false)
  const [providerLoaded, setProviderLoaded] = useState(false)
  const [usingCustomProvider, setUsingCustomProvider] = useState(false)

  useEffect(() => {
    let active = true
    const onProviderUpdated = (event: Event) => {
      setUsingCustomProvider((event as CustomEvent<boolean>).detail === true)
    }
    window.addEventListener('ai-provider-updated', onProviderUpdated)
    void window.bridge
      .aiProviderGet()
      .then((result) => {
        if (active && result.ok) setUsingCustomProvider(result.data.enabled)
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setProviderLoaded(true)
      })
    return () => {
      active = false
      window.removeEventListener('ai-provider-updated', onProviderUpdated)
    }
  }, [])

  useEffect(() => {
    if (status === 'signed-in') {
      setRefused(false)
    }
  }, [status])

  const noteRefusal = useCallback(
    (httpStatus: number | undefined): boolean => {
      if (!gated || usingCustomProvider || httpStatus !== SIGN_IN_STATUS) {
        return false
      }

      setRefused(true)
      // The account hook has not seen the refusal — the request was not one it made.
      void refresh()

      return true
    },
    [gated, refresh, usingCustomProvider],
  )

  const signedIn = useCallback(
    (sessionRestored = false) => {
      setRefused(false)

      if (!sessionRestored) {
        void refresh()
      }
    },
    [refresh],
  )

  return {
    needsSignIn: providerLoaded && gated && !usingCustomProvider && (status === 'signed-out' || refused),
    usingCustomProvider,
    ready: providerLoaded && (usingCustomProvider || !gated || status === 'signed-in'),
    reason: signedOutReason,
    noteRefusal,
    signedIn,
  }
}
