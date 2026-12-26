import type { CropsFailure } from './cropsApi'

type Texts = Record<CropsFailure, string>

const common = {
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
} as const

/** What the administrator is told about a crop. `session-ended` never shows: the app goes to login. */
export const cropFailureText: Texts = {
  'name-taken': 'Der findes allerede en afgrøde med det navn og den sort.',
  invalid: 'Tjek felterne. Afgrøden skal have et navn og en kategori.',
  'not-found':
    'Afgrøden, kategorien, plantefamilien eller en beholder findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette og rette afgrøder.',
  ...common,
}

export const categoryFailureText: Texts = {
  'name-taken': 'Der findes allerede en kategori med det navn.',
  invalid: 'Skriv kategoriens navn.',
  'not-found': 'Kategorien findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette og rette kategorier.',
  ...common,
}

export const plantFamilyFailureText: Texts = {
  'name-taken': 'Der findes allerede en plantefamilie med det navn.',
  invalid: 'Skriv plantefamiliens navn.',
  'not-found': 'Plantefamilien findes ikke længere. Genindlæs siden.',
  forbidden: 'Kun administratorer kan oprette og rette plantefamilier.',
  ...common,
}
