import { useEffect } from 'react'

/** The app's name in the browser's tab, as in index.html. */
const APP_TITLE = 'Høst'

/** What Windows, macOS, iOS or Android do not take in a file's name: / \ : * ? " < > | and control characters. */
// eslint-disable-next-line no-control-regex
const NOT_IN_FILE_NAMES = /[/\\:*?"<>|\u0000-\u001f\u007f]/g

/** The text with a hyphen for each character that cannot be in a file's name. */
export function fileNameText(text: string): string {
  return text.replace(NOT_IN_FILE_NAMES, '-')
}

/**
 * Gives the page a title while it shows a document, because browsers name the saved PDF after it.
 * It is set all the time and not only by «Udskriv», so it also works from the browser's own menu.
 * Without a document, and when the page is left, the title is the app's name.
 */
export function useDocumentTitle(title: string | null) {
  useEffect(() => {
    if (title === null) return
    document.title = fileNameText(title)
    return () => {
      document.title = APP_TITLE
    }
  }, [title])
}
