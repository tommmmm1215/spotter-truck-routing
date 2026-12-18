/** A green mile-marker post: how US highways label distance, and how checkpoints are named here. */
export default function MileMarker({ mile }: { mile: number }) {
  return (
    <span
      className="num inline-flex min-w-[34px] shrink-0 flex-col items-center rounded-[4px] bg-sign px-1 pb-[3px] pt-[4px] leading-none text-white"
      style={{ boxShadow: 'inset 0 0 0 1.5px var(--sign), inset 0 0 0 2.5px rgba(255,255,255,0.92)' }}
      title={`Mile ${mile.toFixed(1)}`}
    >
      <span className="text-[6.5px] font-extrabold tracking-[0.14em]">MILE</span>
      <span className="text-[12px] font-black">{Math.round(mile)}</span>
    </span>
  );
}
