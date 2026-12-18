interface CoinIconProps {
  className?: string;
}

export function CoinIcon({className = 'w-5 h-5'}: CoinIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" fill="#F59E0B" />
      <circle cx="12" cy="12" r="7.5" fill="#FBBF24" stroke="#D97706" strokeWidth="1" />
      <path
        d="M12.75 7.5v6.45a2.15 2.15 0 1 1-1.6-2.08v-1.78a3.85 3.85 0 1 0 3.25 3.8V10.1a4.2 4.2 0 0 0 2.35.72V9.18a2.65 2.65 0 0 1-2.35-1.68h-1.65Z"
        fill="#78350F"
      />
    </svg>
  );
}
