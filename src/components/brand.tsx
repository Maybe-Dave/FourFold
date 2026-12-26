import Image from "next/image";

export function Brand({
  large = false,
  nameClass,
}: {
  large?: boolean;
  nameClass?: string;
}) {
  const size = large ? 56 : 28;
  return (
    <span
      className={`flex items-center font-semibold tracking-tight text-ink ${
        large ? "gap-4 text-3xl" : "gap-2.5 text-lg"
      }`}
    >
      <Image
        src="/foursquare-logo.png"
        alt=""
        width={size}
        height={size}
        unoptimized
        priority
      />
      <span className={nameClass}>FourFold</span>
    </span>
  );
}
