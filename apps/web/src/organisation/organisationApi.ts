import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

/** As in the API (`Organisation.MAX_CERT_NUMBER_LENGTH`). */
export const MAX_CERT_NUMBER_LENGTH = 50

export type Organisation = components['schemas']['OrganisationResponse']

export type OrganisationResult<T> = ApiResult<T, CommonFailure>

/** The user's own farm (US-MD-05). Every role reads it, only administrators change it. */
export function createOrganisationApi(client: Client<paths>) {
  return {
    own: () => attempt<Organisation>(() => client.GET('/api/v1/organisation')),

    /** An empty number removes it. */
    changeOrganicCertNumber: (organicCertNumber: string) =>
      attempt<Organisation>(() =>
        client.PUT('/api/v1/organisation/organic-cert-number', { body: { organicCertNumber } }),
      ),
  }
}

export type OrganisationApi = ReturnType<typeof createOrganisationApi>

export const organisationApi = createOrganisationApi(apiClient)
