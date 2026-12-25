/** Progress in binary: a 1 for each solved drill, a 0 for each one to go. Decoration: say the numbers in text beside it. */
export function Bits({ solved, total, large = false }: { solved: number; total: number; large?: boolean }) {
  const cell = large ? "h-14 min-w-9 flex-1 text-2xl sm:h-20 sm:min-w-12 sm:text-4xl" : "h-10 w-9 text-lg";
  return (
    <div className={`flex flex-wrap ${large ? "gap-1.5" : "gap-1"}`} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`grid place-items-center rounded-[3px] border-[1.5px] font-mono font-medium ${cell} ${i < solved ? "animate-[flip_350ms_backwards] border-go bg-go text-background" : "border-edge text-muted"}`}
          style={i < solved ? { animationDelay: `${600 + Math.min(i, 12) * 130}ms` } : undefined}
        >
          {i < solved ? 1 : 0}
        </span>
      ))}
    </div>
  );
}
