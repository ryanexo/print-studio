import type { Ref } from 'vue'

import { nextTick, ref } from 'vue'

import type { WorkspaceCommandId } from '@/renderer/services/commands'
import type { WorkspaceSearchTarget } from '@/renderer/services/search'
import type { DesktopDialogRequest } from '@/shared/contracts'

import { workspaceCommands } from '@/renderer/services/commands'
import { jobCategory } from '@/renderer/services/job-console'

import type { useDesktopWorkspace } from '../use-desktop-workspace'

/** 管理命令面板的显示、焦点恢复及搜索结果跳转。 */
export function useWorkspaceCommandPalette(options: {
  dialogRequest: Readonly<Ref<DesktopDialogRequest | undefined>>
  invokeCommand: (id: WorkspaceCommandId) => Promise<void>
  isDeveloper: () => boolean
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    | 'jobs'
    | 'logDate'
    | 'printers'
    | 'refreshLogs'
    | 'requestedJobId'
    | 'run'
    | 'selectedPrinter'
    | 'viewLogs'
  >
}) {
  const { dialogRequest, workspace } = options
  const { run } = workspace
  const commandPaletteOpen = ref(false)
  const recentCommands = ref<WorkspaceCommandId[]>([])
  let paletteTrigger: HTMLElement | null = null

  /** 打开全局命令面板，并记录关闭时需要恢复的焦点。 */
  function openPalette(): void {
    if (commandPaletteOpen.value) {
      return
    }
    paletteTrigger =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    commandPaletteOpen.value = true
    void run(workspace.refreshLogs)
  }

  async function selectSearchResult(
    target: WorkspaceSearchTarget,
  ): Promise<void> {
    closePalette()
    if (target.kind === 'job') {
      // 任务分布在两个任务页面，按状态路由到所属页面。
      const job = workspace.jobs.value.find(
        (entry) => entry.id === target.value,
      )
      const destination =
        job && jobCategory(job) !== 'active' ? 'history' : 'queue'
      await run(() => options.invokeCommand(destination))
      workspace.requestedJobId.value = target.value
      return
    }
    if (target.kind === 'log') {
      await run(() =>
        workspace.viewLogs({
          date: workspace.logDate.value ?? undefined,
          search: target.value,
        }),
      )
    } else {
      await run(() =>
        options.invokeCommand(
          target.kind === 'printer' ? 'printers' : 'connection',
        ),
      )
    }
    if (
      target.kind === 'printer' &&
      workspace.printers.value.some((printer) => printer.name === target.value)
    ) {
      workspace.selectedPrinter.value = target.value
    }
    await nextTick()
    const element = Array.from(
      document.querySelectorAll<HTMLElement>('[data-search-kind]'),
    ).find((entry) => {
      return (
        entry.dataset.searchKind === target.kind &&
        entry.dataset.searchValue === target.value
      )
    })
    element?.scrollIntoView({ block: 'center' })
    element?.focus({ preventScroll: true })
  }
  function closePalette(): void {
    if (!commandPaletteOpen.value) {
      return
    }
    commandPaletteOpen.value = false
    const trigger = paletteTrigger
    paletteTrigger = null
    void nextTick(() => {
      if (!commandPaletteOpen.value && !dialogRequest.value) {
        trigger?.focus({ preventScroll: true })
      }
    })
  }
  /** 将焦点所有权交给弹层，避免面板在关闭时抢回焦点。 */
  function yieldFocusToDialog(): HTMLElement | undefined {
    const focused = document.activeElement
    const trigger =
      paletteTrigger ?? (focused instanceof HTMLElement ? focused : undefined)
    commandPaletteOpen.value = false
    paletteTrigger = null
    return trigger
  }

  /** 统一校验命令入口并记录面板内最近选择。 */
  async function executeCommand(commandId: WorkspaceCommandId): Promise<void> {
    const command = workspaceCommands.find((entry) => entry.id === commandId)
    if (!command || (command.developer && !options.isDeveloper())) {
      return
    }
    if (commandPaletteOpen.value) {
      recentCommands.value = [
        commandId,
        ...recentCommands.value.filter((id) => id !== commandId),
      ].slice(0, 5)
      closePalette()
      await nextTick()
    }
    await run(() => options.invokeCommand(commandId))
  }

  return {
    closePalette,
    commandPaletteOpen,
    executeCommand,
    openPalette,
    recentCommands,
    selectSearchResult,
    yieldFocusToDialog,
  }
}
