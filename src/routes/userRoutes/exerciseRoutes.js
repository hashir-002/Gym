import { Router } from 'express';
import authenticate from '../../middleware/authenticate.js';
import {
  createWorkoutDay, updateWorkoutDay, deleteWorkoutDay, getWorkoutDays,
  getExercises, getWorkoutExercises, createWorkoutExercise, updateExercise, deleteExercise,
  workoutError,
} from '../../controllers/userControllers/exerciseController.js';

const router = Router();

router.post('/create-workout-days', authenticate, createWorkoutDay);
router.patch('/update-workout-day/:id', authenticate, updateWorkoutDay);
router.delete('/delete-workout-day/:id', authenticate, deleteWorkoutDay);
router.get('/get-workout-days', authenticate, getWorkoutDays);

router.get('/get-exercises', authenticate, getExercises);
router.get('/get-workout-exercises', authenticate, getWorkoutExercises);
router.post('/create-workout-exercise', authenticate, createWorkoutExercise);
router.patch('/update-exercise/:id', authenticate, updateExercise);
router.delete('/delete-exercise/:id', authenticate, deleteExercise);

router.use(workoutError);

export default router;
