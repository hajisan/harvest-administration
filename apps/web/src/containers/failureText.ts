import type { ContainersFailure } from './containersApi'

/** What the administrator is told. `session-ended` never shows here: the app goes to login. */
export const failureText: Record<ContainersFailure, string> = {
  'name-taken': 'Der findes allerede en beholder med det navn.',
  invalid: 'Tjek felterne. Beholderen skal have et navn, et ikon og en tara over 0 g.',
  'not-found': 'Beholderen findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette og rette beholdere.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
