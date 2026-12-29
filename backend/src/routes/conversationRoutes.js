import { Router } from 'express';
import {
  blockParticipant,
  clearConversation,
  createOrGetConversation,
  deleteMessage,
  editMessage,
  getConversationById,
  getUnreadMessageCount,
  listConversations,
  listMessages,
  markConversationRead,
  reportConversationAbuse,
  sendFirstMessage,
  sendMessage,
  unblockParticipant,
} from '../controllers/conversationController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  abuseReportLimiter,
  authenticatedApiLimiter,
  createConversationLimiter,
  sendMessageConversationLimiter,
  sendMessageUserLimiter,
} from '../middleware/rateLimiters.js';
import {
  abuseReportSchema,
  createConversationSchema,
  editMessageSchema,
  sendFirstMessageSchema,
  sendMessageSchema,
  validateBody,
} from '../utils/validation.js';

const router = Router();

router.use(requireAuth, authenticatedApiLimiter);

// Static routes before dynamic :id routes
router.get('/unread-count', getUnreadMessageCount);
router.get('/', listConversations);
router.post('/', createConversationLimiter, validateBody(createConversationSchema), createOrGetConversation);
router.post(
  '/messages',
  createConversationLimiter,
  sendMessageUserLimiter,
  validateBody(sendFirstMessageSchema),
  sendFirstMessage
);

router.get('/:id', getConversationById);
router.get('/:id/messages', listMessages);
router.post(
  '/:id/messages',
  sendMessageUserLimiter,
  sendMessageConversationLimiter,
  validateBody(sendMessageSchema),
  sendMessage
);
router.patch('/:id/messages/:messageId', validateBody(editMessageSchema), editMessage);
router.delete('/:id/messages/:messageId', deleteMessage);
router.post('/:id/clear', clearConversation);
router.patch('/:id/read', markConversationRead);
router.post('/:id/block', blockParticipant);
router.delete('/:id/block', unblockParticipant);
router.post('/:id/report', abuseReportLimiter, validateBody(abuseReportSchema), reportConversationAbuse);

export default router;
