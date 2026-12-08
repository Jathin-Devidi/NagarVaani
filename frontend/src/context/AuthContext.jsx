import { createContext, useContext, useEffect, useState } from 'react'
import axios from 'axios'
import { API_BASE as API } from '../config'

axios.defaults.withCredentials = true

const AuthContext = createContext(null)

export function getHomeRouteForRole(role) {
  if (role === 'admin') return '/admin'
  if (role === 'officer') return '/officer'
  return '/dashboard'
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)

  const applyToken = (token) => {
    if (token) {
      localStorage.setItem('nv_token', token)
      axios.defaults.headers.common.Authorization = `Bearer ${token}`
    } else {
      localStorage.removeItem('nv_token')
      delete axios.defaults.headers.common.Authorization
    }
  }

  const refreshUser = async () => {
    const token = localStorage.getItem('nv_token')
    if (token) {
      axios.defaults.headers.common.Authorization = `Bearer ${token}`
    }
    try {
      const { data } = await axios.get(`${API}/auth/me`)
      setUser(data)
      return data
    } catch {
      applyToken(null)
      setUser(null)
      return null
    }
  }

  useEffect(() => {
    refreshUser().finally(() => setAuthReady(true))
  }, [])

  // Handle expired sessions on any 401 response
  useEffect(() => {
    const id = axios.interceptors.response.use(
      (res) => res,
      (err) => {
        if (err?.response?.status === 401 && !err.config?.url?.includes('/auth/login')) {
          applyToken(null)
          setUser(null)
        }
        return Promise.reject(err)
      }
    )
    return () => axios.interceptors.response.eject(id)
  }, [])

  const login = async ({ identifier, password, rememberMe }) => {
    const { data } = await axios.post(`${API}/auth/login`, {
      identifier,
      password,
      remember_me: rememberMe,
    })
    applyToken(data.token)
    setUser(data.user)
    return data.user
  }

  const register = async ({ name, email, mobile, password, role, department }) => {
    const { data } = await axios.post(`${API}/auth/register`, {
      name,
      email,
      mobile,
      password,
      role,
      department,
    })
    return data
  }

  const verifyOtp = async ({ identifier, code, rememberMe = true }) => {
    const { data } = await axios.post(`${API}/auth/verify-otp`, {
      identifier,
      code,
      remember_me: rememberMe,
    })
    applyToken(data.token)
    setUser(data.user)
    return data.user
  }

  const resendOtp = async ({ identifier, purpose = 'register' }) => {
    const { data } = await axios.post(`${API}/auth/resend-otp`, {
      identifier,
      purpose,
    })
    return data
  }

  const forgotPassword = async (identifier) => {
    const { data } = await axios.post(`${API}/auth/forgot-password`, { identifier })
    return data
  }

  const resetPassword = async ({ identifier, code, newPassword }) => {
    const { data } = await axios.post(`${API}/auth/reset-password`, {
      identifier,
      code,
      new_password: newPassword,
    })
    return data
  }

  const logout = async () => {
    try {
      await axios.post(`${API}/auth/logout`)
    } catch {
      // ignore network error on logout
    }
    applyToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        login,
        register,
        verifyOtp,
        resendOtp,
        forgotPassword,
        resetPassword,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
