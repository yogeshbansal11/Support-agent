import { Router } from 'express';
import { approveRefund, listPendingRefunds, rejectRefund } from '../controllers/refund.controller.js';
import { requireStaff } from '../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../middleware/validate.middleware.js';
import { decisionSchema, refundIdSchema } from '../validators/refund.validator.js';

const router = Router();

router.use(requireStaff); // every route in this file is for staff only

router.get('/refunds', listPendingRefunds);
router.post('/refunds/:id/approve', validateParams(refundIdSchema), validateBody(decisionSchema), approveRefund);
router.post('/refunds/:id/reject', validateParams(refundIdSchema), validateBody(decisionSchema), rejectRefund);

export default router;
