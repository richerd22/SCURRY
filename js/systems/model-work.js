export function createModelWorkQueue(now) {
  const queues = [[], []];
  const heads = [0, 0];
  const next = () => heads[0] < queues[0].length ? 0 : heads[1] < queues[1].length ? 1 : -1;
  return {
    hasWork: () => next() >= 0,
    enqueue(run, { background = false, exclusive = false } = {}) {
      queues[Number(background)].push({ run, exclusive });
    },
    drain(budgetMs, maxJobs) {
      const start = now();
      for (let n = 0; n < maxJobs; n++) {
        const i = next();
        if (i < 0) break;
        const task = queues[i][heads[i]];
        if (n > 0 && (task.exclusive || now() - start >= budgetMs)) break;
        queues[i][heads[i]++] = undefined;
        if (heads[i] === queues[i].length) {
          queues[i].length = 0;
          heads[i] = 0;
        }
        task.run();
        if (task.exclusive) break;
      }
    },
  };
}

export function createModelFrameSlot(work, now, requestIdle) {
  let idleScheduled = false;
  let waitingSince;
  return (budget) => {
    if (idleScheduled || !work.hasWork()) return;
    waitingSince ??= now();
    const run = (deadline) => {
      idleScheduled = false;
      if (deadline && deadline.timeRemaining() < budget && now() - waitingSince < 50) return;
      waitingSince = undefined;
      work.drain(budget, 1);
    };
    if (requestIdle) {
      idleScheduled = true;
      requestIdle(run, { timeout: Math.max(1, 50 - (now() - waitingSince)) });
    } else {
      run();
    }
  };
}
