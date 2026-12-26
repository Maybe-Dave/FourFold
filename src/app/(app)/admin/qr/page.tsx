import { headers } from "next/headers";
import Image from "next/image";
import { requireEditorOrSuperAdmin } from "@/lib/auth";
import { registrationUrls } from "@/lib/registration";
import QRCode from "qrcode";
import { PrintButton } from "./print-button";

export const instant = false;

const labels = {
  adults: "Adults",
  teens: "Teens",
  children: "Children",
} as const;

const LOCAL_HOST = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

// A local copy may run without the setting, and then uses its own address.
// Anywhere else a wrong address would end up on printed posters.
async function getSiteUrl(): Promise<string> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) return siteUrl;
  const host = (await headers()).get("host") ?? "";
  if (LOCAL_HOST.test(host)) return `http://${host}`;
  throw new Error("Missing NEXT_PUBLIC_SITE_URL.");
}

export default async function AdminQrPage() {
  await requireEditorOrSuperAdmin();
  const siteUrl = await getSiteUrl();
  const practice = LOCAL_HOST.test(new URL(siteUrl).host);
  const urls = registrationUrls(siteUrl);
  const codes = await Promise.all(
    (Object.keys(urls) as Array<keyof typeof urls>).map(async (group) => ({
      group,
      url: urls[group],
      image: await QRCode.toDataURL(urls[group], {
        errorCorrectionLevel: "H",
        margin: 2,
        width: 320,
      }),
    }))
  );

  return (
    <main>
      <div className="print:hidden">
        <h1 className="mb-1">QR codes</h1>
        <p className="mb-4 text-muted">
          New people scan a code to open their form. Printing gives one page for
          each group.
        </p>
        {practice ? (
          <p className="rounded-lg border border-gold p-3">
            Practice codes. They only open on this computer, so print them from
            the live site instead.
          </p>
        ) : (
          <PrintButton />
        )}
      </div>
      <div className="mt-6 grid gap-4 tablet:grid-cols-2 computer:grid-cols-3 print:block">
        {codes.map(({ group, image, url }) => (
          <section
            key={group}
            className="flex flex-col items-center rounded-lg border border-line p-5 text-center print:h-[80vh] print:justify-center print:not-last:break-after-page print:border-0"
          >
            <p className="hidden text-5xl font-bold print:block">New here?</p>
            <h2 className="mt-0 text-xl print:mt-4 print:text-4xl">
              {labels[group]}
            </h2>
            <Image
              src={image}
              alt={`${labels[group]} registration QR code`}
              width={320}
              height={320}
              unoptimized
              className="my-2 w-full max-w-60 rounded-md print:my-8 print:max-w-md"
            />
            <p className="hidden text-2xl print:block">
              Point your phone’s camera here to register.
            </p>
            <p className="text-sm text-muted">{url.replace(/^https?:\/\//, "")}</p>
            <div className="mt-auto flex flex-wrap justify-center gap-x-5 pt-2 print:hidden">
              <a
                href={image}
                download={`fourfold-register-${group}.png`}
                className="inline-flex min-h-12 items-center font-semibold"
              >
                Download<span className="sr-only">&nbsp;{labels[group]} QR code</span>
              </a>
              <a href={url} className="inline-flex min-h-12 items-center">
                Open form<span className="sr-only">&nbsp;for {labels[group]}</span>
              </a>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
