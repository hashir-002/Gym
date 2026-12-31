import { Router } from 'express';
import authenticate from '../../middleware/authenticate.js';
import {
  requestConversation, sendMessage, getMessages, getConversations, getExperts,
} from '../../controllers/userControllers/counselingController.js';

const router = Router();

router.get('/get-experts', authenticate, getExperts);
router.post('/request-conversation', authenticate, requestConversation);
router.post('/send-message/:id', authenticate, sendMessage);
router.get('/get-messages/:id', authenticate, getMessages);
router.get('/get-conversations', authenticate, getConversations);

export default router;
