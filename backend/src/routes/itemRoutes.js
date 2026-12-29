import { Router } from 'express';
import {
  createItem,
  createUploadSignature,
  deleteItem,
  getDashboardSummary,
  getItemById,
  getMyItems,
  listItems,
  renewItem,
  updateItem,
} from '../controllers/itemController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  authenticatedApiLimiter,
  browseItemsLimiter,
  createItemLimiter,
  deleteItemLimiter,
  itemDetailsLimiter,
  searchItemsLimiter,
  updateItemLimiter,
  uploadSignatureRequestLimiter,
} from '../middleware/rateLimiters.js';
import {
  createItemSchema,
  listItemsQuerySchema,
  updateItemSchema,
  uploadSignatureSchema,
  validateBody,
  validateQuery,
} from '../utils/validation.js';

const router = Router();

router.use(requireAuth, authenticatedApiLimiter);

// Static routes before dynamic :id routes.
router.post(
  '/upload-signature',
  uploadSignatureRequestLimiter,
  validateBody(uploadSignatureSchema),
  createUploadSignature
);

router.get('/dashboard', browseItemsLimiter, getDashboardSummary);

router.get(
  '/my',
  browseItemsLimiter,
  searchItemsLimiter,
  validateQuery(listItemsQuerySchema),
  getMyItems
);

router.get(
  '/',
  browseItemsLimiter,
  searchItemsLimiter,
  validateQuery(listItemsQuerySchema),
  listItems
);

router.post('/', createItemLimiter, validateBody(createItemSchema), createItem);

router.get('/:id', itemDetailsLimiter, getItemById);
router.patch('/:id', updateItemLimiter, validateBody(updateItemSchema), updateItem);
router.post('/:id/renew', updateItemLimiter, renewItem);
router.delete('/:id', deleteItemLimiter, deleteItem);

export default router;
