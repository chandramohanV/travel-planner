// The line icons of the design. Always decorative: the words next to them carry the meaning.
const SHAPES = {
  back: <path d="M15 5l-7 7 7 7" />,
  trips: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V4h6v3" />
    </>
  ),
  mic: (
    <>
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  paperclip: <path d="M20 11l-8 8a5 5 0 0 1-7-7l8-8a3.5 3.5 0 0 1 5 5l-8 8a1.8 1.8 0 0 1-3-3l7-7" />,
  search: <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  handle: <path d="M8 7h8M8 12h8M8 17h8" />,
  bed: <path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6" />,
  pin: (
    <>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  check: <path d="M5 13l4 4L19 7" />,
  alert: <path d="M12 4l9 16H3zM12 10v4M12 17v.5" />,
  train: (
    <>
      <rect x="6" y="3" width="12" height="14" rx="3" />
      <path d="M6 11h12M9 21l2-4M15 21l-2-4" />
    </>
  ),
  plane: <path d="M12 3v18M12 9l9 5M12 9l-9 5M9 21h6" />,
  car: <path d="M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v3M17 16v3" />,
  bus: <path d="M5 4h14v13H5zM5 11h14M8 17v3M16 17v3" />,
  boat: <path d="M4 14h16l-3 5H7zM12 3v11M12 4l6 8h-6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  flag: <path d="M6 21V4h12l-3 4 3 4H6" />,
  phoneSaved: (
    <>
      <rect x="7" y="2" width="10" height="20" rx="2" />
      <path d="M10 13l1.5 1.5L14.5 11" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  forward: <path d="M9 5l7 7-7 7" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  picture: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M4 17l5-5 4 4 3-3 4 4M15.5 9v.5" />
    </>
  ),
  other: <path d="M5 12h14M14 7l5 5-5 5" />,
};

export type IconName = keyof typeof SHAPES;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="icon"
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[name]}
    </svg>
  );
}
