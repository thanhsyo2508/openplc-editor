/* eslint-disable @typescript-eslint/no-misused-promises */

import { useEffect, useState } from 'react'
import { SubmitHandler, useForm } from 'react-hook-form'

import { useCapabilities, useProject } from '../../../../../../middleware/shared/providers/platform-context'
import { PathIcon } from '../../../../../assets/icons/interface/Path'
import { cn } from '../../../../../utils/cn'
import { NewProjectStore } from '../store'
import { useCreateProjectSubmit } from '../use-create-project-submit'

interface Step2Props {
  onNext: () => void
  onPrev: () => void
  /** Library projects make Step 2 the final step (no Step 3 for
   *  language / cycle time).  When true the form submits the project
   *  creation directly instead of advancing. */
  isFinalStep?: boolean
  /** Called on successful project creation when this is the final
   *  step.  Mirrors Step 3's `onFinish`. */
  onFinish?: () => void
  /** Called to dismiss the modal — same hook Step 3 uses. */
  onClose?: () => void
}

const Step2 = ({ onNext, onPrev, isFinalStep = false, onFinish, onClose }: Step2Props) => {
  const { register, handleSubmit, setValue, watch } = useForm<{ name: string; path: string }>()
  const handleUpdateForm = NewProjectStore((state) => state.setFormData)
  const projectData = NewProjectStore((state) => state.formData)
  const capabilities = useCapabilities()
  const project = useProject()
  const submitCreate = useCreateProjectSubmit()
  const [path, setPath] = useState('')
  const [pathErrorMessage, setPathErrorMessage] = useState('')

  const formData = watch()

  useEffect(() => {
    if (projectData.name) setValue('name', projectData.name)
    if (projectData.path) setValue('path', projectData.path)
  }, [projectData, setValue])

  const handleFormSubmit: SubmitHandler<{ name: string; path: string }> = async (data) => {
    const allData = { ...projectData, name: data.name, path: data.path }

    // PLC projects advance to Step 3 (language + cycle time).
    // Library projects finalise creation here — they don't have a
    // main program or a cyclic task, so the third step would be
    // irrelevant.
    if (!isFinalStep) {
      handleUpdateForm(allData)
      onNext()
      return
    }

    // Language + cycle time are placeholders for the library path.
    // Backend's library branch ignores them and the resulting
    // project has no POU at all; we still pass ST / 20 ms so any
    // consumer that reads the IPC payload sees a safe-looking
    // default rather than empty strings.
    await submitCreate(
      { ...allData, language: 'st', time: 'T#20ms' },
      {
        onSuccess: () => {
          onClose?.()
          onFinish?.()
        },
      },
    )
  }

  const handlePathPicker = async () => {
    const res = await project.pickPath()
    if (res.success && res.path) {
      setPath(res.path)
      setValue('path', res.path)
      handleUpdateForm({ ...projectData, path: res.path })
      setPathErrorMessage('')
    } else if (res.error) {
      setPathErrorMessage(` ${res.error.description}`)
    }
  }

  const inputStyle =
    'h-9 w-full rounded-sm border border-neutral-300 bg-white px-2.5 text-[13px] text-neutral-800 outline-none focus:border-brand dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100'

  const isFormValid = capabilities.hasNativeFileDialogs ? formData.name && formData.path : !!formData.name

  return (
    <>
      <div role='group' aria-label={`Step 2 of ${isFinalStep ? 2 : 3}`} className='relative flex select-none items-center justify-center pb-6 pt-2'>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-brand bg-brand text-xs font-semibold text-white'>
          1
        </div>
        <div className='h-px w-12 bg-brand'></div>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-brand bg-brand text-xs font-semibold text-white'>
          2
        </div>
        {/* Step 3 only renders for PLC projects.  Library projects
            stop at Step 2 — see `isFinalStep`. */}
        {!isFinalStep && (
          <>
            <div className='h-px w-12 bg-neutral-300 dark:bg-neutral-700'></div>
            <div className='z-10 flex size-8 items-center justify-center rounded-full border border-neutral-300 bg-white text-xs font-medium text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900'>
              3
            </div>
          </>
        )}
      </div>

      <form onSubmit={handleSubmit(handleFormSubmit)} className='flex flex-grow flex-col justify-between'>
        {/* Project Name */}
        <div className='flex flex-col items-center justify-center'>
          <h2 className='mb-2 select-none text-left text-[13px] font-semibold text-neutral-800 dark:text-neutral-200'>
            Project name
          </h2>
          <div className='relative w-full'>
            <input
              id='project-name'
              className={`flex w-64 truncate bg-inherit px-2 py-0 text-sm font-medium leading-tight text-neutral-950 outline-none dark:text-white ${inputStyle}`}
              {...register('name', { required: true })}
              autoFocus
              placeholder='e.g. Conveyor controller'
            />
          </div>
        </div>

        {/* Path Selection — only shown when platform supports native file dialogs */}
        {capabilities.hasNativeFileDialogs && (
          <div className='flex flex-col items-center'>
            <h2 className='mb-2 select-none text-left text-[13px] font-semibold text-neutral-800 dark:text-neutral-200'>
              Project folder
            </h2>
            <div className='relative w-full'>
              <div
                className='group flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm border border-neutral-300 px-2.5 text-left text-[13px] text-neutral-600 hover:border-neutral-400 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-500'
                onClick={handlePathPicker}
              >
                <PathIcon className='size-4 shrink-0 cursor-pointer text-neutral-400 group-hover:text-brand' />
                <input
                  type='text'
                  id='project-path'
                  className='flex w-full cursor-pointer truncate bg-transparent text-[13px] font-medium text-neutral-700 outline-none dark:text-neutral-200'
                  placeholder={path || 'Choose a project directory'}
                  {...register('path')}
                  readOnly
                />
              </div>
              {/* Error message with fixed height */}
              {pathErrorMessage && <p className='mt-1 text-xs text-red-600'>{pathErrorMessage}</p>}
            </div>
          </div>
        )}
        {/* Navigation Buttons */}
        <div className='mt-5 flex flex-row justify-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800'>
          <button
            type='button'
            className={cn(
              'h-9 w-28 items-center rounded-sm border border-neutral-300 bg-white text-center text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:bg-neutral-800',
            )}
            onClick={onPrev}
          >
            Prev
          </button>
          <button
            type='submit'
            disabled={!isFormValid}
            className={`h-9 w-28 rounded-sm bg-brand text-xs font-semibold text-white hover:bg-blue-700 ${!isFormValid ? 'cursor-not-allowed opacity-50' : ''}`}
          >
            {isFinalStep ? 'Create Library' : 'Next'}
          </button>
        </div>
      </form>
    </>
  )
}

export { Step2 }
