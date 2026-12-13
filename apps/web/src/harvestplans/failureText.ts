import type { HarvestPlansFailure, RemoveFailure } from './harvestPlansApi'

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

/** Saving a crop's status, quantity or note failed. The page shows the values from before. */
export const saveFailureText: Record<HarvestPlansFailure, string> = {
  conflict: 'Ændringen er ikke gemt. Ugen er afsluttet i mellemtiden. Siden er genindlæst.',
  invalid: 'Ændringen er ikke gemt. Beholderen kan ikke vælges til afgrøden.',
  'not-found':
    'Ændringen er ikke gemt. Afgrøden er fjernet fra høstlisten i mellemtiden. Siden er genindlæst.',
  forbidden: 'Ændringen er ikke gemt. Kun gartnere kan ændre høstlisten.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Ændringen er ikke gemt. Der er ingen forbindelse til serveren. Prøv igen.',
}

/** Adding a crop to the plan failed. What the gardener chose is still shown. */
export const addFailureText: Record<HarvestPlansFailure, string> = {
  conflict:
    'Afgrøden er ikke tilføjet. Den står allerede på høstlisten, eller ugen er afsluttet. Siden er genindlæst.',
  invalid: 'Afgrøden er ikke tilføjet. Beholderen kan ikke vælges til afgrøden.',
  'not-found':
    'Afgrøden er ikke tilføjet. Høstlisten eller afgrøden findes ikke længere. Genindlæs siden.',
  forbidden: 'Afgrøden er ikke tilføjet. Kun gartnere kan ændre høstlisten.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Afgrøden er ikke tilføjet. Der er ingen forbindelse til serveren. Prøv igen.',
}

/** Removing a crop from the plan failed. */
export const removeFailureText: Record<RemoveFailure, string> = {
  'has-orders': 'Afgrøden har bestillinger. Sæt den på Slut i stedet.',
  conflict: 'Afgrøden er ikke fjernet. Ugen er afsluttet i mellemtiden. Siden er genindlæst.',
  invalid: 'Afgrøden er ikke fjernet. Genindlæs siden.',
  'not-found': 'Afgrøden er allerede fjernet fra høstlisten. Siden er genindlæst.',
  forbidden: 'Afgrøden er ikke fjernet. Kun gartnere kan ændre høstlisten.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Afgrøden er ikke fjernet. Der er ingen forbindelse til serveren. Prøv igen.',
}
