import type { OrdersFailure } from './ordersApi'

/** Reading the week failed. `forbidden` shows the not-linked page instead. */
export const loadFailureText: Record<OrdersFailure, string> = {
  conflict: 'Bestillingen kunne ikke hentes. Genindlæs siden.',
  invalid: 'Ugen findes ikke i året. Gå til en anden uge.',
  'not-found': 'Bestillingen kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Du er ikke knyttet til et køkken. Kontakt en administrator.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Bestillingen er ikke hentet. Der er ingen forbindelse til serveren. Prøv igen.',
}

/**
 * Saving a cell failed: what did not happen, and what to do now. The first sentence is bold in the
 * banner, so it is kept apart.
 */
export const saveFailureText: Record<OrdersFailure, { lead: string; rest: string }> = {
  conflict: {
    lead: 'Bestillingen er ikke gemt.',
    rest: 'Dagen er slut, eller afgrøden kan ikke længere bestilles. Siden er genindlæst.',
  },
  invalid: {
    lead: 'Bestillingen er ikke gemt.',
    rest: 'En af beholderne kan ikke vælges til afgrøden.',
  },
  'not-found': {
    lead: 'Bestillingen er ikke gemt.',
    rest: 'Afgrøden eller linjen findes ikke længere. Siden er genindlæst.',
  },
  forbidden: {
    lead: 'Bestillingen er ikke gemt.',
    rest: 'I kan kun bestille og rette for jeres eget køkken.',
  },
  'session-ended': { lead: 'Du er blevet logget ud.', rest: '' },
  unavailable: {
    lead: 'Bestillingen er ikke gemt.',
    rest: 'Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
  },
}

/** A new attempt without a connection (docs/design/ui-text.md). */
export const stillOfflineText = 'Stadig ingen forbindelse.'
