import axios from 'axios';
import { api } from './api.js';

export async function fetchItems(params = {}, signal) {
  const response = await api.get('/items', { params, signal });
  return response.data;
}

export async function fetchMyItems(params = {}, signal) {
  const response = await api.get('/items/my', { params, signal });
  return response.data;
}

export async function fetchDashboardSummary(signal) {
  const response = await api.get('/items/dashboard', { signal });
  return response.data;
}

export async function fetchItemById(id, signal) {
  const response = await api.get(`/items/${id}`, { signal });
  return response.data;
}

export async function requestUploadSignatures(count = 1) {
  const response = await api.post('/items/upload-signature', { count });
  return response.data;
}

// Uploads directly to Cloudinary over HTTPS without going through the Express server.
export async function uploadFileToCloudinary({
  uploadUrl,
  apiKey,
  signatureData,
  file,
  onProgress,
}) {
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', apiKey);
  form.append('timestamp', String(signatureData.timestamp));
  form.append('signature', signatureData.signature);
  form.append('folder', signatureData.folder);
  form.append('public_id', signatureData.publicIdParam);
  form.append('allowed_formats', signatureData.allowedFormats.join(','));
  form.append('overwrite', 'false');

  if (signatureData.uploadPreset) {
    form.append('upload_preset', signatureData.uploadPreset);
  }

  const response = await axios.post(uploadUrl, form, {
    timeout: 60000,
    onUploadProgress(event) {
      if (typeof onProgress === 'function' && event.total) {
        onProgress(Math.round((event.loaded * 100) / event.total));
      }
    },
  });

  return {
    publicId: signatureData.publicId,
    url: response.data?.secure_url || '',
  };
}

export async function createItemReport(payload, idempotencyKey) {
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  const response = await api.post('/items', payload, { headers });
  return response.data;
}

export async function updateItemReport(id, payload) {
  const response = await api.patch(`/items/${id}`, payload);
  return response.data;
}

export async function renewItemReport(id) {
  const response = await api.post(`/items/${id}/renew`);
  return response.data;
}

export async function deleteItemReport(id) {
  const response = await api.delete(`/items/${id}`);
  return response.data;
}
