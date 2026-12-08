import { Router } from 'express';
import { listMyRefunds } from '../controllers/refund.controller.js';
import { requireLogin } from '../middleware/auth.middleware.js';

const router = Router();

router.get('/', requireLogin, listMyRefunds);

export default router;
