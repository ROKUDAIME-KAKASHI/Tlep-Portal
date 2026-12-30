/** A number that keeps its width. It stands at once: a count that runs up from 0 is wrong while it runs. */
export function NumberTicker({ value, suffix = "", className = "" }: { value: number; suffix?: string; className?: string }) {
  return <span className={`tabular-nums ${className}`}>{value}{suffix}</span>;
}
