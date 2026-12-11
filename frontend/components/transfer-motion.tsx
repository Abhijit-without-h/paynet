"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";

function prefersStill(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Slides a new transfer in. Incoming arrives from the right, outgoing from the left. */
export function ArriveRow({
  play,
  incoming,
  children,
}: {
  play: boolean;
  incoming: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || !play || prefersStill()) return;
    const tween = gsap.fromTo(
      node,
      { x: incoming ? 48 : -48, autoAlpha: 0 },
      { x: 0, autoAlpha: 1, duration: 0.55, ease: "power3.out" },
    );
    return () => {
      tween.kill();
    };
  }, [play, incoming]);

  return <div ref={ref}>{children}</div>;
}

/** Slides the payment slip off before the receipt opens. */
export function leaveSlip(node: HTMLElement): Promise<void> {
  if (prefersStill()) return Promise.resolve();
  return new Promise((resolve) => {
    gsap.to(node, {
      x: 160,
      autoAlpha: 0,
      duration: 0.45,
      ease: "power3.in",
      onComplete: resolve,
    });
  });
}
