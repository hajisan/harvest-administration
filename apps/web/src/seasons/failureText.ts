import type { SeasonsFailure } from './seasonsApi'

/** What the administrator is told. `session-ended` never shows here: the app goes to login. */
export const failureText: Record<SeasonsFailure, string> = {
  'name-taken': 'Der findes allerede en sæson med det navn.',
  invalid: 'Tjek felterne. Sæsonen skal have et navn på højst 40 tegn og uger fra 1 til 53.',
  'not-found': 'Sæsonen findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette, rette og slette sæsoner.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
