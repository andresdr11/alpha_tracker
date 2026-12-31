/** El ojo de junto a la cifra grande: tapa o enseña los importes en toda la app. */
export default function BotonOjo({
  privado,
  onClick,
  className = "",
}: {
  privado: boolean;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={privado}
      aria-label="Hide amounts"
      className={`grid h-11 w-11 flex-none place-items-center rounded-full text-text-dim transition-colors hover:text-text ${className}`}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {privado && <path d="M4 4l16 16" />}
      </svg>
    </button>
  );
}
