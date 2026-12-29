import { Router } from 'express';
import {
  getAdminStats,
  listAbuseReports,
  listAllItemsAdmin,
  listAuditLogs,
  listUsers,
  moderateItem,
  reviewAbuseReport,
  updateUserStatus,
} from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';
import { adminApiLimiter } from '../middleware/rateLimiters.js';
import {
  adminAbuseReviewSchema,
  adminModerateItemSchema,
  adminUserStatusSchema,
  validateBody,
} from '../utils/validation.js';

const router = Router();

router.use(requireAuth, requireRole('admin'), adminApiLimiter);

router.get('/stats', getAdminStats);
router.get('/users', listUsers);
router.patch('/users/:id/status', validateBody(adminUserStatusSchema), updateUserStatus);
router.get('/items', listAllItemsAdmin);
router.patch('/items/:id/moderate', validateBody(adminModerateItemSchema), moderateItem);
router.get('/abuse-reports', listAbuseReports);
router.patch('/abuse-reports/:id', validateBody(adminAbuseReviewSchema), reviewAbuseReport);
router.get('/audit-logs', listAuditLogs);

export default router;
