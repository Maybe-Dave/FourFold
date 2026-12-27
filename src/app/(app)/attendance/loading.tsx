import { Bar, CardSkeleton, HeadingSkeleton } from "@/components/skeleton";

export default function Loading() {
  return (
    <main aria-busy="true" aria-live="polite" className="max-w-3xl">
      <span className="sr-only">Loading Attendance</span>
      <HeadingSkeleton width="w-48" />
      <Bar className="mt-6 h-5 w-40" />
      <Bar className="mt-3 h-18 w-full rounded-xl" />
      <Bar className="mt-8 h-5 w-32" />
      <div className="mt-3 grid gap-4">
        <CardSkeleton lines={3} />
        <CardSkeleton lines={3} />
      </div>
    </main>
  );
}
