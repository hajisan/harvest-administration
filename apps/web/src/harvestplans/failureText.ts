import type { HarvestPlansFailure } from './harvestPlansApi'

/** Reading the week failed. `session-ended` never shows here: the app goes to login. */
export const loadFailureText: Record<HarvestPlansFailure, string> = {
  conflict: 'Høstlisten kunne ikke hentes. Genindlæs siden.',
  invalid: 'Ugen findes ikke i året. Gå til en anden uge.',
  'not-found': 'Høstlisten findes ikke længere. Genindlæs siden.',
  forbidden: 'Du har ikke adgang til høstlisten.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Høstlisten er ikke hentet. Der er ingen forbindelse til serveren. Prøv igen.',
}

/** Creating the week's plan failed: what did not happen, and what to do now. */
export const createFailureText: Record<HarvestPlansFailure, string> = {
  conflict:
    'Høstlisten er ikke oprettet. Ugen har fået en høstliste i mellemtiden, eller den er afsluttet. Siden er genindlæst.',
  invalid: 'Høstlisten er ikke oprettet. Ugen findes ikke i året.',
  'not-found': 'Høstlisten er ikke oprettet. Genindlæs siden.',
  forbidden: 'Høstlisten er ikke oprettet. Kun gartnere kan oprette høstlister.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Høstlisten er ikke oprettet. Der er ingen forbindelse til serveren. Prøv igen.',
}
