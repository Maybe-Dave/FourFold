import { Suspense } from "react";
import { AppMenu } from "@/components/app-menu";
import { OfflineSync } from "@/components/offline-sync";
import { SectionTabs } from "@/components/section-tabs";
import { getNavigationContext } from "@/lib/navigation-context";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="pb-20 tablet:pb-0 tablet:pl-24 computer:pl-56 print:p-0!">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-20 focus:rounded-lg focus:bg-ink focus:px-4 focus:py-3 focus:text-page"
      >
        Skip to content
      </a>
      <Suspense fallback={<MenuPlaceholder />}>
        <Menu />
      </Suspense>
      <div id="content">{children}</div>
    </div>
  );
}

// Holds the space so the page does not jump when the menu arrives.
function MenuPlaceholder() {
  return (
    <>
      <div className="h-[4.0625rem] border-b border-line tablet:hidden" />
      <div className="fixed inset-y-0 left-0 hidden w-24 border-r border-line tablet:block computer:w-56" />
      <div className="fixed inset-x-0 bottom-0 h-16 border-t border-line bg-page tablet:hidden" />
    </>
  );
}

async function Menu() {
  const { supabase, login, navigation, roleSummary } =
    await getNavigationContext();
  // The count is a hint. The menu must still work if it cannot be read.
  const { data: unread } = await supabase.rpc("notifications_unread_count");

  return (
    <>
      <AppMenu
        navigation={navigation}
        name={login.full_name}
        roleSummary={roleSummary}
        unread={unread ?? 0}
      />
      <OfflineSync loginId={login.id} />
      <SectionTabs sections={navigation.sections} />
    </>
  );
}
