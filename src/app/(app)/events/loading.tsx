import { CardSkeleton, HeadingSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="max-w-3xl">
      <span className="sr-only">Loading events</span>
      <HeadingSkeleton width="w-28" />
      <div className="mt-6 grid gap-4">
        <CardSkeleton lines={2} />
        <CardSkeleton lines={2} />
        <CardSkeleton lines={2} />
      </div>
    </main>
  );
}
