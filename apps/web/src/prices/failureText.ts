import type { PricesFailure } from './pricesApi'

/** What the user is told. `session-ended` never shows here: the app goes to login. */
export const failureText: Record<PricesFailure, string> = {
  overlap:
    'Afgrøden har allerede en pris, der starter i den uge. Ret den pris, eller slet den, før du sætter en ny.',
  invalid:
    'Tjek felterne. Prisen skal være over 0 med højst to decimaler, og ugen skal findes i året.',
  'not-found': 'Prisen eller afgrøden findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette, rette og slette priser.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

/** When the typed price per kg cannot be read, before anything is sent. */
export const priceInvalidText =
  'Skriv prisen pr. kg som et beløb over 0 med højst to decimaler, fx 12,50.'
