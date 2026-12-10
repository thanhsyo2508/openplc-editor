import * as PrimitiveDropdown from '@radix-ui/react-dropdown-menu'
import { ReactNode, useEffect, useState } from 'react'

import { ArrowIcon } from '../../../assets/icons/interface/Arrow'
import { MagnifierIcon } from '../../../assets/icons/interface/Magnifier'
import { useOpenPLCStore } from '../../../store'
import { InputWithRef } from '../../_atoms/input'

/** The two orderings the control offers; also the label shown on the trigger. */
export type ProjectOrder = 'Recent' | 'Name'

interface ProjectFilterBarProps {
  setSearchFilterValue: (searchNameFilterValue: string) => void
  /**
   * Lifted for the same reason the search value is: this bar sits above both
   * project lists, but it used to order only the local one — it sorted the
   * store's `recent` array in place, which the cloud section does not read.
   */
  setOrderBy?: (order: ProjectOrder) => void
}

const ProjectFilterBar: React.FC<ProjectFilterBarProps> = ({ setSearchFilterValue, setOrderBy }): ReactNode => {
  const {
    workspace: { recent },
    workspaceActions: { setRecent },
  } = useOpenPLCStore()
  const [projectFilter, setProjectFilter] = useState<ProjectOrder>('Recent')
  useEffect(() => {
    let sortedProjects = []

    switch (projectFilter) {
      case 'Name':
        sortedProjects = [...recent].sort((a, b) => a.name?.localeCompare(b.name))
        break
      case 'Recent':
        sortedProjects = [...recent].sort(
          (a, b) => new Date(b.lastOpenedAt).getTime() - new Date(a.lastOpenedAt).getTime(),
        )
        break
      default:
        return
    }
    setRecent(sortedProjects)
  }, [projectFilter])

  // Separate effect: the sort above rewrites the store, and folding the two
  // together would make the cloud list depend on the local one being present.
  useEffect(() => {
    setOrderBy?.(projectFilter)
  }, [projectFilter, setOrderBy])

  return (
    <div id='project-filter-bar' className='relative mb-7 flex w-full shrink-0 items-center justify-between gap-3'>
      <div
        id='project-filter-dropdown-container'
        className='relative flex h-10 min-w-[142px] shrink-0 select-none items-center justify-between gap-3 border-b border-neutral-300 py-1 dark:border-neutral-700'
      >
        <div id='project-filter-dropdown-label'>
          <span className='cursor-default whitespace-nowrap text-xs text-neutral-500 dark:text-neutral-400'>
            Sort
          </span>
        </div>
        <PrimitiveDropdown.Root>
          <PrimitiveDropdown.Trigger asChild>
            <button
              id='project-filter-dropdown-button'
              type='button'
              className='group flex h-full w-full max-w-28 flex-1 items-center justify-end gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-100'
            >
              <span className='whitespace-nowrap'>{projectFilter}</span>
              <ArrowIcon
                size='md'
                variant='primary'
                direction='down'
                className='inline stroke-brand transition-all group-data-[state=open]:rotate-90'
              />
            </button>
          </PrimitiveDropdown.Trigger>
          <PrimitiveDropdown.Content
            id='project-filter-dropdown-options'
            sideOffset={15}
            className='*:align-start z-[10] w-[--radix-dropdown-menu-trigger-width] rounded-sm
              border border-neutral-100 bg-white
              *:flex *:h-9
              *:w-full *:flex-col *:justify-center *:pl-2 *:font-caption *:text-base *:font-normal
              *:text-black dark:border-neutral-800 dark:bg-neutral-900 *:dark:text-white [&_[role=menuitem]:first-child]:rounded-t-md [&_[role=menuitem]:last-child]:rounded-b-md
              '
          >
            <PrimitiveDropdown.Item
              id='project-filter-dropdown-item-recent'
              aria-selected={projectFilter === 'Recent'}
              onSelect={() => {
                setProjectFilter('Recent')
              }}
              className='select-none bg-white outline-none hover:cursor-pointer hover:bg-neutral-50 aria-selected:bg-neutral-100 dark:bg-neutral-900 hover:dark:bg-neutral-700 dark:aria-selected:bg-neutral-800'
            >
              <span>Recent</span>
            </PrimitiveDropdown.Item>
            <PrimitiveDropdown.Item
              id='project-filter-dropdown-item-name'
              aria-selected={projectFilter === 'Name'}
              onSelect={() => {
                setProjectFilter('Name')
              }}
              className='select-none bg-white outline-none hover:cursor-pointer hover:bg-neutral-50 aria-selected:bg-neutral-100 dark:bg-neutral-900 hover:dark:bg-neutral-700 dark:aria-selected:bg-neutral-800'
            >
              <span>Name</span>
            </PrimitiveDropdown.Item>
          </PrimitiveDropdown.Content>
        </PrimitiveDropdown.Root>
      </div>
      <div
        id='project-filter-search-container'
        className='flex h-10 min-w-0 flex-1 items-center gap-3 border-b border-neutral-300 px-1 font-caption text-sm dark:border-neutral-700'
      >
        <div id='project-filter-search-label' className='text-neutral-400'>
          <MagnifierIcon className='size-4 cursor-default stroke-current' />
        </div>
        <InputWithRef
          id='project-filter-search-input'
          type='text'
          placeholder='Search projects'
          className='h-full w-full bg-transparent text-sm text-neutral-900 outline-none placeholder:select-none placeholder:text-neutral-400 dark:text-white'
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearchFilterValue(e.target.value)}
        />
      </div>
    </div>
  )
}

export { ProjectFilterBar }
