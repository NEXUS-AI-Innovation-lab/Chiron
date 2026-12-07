/**
 * Marque écrite « Chiron. » : ExtraBold, point vert (planches 00 à 02).
 */
export default function Wordmark({ size = 22, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      className={`font-extrabold tracking-tight text-ink ${className}`}
      style={{ fontSize: size, letterSpacing: "-0.03em" }}
    >
      Chiron<span className="text-accent">.</span>
    </span>
  );
}
