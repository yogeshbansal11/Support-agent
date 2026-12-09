// Every URL of the API starts here.
import { Router } from 'express';
import authRoutes from './auth.routes.js';
import chatRoutes from './chat.routes.js';
import orderRoutes from './order.routes.js';
import refundRoutes from './refund.routes.js';
import staffRoutes from './staff.routes.js';

const router = Router();

router.use('/', authRoutes); //            /api/login, /api/logout, /api/me
router.use('/orders', orderRoutes); //     /api/orders/...
router.use('/refunds', refundRoutes); //   /api/refunds
router.use('/staff', staffRoutes); //      /api/staff/...
router.use('/chat', chatRoutes); //        /api/chat, /api/chat/:id

export default router;
