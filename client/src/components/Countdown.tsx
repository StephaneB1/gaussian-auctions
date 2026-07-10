import { useEffect, useState } from "react";
import { timeUntil } from "../lib/format.js";

export function Countdown({
  closesAt,
  onDone,
  inline,
}: {
  closesAt: string;
  onDone?: () => void;
  inline?: boolean;
}) {
  const [r, setR] = useState(() => timeUntil(closesAt));
  useEffect(() => {
    setR(timeUntil(closesAt));
    const id = setInterval(() => {
      const nr = timeUntil(closesAt);
      setR(nr);
      if (nr.done) {
        clearInterval(id);
        onDone?.();
      }
    }, 1000);
    return () => clearInterval(id);
    // onDone intentionally excluded — closesAt drives the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closesAt]);

  if (inline) {
    return <span className="seal-gavel">Gavel falls in {r.label}</span>;
  }

  return (
    <div className="countdown">
      <span className="time">{r.label}</span>
      <span className="lbl">until the gavel</span>
    </div>
  );
}
