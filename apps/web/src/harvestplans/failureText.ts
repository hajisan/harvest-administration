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

/**
 * Adding crops to the plan failed. What the gardener chose is still chosen. Crops that are on the
 * plan or archived are named instead (`rejectedText`), so a conflict here is a closed week.
 */
export const addFailureText: Record<HarvestPlansFailure, string> = {
  conflict: 'Ingen afgrøder er tilføjet. Ugen er afsluttet i mellemtiden. Siden er genindlæst.',
  invalid: 'Ingen afgrøder er tilføjet. Genindlæs siden.',
  'not-found': 'Ingen afgrøder er tilføjet. Høstlisten findes ikke længere. Genindlæs siden.',
  forbidden: 'Ingen afgrøder er tilføjet. Kun gartnere kan ændre høstlisten.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable:
    'Ingen afgrøder er tilføjet. Der er ingen forbindelse til serveren. De er stadig valgt, så prøv igen.',
}

/**
 * Changing several crops failed (US-HL-04). What the gardener chose is still chosen. Crops removed
 * from the plan are named instead (`removedText`), so a conflict here is a closed week.
 */
export const changeSeveralFailureText: Record<HarvestPlansFailure, string> = {
  conflict: 'Ingen afgrøder er ændret. Ugen er afsluttet i mellemtiden. Siden er genindlæst.',
  invalid: 'Ingen afgrøder er ændret. Genindlæs siden.',
  'not-found': 'Ingen afgrøder er ændret. Høstlisten findes ikke længere. Genindlæs siden.',
  forbidden: 'Ingen afgrøder er ændret. Kun gartnere kan ændre høstlisten.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable:
    'Ingen afgrøder er ændret. Der er ingen forbindelse til serveren. De er stadig valgt, så prøv igen.',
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
