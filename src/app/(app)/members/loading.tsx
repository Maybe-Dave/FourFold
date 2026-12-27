import { Bar, HeadingSkeleton, RowsSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading People</span>
      <HeadingSkeleton width="w-28" />
      <div className="card mt-4 max-w-[52rem] p-4">
        <Bar className="h-12 w-full max-w-[28rem] rounded-xl" />
      </div>
      <Bar className="mt-6 mb-2 h-3 w-24" />
      <div className="max-w-[52rem]">
        <RowsSkeleton />
      </div>
    </main>
  );
}
