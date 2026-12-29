import { api } from './api.js';

// Private Messaging
export const fetchUnreadMessageCount = async (signal) =>
  (await api.get('/conversations/unread-count', { signal })).data;

export const fetchConversations = async (params = {}, signal) =>
  (await api.get('/conversations', { params, signal })).data;

export const createOrGetConversation = async (itemOrPayload) => {
  const payload =
    typeof itemOrPayload === 'string' ? { itemId: itemOrPayload } : itemOrPayload;
  return (await api.post('/conversations', payload)).data;
};

export const fetchConversationById = async (id, signal) =>
  (await api.get(`/conversations/${id}`, { signal })).data;

export const fetchConversationMessages = async (id, params = {}, signal) =>
  (await api.get(`/conversations/${id}/messages`, { params, signal })).data;

export const sendConversationMessage = async (id, payload) =>
  (await api.post(`/conversations/${id}/messages`, payload)).data;

export const sendFirstConversationMessage = async (payload) =>
  (await api.post('/conversations/messages', payload)).data;

export const editConversationMessage = async (id, messageId, payload) =>
  (await api.patch(`/conversations/${id}/messages/${messageId}`, payload)).data;

export const deleteConversationMessage = async (id, messageId, scope = 'me') =>
  (await api.delete(`/conversations/${id}/messages/${messageId}`, { params: { scope } })).data;

export const clearConversationHistory = async (id) =>
  (await api.post(`/conversations/${id}/clear`)).data;

export const markConversationRead = async (id) =>
  (await api.patch(`/conversations/${id}/read`)).data;

export const blockConversationUser = async (id) =>
  (await api.post(`/conversations/${id}/block`)).data;

export const unblockConversationUser = async (id) =>
  (await api.delete(`/conversations/${id}/block`)).data;

export const reportConversationAbuse = async (id, payload) =>
  (await api.post(`/conversations/${id}/report`, payload)).data;

// Notifications
export const fetchNotifications = async (params = {}, signal) =>
  (await api.get('/notifications', { params, signal })).data;

export const fetchUnreadCount = async (signal) =>
  (await api.get('/notifications/unread-count', { signal })).data;

export const markNotificationAsRead = async (id) =>
  (await api.patch(`/notifications/${id}/read`)).data;

export const markAllNotificationsAsRead = async () =>
  (await api.patch('/notifications/read-all')).data;

// Administration
export const fetchAdminStats = async (signal) =>
  (await api.get('/admin/stats', { signal })).data;

export const fetchAdminUsers = async (params = {}, signal) =>
  (await api.get('/admin/users', { params, signal })).data;

export const updateAdminUserStatus = async (id, payload) =>
  (await api.patch(`/admin/users/${id}/status`, payload)).data;

export const fetchAdminItems = async (params = {}, signal) =>
  (await api.get('/admin/items', { params, signal })).data;

export const moderateAdminItem = async (id, payload) =>
  (await api.patch(`/admin/items/${id}/moderate`, payload)).data;

export const fetchAdminAbuseReports = async (params = {}, signal) =>
  (await api.get('/admin/abuse-reports', { params, signal })).data;

export const reviewAdminAbuseReport = async (id, payload) =>
  (await api.patch(`/admin/abuse-reports/${id}`, payload)).data;

export const fetchAdminAuditLogs = async (params = {}, signal) =>
  (await api.get('/admin/audit-logs', { params, signal })).data;
