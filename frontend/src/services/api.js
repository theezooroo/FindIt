import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

export const api = axios.create({
  baseURL,
  timeout: 10000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export async function checkApiHealth(signal) {
  const startedAt = performance.now();
  const response = await api.get('/health', { signal });
  const latencyMs = Math.round(performance.now() - startedAt);

  return {
    ...response.data,
    latencyMs,
  };
}

