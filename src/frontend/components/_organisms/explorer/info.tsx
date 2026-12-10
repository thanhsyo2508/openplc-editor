import { cn } from '../../../utils/cn'

type InfoProps = {
  selectedPouDocumentation: string | null
}

const Info = ({ selectedPouDocumentation }: InfoProps) => {
  const hasDocumentation = Boolean(selectedPouDocumentation)

  return (
    <div
      id='info-panel-container'
      className={cn(
        'flex w-full shrink-0 select-none overflow-hidden border-t border-neutral-200 px-3 dark:border-neutral-800',
        hasDocumentation ? 'h-36 py-3' : 'h-10 items-center py-2',
      )}
    >
      <p
        id='info-panel'
        className={cn(
          'w-full overflow-auto pr-2 font-caption text-xs leading-5',
          hasDocumentation ? 'h-full text-neutral-600 dark:text-neutral-400' : 'text-neutral-500 dark:text-neutral-500',
        )}
      >
        {selectedPouDocumentation ? `${selectedPouDocumentation}` : 'No file selected'}
      </p>
    </div>
  )
}

export { Info }
