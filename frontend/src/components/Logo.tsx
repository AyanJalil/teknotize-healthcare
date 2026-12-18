const Logo = ({ compact = false }: { compact?: boolean }) => (
  <span className="flex items-center gap-2.5">
    <svg viewBox="0 0 32 32" className="h-8 w-8 shrink-0" aria-hidden>
      <rect width="32" height="32" rx="8" className="fill-primary" />
      <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="#fff" />
    </svg>
    {!compact && (
      <span className="leading-tight">
        <span className="block text-sm font-bold text-black">Teknotize</span>
        <span className="block text-xs font-medium text-primary">Healthcare</span>
      </span>
    )}
  </span>
);

export default Logo;
