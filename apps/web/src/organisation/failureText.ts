import type { CommonFailure } from '../api/attempt'
import { MAX_CERT_NUMBER_LENGTH } from './organisationApi'

/** What the administrator is told. `session-ended` never shows here: the app goes to login. */
export const failureText: Record<CommonFailure, string> = {
  invalid: `Økologinummeret kan højst være ${MAX_CERT_NUMBER_LENGTH} tegn.`,
  'not-found': 'Gården findes ikke længere. Log ind igen.',
  forbidden: 'Kun administratorer kan rette gårdens oplysninger.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
