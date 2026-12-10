/* eslint-disable @typescript-eslint/no-misused-promises */

import { useEffect, useState } from 'react'
import { SubmitHandler, useForm } from 'react-hook-form'

import { BookIcon } from '../../../../../assets/icons/interface/Book'
import { FolderIcon } from '../../../../../assets/icons/interface/Folder'
import { cn } from '../../../../../utils/cn'
import { NewProjectStore } from '../store'

const Step1 = ({
  onNext,
  onClose,
  totalSteps,
}: {
  onNext: () => void
  onClose: () => void
  totalSteps: number
}) => {
  const { handleSubmit, setValue } = useForm<{ type: string }>()

  const handleUpdateForm = NewProjectStore((state) => state.setFormData)
  const projectData = NewProjectStore((state) => state.formData)
  const [selected, setSelected] = useState<string>('')

  useEffect(() => {
    if (projectData.type) {
      setSelected(projectData.type)
      setValue('type', projectData.type)
    }
  }, [projectData, setValue])

  const handleFormSubmit: SubmitHandler<{ type: string }> = (data) => {
    handleUpdateForm({
      ...projectData,
      type: data.type,
    })
    onNext()
  }

  const handleSelectType = (type: string) => {
    setSelected(type)
    setValue('type', type)
  }

  const handleCancel = () => {
    onClose()
  }

  return (
    <>
      <div role='group' aria-label={`Step 1 of ${totalSteps}`} className='relative flex select-none items-center justify-center pb-6 pt-2'>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-brand bg-brand text-xs font-semibold text-white'>
          1
        </div>
        <div className='h-px w-12 bg-neutral-300 dark:bg-neutral-700'></div>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-neutral-300 bg-white text-xs font-medium text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900'>
          2
        </div>
        {totalSteps > 2 && (
          <>
            <div className='h-px w-12 bg-neutral-300 dark:bg-neutral-700'></div>
            <div className='z-10 flex size-8 items-center justify-center rounded-full border border-neutral-300 bg-white text-xs font-medium text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900'>
              3
            </div>
          </>
        )}
      </div>

      <form onSubmit={handleSubmit(handleFormSubmit)} className='flex flex-grow flex-col justify-between'>
        <div>
          <h2 className='mb-5 select-none text-left text-sm font-semibold text-neutral-900 dark:text-neutral-100'>
            Choose a project type
          </h2>

          <div className='flex w-full gap-3'>
            <button
              type='button'
              className={`flex h-14 flex-1 items-center justify-start gap-3 rounded-sm border px-3 text-left text-[13px] font-medium transition-colors ${
                selected === 'plc-project'
                  ? 'border-brand bg-blue-50 text-neutral-900 dark:bg-blue-950/30 dark:text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600'
              }`}
              onClick={() => handleSelectType('plc-project')}
            >
              <FolderIcon className='size-5 shrink-0' />
              <span>PLC project</span>
            </button>

            <button
              type='button'
              className={`flex h-14 flex-1 items-center justify-start gap-3 rounded-sm border px-3 text-left text-[13px] font-medium transition-colors ${
                selected === 'plc-library'
                  ? 'border-brand bg-blue-50 text-neutral-900 dark:bg-blue-950/30 dark:text-white'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300 dark:hover:border-neutral-600'
              }`}
              onClick={() => handleSelectType('plc-library')}
            >
              <BookIcon className='size-5 shrink-0' />
              <span>Library</span>
            </button>
          </div>
        </div>

        <div className='flex flex-row justify-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800'>
          <button
            type='button'
            onClick={handleCancel}
            className={cn(
              'h-9 w-28 items-center rounded-sm border border-neutral-300 bg-white text-center text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800',
            )}
          >
            Cancel
          </button>

          <button
            type='submit'
            className={`h-9 w-28 items-center rounded-sm text-center text-xs font-semibold text-white transition-colors ${
              selected ? 'bg-brand hover:bg-blue-700' : 'cursor-not-allowed bg-brand opacity-50'
            }`}
            disabled={!selected}
          >
            Next
          </button>
        </div>
      </form>
    </>
  )
}

export { Step1 }
