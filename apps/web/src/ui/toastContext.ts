import { createContext, useContext } from 'react'

/** A button in the toast that undoes what it confirms: «Fortryd» (Toast in the design system). */
export interface ToastAction {
  label: string
  onSelect(): void
}

/** Shows a short confirmation after an action: "<ting> er <gjort>", with «Fortryd» when it can be undone. */
export type ShowToast = (message: string, action?: ToastAction) => void

export const ToastContext = createContext<ShowToast>(() => {})

/** The toast of the app shell. Outside it (login, tests of a lone component) nothing is shown. */
export function useToast(): ShowToast {
  return useContext(ToastContext)
}
