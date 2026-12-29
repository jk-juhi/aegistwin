export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight text-white">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 2 4 7v8c0 7.5 5 13 12 15 7-2 12-7.500 12-15V7L16 2Z" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinejoin="round" />
        <path d="M9 18h4l2-6 3 10 2-6h3" fill="none" stroke="#a78bfa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>AEGIS<span className="text-brand-400">TWIN</span></span>
    </span>
  );
}
