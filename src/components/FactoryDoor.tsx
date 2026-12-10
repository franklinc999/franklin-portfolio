"use client";

import { useMotionOff } from "@/lib/useReducedMotion";

/** Four glass floors with desks that light up in turn: a small, still-readable picture of the control room. */
export function FactoryArt() {
  const still = useMotionOff();
  const floors = [200, 150, 100, 50];
  const desks = [
    [-30, 0],
    [12, -10],
    [26, 10],
  ];
  return (
    <svg className={`door-art${still ? " is-still" : ""}`} viewBox="0 0 220 260" aria-hidden="true" focusable="false">
      {floors.map((cy, f) => (
        <g key={cy}>
          <path
            d={`M110 ${cy - 38} L186 ${cy} L110 ${cy + 38} L34 ${cy} Z`}
            fill="rgba(120,170,220,0.06)"
            stroke="rgba(170,200,235,0.35)"
            strokeWidth="1"
          />
          <path d={`M34 ${cy} V${cy + 8} L110 ${cy + 46} L186 ${cy + 8} V${cy}`} fill="none" stroke="rgba(170,200,235,0.18)" />
          {desks.map(([dx, dy], d) => (
            <rect
              key={d}
              className="door-desk"
              style={{ animationDelay: `${(f * 3 + d) * 0.37}s` }}
              x={110 + dx - 7}
              y={cy + dy - 4}
              width="14"
              height="8"
              rx="2"
              transform={`rotate(-26 ${110 + dx} ${cy + dy})`}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}
