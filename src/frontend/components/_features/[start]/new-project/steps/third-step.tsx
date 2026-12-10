/* eslint-disable @typescript-eslint/no-misused-promises */
import { useState } from 'react'
import { Controller, SubmitHandler, useForm } from 'react-hook-form'

import { TimerIcon } from '../../../../../assets/icons/interface/Timer'
import { PouLanguageSources } from '../../../../../data/sources/POU'
import { cn } from '../../../../../utils/cn'
import { ConvertToLangShortenedFormat } from '../../../../../utils/formatters/POU'
import { Select, SelectContent, SelectItem, SelectTrigger } from '../../../../_atoms/select'
import { IntervalModal } from '../interval-model'
import { NewProjectStore } from '../store'
import { useCreateProjectSubmit } from '../use-create-project-submit'
{
  /** TODO: Need to be implemented - Sequential Functional Chart and Functional Block Diagram */
}
const BlockedLanguagesStyles = {
  'Sequential Functional Chart':
    'hover:bg-white dark:hover:bg-neutral-950 cursor-not-allowed pointer-events-none opacity-30',
  'Functional Block Diagram': '',
  'Ladder Diagram': '',
  'Structured Text': '',
  'Instruction List': '',
  Python: '',
  'C/C++': '',
} as const

const Step3 = ({ onPrev, onFinish, onClose }: { onPrev: () => void; onFinish: () => void; onClose: () => void }) => {
  type FormData = {
    name: string
    path: string
    language: 'il' | 'st' | 'ld' | 'sfc' | 'fbd' | 'python'
    time: string
  }
  const { handleSubmit, control, watch } = useForm<FormData>()
  const language = watch('language')
  const projectData = NewProjectStore((state) => state.formData)
  const [isModalOpen, setModalOpen] = useState(false)
  const [intervalValue, setIntervalValue] = useState('T#20ms')
  const submitCreate = useCreateProjectSubmit()

  const handleFormSubmit: SubmitHandler<FormData> = async (data) => {
    await submitCreate(
      { ...projectData, language: data.language, time: intervalValue },
      {
        onSuccess: () => {
          onClose()
          onFinish()
        },
      },
    )
  }

  return (
    <>
      <div role='group' aria-label='Step 3 of 3' className='relative flex select-none items-center justify-center pb-6 pt-2'>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-brand bg-brand text-xs font-semibold text-white'>
          1
        </div>
        <div className='h-px w-12 bg-brand'></div>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-brand bg-brand text-xs font-semibold text-white'>
          2
        </div>
        <div className='h-px w-12 bg-brand'></div>
        <div className='z-10 flex size-8 items-center justify-center rounded-full border border-brand bg-brand text-xs font-semibold text-white'>
          3
        </div>
      </div>

      <form onSubmit={handleSubmit(handleFormSubmit)} className='flex flex-grow flex-col justify-between'>
        <div className=' flex flex-col items-center justify-center'>
          <h2 className='select-none text-left text-[13px] font-semibold text-neutral-800 dark:text-neutral-200'>
            Base program language
          </h2>
          <div id='pou-language-form-container' className='flex w-full flex-col items-start py-2'>
            <Controller
              name='language'
              control={control}
              rules={{ required: true }}
              render={({ field: { value, onChange } }) => {
                return (
                  <Select value={value} onValueChange={onChange}>
                    <SelectTrigger
                      withIndicator
                      aria-label='pou-language'
                      placeholder='Select a language'
                      className='flex h-9 w-full items-center justify-between gap-2 rounded-sm border border-neutral-300 bg-white px-2.5 py-2 text-[13px] font-medium text-neutral-700 outline-none transition-colors hover:border-neutral-400 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300'
                    />
                    <SelectContent
                      className='z-50 w-[--radix-select-trigger-width] rounded-sm border border-neutral-200 bg-white shadow-lg dark:border-neutral-700 dark:bg-neutral-900'
                      position='popper'
                      align='center'
                      side='bottom'
                    >
                      {PouLanguageSources.filter((lang) => lang.value !== 'Python' && lang.value !== 'C/C++').map(
                        (lang) => {
                          return (
                            <SelectItem
                              key={lang.value}
                              className={cn(
                                `${BlockedLanguagesStyles[lang.value]}`,
                                'relative flex w-full cursor-pointer items-center px-2 py-[9px] outline-none hover:bg-neutral-100 dark:hover:bg-neutral-900',
                              )}
                              value={ConvertToLangShortenedFormat(lang.value)}
                            >
                              <span className='flex items-center gap-2 font-caption text-cp-sm font-medium text-neutral-850 dark:text-neutral-300'>
                                {lang.icon} {lang.value}
                              </span>
                            </SelectItem>
                          )
                        },
                      )}
                    </SelectContent>
                  </Select>
                )
              }}
            />
          </div>
        </div>

        <div className='flex flex-col items-center justify-between gap-1'>
          <h2 className='select-none text-left text-[13px] font-semibold text-neutral-800 dark:text-neutral-200'>
            Cyclic task period
          </h2>
          <button
            type='button'
            className={cn(
              'group flex h-9 w-full cursor-pointer items-center gap-2 rounded-sm border border-neutral-300 px-2.5 hover:bg-neutral-50 dark:border-neutral-700 dark:hover:bg-neutral-900',
            )}
            onClick={() => setModalOpen(true)}
          >
            <TimerIcon className='size-4 text-neutral-400 group-hover:text-brand' />
            <span className='text-[13px] font-medium text-neutral-700 group-hover:text-neutral-950 dark:text-neutral-200 dark:group-hover:text-white'>
              {intervalValue}
            </span>
          </button>
          {isModalOpen && (
            <IntervalModal
              initialValue={intervalValue}
              onValueChange={(value) => {
                setIntervalValue(value)
              }}
              onClose={() => setModalOpen(false)}
              open={isModalOpen}
            />
          )}
        </div>

        <div className='mt-4 flex flex-row justify-end gap-2 border-t border-neutral-200 pt-4 dark:border-neutral-800'>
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
            className={cn('h-9 w-28 items-center rounded-sm bg-brand text-center text-xs font-semibold text-white hover:bg-blue-700', {
              'cursor-not-allowed opacity-50': !language,
            })}
            disabled={!language}
          >
            Create Project
          </button>
        </div>
      </form>
    </>
  )
}

export { Step3 }
