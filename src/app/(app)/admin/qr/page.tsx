import { headers } from "next/headers";
import Image from "next/image";
import { requireEditorOrSuperAdmin } from "@/lib/auth";
import { registrationUrl } from "@/lib/registration";
import QRCode from "qrcode";
import { PrintButton } from "./print-button";

export const instant = false;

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
  const url = registrationUrl(siteUrl);
  const image = await QRCode.toDataURL(url, {
    errorCorrectionLevel: "H",
    margin: 2,
    width: 640,
  });

  return (
    <main>
      <h1 className="mb-1 print:hidden">QR code</h1>
      <p className="mb-5 text-muted print:hidden">
        One code for everyone who is new. The form asks if they are an adult, a
        teen or a child.
      </p>
      <div className="grid items-center gap-6 tablet:grid-cols-2 computer:gap-10 print:block">
        <section className="flex flex-col items-center rounded-lg border border-line p-6 text-center print:h-[80vh] print:justify-center print:border-0">
          <p className="my-0 text-2xl font-bold print:text-6xl">New here?</p>
          <Image
            src={image}
            alt="Registration QR code"
            width={640}
            height={640}
            unoptimized
            className="my-4 w-full max-w-72 rounded-md print:my-8 print:max-w-lg"
          />
          <p className="my-0 print:text-2xl">
            Point your phone’s camera here to register.
          </p>
          <p className="text-sm text-muted">{url.replace(/^https?:\/\//, "")}</p>
        </section>
        <div className="flex flex-col items-start gap-3 print:hidden">
          {practice ? (
            <p className="my-0 rounded-lg border border-gold p-3">
              Practice code. It only opens on this computer, so print it from
              the live site instead.
            </p>
          ) : (
            <>
              <PrintButton />
              <a
                href={image}
                download="fourfold-register.png"
                className="inline-flex min-h-12 items-center"
              >
                Download the code
              </a>
            </>
          )}
          <a href={url} className="inline-flex min-h-12 items-center">
            Open the form
          </a>
        </div>
      </div>
    </main>
  );
}
