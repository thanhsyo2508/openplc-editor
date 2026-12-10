const MenuClasses = {
  TRIGGER:
    'relative z-50 h-fit w-fit rounded-sm bg-transparent px-2 py-1 font-caption text-xs font-medium text-white transition-colors hover:bg-neutral-800 aria-[expanded="true"]:bg-neutral-800',
  CONTENT:
    'relative z-50 flex w-80 flex-col gap-1 rounded-sm border border-neutral-200 bg-white px-2 py-2 shadow-lg dark:border-neutral-700 dark:bg-neutral-900',
  ITEM: 'flex cursor-pointer items-center justify-between rounded-sm px-2 py-1 font-caption text-xs font-normal text-neutral-850 outline-none hover:bg-neutral-100 aria-[expanded="true"]:bg-neutral-100 dark:text-white dark:hover:bg-neutral-700 dark:aria-[expanded="true"]:bg-neutral-700 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[disabled]:hover:bg-transparent',
  ACCELERATOR: 'capitalize opacity-50',
  SEPARATOR: 'border-b border-b-neutral-700',
}

export { MenuClasses }
