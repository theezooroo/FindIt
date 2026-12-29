export const openApiSpec = Object.freeze({
  openapi: '3.0.3',
  info: {
    title: 'FindIt API',
    version: '2.0.0',
    description:
      'Smart Campus Lost & Found Management System REST API. Private messaging replaces the former claim workflow. All private endpoints use Bearer JWT access tokens; refresh tokens use HttpOnly cookies.',
  },
  servers: [{ url: '/api', description: 'API base path' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      cronAuth: { type: 'http', scheme: 'bearer' },
    },
  },
  paths: {
    '/health': { get: { summary: 'API and MongoDB health status', tags: ['System'] } },
    '/auth/register': { post: { summary: 'Start email OTP registration', tags: ['Auth'] } },
    '/auth/verify-email': { post: { summary: 'Verify 6-digit email OTP', tags: ['Auth'] } },
    '/auth/resend-otp': { post: { summary: 'Resend OTP (60s cooldown)', tags: ['Auth'] } },
    '/auth/login': { post: { summary: 'Authenticate and issue tokens', tags: ['Auth'] } },
    '/auth/refresh': { post: { summary: 'Rotate refresh cookie and issue new access JWT', tags: ['Auth'] } },
    '/auth/logout': { post: { summary: 'Revoke session and clear refresh cookie', tags: ['Auth'] } },
    '/auth/me': { get: { summary: 'Get authenticated user profile', tags: ['Auth'], security: [{ bearerAuth: [] }] } },
    '/auth/forgot-password': { post: { summary: 'Request password reset link', tags: ['Auth'] } },
    '/auth/reset-password': { post: { summary: 'Reset password and revoke all sessions', tags: ['Auth'] } },
    '/items/upload-signature': { post: { summary: 'Issue 1–5 signed Cloudinary upload parameters', tags: ['Items'], security: [{ bearerAuth: [] }] } },
    '/items/dashboard': { get: { summary: 'Get real campus open Lost/Found counts and recent non-expired open reports', tags: ['Items'], security: [{ bearerAuth: [] }] } },
    '/items/my': { get: { summary: 'List caller reports with expiry metadata and conversation counts', tags: ['Items'], security: [{ bearerAuth: [] }] } },
    '/items': {
      get: { summary: 'Browse non-expired open items (type, category, location, q, dates, pagination)', tags: ['Items'], security: [{ bearerAuth: [] }] },
      post: { summary: 'Create lost or found report (30-day open retention; supports Idempotency-Key)', tags: ['Items'], security: [{ bearerAuth: [] }] },
    },
    '/items/{id}': {
      get: { summary: 'Get item details with myConversationId, canMessage, conversationCount and expiry metadata', tags: ['Items'], security: [{ bearerAuth: [] }] },
      patch: { summary: 'Update owned item or mark resolved (retains 7 days, notifies participants)', tags: ['Items'], security: [{ bearerAuth: [] }] },
      delete: { summary: 'Delete owned item, preserve text-only conversation snapshots, and clean up Cloudinary images', tags: ['Items'], security: [{ bearerAuth: [] }] },
    },
    '/items/{id}/renew': {
      post: { summary: 'Renew unresolved owned report for another 30 days', tags: ['Items'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/unread-count': { get: { summary: 'Total unread message count across active conversations', tags: ['Messaging'], security: [{ bearerAuth: [] }] } },
    '/conversations': {
      get: { summary: 'List non-empty unified user-to-user conversations (one inbox entry per person; optional ?itemId filter)', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
      post: { summary: 'Open existing unified conversation or return non-persistent draft metadata (never creates empty conversations)', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/messages': {
      post: { summary: 'Create/reopen canonical pairKey conversation atomically when sending the first valid message ({ itemId, text, attachItem?, clientMessageId? })', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/{id}': { get: { summary: 'Get unified conversation metadata (resolves canonical or legacyConversationIds; participants only)', tags: ['Messaging'], security: [{ bearerAuth: [] }] } },
    '/conversations/{id}/messages': {
      get: { summary: 'Get paginated visible text and item_reference messages (respects per-user clearedAt and deletedFor) with dynamically hydrated replyTo targets', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
      post: { summary: 'Send text or item_reference message ({ text, itemId?, replyToMessageId?, clientMessageId? }; independent of item lifecycle)', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/{id}/messages/{messageId}': {
      patch: { summary: 'Edit sender-owned text message within 15 minutes (no history kept, does not extend retention)', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
      delete: { summary: 'Delete message (?scope=me anytime for requester; ?scope=everyone sender-only within 1 hour, scrubs text/itemRef/replyTo)', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/{id}/clear': {
      post: { summary: 'Clear conversation history only for requesting participant via O(1) clearedAt cutoff (does not extend retention)', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/{id}/read': { patch: { summary: 'Mark incoming messages read and reset unread count', tags: ['Messaging'], security: [{ bearerAuth: [] }] } },
    '/conversations/{id}/block': {
      post: { summary: 'Block the other conversation participant', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
      delete: { summary: 'Unblock the other conversation participant', tags: ['Messaging'], security: [{ bearerAuth: [] }] },
    },
    '/conversations/{id}/report': { post: { summary: 'Submit abuse report with optional single message excerpt (30-day evidence TTL)', tags: ['Messaging'], security: [{ bearerAuth: [] }] } },
    '/notifications': { get: { summary: 'List recipient notifications (with relatedConversation / relatedItem)', tags: ['Notifications'], security: [{ bearerAuth: [] }] } },
    '/notifications/unread-count': { get: { summary: 'Get unread notification count', tags: ['Notifications'], security: [{ bearerAuth: [] }] } },
    '/notifications/read-all': { patch: { summary: 'Mark all recipient notifications read', tags: ['Notifications'], security: [{ bearerAuth: [] }] } },
    '/notifications/{id}/read': { patch: { summary: 'Mark single notification read', tags: ['Notifications'], security: [{ bearerAuth: [] }] } },
    '/admin/stats': { get: { summary: 'Admin KPIs (totalUsers, openLostItems, openFoundItems, openAbuseReports), report status breakdown, category counts, and recent audit logs', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/users': { get: { summary: 'Search and paginate users', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/users/{id}/status': { patch: { summary: 'Suspend/reactivate user (revokes sessions)', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/items': { get: { summary: 'Browse all reports including hidden/expired', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/items/{id}/moderate': { patch: { summary: 'Hide, unhide, resolve or expire report with audit reason', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/abuse-reports': { get: { summary: 'List submitted abuse reports and time-limited single-message excerpts only', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/abuse-reports/{id}': { patch: { summary: 'Mark abuse report reviewed or dismissed with audit log', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/admin/audit-logs': { get: { summary: 'Paginated admin audit logs', tags: ['Admin'], security: [{ bearerAuth: [] }] } },
    '/internal/cleanup': {
      get: { summary: 'Vercel Cron-compatible retention sweep & Cloudinary reconciliation (Bearer CRON_SECRET / CLEANUP_CRON_SECRET)', tags: ['Internal'], security: [{ cronAuth: [] }] },
      post: { summary: 'External cron/manual retention sweep & Cloudinary reconciliation (Bearer CLEANUP_CRON_SECRET / CRON_SECRET)', tags: ['Internal'], security: [{ cronAuth: [] }] },
    },
  },
});
