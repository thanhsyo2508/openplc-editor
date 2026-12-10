import { ComponentPropsWithoutRef, forwardRef } from 'react'

import { cn } from '../../../../utils/cn'

type IActivityBarButtonProps = ComponentPropsWithoutRef<'button'> & {
  'data-active'?: string
}

const ActivityBarButton = forwardRef<HTMLButtonElement, IActivityBarButtonProps>((props, ref) => {
  const { children, className, 'data-active': dataActive, ...res } = props
  const isActive = dataActive === 'true'

  return (
    <button
      ref={ref}
      type='button'
      className={cn(
        'flex h-8 w-full cursor-pointer items-center justify-center disabled:cursor-not-allowed',
        className,
      )}
      {...res}
    >
      <div
        className={cn(
          'rounded-md p-[5px] transition-colors duration-150 hover:bg-neutral-700',
          isActive && 'bg-neutral-700',
        )}
      >
        {children}
      </div>
    </button>
  )
})
ActivityBarButton.displayName = 'ActivityBarButton'

export { ActivityBarButton }
