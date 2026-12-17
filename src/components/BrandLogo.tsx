import { useId } from 'react';

export function BrandLogo({
  size = 36,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const gradId = useId();

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`.trim()}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="12" fill={`url(#${gradId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="42.5"
        height="42.5"
        rx="11.25"
        stroke="white"
        strokeOpacity="0.25"
        strokeWidth="1.5"
      />
      <circle cx="24" cy="14.5" r="5.5" fill="#ECFDF5" />
      <path d="M24 11.7V17.3" stroke="#059669" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="11" y="16.5" width="26" height="19.5" rx="5" fill="#0B162C" stroke="#FFFFFF" strokeWidth="1.6" />
      <path
        d="M15.5 29.5L19.5 25.5L22.5 28L26.5 23.5"
        stroke="#34D399"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="27" y="23.25" width="11" height="6" rx="3" fill="#FFFFFF" />
      <circle cx="30.2" cy="26.25" r="1.4" fill="#059669" />
    </svg>
  );
}
