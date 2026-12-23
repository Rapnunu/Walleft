const Bone = ({ className = '' }: { className?: string }) => <div className={`skeleton rounded-lg ${className}`} />

/** Shown while the app opens its data: the shape of the Home screen, gently shimmering. */
export function AppSkeleton() {
  return (
    <div className="min-h-full md:pl-64" aria-busy="true" aria-label="Loading Walleft">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-3 border-r border-zinc-200/80 bg-white px-4 py-6 md:flex">
        <div className="flex items-center gap-2.5 px-2"><Bone className="h-8 w-8 rounded-[10px]" /><Bone className="h-4 w-20" /></div>
        <Bone className="mt-5 h-10 rounded-xl" />
        <div className="mt-4 space-y-3 px-1">{[0, 1, 2, 3, 4].map((i) => <Bone key={i} className="h-5 w-32" />)}</div>
      </aside>
      <header className="flex h-14 items-center justify-between border-b border-zinc-200/70 px-4 md:hidden">
        <div className="flex items-center gap-2.5"><Bone className="h-8 w-8 rounded-[10px]" /><Bone className="h-4 w-20" /></div>
        <Bone className="h-6 w-6 rounded-full" />
      </header>
      <main className="mx-auto max-w-6xl px-4 pt-5 md:px-8 md:pt-10 lg:px-10">
        <Bone className="h-3.5 w-28" />
        <Bone className="mt-3 h-7 w-64 md:h-8" />
        <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            <div className="rounded-3xl bg-zinc-950 p-6 md:p-7">
              <div className="skeleton-dark h-3.5 w-28 rounded-lg" />
              <div className="skeleton-dark mt-4 h-11 w-48 rounded-xl md:h-14" />
              <div className="skeleton-dark mt-5 h-3.5 w-56 rounded-lg" />
              <div className="skeleton-dark mt-5 h-1.5 w-full rounded-full" />
              <div className="mt-6 grid grid-cols-3 gap-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton-dark h-9 rounded-lg" />)}</div>
            </div>
            <div className="rounded-2xl border border-zinc-200/80 bg-white p-5">
              <Bone className="h-4 w-24" />
              <Bone className="mt-2 h-3 w-52" />
              <Bone className="mt-6 h-40 w-full rounded-xl" />
            </div>
          </div>
          <div className="self-start rounded-2xl border border-zinc-200/80 bg-white p-5 lg:col-span-2">
            <Bone className="h-4 w-28" />
            <div className="mt-5 space-y-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-3"><Bone className="h-10 w-10 rounded-xl" /><div className="flex-1 space-y-2"><Bone className="h-3.5 w-24" /><Bone className="h-3 w-16" /></div><Bone className="h-4 w-14" /></div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
