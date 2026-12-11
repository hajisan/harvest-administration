import { createContext, useContext } from 'react'

/** Shows a short confirmation after an action: "<ting> er <gjort>". */
export type ShowToast = (message: string) => void

export const ToastContext = createContext<ShowToast>(() => {})

/** The toast of the app shell. Outside it (login, tests of a lone component) nothing is shown. */
export function useToast(): ShowToast {
  return useContext(ToastContext)
}
