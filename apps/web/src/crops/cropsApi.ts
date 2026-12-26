import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Crop = components['schemas']['CropResponse']
export type CropInput = components['schemas']['CropRequest']
export type Category = components['schemas']['CategoryResponse']
export type PlantFamily = components['schemas']['PlantFamilyResponse']

/** Why a request failed. A 409 means another record has the name (for crops: name and variety). */
export type CropsFailure = CommonFailure | 'name-taken'

export type CropsResult<T> = ApiResult<T, CropsFailure>

function request<T>(
  send: () => Promise<{ data?: T; response: Response }>,
  conflict?: 'name-taken',
): Promise<CropsResult<T>> {
  return attempt(send, conflict)
}

/**
 * Crops, categories and plant families (US-MD-01). Every role reads them, only administrators
 * change them.
 */
export function createCropsApi(client: Client<paths>) {
  return {
    listCrops: (includeArchived: boolean) =>
      request<Crop[]>(() =>
        client.GET('/api/v1/crops', { params: { query: { includeArchived } } }),
      ),

    createCrop: (crop: CropInput) =>
      request<Crop>(() => client.POST('/api/v1/crops', { body: crop }), 'name-taken'),

    changeCrop: (id: string, crop: CropInput) =>
      request<Crop>(
        () => client.PUT('/api/v1/crops/{id}', { params: { path: { id } }, body: crop }),
        'name-taken',
      ),

    archiveCrop: (id: string) =>
      request<Crop>(() => client.POST('/api/v1/crops/{id}/archive', { params: { path: { id } } })),

    restoreCrop: (id: string) =>
      request<Crop>(() => client.POST('/api/v1/crops/{id}/restore', { params: { path: { id } } })),

    listCategories: () => request<Category[]>(() => client.GET('/api/v1/categories')),

    createCategory: (name: string) =>
      request<Category>(() => client.POST('/api/v1/categories', { body: { name } }), 'name-taken'),

    renameCategory: (id: string, name: string) =>
      request<Category>(
        () => client.PUT('/api/v1/categories/{id}', { params: { path: { id } }, body: { name } }),
        'name-taken',
      ),

    listPlantFamilies: () => request<PlantFamily[]>(() => client.GET('/api/v1/plant-families')),

    createPlantFamily: (name: string) =>
      request<PlantFamily>(
        () => client.POST('/api/v1/plant-families', { body: { name } }),
        'name-taken',
      ),

    renamePlantFamily: (id: string, name: string) =>
      request<PlantFamily>(
        () =>
          client.PUT('/api/v1/plant-families/{id}', { params: { path: { id } }, body: { name } }),
        'name-taken',
      ),
  }
}

export type CropsApi = ReturnType<typeof createCropsApi>

export const cropsApi = createCropsApi(apiClient)
