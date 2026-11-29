export const API_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000/api/v1' : '/api/v1');
import { neonAuth } from './neonAuth';

export const SESSION_REJECTED_EVENT = 'tracepilot:session-rejected';

export async function fetchApi(endpoint: string, options: RequestInit = {}) {
  let token = localStorage.getItem('tracepilot_token');
  if (localStorage.getItem('tracepilot_auth_provider') === 'neon' && neonAuth) {
    const session = await neonAuth.getSession();
    token = session.data?.session?.token || null;
    if (token) localStorage.setItem('tracepilot_token', token);
  }
  
  // Normalize endpoint if caller includes /api/v1 prefix
  const cleanEndpoint = endpoint.startsWith('/api/v1')
    ? endpoint.slice('/api/v1'.length)
    : endpoint;

  const headers = new Headers(options.headers);
  const usesSession = !headers.has('Authorization');
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token && usesSession) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_URL}${cleanEndpoint}`, { ...options, headers });
  if (!response.ok) {
    if (response.status === 401 && usesSession && !cleanEndpoint.startsWith('/auth/') &&
        localStorage.getItem('tracepilot_token') === token) {
      localStorage.removeItem('tracepilot_token');
      window.dispatchEvent(new Event(SESSION_REJECTED_EVENT));
    }

    let errorMsg = response.statusText;
    try {
      const errBody = await response.json();
      if (errBody && errBody.message) {
        errorMsg = errBody.message;
      }
    } catch (e) {
      // Ignore parse errors for error bodies
    }
    throw new Error(`API Error: ${errorMsg}`);
  }
  
  return response.json();
}

export const fetchWithAuth = fetchApi;
