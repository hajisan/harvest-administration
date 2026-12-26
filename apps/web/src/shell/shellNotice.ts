import { createContext, useContext } from 'react'

/** Something that failed on a page the user has left, so it is told on the page they are on. */
export interface ShellNotice {
  text: string
  offline: boolean
}

export const ShellNoticeContext = createContext<(notice: ShellNotice) => void>(() => {})

/** Shows a failure under the top bar until the user closes it. */
export function useShellNotice(): (notice: ShellNotice) => void {
  return useContext(ShellNoticeContext)
}
