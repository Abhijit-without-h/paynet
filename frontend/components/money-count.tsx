"use client";

import { useEffect, useRef, useState } from "react";
import { animate } from "motion";
import { formatPaise } from "@/lib/format";
import { SimStamp } from "@/components/money";

function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Counts the rupee figure when the balance changes. The first paint stays put. */
export function MoneyCount({
  paise,
  className = "",
}: {
  paise: number;
  className?: string;
}) {
  const [shown, setShown] = useState(paise);
  const from = useRef(paise);

  useEffect(() => {
    const start = from.current;
    if (start === paise || prefersStill()) {
      from.current = paise;
      setShown(paise);
      return;
    }
    const controls = animate(start, paise, {
      duration: 0.7,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (value) => {
        const next = Math.round(value);
        from.current = next;
        setShown(next);
      },
      onComplete: () => {
        from.current = paise;
        setShown(paise);
      },
    });
    return () => controls.stop();
  }, [paise]);

  return (
    <span className={`inline-flex items-baseline gap-3 ${className}`}>
      <span className="sr-only">{formatPaise(paise)}</span>
      <span aria-hidden="true" className="tabular-nums">
        {formatPaise(shown)}
      </span>
      <SimStamp className="translate-y-[-4px]" />
    </span>
  );
}
