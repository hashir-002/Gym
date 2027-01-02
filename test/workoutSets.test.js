import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import Workout from '../src/models/WorkoutExercise.js';
import WorkoutDay from '../src/models/WorkoutDay.js';
import Exercise from '../src/models/Exercise.js';
import { createWorkoutExercise, updateExercise } from '../src/controllers/userControllers/exerciseController.js';
import routes from '../src/routes/userRoutes/exerciseRoutes.js';

const plan = {target_set: 3, target_reps: 8, target_weight: [12.5, 15, 17.5]};
const actual = {actual_sets: 3, actual_reps: [8, 8, 6], actual_weight: [10, 12, 15]};
const user = { _id: new mongoose.Types.ObjectId() };
const id = new mongoose.Types.ObjectId();
const req = body => ({ user, params: { id }, body, app: {get: () => undefined} });
const res = {status(code) {assert.equal(code, 201); return this;}, json: doc => doc.toObject()};

test('create and edit routes use ordered sets and independent counts', async t => {
  assert.ok(routes.stack.some(layer => layer.route?.path === '/create-workout-exercise'));
  t.mock.method(WorkoutDay, 'exists', async () => true);
  t.mock.method(Exercise, 'exists', async () => true);
  t.mock.method(Workout.collection, 'insertOne', async doc => ({insertedId:doc._id}));
  const created = await createWorkoutExercise(req({...plan, wourkoutDay_id: id, exercise_id: id, workout_date: '2027-01-01'}), res);
  assert.deepEqual(created.target_weight, plan.target_weight);
  assert.equal(created.target_reps, 8);
  assert.equal(created.actual_sets, null);
  assert.equal(created.actual_reps, null);
  assert.equal(created.actual_weight, null);

  t.mock.method(Workout, 'findOne', async filter => {
    assert.deepEqual(filter, { _id:id, user_id:user._id });
    return Workout.hydrate({...created, ...actual});
  });
  t.mock.method(Workout.collection, 'updateOne', async () => ({matchedCount:1}));
  const updated = await updateExercise(req({actual_sets:2, actual_reps:[8,6], actual_weight:[0,12.5]}),res);
  assert.equal(updated.target_set,3);
  assert.deepEqual(updated.actual_reps,[8,6]);
  assert.deepEqual(updated.actual_weight,[0,12.5]);
  const changed = await updateExercise(req({target_set:2, target_weight:[5,10]}),res);
  assert.deepEqual(changed.actual_weight,actual.actual_weight);
  assert.deepEqual(changed.actual_reps,actual.actual_reps);
  await assert.rejects(updateExercise(req({actual_sets:1}),res), /one entry per set/);
  await assert.rejects(updateExercise(req({target_set:1}),res), /one entry per set/);
  const bad = {status: code => ({json: () => code})};
  for (const body of [{target_reps:[8,8,8]}, {actual_weight:[false,1,2]}, {actual_reps:[8,null,3]}]) {
    assert.equal(await updateExercise(req(body),bad),400);
  }
});

test('legacy scalar records expand on read and migrate when edited', async t => {
  const old = Workout.hydrate({_id:id, ...plan, target_weight:12.5, actual_sets:2, actual_reps:8, actual_weight:10});
  assert.deepEqual(old.toJSON().target_weight,[12.5,12.5,12.5]);
  assert.deepEqual(old.toJSON().actual_reps,[8,8]);
  assert.deepEqual(old.toJSON().actual_weight,[10,10]);
  let changes;
  t.mock.method(Workout.collection, 'updateOne', async (_, patch) => {
    changes = patch.$set;
    return {matchedCount:1};
  });
  old.actual_reps = [8,6];
  await old.save();
  assert.deepEqual(changes.target_weight,[12.5,12.5,12.5]);
  assert.deepEqual(changes.actual_reps,[8,6]);
  assert.deepEqual(changes.actual_weight,[10,10]);
});

test('validates complete arrays, whole reps, fractional weights and skipped sets', async () => {
  await new Workout({...plan, ...actual}).validate();
  await new Workout({...plan, actual_sets:0, actual_reps:[], actual_weight:[]}).validate();
  for (const invalid of [
    {target_weight:[1]}, {target_weight:[1,2,-1]}, {target_reps:0}, {target_set:0},
    {actual_reps:[8,7.5,6]}, {actual_reps:[8,-1,6]}, {actual_weight:[1,2]},
    {actual_weight:[1,2,Infinity]}, {actual_sets:null}, {actual_sets:1.5},
    {actual_reps:null}, {actual_weight:null}, {actual_sets:101},
  ]) {
    await assert.rejects(new Workout({...plan,...actual,...invalid}).validate(), {name:'ValidationError'});
  }
});
