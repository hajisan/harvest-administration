import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Container = components['schemas']['ContainerResponse']
export type ContainerInput = components['schemas']['ContainerRequest']

/** Why a container request failed. A 409 means another container has the name. */
export type ContainersFailure = CommonFailure | 'name-taken'

export type ContainersResult<T> = ApiResult<T, ContainersFailure>

/** Every request answers with the same failure type, so callers can handle them alike. */
function request<T>(
  send: () => Promise<{ data?: T; response: Response }>,
  conflict?: 'name-taken',
): Promise<ContainersResult<T>> {
  return attempt(send, conflict)
}

/** Containers with tare (US-MD-03). Every role reads them, only administrators change them. */
export function createContainersApi(client: Client<paths>) {
  return {
    list: () => request<Container[]>(() => client.GET('/api/v1/containers')),

    create: (container: ContainerInput) =>
      request<Container>(
        () => client.POST('/api/v1/containers', { body: container }),
        'name-taken',
      ),

    change: (id: string, container: ContainerInput) =>
      request(
        () => client.PUT('/api/v1/containers/{id}', { params: { path: { id } }, body: container }),
        'name-taken',
      ),
  }
}

export type ContainersApi = ReturnType<typeof createContainersApi>

export const containersApi = createContainersApi(apiClient)
