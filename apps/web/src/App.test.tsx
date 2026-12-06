import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function mockFetch(response: Promise<Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => response),
  )
}

describe('App', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows that the API responds when health is UP', async () => {
    mockFetch(Promise.resolve(Response.json({ status: 'UP' })))
    render(<App />)
    expect(await screen.findByText('API’et svarer.')).toBeInTheDocument()
  })

  it('shows that the API does not respond when the request fails', async () => {
    mockFetch(Promise.reject(new TypeError('Failed to fetch')))
    render(<App />)
    expect(await screen.findByText('API’et svarer ikke.')).toBeInTheDocument()
  })

  it('shows that the API does not respond when health is DOWN', async () => {
    mockFetch(Promise.resolve(Response.json({ status: 'DOWN' }, { status: 503 })))
    render(<App />)
    expect(await screen.findByText('API’et svarer ikke.')).toBeInTheDocument()
  })
})
