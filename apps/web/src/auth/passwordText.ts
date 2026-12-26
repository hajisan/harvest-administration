import type { PasswordChangeFailure } from './authApi'

/** The change of password got no answer. Never says that it was not changed: it may have been. */
export const passwordUncertainText =
  'Der kom intet svar, så vi ved ikke, om adgangskoden er skiftet. Prøv den nye, hvis den gamle ikke virker.'

/** What can be wrong, also what is found before the server is asked. */
export type PasswordProblem =
  | Exclude<PasswordChangeFailure, 'session-ended'>
  | 'still-unavailable'
  | 'mismatch'
  | 'unchanged'
  | 'too-short'

/** `current` is what the page calls the password being replaced: «midlertidige» or «nuværende». */
export function passwordProblemText(problem: PasswordProblem, current: string): string {
  switch (problem) {
    case 'wrong-current':
      return `Den ${current} adgangskode er forkert.`
    case 'invalid':
      return `Den nye adgangskode skal have 8–64 tegn og være en anden end den ${current}.`
    case 'blocked':
      return 'For mange forsøg. Vent et par minutter, og prøv igen.'
    case 'unavailable':
      return 'Adgangskoden er ikke skiftet. Der er ingen forbindelse. Det, du har skrevet, står stadig her.'
    case 'still-unavailable':
      return 'Stadig ingen forbindelse. Adgangskoden er ikke skiftet.'
    case 'no-answer':
      return passwordUncertainText
    case 'mismatch':
      return 'De to nye adgangskoder er ikke ens.'
    case 'unchanged':
      return `Den nye adgangskode skal være en anden end den ${current}.`
    case 'too-short':
      return 'Den nye adgangskode skal have mindst 8 tegn.'
  }
}

/** Mistakes the user can be told about without asking the server. The server checks them too. */
export function checkNewPassword(
  current: string,
  next: string,
  repeated: string,
): PasswordProblem | null {
  if (next.length < 8) return 'too-short'
  if (next !== repeated) return 'mismatch'
  if (next === current) return 'unchanged'
  return null
}
