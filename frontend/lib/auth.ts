/**
 * Auth API calls + token management
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

export interface User {
  id: string
  email: string
  is_active: boolean
  created_at: string
}

export interface AuthResponse {
  token: string
  user: User
}

export interface APIKey {
  id: string
  name: string
  key: string
  is_active: boolean
  created_at: string
  last_used_at: string | null
}

// ── Token management ──────────────────────────────

export function setToken(token: string): void {
  // Store in cookie so middleware can read it
  const expires = new Date()
  expires.setDate(expires.getDate() + 7) // 7 days
  document.cookie = `kivviq_token=${token}; path=/; expires=${expires.toUTCString()}; SameSite=Lax`
  // Also in localStorage for easy access
  localStorage.setItem('kivviq_token', token)
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('kivviq_token')
}

export function clearToken(): void {
  document.cookie = 'kivviq_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  localStorage.removeItem('kivviq_token')
  localStorage.removeItem('kivviq_user')
}

export function setUser(user: User): void {
  localStorage.setItem('kivviq_user', JSON.stringify(user))
}

export function getStoredUser(): User | null {
  if (typeof window === 'undefined') return null
  const stored = localStorage.getItem('kivviq_user')
  if (!stored) return null
  try {
    return JSON.parse(stored)
  } catch {
    return null
  }
}

// ── Auth API ──────────────────────────────────────

async function authRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })

  if (!response.ok) {
    let detail = 'Request failed'
    try {
      const body = await response.json()
      detail = body.detail || detail
    } catch {}
    throw new Error(detail)
  }

  return response.json()
}

export async function register(
  email: string,
  password: string
): Promise<AuthResponse> {
  return authRequest<AuthResponse>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function login(
  email: string,
  password: string
): Promise<AuthResponse> {
  return authRequest<AuthResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
}

export async function getMe(token: string): Promise<User> {
  return authRequest<User>('/api/v1/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function getAPIKeys(token: string): Promise<APIKey[]> {
  const response = await authRequest<{ keys: APIKey[]; total: number }>(
    '/api/v1/keys',
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  )
  return response.keys
}

export async function createAPIKey(
  token: string,
  name: string
): Promise<APIKey> {
  return authRequest<APIKey>('/api/v1/keys', {
    method: 'POST',
    body: JSON.stringify({ name }),
    headers: { Authorization: `Bearer ${token}` },
  })
}

export async function revokeAPIKey(
  token: string,
  keyId: string
): Promise<void> {
  await fetch(`${API_URL}/api/v1/keys/${keyId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
}