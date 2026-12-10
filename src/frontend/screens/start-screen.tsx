import * as PrimitiveDropdown from '@radix-ui/react-dropdown-menu'
import { useEffect, useState } from 'react'

import { useCapabilities, useDevice, useProject, useSystem, useWindow } from '../../middleware/shared/providers'
import { DocumentationIcon } from '../assets/icons/interface/Documentation'
import { FolderIcon } from '../assets/icons/interface/Folder'
import { PlusIcon } from '../assets/icons/interface/Plus'
import { StickArrowIcon } from '../assets/icons/interface/StickArrow'
import { OpenPLCIcon } from '../assets/icons/oplc'
import { StartAccountSection } from '../components/_features/[start]/account'
import { CloudProjectsNotice } from '../components/_features/[start]/cloud-projects'
import { useRecentCloudProjects } from '../components/_features/[start]/cloud-projects/use-recent-cloud-projects'
import { MenuDivider, MenuItem, MenuRoot, MenuSection } from '../components/_features/[start]/menu'
import { OpenCloudProjectModal } from '../components/_features/[start]/open-cloud-project'
import DisplayRecentProjects from '../components/_organisms/display-recent-projects'
import { ProjectFilterBar, type ProjectOrder } from '../components/_organisms/project-filter-bar'
import { StartMainContent } from '../components/_templates/[start]/main-content'
import { StartSideContent } from '../components/_templates/[start]/side-content'
import { useOpenPLCStore } from '../store'

const DOCUMENTATION_URL = 'https://openplcproject.com/'

const StartScreen = () => {
  const [searchFilterValue, setSearchFilterProps] = useState<string>('')
  // Held here because the bar orders both lists below it, not just the local one.
  const [orderBy, setOrderBy] = useState<ProjectOrder>('Recent')
  const [openCloudOpen, setOpenCloudOpen] = useState(false)
  const { cloud, reload: reloadCloud } = useRecentCloudProjects()
  const capabilities = useCapabilities()
  const system = useSystem()
  const projectPort = useProject()
  const device = useDevice()
  const windowPort = useWindow()

  const {
    workspaceActions: { setRecent },
    modalActions: { openModal },
    deviceActions: { setAvailableOptions },
    sharedWorkspaceActions: { handleOpenProjectResponse },
  } = useOpenPLCStore()

  // Both reads are optional on the port: a build without a cloud channel keeps Open local-only.
  const canOpenFromCloud =
    capabilities.hasEdgeAccount &&
    projectPort.listCloudFolders !== undefined &&
    projectPort.listCloudProjectsInFolder !== undefined

  const handleCreateProject = () => {
    openModal('create-project', null)
  }

  const handleOpenProject = async () => {
    const result = await projectPort.openProject()
    if (result.success && result.data) {
      handleOpenProjectResponse(result.data)
    }
  }

  const searchFilter = (value: string) => {
    setSearchFilterProps(value)
  }

  const handleExitAppRequest = () => {
    windowPort.requestQuit()
  }

  const handleOpenDocumentation = () => {
    void system.openExternalLink(DOCUMENTATION_URL)
  }

  useEffect(() => {
    const loadRecent = async () => {
      const recentProjects = await projectPort.getRecentProjects()
      setRecent(recentProjects)
    }
    void loadRecent()
  }, [projectPort, setRecent])

  // Load available communication ports (editor-only, harmless no-op on web)
  useEffect(() => {
    let isMounted = true

    const loadPorts = async () => {
      const ports = await device.getCommunicationPorts()
      if (isMounted) {
        setAvailableOptions({ availableCommunicationPorts: ports })
      }
    }
    void loadPorts()

    return () => {
      isMounted = false
    }
  }, [device, setAvailableOptions])

  if (!capabilities.hasLocalFilesystem) {
    return (
      <div className='flex h-full w-full items-center justify-center bg-neutral-950'>
        <div className='flex flex-col items-center gap-6 text-center'>
          <div className='flex flex-col items-center gap-2'>
            <h1 className='text-2xl font-semibold text-neutral-100'>Welcome to OpenPLC Editor</h1>
            <p className='max-w-md text-neutral-400'>
              No project is currently loaded. Please provide a project ID in the URL to load a project.
            </p>
          </div>
          <div className='rounded-lg border border-neutral-800 bg-neutral-900 p-4'>
            <p className='text-sm text-neutral-500'>
              Example: <code className='text-brand'>?project_id=your-project-id</code>
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <>
      <StartSideContent>
        <div className='mb-12 flex items-center gap-3 px-2'>
          <OpenPLCIcon className='size-8 text-white' />
          <div className='min-w-0'>
            <div className='text-sm font-semibold tracking-tight text-white'>OpenPLC</div>
            <div className='mt-0.5 text-[9px] font-semibold uppercase tracking-[0.2em] text-neutral-500'>Editor</div>
          </div>
        </div>
        <div className='mb-3 px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-500'>
          Workspace
        </div>
        <MenuRoot className='flex min-h-0 w-full max-w-none flex-1'>
          <MenuSection id='1' className='gap-1'>
            <MenuItem
              onClick={handleCreateProject}
              className='h-10 w-full rounded-md bg-brand px-3 py-2 text-[13px] font-semibold hover:bg-blue-700 focus:bg-blue-700'
            >
              <PlusIcon className='size-4 stroke-white' /> New project
            </MenuItem>
            <PrimitiveDropdown.Root>
              {/* `Button` does not forward a ref, and Radix anchors the menu on the ref; the div is that anchor. */}
              <PrimitiveDropdown.Trigger asChild>
                <div className='w-full'>
                  <MenuItem
                    ghosted
                    className='h-10 w-full rounded-md px-3 py-2 text-[13px] font-medium text-neutral-300 hover:bg-neutral-800 hover:text-white focus:bg-neutral-800'
                  >
                    <FolderIcon className='size-4 text-neutral-400' /> Open project
                  </MenuItem>
                </div>
              </PrimitiveDropdown.Trigger>
              <PrimitiveDropdown.Content
                side='right'
                align='start'
                sideOffset={8}
                className='z-[10] min-w-60 rounded-md border border-neutral-700 bg-neutral-900 p-1 font-caption text-[13px] text-neutral-100 shadow-md'
              >
                <PrimitiveDropdown.Item
                  onSelect={() => void handleOpenProject()}
                  className='cursor-pointer select-none rounded px-3 py-2 outline-none hover:bg-neutral-800 focus:bg-neutral-800'
                >
                  Local project…
                </PrimitiveDropdown.Item>
                <PrimitiveDropdown.Item
                  disabled={!canOpenFromCloud}
                  onSelect={() => setOpenCloudOpen(true)}
                  className='cursor-pointer select-none rounded px-3 py-2 outline-none hover:bg-neutral-800 focus:bg-neutral-800 data-[disabled]:cursor-default data-[disabled]:opacity-50'
                >
                  Cloud project…
                </PrimitiveDropdown.Item>
              </PrimitiveDropdown.Content>
            </PrimitiveDropdown.Root>
            <MenuItem
              ghosted
              onClick={handleOpenDocumentation}
              className='h-10 w-full rounded-md px-3 py-2 text-[13px] font-medium text-neutral-300 hover:bg-neutral-800 hover:text-white focus:bg-neutral-800'
            >
              {/* `shrink-0`: this label is the longest in the menu, and a flex row squeezed the icon to zero width. */}
              <DocumentationIcon className='size-4 shrink-0 text-neutral-400' /> Documentation
            </MenuItem>
            {/* Above the divider with the actions; the account is not on the way out. */}
            <StartAccountSection />
          </MenuSection>
          {capabilities.isNativeApplication && (
            <>
              <MenuDivider className='my-5 w-full border-neutral-800' />
              <MenuSection id='2' className='mt-auto'>
                <MenuItem
                  onClick={handleExitAppRequest}
                  ghosted
                  className='h-10 w-full rounded-md px-3 py-2 text-[13px] font-medium text-neutral-400 hover:bg-neutral-800 hover:text-white focus:bg-neutral-800'
                >
                  <StickArrowIcon className='size-4 rotate-180 stroke-current' /> Exit
                </MenuItem>
              </MenuSection>
            </>
          )}
        </MenuRoot>
      </StartSideContent>
      <StartMainContent>
        <header className='mb-8 flex shrink-0 items-end justify-between border-b border-neutral-200 pb-6 dark:border-neutral-800'>
          <div>
            <p className='mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-brand'>Projects</p>
            <h1 className='text-[26px] font-semibold tracking-tight text-neutral-900 dark:text-white'>
              Your workspace
            </h1>
            <p className='mt-1 text-[13px] text-neutral-500 dark:text-neutral-400'>
              Open a recent PLC project or start a new one.
            </p>
          </div>
          <span className='pb-1 text-[11px] text-neutral-400'>OpenPLC Editor</span>
        </header>
        <ProjectFilterBar setSearchFilterValue={searchFilter} setOrderBy={setOrderBy} />
        <CloudProjectsNotice cloud={cloud} onSignedIn={reloadCloud} />
        <DisplayRecentProjects
          searchNameFilterValue={searchFilterValue}
          orderBy={orderBy}
          cloud={cloud}
          onProjectUploaded={reloadCloud}
        />
      </StartMainContent>
      <OpenCloudProjectModal open={openCloudOpen} onOpenChange={setOpenCloudOpen} />
    </>
  )
}

export { StartScreen }
