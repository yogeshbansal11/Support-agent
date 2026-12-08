import { Router } from 'express';
import { login, logout, me } from '../controllers/auth.controller.js';
import { requireLogin } from '../middleware/auth.middleware.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { loginSchema } from '../validators/auth.validator.js';

const router = Router();

router.post('/login', validateBody(loginSchema), login);
router.post('/logout', logout);
router.get('/me', requireLogin, me);

export default router;
