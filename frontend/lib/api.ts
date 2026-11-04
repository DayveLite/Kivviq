/**
 * API client — uses JWT token from auth context
 */

import type { RunListResponse, RunDetail } from './types'
import { getToken } from './auth'

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'


function getAuthHeaders(): Record<string, string> {
  const token = getToken()
  if (!token) return {}
  return { Authorization: `Bearer ${token}` }
}


async function request<T>(path: string): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${API_URL}${path}`, {
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      cache: 'no-store',
    })
  } catch {
    throw new Error(
      `Cannot connect to Kivviq backend at ${API_URL}. ` +
      `Make sure the backend is running.`
    )
  }

  if (!response.ok) {
    if (response.status === 401) {
      // Token expired or invalid — redirect to login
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