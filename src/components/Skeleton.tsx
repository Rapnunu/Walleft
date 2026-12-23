const Bone = ({ className = '' }: { className?: string }) => <div className={`rounded-md bg-zinc-100 ${className}`} />

/** Shown for the moment the app takes to open its data: the outline of Home. */
export function AppSkeleton() {
  return (
    <div className="min-h-full md:pl-56" aria-busy="true" aria-label="Loading Walleft">
      <aside className="fixed inset-y-0 left-0 hidden w-56 bg-zinc-50 md:block" />
      <div className="h-14 border-b border-zinc-200 md:hidden" />
      <main className="max-w-[70rem] px-4 pt-5 md:px-10 md:pt-10 lg:px-14">
        <Bone className="mt-2 h-5 w-48" />
        <Bone className="mt-4 h-20 w-56 md:h-28 md:w-80" />
        <Bone className="mt-5 h-4 w-64" />
      </main>
    </div>
  )
}
