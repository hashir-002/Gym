import { Router } from 'express';
import authenticate, { requireExpert } from '../../middleware/authenticate.js';
import {
  getConversations, approveRequest, getMessages, sendMessage,
} from '../../controllers/expertControllers/counselingController.js';

const router = Router();

router.get('/get-conversations', authenticate, requireExpert, getConversations);
router.patch('/approve-requests/:id', authenticate, requireExpert, approveRequest);
router.get('/get-messages/:id', authenticate, requireExpert, getMessages);
router.post('/send-message/:id', authenticate, requireExpert, sendMessage);

export default router;
