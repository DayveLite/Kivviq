
/**
 * Kivviq API client.
 */

import type { RunListResponse, RunDetail } from './types'
import { getToken } from './auth'

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

export interface APIKey {
  id: string
  name: string
  key_prefix: string
  is_active: boolean
  created_at: string
  last_used_at: string | null
}

export interface CreatedAPIKey extends APIKey {
  key: string
}

interface APIKeyListResponse {
  keys: APIKey[]
  total: number
}

function getAuthHeaders(): Record<string, string> {
  const token = getToken()
  if (!token) return {}
  return { Authorization: `Bearer ${token}` }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
        ...options.headers,
      },
      cache: 'no-store',
    })
  } catch {
    throw new Error(
      `Cannot connect to Kivviq backend at ${API_URL}.`
    )
  }

  if (!response.ok) {
    if (response.status === 401) {
      if (typeof window !== 'undefined') {
        window.location.href = '/login'
      }
      throw new Error('Session expired. Please sign in again.')
    }

    let detail = `Request failed with status ${response.status}`

    try {
      const body = await response.json()
      if (body.detail) detail = String(body.detail)
    } catch {}

    throw new Error(detail)
  }

  if (response.status === 204) {
    return undefined as T
  }

  return response.json() as Promise<T>
}

export async function getRuns(
  skip = 0,
  limit = 50
): Promise<RunListResponse> {
  return request<RunListResponse>(
    `/api/v1/runs?skip=${skip}&limit=${limit}`
  )
}

export async function getRun(runId: string): Promise<RunDetail> {
  return request<RunDetail>(`/api/v1/runs/${runId}`)
}

export async function getAPIKeys(): Promise<APIKeyListResponse> {
  return request<APIKeyListResponse>('/api/v1/keys')
}

export async function createAPIKey(
  name: string
): Promise<CreatedAPIKey> {
  return request<CreatedAPIKey>('/api/v1/keys', {
    method: 'POST',
    body: JSON.stringify({ name }),
  })
}

export async function revokeAPIKey(id: string): Promise<void> {
  return request<void>(`/api/v1/keys/${id}`, {
    method: 'DELETE',
  })
}
