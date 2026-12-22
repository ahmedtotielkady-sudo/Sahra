/**
 * Sahra API request headers. All authenticated requests use a server-issued
 * bearer token; client-supplied user IDs and platform tokens are never trusted.
 */
import { auth } from './auth.js'

export function getAuthHeaders(extra = {}) {
  const headers = { ...extra }
  const token = auth.getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}
export function getHeaders() {
  return getAuthHeaders({ 'Content-Type': 'application/json' })
}
