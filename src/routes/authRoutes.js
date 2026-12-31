import { Router } from 'express';
import { registerUser, registerExpert, registerAdmin, login, resetPassword } from '../controllers/authController.js';

const router = Router();

router.post('/register-user', registerUser);
router.post('/register-expert', registerExpert);
router.post('/register-admin', registerAdmin);
router.post('/login', login);
router.patch('/reset-password/:id', resetPassword);

export default router;
