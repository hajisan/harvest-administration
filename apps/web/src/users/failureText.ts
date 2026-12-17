import type { UsersFailure } from './usersApi'

/** What the administrator is told. `session-ended` never shows here: the app goes to login. */
export const failureText: Record<UsersFailure, string> = {
  'email-taken': 'Der findes allerede en bruger med den e-mail.',
  invalid: 'Tjek felterne. E-mailen skal være gyldig, og adgangskoden skal have 8–64 tegn.',
  'own-admin-access': 'Du kan ikke deaktivere dig selv eller fjerne din egen administratorrolle.',
  'last-admin':
    'Ændringen er ikke gemt. Gården skal have mindst én aktiv administrator. Giv en anden bruger rollen Administrator først.',
  'own-password': 'Du kan ikke nulstille din egen adgangskode her.',
  'cannot-link-customer':
    'Kun brugere med rollen Køkken kan knyttes til en kunde, og kunden må ikke være arkiveret.',
  'not-found': 'Brugeren findes ikke længere. Genindlæs siden.',
  forbidden: 'Du har ikke adgang til brugeradministration.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
