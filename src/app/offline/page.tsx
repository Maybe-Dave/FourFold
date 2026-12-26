import { Brand } from "@/components/brand";
import { OfflineLists } from "./offline-lists";

// Shown by the service worker when there is no internet. It is saved on the
// device ahead of time, so it must never contain names or anything private.
export default function OfflinePage() {
  return (
    <div className="[--bar-height:0px]">
      <header className="border-b border-line px-4 py-3 tablet:px-8">
        <Brand />
      </header>
      <OfflineLists />
    </div>
  );
}
