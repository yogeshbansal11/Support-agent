import { Router } from 'express';
import { getOrder, listOrders } from '../controllers/order.controller.js';
import { requestRefund } from '../controllers/refund.controller.js';
import { requireLogin } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { refundRequestSchema } from '../validators/refund.validator.js';

const router = Router();

router.get('/', requireLogin, listOrders);
router.get('/:orderNumber', requireLogin, getOrder);
router.post('/:orderNumber/refunds', requireLogin, validateBody(refundRequestSchema), requestRefund);

export default router;
