import { ComponentPropsWithoutRef } from 'react'

type IStartSideContentProps = ComponentPropsWithoutRef<'div'>
const StartSideContent = (props: IStartSideContentProps) => {
  const { children, ...res } = props
  return (
    <div className='flex h-full w-[252px] shrink-0 flex-col border-r border-neutral-800 bg-[#171b20] px-5 py-7 text-neutral-200' {...res}>
      {children}
    </div>
  )
}

export { StartSideContent }
