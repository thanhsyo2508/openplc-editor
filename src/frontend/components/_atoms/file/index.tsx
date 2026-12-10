import { FolderKanban } from 'lucide-react'
import { ComponentPropsWithoutRef } from 'react'

import { cn } from '../../../utils/cn'

type IFileProps = ComponentPropsWithoutRef<'button'> & {
  projectName: string
  projectPath: string
  lastModified: string
}
const File = (props: IFileProps) => {
  const { projectName, projectPath, lastModified, className, ...res } = props
  return (
    <button
      type='button'
      title={projectPath}
      className={cn(
        'group flex h-[72px] w-full min-w-0 items-center gap-3 border-b border-neutral-200 bg-white px-3 pr-12 text-left transition-colors hover:bg-neutral-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:border-neutral-800 dark:bg-neutral-950 dark:hover:bg-neutral-900',
        className,
      )}
      {...res}
    >
      <span className='flex size-10 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-neutral-600 group-hover:text-brand dark:bg-neutral-900 dark:text-neutral-300'>
        <FolderKanban className='size-[18px]' aria-hidden='true' />
      </span>
      <span className='flex min-w-0 flex-1 flex-col gap-1'>
        <span className='truncate text-[13px] font-semibold leading-4 text-neutral-900 dark:text-neutral-100'>
          {projectName}
        </span>
        <span className='flex min-w-0 items-center gap-2 text-[11px] leading-4 text-neutral-500 dark:text-neutral-400'>
          <span className='truncate'>{projectPath}</span>
          <span aria-hidden='true' className='shrink-0 text-neutral-300 dark:text-neutral-700'>
            ·
          </span>
          <span className='shrink-0'>{lastModified}</span>
        </span>
      </span>
    </button>
  )
}

export { File }
