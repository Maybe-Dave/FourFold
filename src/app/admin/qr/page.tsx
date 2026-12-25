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

export default async function AdminQrPage() {
  await requireEditorOrSuperAdmin();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!siteUrl) {
    throw new Error("Missing NEXT_PUBLIC_SITE_URL.");
  }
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
      <h1>Registration QR codes</h1>
      <PrintButton />
      {codes.map(({ group, image, url }) => (
        <section key={group}>
          <h2>{labels[group]}</h2>
          <p>
            <a href={url}>{url}</a>
          </p>
          <Image
            src={image}
            alt={`${labels[group]} registration QR code`}
            width={320}
            height={320}
            unoptimized
          />
          <p>
            <a href={image} download={`fourfold-register-${group}.png`}>
              Download {labels[group]} QR code
            </a>
          </p>
        </section>
      ))}
    </main>
  );
}
