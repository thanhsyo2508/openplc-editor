import { ComponentPropsWithoutRef } from 'react'

type IStartMainContentProps = ComponentPropsWithoutRef<'div'>
const StartMainContent = (props: IStartMainContentProps) => {
  const { children, ...res } = props
  return (
    <div
      className='flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-neutral-50 px-8 pb-8 pt-8 dark:bg-neutral-950 lg:px-10 2xl:px-14'
      {...res}
    >
      {children}
    </div>
  )
}
export { StartMainContent }
