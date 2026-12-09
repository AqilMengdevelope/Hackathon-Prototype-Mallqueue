import Image from "next/image";

/** Keep the supplied dark-teal artwork readable on every surrounding surface. */
export default function BrandLogo({ variant = "dashboard" }: { variant?: "dashboard" | "shelf" | "visitor" }) {
  return (
    <span className={`brand-logo brand-logo--${variant}`}>
      <Image src="/brand/jafaluan-logo.png" alt="Jafaluan" width={2082} height={472} unoptimized />
    </span>
  );
}
