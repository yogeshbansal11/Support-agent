import { Router } from 'express';
import { getConversation, sendMessage } from '../controllers/chat.controller.js';
import { requireCustomer } from '../middleware/auth.middleware.js';
import { validateBody, validateParams } from '../middleware/validate.middleware.js';
import { chatMessageSchema, conversationIdSchema } from '../validators/chat.validator.js';

const router = Router();

router.use(requireCustomer); // the chat is for customers: staff have no orders to ask about

router.post('/', validateBody(chatMessageSchema), sendMessage);
router.get('/:id', validateParams(conversationIdSchema), getConversation);

export default router;
