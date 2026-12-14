import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createModelFrameSlot, createModelWorkQueue } from '../js/systems/model-work.js';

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

test('one job gets the idle slot; a busy browser still makes bounded progress', () => {
  let time = 0;
  const now = () => time;
  const queue = createModelWorkQueue(now);
  const callbacks = [], ran = [];
  const frame = createModelFrameSlot(queue, now, (run, options) => callbacks.push({ run, ...options }));
  queue.enqueue(() => ran.push('upload'));
  queue.enqueue(() => ran.push('swap'));
  frame(0.75);
  frame(0.75);
  assert.equal(callbacks.length, 1);
  assert.equal(callbacks[0].timeout, 50);
  callbacks.shift().run({ timeRemaining: () => 0.5 });
  assert.deepEqual(ran, []);
  time = 16;
  frame(0.75);
  assert.equal(callbacks[0].timeout, 34);
  time = 50;
  callbacks.shift().run({ timeRemaining: () => 0 });
  assert.deepEqual(ran, ['upload']);
  frame(0.75);
  callbacks.shift().run({ timeRemaining: () => 5 });
  assert.deepEqual(ran, ['upload','swap']);
  frame(0.75);
  assert.equal(callbacks.length, 0);
});
