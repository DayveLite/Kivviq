'use client'

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from 'react'
import {
  User,
  getToken,
  getStoredUser,
  setToken,
  setUser,
  clearToken,
  getMe,
} from '@/lib/auth'

interface AuthContextType {
  user: User | null
  token: string | null
  loading: boolean
  signIn: (token: string, user: User) => void
  signOut: () => void
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  token: null,
  loading: true,
  signIn: () => {},
  signOut: () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null)
  const [token, setTokenState] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const storedToken = getToken()
    const storedUser = getStoredUser()

    if (storedToken && storedUser) {
      setTokenState(storedToken)
      setUserState(storedUser)
    }

    setLoading(false)
  }, [])

  const signIn = (newToken: string, newUser: User) => {
    setToken(newToken)
    setUser(newUser)
    setTokenState(newToken)
    setUserState(newUser)
  }

  const signOut = () => {
    clearToken()
    setTokenState(null)
    setUserState(null)
    window.location.href = '/login'
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}