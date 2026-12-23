import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const src = readFileSync(new URL('../js/systems/winter-pantry.js', import.meta.url), 'utf8');
const { WINTER_PANTRY_GOAL, pantryProgress, crossedPantryMilestone, pantryMilestoneMessage, pantryFoodValue } =
  await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

test('winter pantry is a 60-snack soft goal with stable progress', () => {
  assert.equal(WINTER_PANTRY_GOAL, 60);
  assert.deepEqual(pantryProgress(-4), { stored: 0, goal: 60, complete: false });
  assert.deepEqual(pantryProgress(60.8), { stored: 60, goal: 60, complete: true });
  assert.equal(pantryProgress(Infinity).stored, 0);
});

test('only newly crossed pantry milestones celebrate, including premium food jumps', () => {
  assert.equal(crossedPantryMilestone(14, 15), 15);
  assert.equal(crossedPantryMilestone(28, 31), 30);
  assert.equal(crossedPantryMilestone(44, 47), 45);
  assert.equal(crossedPantryMilestone(59, 62), 60);
  assert.equal(crossedPantryMilestone(60, 63), null);
  assert.match(pantryMilestoneMessage(60), /READY/);
});
test('prepared food rewards the extra effort while nuts keep their original value', () => {
  assert.deepEqual(['acorn', 'peanut', 'pretzel', 'sandwich', 'popcorn', 'croissant'].map(pantryFoodValue),
    [1, 1, 2, 2, 2, 3]);
});

test('HUD and food bury path expose the same existing pantry goal', () => {
  const hud = readFileSync(new URL('../js/ui/hud.js', import.meta.url), 'utf8');
  const food = readFileSync(new URL('../js/systems/food.js', import.meta.url), 'utf8');
  assert.match(hud, /winter pantry/i);
  assert.match(hud, /meter\.max = pantry\.goal/);
  assert.match(food, /crossedPantryMilestone\(previousStash, S\.stash\)/);
});
