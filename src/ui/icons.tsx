/** Our own line icons, drawn on a 24 x 24 grid. */
const PATHS = {
  home: 'M3.5 11.5L12 4l8.5 7.5M6 10v10h4.5v-6h3v6H18V10',
  settings: 'M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h11M19 17h1M17 15v4',
  start: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.4v7.2l5.6-3.6z',
  results: 'M3 21h18M6 17v-5M12 17V4M18 17V9',
  quizzes: 'M6 5h12v16H6zM9 3h6v4H9zM9 12h6M9 16h4',
  questions: 'M4 4h16v13h-8l-5 4v-4H4zM12 7.5v6M9 10.5h6',
  courses: 'M12 6c-2-2-5-2-9-2v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2zM12 6v14',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  check: 'M4.5 12.5l5 5 10-11',
  cross: 'M6 6l12 12M18 6L6 18',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  refresh: 'M20 5v5h-5M4 19v-5h5M19 10a7.5 7.5 0 0 0-13-3M5 14a7.5 7.5 0 0 0 13 3',
  alert: 'M12 4L2.5 20h19zM12 10v4.5M12 17.4v.1',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
  flag: 'M5 21V4m0 1h11l-2.5 3.5L16 12H5',
  go: 'M9 5l7 7-7 7',
} as const;

export type IconName = keyof typeof PATHS;

/** A decoration. Always put text or an accessible name next to it. */
export function Icon({ name, class: extra = '' }: { name: IconName; class?: string }) {
  return (
    <svg class={`icon ${extra}`.trim()} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The ringed planet, used for the site mark and the profile picture. */
export function Planet({ background }: { background?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      {background && <rect width="48" height="48" fill={background} />}
      <circle cx="24" cy="24" r="11.5" fill="#ffc21a" stroke="#1b2142" stroke-width="1.5" />
      <path d="M14 20c6 2.5 14 2.5 20 0M14 28c6 2.5 14 2.5 20 0" fill="none" stroke="#ff7a1a" stroke-width="2.5" />
      <path
        d="M14 25.5C4 31 2 36 8 36c8 0 24-8 31-16 4-5 1-8-6-6"
        fill="none" stroke="#e6247f" stroke-width="3.5" stroke-linecap="round"
      />
      <circle cx="40" cy="9" r="3.5" fill="#10b4e0" />
      <circle cx="9" cy="13" r="1.8" fill="#1fb867" />
    </svg>
  );
}
