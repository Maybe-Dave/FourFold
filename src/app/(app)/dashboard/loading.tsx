import { Bar, CardSkeleton, HeroSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading Home</span>
      <HeroSkeleton />
      <Bar className="mt-8 h-5 w-28" />
      <div className="mt-3 grid gap-3">
        <CardSkeleton lines={1} />
        <CardSkeleton lines={1} />
      </div>
      <Bar className="mt-8 h-5 w-32" />
      <Bar className="mt-3 h-14 w-40" />
      <div className="mt-6 grid gap-4 computer:grid-cols-2">
        <CardSkeleton lines={4} />
        <CardSkeleton lines={4} />
      </div>
    </main>
  );
}
