import { Router } from 'express';
import authenticate from '../../middleware/authenticate.js';
import { getProfile, updateProfile, getOverview } from '../../controllers/userControllers/profileController.js';

const router = Router();

router.get('/get-profile', authenticate, getProfile);
router.patch('/update-profile', authenticate, updateProfile);
router.get('/get-overview', authenticate, getOverview);

export default router;
