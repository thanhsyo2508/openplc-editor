import { ComponentPropsWithoutRef } from 'react'

type IWorkspaceSideContentProps = ComponentPropsWithoutRef<'div'>
const WorkspaceSideContent = (props: IWorkspaceSideContentProps) => {
  const { children, ...res } = props
  return (
    <div
      className='flex h-full w-14 shrink-0 flex-col justify-between border-r border-neutral-800 bg-[#171b20] pb-3 dark:bg-neutral-950'
      {...res}
    >
      {children}
    </div>
  )
}

export { WorkspaceSideContent }
