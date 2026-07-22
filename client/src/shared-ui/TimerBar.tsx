import { useCountdownPercent } from './useCountdown';

export function TimerBar({ deadlineTimestamp, totalMs }: { deadlineTimestamp: number | null; totalMs: number }) {
  const percent = useCountdownPercent(deadlineTimestamp, totalMs);
  return (
    <div className="timer-bar">
      <div style={{ width: `${percent}%` }} />
    </div>
  );
}
