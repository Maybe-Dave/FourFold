import { Bar, CardSkeleton, HeadingSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="max-w-3xl">
      <span className="sr-only">Loading the roster</span>
      <HeadingSkeleton width="w-32" />
      <Bar className="mt-4 h-12 w-64 rounded-xl" />
      <div className="mt-6 grid gap-4">
        <CardSkeleton lines={3} />
        <CardSkeleton lines={3} />
      </div>
    </main>
  );
}
