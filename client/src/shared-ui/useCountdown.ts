import { useEffect, useState } from 'react';

/** Percentage of time remaining (100 -> 0) until `deadlineTimestamp`, ticking every 200ms. */
export function useCountdownPercent(deadlineTimestamp: number | null, totalMs: number): number {
  const [percent, setPercent] = useState(100);

  useEffect(() => {
    if (!deadlineTimestamp) {
      setPercent(100);
      return;
    }
    const tick = () => {
      const remaining = deadlineTimestamp - Date.now();
      setPercent(Math.max(0, Math.min(100, (remaining / totalMs) * 100)));
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [deadlineTimestamp, totalMs]);

  return percent;
}
