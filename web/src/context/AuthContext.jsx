import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('access_token') || null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const init = async () => {
      const t = localStorage.getItem('access_token');
      const r = localStorage.getItem('refresh_token');
      if (t && r) {
        setToken(t);
        try {
          const res = await axios.get(`${API_BASE}/auth/me`, {
            headers: { Authorization: `Bearer ${t}` },
          });
          setUser(res.data.user);
        } catch (err) {
          // token expired, try refresh
          try {
            const res = await axios.post(`${API_BASE}/auth/refresh`, {
              refreshToken: r,
            });
            setToken(res.data.tokens.accessToken);
            localStorage.setItem('access_token', res.data.tokens.accessToken);
            localStorage.setItem('refresh_token', res.data.tokens.refreshToken);
            const me = await axios.get(`${API_BASE}/auth/me`, {
              headers: { Authorization: `Bearer ${res.data.tokens.accessToken}` },
            });
            setUser(me.data.user);
          } catch (e) {
            logoutLocal();
          }
        }
      }
      setLoading(false);
    };
    init();
  }, []);

  const login = useCallback(async (accessToken, refreshToken, userData) => {
    setToken(accessToken);
    setUser(userData);
    localStorage.setItem('access_token', accessToken);
    localStorage.setItem('refresh_token', refreshToken);
  }, []);

  const updateUser = useCallback((userData) => {
    setUser(userData);
  }, []);

  const logoutLocal = useCallback(() => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
  }, []);

  const logout = useCallback(async () => {
    try {
      await axios.post(`${API_BASE}/auth/logout`, {}, { headers: { Authorization: `Bearer ${token}` } });
    } catch (e) {}
    logoutLocal();
  }, [token, logoutLocal]);

  const value = { user, token, loading, login, updateUser, logout };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export default AuthContext;
