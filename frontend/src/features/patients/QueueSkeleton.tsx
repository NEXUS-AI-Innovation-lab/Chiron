/**
 * Squelette de la file pendant le chargement (planche 13, US-019).
 *
 * Il reprend la forme exacte des cartes ou des lignes du tableau : rien ne
 * saute quand les dossiers arrivent. L'animation est coupée si le système
 * demande moins de mouvement.
 */

const bar = "rounded-full bg-raised";

function SkeletonTrack({ size }: { size: number }) {
  return (
    <span className="flex items-center">
      {[0, 1, 2, 3].map((index) => (
        <span key={index} className="flex items-center">
          {index > 0 && <span className="h-[2px] w-6 bg-raised" />}
          <span className="rounded-full bg-raised" style={{ width: size, height: size }} />
        </span>
      ))}
    </span>
  );
}

export default function QueueSkeleton({ view, rows = 4 }: { view: "cartes" | "tableau"; rows?: number }) {
  const lines = Array.from({ length: rows }, (_, index) => index);

  return (
    <div role="status" aria-busy="true" className="motion-safe:animate-pulse">
      <span className="sr-only">Chargement des dossiers…</span>
      {view === "cartes" ? (
        <div className="space-y-3" aria-hidden="true">
          {lines.map((index) => (
            <div
              key={index}
              className="wg-card grid items-center gap-x-6 gap-y-4 px-6 py-5 lg:grid-cols-[minmax(220px,1fr)_160px_minmax(360px,1.6fr)_230px]"
            >
              <div className="flex items-center gap-4">
                <span className="h-12 w-12 shrink-0 rounded-full bg-raised" />
                <span className="flex-1 space-y-2">
                  <span className={`block h-4 w-40 ${bar}`} />
                  <span className={`block h-3 w-24 ${bar}`} />
                  <span className={`block h-3 w-32 ${bar}`} />
                </span>
              </div>
              <span className="space-y-2">
                <span className={`block h-3 w-16 ${bar}`} />
                <span className={`block h-3 w-24 ${bar}`} />
              </span>
              <span className="flex justify-center">
                <SkeletonTrack size={22} />
              </span>
              <span className="flex justify-end">
                <span className={`block h-12 w-36 ${bar}`} />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="wg-card overflow-hidden p-0" aria-hidden="true">
          <div className="flex gap-10 px-6 py-3.5">
            {[64, 80, 56, 64].map((width, index) => (
              <span key={index} className={`h-3 ${bar}`} style={{ width }} />
            ))}
          </div>
          {lines.map((index) => (
            <div key={index} className="flex items-center gap-6 border-t border-line px-6 py-3.5">
              <span className="h-[34px] w-[34px] shrink-0 rounded-full bg-raised" />
              <span className="w-44 space-y-2">
                <span className={`block h-3.5 w-36 ${bar}`} />
                <span className={`block h-3 w-20 ${bar}`} />
              </span>
              <SkeletonTrack size={18} />
              <span className={`h-3 w-24 ${bar}`} />
              <span className={`ml-auto h-8 w-28 ${bar}`} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
