import * as Popover from '@radix-ui/react-popover'
import * as Switch from '@radix-ui/react-switch'
import { useEffect, useState } from 'react'

import { useOpenPLCStore } from '../../../../store'
import type { AIPreferences } from '../../../../store/slices/ai/types'

const PREFERENCES_STORAGE_KEY = 'ai-preferences-v1'

function persistPreferences(prefs: AIPreferences): void {
  try {
    localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // localStorage can throw (quota, disabled) — preference change is still reflected
    // in memory via the store, we just won't survive a reload.
  }
}

export const AISettingsPopover = () => {
  const preferences = useOpenPLCStore((s) => s.ai).preferences
  const { setPreference } = useOpenPLCStore((s) => s.aiActions)
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1')
  const [model, setModel] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [enabled, setEnabled] = useState(false)
  const [keyConfigured, setKeyConfigured] = useState(false)
  const [providerStatus, setProviderStatus] = useState('')

  useEffect(() => {
    void window.bridge
      .aiProviderGet()
      .then((result) => {
        if (!result.ok) return
        setBaseUrl(result.data.baseUrl)
        setModel(result.data.model)
        setEnabled(result.data.enabled)
        setKeyConfigured(result.data.apiKeyConfigured)
      })
      .catch(() => setProviderStatus('Could not load provider settings.'))
  }, [])

  const providerInput = () => ({ baseUrl, model, apiKey, enabled })
  const saveProvider = async () => {
    const result = await window.bridge.aiProviderSave(providerInput())
    if (!result.ok) {
      setProviderStatus(result.failure.message)
      return false
    }
    setKeyConfigured(result.data.apiKeyConfigured)
    setApiKey('')
    setEnabled(result.data.enabled)
    window.dispatchEvent(new CustomEvent('ai-provider-updated', { detail: result.data.enabled }))
    setProviderStatus('Provider settings saved.')
    return true
  }
  const testProvider = async () => {
    setProviderStatus('Testing connection…')
    const result = await window.bridge.aiProviderTest({ baseUrl, model, apiKey })
    setProviderStatus(result.ok ? 'Connection successful.' : result.failure.message)
    if (result.ok && apiKey) {
      setKeyConfigured(true)
      setApiKey('')
    }
  }

  const handleInlineToggle = (enabled: boolean) => {
    setPreference('inlineCompletionsEnabled', enabled)
    persistPreferences({ ...preferences, inlineCompletionsEnabled: enabled })
  }
  const usesHttp = /^http:\/\//i.test(baseUrl.trim())

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label='AI settings'
        title='AI settings'
        className='grid h-[26px] w-[26px] place-items-center rounded text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-white/[0.06] dark:hover:text-white'
      >
        <svg
          width='15'
          height='15'
          viewBox='0 0 24 24'
          fill='none'
          stroke='currentColor'
          strokeWidth='1.75'
          strokeLinecap='round'
          strokeLinejoin='round'
        >
          <circle cx='12' cy='12' r='3' />
          <path d='M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z' />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          align='end'
          className='z-50 w-64 rounded-md border border-neutral-200 bg-white p-3 shadow-md dark:border-neutral-800 dark:bg-neutral-950'
        >
          <div className='mb-2 text-xs font-semibold text-neutral-800 dark:text-neutral-100'>AI Settings</div>

          <div className='mb-3 border-b border-neutral-200 pb-3 dark:border-neutral-800'>
            <div className='mb-2 text-xs font-medium text-neutral-700 dark:text-neutral-200'>
              OpenAI-compatible provider
            </div>
            <label className='mb-2 block text-[10px] text-neutral-500'>
              API base URL
              <input
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder='https://api.openai.com/v1'
                className='mt-1 w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-800 outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100'
              />
            </label>
            <label className='mb-2 block text-[10px] text-neutral-500'>
              Model
              <input
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder='Exact model ID from your provider'
                className='mt-1 w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-800 outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100'
              />
            </label>
            {usesHttp && (
              <p
                role='note'
                className='mb-2 rounded border border-amber-300 bg-amber-50 px-2 py-1.5 text-[10px] leading-4 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
              >
                HTTP is unencrypted. Your API key and project context can be read in transit.
              </p>
            )}
            <label className='mb-2 block text-[10px] text-neutral-500'>
              API key {keyConfigured && '(saved; leave blank to keep)'}
              <input
                type='password'
                autoComplete='new-password'
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={keyConfigured ? '••••••••••••' : 'Required for hosted providers'}
                className='mt-1 w-full rounded border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-800 outline-none focus:border-blue-500 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100'
              />
            </label>
            <div className='mb-2 flex items-center justify-between text-[10px] text-neutral-600 dark:text-neutral-300'>
              Use this provider
              <Switch.Root
                checked={enabled}
                onCheckedChange={setEnabled}
                aria-label='Use OpenAI-compatible provider'
                className='relative h-4 w-[29px] rounded-full bg-neutral-300 data-[state=checked]:bg-brand dark:bg-neutral-700'
              >
                <Switch.Thumb className='block h-[14px] w-[14px] translate-x-0.5 rounded-full bg-white shadow data-[state=checked]:translate-x-[14px]' />
              </Switch.Root>
            </div>
            <div className='flex gap-2'>
              <button
                onClick={() => void saveProvider()}
                className='rounded bg-blue-600 px-2 py-1 text-[10px] font-medium text-white hover:bg-blue-700'
              >
                Save
              </button>
              <button
                onClick={() => void testProvider()}
                className='rounded border border-neutral-300 px-2 py-1 text-[10px] text-neutral-700 hover:bg-neutral-100 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-800'
              >
                Test connection
              </button>
            </div>
            {providerStatus && (
              <div role='status' className='mt-2 text-[10px] text-neutral-500'>
                {providerStatus}
              </div>
            )}
          </div>

          <div className='flex items-start justify-between gap-3'>
            <label htmlFor='ai-inline-completions-toggle' className='flex-1 cursor-pointer'>
              <div className='text-xs font-medium text-neutral-700 dark:text-neutral-200'>
                Inline suggestions in editor
              </div>
              <div className='mt-0.5 text-[10px] text-neutral-500 dark:text-neutral-400'>
                Show AI code suggestions as you type.
              </div>
            </label>
            <Switch.Root
              id='ai-inline-completions-toggle'
              checked={preferences.inlineCompletionsEnabled}
              onCheckedChange={handleInlineToggle}
              className='relative mt-0.5 h-4 w-[29px] shrink-0 cursor-pointer rounded-full bg-neutral-300 outline-none transition-all duration-150 data-[state=checked]:bg-brand dark:bg-neutral-700 dark:data-[state=checked]:bg-brand'
            >
              <Switch.Thumb className='block h-[14px] w-[14px] translate-x-0.5 rounded-full bg-white shadow transition-all duration-150 will-change-transform data-[state=checked]:translate-x-[14px]' />
            </Switch.Root>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}
