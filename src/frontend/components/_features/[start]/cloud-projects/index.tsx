import { Lock } from 'lucide-react'
import { useCallback, useState } from 'react'

import type { CloudProjectSummary } from '../../../../../middleware/shared/ports/project-port'
import { useEdgeAccountPort, useProject } from '../../../../../middleware/shared/providers'
import { useOpenPLCStore } from '../../../../store'
import { cn } from '../../../../utils/cn'
import { File } from '../../../_atoms/file'
import { EdgeSignInModal } from '../../../_organisms/edge-sign-in-modal'
import { toast } from '../../[app]/toast/use-toast'
import type { RecentCloudProjects } from './use-recent-cloud-projects'

/**
 * Word for word what Edge's own SPA says when it refuses to open a locked
 * project. Two screens explaining the same rule differently is how a user
 * concludes one of them is broken.
 */
export const LOCKED_REASON =
  'You need a plan that allows private projects to open this one in the editor. You can still make it public, download it, or delete it.'

export const LOCKED_TOOLTIP = 'Locked, needs a plan with private projects'

export type CloudProjectsNoticeProps = {
  cloud: RecentCloudProjects
  onSignedIn: () => void
}

export const CloudProjectsNotice = ({ cloud, onSignedIn }: CloudProjectsNoticeProps) => {
  const edgeAccount = useEdgeAccountPort()
  const [signInOpen, setSignInOpen] = useState(false)

  if (!edgeAccount || (cloud?.status !== 'signed-out' && cloud?.status !== 'unreachable')) {
    return null
  }

  return (
    <div className='mb-6 flex w-full shrink-0 select-none flex-col'>
      {cloud.status === 'signed-out' ? (
        <div className='flex w-full items-center justify-between gap-4 border-b border-neutral-200 py-3 dark:border-neutral-800'>
          <h3 className='font-caption text-[13px] font-medium text-neutral-700 dark:text-neutral-200'>
            Sign in to your account to access cloud projects
          </h3>
          <div className='flex shrink-0 items-center gap-4'>
            <button
              type='button'
              onClick={() => setSignInOpen(true)}
              className='cursor-pointer rounded-sm bg-brand px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700'
            >
              Sign in
            </button>
            {/* Opens Edge: signing up is an email round-trip, not something to do inline here. */}
            <a
              href={new URL('/signup', edgeAccount.frontendBaseUrl).toString()}
              target='_blank'
              rel='noreferrer'
              className='cursor-pointer text-xs font-medium text-brand hover:underline'
            >
              Create an account
            </a>
          </div>
        </div>
      ) : (
        <p className='py-2 text-xs text-neutral-500 dark:text-neutral-400'>
          Could not reach the cloud service. Your local projects below are unaffected.
        </p>
      )}

      <EdgeSignInModal
        open={signInOpen}
        onOpenChange={setSignInOpen}
        account={edgeAccount}
        reason='signed-out'
        onSignedIn={({ sessionRestored }) => {
          setSignInOpen(false)

          if (!sessionRestored) {
            onSignedIn()
          }
        }}
      />
    </div>
  )
}

export const CloudProjectCard = ({ summary }: { summary: CloudProjectSummary }) => {
  const project = useProject()
  // Selected narrowly so this list doesn't re-render on unrelated store changes.
  const handleOpenProjectResponse = useOpenPLCStore(
    useCallback((state) => state.sharedWorkspaceActions.handleOpenProjectResponse, []),
  )

  const openProject = async () => {
    // Refused here rather than on the way back: Edge now answers 403 to every
    // write on this project, so opening it would only lead to a save that fails.
    if (summary.locked) {
      toast({ title: 'This project is locked.', description: LOCKED_REASON, variant: 'fail' })

      return
    }

    const result = await project.openProjectByPath(summary.id)

    if (result.success && result.data) {
      handleOpenProjectResponse(result.data)

      return
    }

    toast({
      title: 'Cannot open the project.',
      description: result.error?.description ?? `${summary.name} could not be opened.`,
      variant: 'fail',
    })
  }

  return (
    <div className='relative w-full' title={summary.locked ? LOCKED_TOOLTIP : undefined}>
      <File
        onClick={() => void openProject()}
        className={cn('overflow-hidden', summary.locked && 'opacity-50 grayscale')}
        projectName={summary.name}
        projectPath='Cloud'
        lastModified={new Date(summary.updatedAt).toLocaleString()}
      />
      <span className='pointer-events-none absolute right-12 top-1/2 -translate-y-1/2 rounded-sm border border-neutral-200 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-neutral-500 dark:border-neutral-700 dark:text-neutral-400'>
        Cloud
      </span>
      {summary.locked ? (
        <span
          aria-label={LOCKED_TOOLTIP}
          className='pointer-events-none absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-300'
        >
          <Lock className='size-3.5' />
        </span>
      ) : null}
    </div>
  )
}

export const CloudProjectPlaceholder = () => (
  <div
    aria-hidden
    className='h-[72px] w-full animate-pulse border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950'
  >
    <div className='flex h-full items-center gap-3 px-3'>
      <div className='size-10 rounded-md bg-neutral-200 dark:bg-neutral-800' />
      <div className='flex flex-1 flex-col gap-2'>
        <div className='h-3 w-36 rounded-sm bg-neutral-200 dark:bg-neutral-800' />
        <div className='h-2 w-52 rounded-sm bg-neutral-100 dark:bg-neutral-900' />
      </div>
    </div>
  </div>
)
