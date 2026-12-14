import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createModelWorkQueue } from '../js/systems/model-work.js';

test('GPU work gets its own frame and foreground swaps beat the tree batch', () => {
  const queue = createModelWorkQueue(() => 0);
  const ran = [];
  queue.enqueue(() => ran.push('tree'), { background: true });
  queue.enqueue(() => ran.push('actor'));
  queue.enqueue(() => ran.push('texture'), { exclusive: true });
  queue.enqueue(() => ran.push('bench'));
  queue.drain(2, 10);
  assert.deepEqual(ran, ['actor']);
  queue.drain(2, 10);
  assert.deepEqual(ran, ['actor','texture']);
  queue.drain(2, 10);
  assert.deepEqual(ran, ['actor','texture','bench','tree']);
});

test('a slow job cannot drag the rest of the batch into the same frame', () => {
  let time = 0;
  const queue = createModelWorkQueue(() => time);
  for (let i = 0; i < 5; i++) queue.enqueue(() => { time += 3; });
  queue.drain(2, 4);
  assert.equal(time, 3);
  queue.drain(50, 2);
  assert.equal(time, 9);
  queue.drain(50, 3);
  assert.equal(time, 15);
});
