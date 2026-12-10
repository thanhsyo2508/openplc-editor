import { ComponentPropsWithRef, ReactNode } from 'react'

import { cn } from '../../../../utils/cn'

type ButtonProps = ComponentPropsWithRef<'button'> & {
  ghosted?: boolean
  children?: ReactNode
}

const GhostedClasses =
  'bg-transparent focus:bg-transparent text-neutral-700 hover:text-neutral-950 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:text-white dark:hover:bg-neutral-800 justify-start font-medium'

const Button = (props: ButtonProps) => {
  const { children, ghosted, className, ...res } = props
  return (
    <button
      type='button'
      className={cn(
        `flex h-9 w-fit items-center gap-2 rounded-sm bg-brand px-3 py-2 font-caption text-sm font-medium text-white transition-colors hover:bg-blue-700 focus:bg-blue-700
		${ghosted ? GhostedClasses : ''}`,
        className,
      )}
      {...res}
    >
      {children}
    </button>
  )
}

export { Button }
