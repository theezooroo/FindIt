import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';
const isProduction = import.meta.env.PROD;

// Render Free sleeps after 15 minutes idle and can take 30-60s to cold-start.
export const API_REQUEST_TIMEOUT_MS = isProduction ? 90000 : 15000;

// Access token lives strictly in JS memory — never localStorage or sessionStorage.
let accessToken = null;
let refreshPromise = null;
let authClearedHandler = null;
// Incremented on explicit sign-out/clear so an in-flight refresh cannot restore stale auth state.
let sessionEpoch = 0;

export function setAccessToken(token) {
  accessToken = token || null;
}

export function clearAccessToken() {
  sessionEpoch += 1;
  accessToken = null;
}

export function getAccessToken() {
  return accessToken;
}

export function getSessionEpoch() {
  return sessionEpoch;
}

export function onAuthCleared(handler) {
  authClearedHandler = handler;
}

export const api = axios.create({
  baseURL,
  timeout: API_REQUEST_TIMEOUT_MS,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

const SKIP_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/verify-email',
  '/auth/resend-otp',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
];

function shouldSkipRefresh(url = '') {
  return SKIP_REFRESH_PATHS.some((path) => url.includes(path));
}

api.interceptors.request.use((config) => {
  if (accessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

export async function refreshAccessToken() {
  // Single-flight lock ensures concurrent 401 responses share one rotation request.
  if (!refreshPromise) {
    const startEpoch = sessionEpoch;
    refreshPromise = api
      .post('/auth/refresh')
      .then((response) => {
        if (startEpoch !== sessionEpoch) {
          return null;
        }
        const nextToken = response.data?.data?.accessToken || null;
        setAccessToken(nextToken);
        return response.data?.data || null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !shouldSkipRefresh(originalRequest.url)
    ) {
      originalRequest._retry = true;

      try {
        const sessionData = await refreshAccessToken();
        if (sessionData?.accessToken) {
          originalRequest.headers.Authorization = `Bearer ${sessionData.accessToken}`;
          return api(originalRequest);
        }
      } catch {
        setAccessToken(null);
        if (typeof authClearedHandler === 'function') {
          authClearedHandler();
        }
      }
    }

    return Promise.reject(error);
  }
);

export function getApiErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const serverMessage = error?.response?.data?.message;
  if (typeof serverMessage === 'string' && serverMessage.trim()) {
    return serverMessage.trim();
  }

  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return isProduction
      ? 'The request took too long to respond. The backend may be waking up—please try again shortly.'
      : 'The request timed out. Please try again.';
  }

  const status = error?.response?.status;
  if (error?.isAxiosError && !error?.response) {
    return 'Unable to reach the server. Please check your connection and try again.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return isProduction
      ? 'The backend is temporarily unavailable or waking up. Please wait a moment and try again.'
      : 'The server is temporarily unavailable. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'The server encountered an unexpected error or is temporarily restarting. Please wait a moment and try again.';
  }
  if (status === 429) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (status === 413) {
    return 'The request is too large. Please try smaller files.';
  }

  return fallback;
}

export async function checkApiHealth(signal) {
  const startedAt = performance.now();
  const response = await api.get('/health', { signal });
  const latencyMs = Math.round(performance.now() - startedAt);

  return {
    ...response.data,
    latencyMs,
  };
}

export async function registerUser(payload) {
  const response = await api.post('/auth/register', payload);
  return response.data;
}

export async function verifyEmailOtp(payload) {
  const response = await api.post('/auth/verify-email', payload);
  return response.data;
}

export async function resendVerificationOtp(payload) {
  const response = await api.post('/auth/resend-otp', payload);
  return response.data;
}

export async function loginUser(payload) {
  const response = await api.post('/auth/login', payload);
  return response.data;
}

export async function logoutUser() {
  const response = await api.post('/auth/logout');
  return response.data;
}

export async function fetchCurrentUser() {
  const response = await api.get('/auth/me');
  return response.data;
}

export async function requestPasswordReset(payload) {
  const response = await api.post('/auth/forgot-password', payload);
  return response.data;
}

export async function confirmPasswordReset(payload) {
  const response = await api.post('/auth/reset-password', payload);
  return response.data;
}
