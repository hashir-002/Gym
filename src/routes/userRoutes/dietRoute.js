import { Router } from 'express';
import authenticate from '../../middleware/authenticate.js';
import {
  getNutritionalTargets, setNutritionalTargets, updateNutritionalTarget, deleteNutritionalTarget,
  getNutritionDailyLogs, createNutritionalLog, addMeal, updateNutritionLog, deleteNutritionLog,
  dietError,
} from '../../controllers/userControllers/dietController.js';

const router = Router();

router.get('/get-nutritional-targets', authenticate, getNutritionalTargets);
router.post('/set-nutritional-targets', authenticate, setNutritionalTargets);
router.patch('/update-nutritional-target/:id', authenticate, updateNutritionalTarget);
router.delete('/delete-nutritional-target/:id', authenticate, deleteNutritionalTarget);

router.get('/get-nutrition-daily-logs', authenticate, getNutritionDailyLogs);
router.post('/add-meal', authenticate, addMeal);
router.post('/create-nutritional-log', authenticate, createNutritionalLog);
router.patch('/update-nutrition-log/:id', authenticate, updateNutritionLog);
router.delete('/delete-nutrition-log/:id', authenticate, deleteNutritionLog);

router.use(dietError);

export default router;
