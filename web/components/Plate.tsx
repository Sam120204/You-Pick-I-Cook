/** Hand-drawn style plate of tomato and egg, drawn in SVG so there are no image licensing questions. */
export function Plate() {
  return (
    <svg className="plate" viewBox="0 0 320 180" role="img" aria-label="A plate of tomato and egg stir-fry">
      <ellipse cx="160" cy="98" rx="150" ry="70" fill="#fffaf0" stroke="#2b2118" strokeWidth="2" />
      <ellipse cx="160" cy="98" rx="112" ry="50" fill="none" stroke="#cdbb9c" strokeWidth="1.5" />
      <g stroke="#2b2118" strokeWidth="1.5">
        <path d="M92 96c10-22 36-26 52-14 8-16 34-18 46-4 16-8 38 2 40 22-4 18-26 24-40 18-12 14-40 14-52 2-18 8-44-6-46-24z" fill="#f3c742" />
        <path d="M118 88c8-10 22-10 28 0-6 10-20 12-28 0z" fill="#c8402c" />
        <path d="M160 104c8-12 24-12 30 0-6 12-22 12-30 0z" fill="#c8402c" />
        <path d="M188 84c6-8 18-8 22 2-6 8-16 8-22-2z" fill="#d4532f" />
        <path d="M132 112c6-8 18-8 22 0-6 8-16 8-22 0z" fill="#d4532f" />
      </g>
      <g fill="#4d7a3a">
        <circle cx="150" cy="86" r="3" />
        <circle cx="178" cy="98" r="2.5" />
        <circle cx="124" cy="104" r="2.5" />
        <circle cx="204" cy="94" r="3" />
      </g>
      <path d="M262 40l40-30M270 46l40-30" stroke="#2b2118" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
