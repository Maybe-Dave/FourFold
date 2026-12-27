import { Bar, CardSkeleton, HeadingSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="max-w-3xl">
      <span className="sr-only">Loading Follow-up</span>
      <HeadingSkeleton width="w-40" />
      <Bar className="mt-4 h-12 w-56 rounded-xl" />
      <Bar className="mt-8 h-5 w-36" />
      <div className="mt-3 grid gap-4">
        <CardSkeleton lines={3} />
        <CardSkeleton lines={3} />
        <CardSkeleton lines={3} />
      </div>
    </main>
  );
}
