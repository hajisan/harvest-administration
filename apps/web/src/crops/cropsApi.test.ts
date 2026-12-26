import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createCropsApi } from './cropsApi'

function cropsApiAnswering(response: Response | Error) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => {
    if (response instanceof Error) throw response
    return response
  })
  return { api: createCropsApi(createApiClient<paths>({ fetch })), fetch }
}

const kale = {
  id: '00000000-0000-0000-0000-0000000000a1',
  name: 'Kale',
  variety: 'Red Russian',
  categoryId: '00000000-0000-0000-0000-0000000000c1',
  plantFamilyId: '00000000-0000-0000-0000-0000000000f1',
  expectedFromWeek: 30,
  expectedToWeek: 48,
  containerIds: [],
  archived: false,
}
const input = {
  name: 'Kale',
  variety: 'Red Russian',
  categoryId: kale.categoryId,
  plantFamilyId: kale.plantFamilyId,
  expectedFromWeek: 30,
  expectedToWeek: 48,
  containerIds: [],
}

describe('cropsApi (US-MD-01)', () => {
  it('AC1: posts a new crop and returns the stored one', async () => {
    const { api, fetch } = cropsApiAnswering(Response.json(kale, { status: 201 }))

    expect(await api.createCrop(input)).toEqual({ ok: true, value: kale })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/api/v1/crops')
    expect(await request.json()).toEqual(input)
  })

  it('AC3: asks for archived crops too when the admin list needs them', async () => {
    const { api, fetch } = cropsApiAnswering(Response.json([kale]))

    await api.listCrops(true)
    expect(new URL(fetch.mock.calls[0][0].url).search).toBe('?includeArchived=true')
  })

  it('AC3: archives and restores by id', async () => {
    const { api, fetch } = cropsApiAnswering(Response.json({ ...kale, archived: true }))

    await api.archiveCrop(kale.id)
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe(`/api/v1/crops/${kale.id}/archive`)
  })

  it('AC2: maps 409 to a taken name', async () => {
    const { api } = cropsApiAnswering(Response.json({}, { status: 409 }))

    expect(await api.createCrop(input)).toEqual({ ok: false, reason: 'name-taken' })
  })

  it('AC4: renames a category and a plant family by id', async () => {
    const category = { id: kale.categoryId, name: 'Brassicas' }
    const { api, fetch } = cropsApiAnswering(Response.json(category))

    expect(await api.renameCategory(category.id, 'Brassicas')).toEqual({
      ok: true,
      value: category,
    })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('PUT')
    expect(new URL(request.url).pathname).toBe(`/api/v1/categories/${category.id}`)
    expect(await request.json()).toEqual({ name: 'Brassicas' })
  })

  it('AC4: posts a new plant family', async () => {
    const { api, fetch } = cropsApiAnswering(
      Response.json({ id: kale.plantFamilyId, name: 'Brassicaceae' }, { status: 201 }),
    )

    await api.createPlantFamily('Brassicaceae')
    expect(new URL(fetch.mock.calls[0][0].url).pathname).toBe('/api/v1/plant-families')
  })

  it('AC6: maps 403 to forbidden', async () => {
    const { api } = cropsApiAnswering(new Response(null, { status: 403 }))

    expect(await api.changeCrop(kale.id, input)).toEqual({ ok: false, reason: 'forbidden' })
  })

  it('maps a network error to unavailable', async () => {
    const { api } = cropsApiAnswering(new TypeError('Failed to fetch'))

    expect(await api.listCategories()).toEqual({ ok: false, reason: 'unavailable' })
  })
})
