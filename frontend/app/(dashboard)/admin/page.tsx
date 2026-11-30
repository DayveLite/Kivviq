'use client'

import { useEffect, useState } from 'react'
import { getToken } from '@/lib/auth'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'

interface UserRow {
  id: string
  email: string
  is_active: boolean
  created_at: string
  run_count: number
  last_run_at: string | null
}

function formatDate(value: string | null): string {
  return value ? new Date(value + (value.endsWith('Z') ? '' : 'Z')).toLocaleString() : '—'
}

export default function AdminPage() {
  const [users, setUsers] = useState<UserRow[] | null>(null)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    const token = getToken()
    fetch(`${API_URL}/api/v1/admin/users`, {
      headers: { Authorization: `Bearer ${token ?? ''}` },
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data) => setUsers(data.users as UserRow[]))
      .catch(() => setNotFound(true))
  }, [])

  // Non-admins and errors look identical: the page appears not to exist.
  if (notFound) {
    return <div className="p-10 text-sm text-slate-500">Page not found.</div>
  }

  if (!users) {
    return <div className="p-10 text-sm text-slate-400">Loading…</div>
  }

  const active = users.filter((u) => u.run_count > 0).length

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <h1 className="text-xl font-bold tracking-tight text-slate-900">Signups</h1>
      <p className="mb-6 mt-1 text-sm text-slate-500">
        {users.length} registered · {active} have sent at least one run
      </p>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium">Signed up</th>
              <th className="px-4 py-2.5 text-right font-medium">Runs</th>
              <th className="px-4 py-2.5 font-medium">Last run</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-t border-slate-100">
                <td className="px-4 py-2.5 text-slate-800">{u.email}</td>
                <td className="px-4 py-2.5 text-slate-500">{formatDate(u.created_at)}</td>
                <td className="px-4 py-2.5 text-right font-mono text-slate-700">{u.run_count}</td>
                <td className="px-4 py-2.5 text-slate-500">{formatDate(u.last_run_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
