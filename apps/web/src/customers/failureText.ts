import type { CustomersFailure } from './customersApi'

/** What the administrator is told. `session-ended` never shows here: the app goes to login. */
export const failureText: Record<CustomersFailure, string> = {
  'name-taken': 'Der findes allerede en kunde med det navn. Den kan være arkiveret.',
  'colour-taken': 'En anden kunde har lige fået den farve. Vælg en anden.',
  'too-many': 'Der kan højst være otte aktive kunder. Arkivér en kunde først.',
  invalid: 'Tjek felterne. Kunden skal have et navn på højst 60 tegn.',
  'not-found': 'Kunden findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette og rette kunder.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
