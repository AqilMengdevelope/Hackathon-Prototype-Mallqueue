"use client";

import { useEffect, useState } from "react";
import QRCodeLib from "qrcode";

export function QRCode({ text, scale = 4, border = 2 }: { text: string; scale?: number; border?: number }) {
  const [svg, setSvg] = useState<string>("");

  useEffect(() => {
    if (!text) return;
    QRCodeLib.toString(text, {
      type: "svg",
      margin: border,
      width: 200,
      errorCorrectionLevel: "M",
      color: { dark: "#0b1f3a", light: "#ffffff" },
    }).then(setSvg).catch(() => setSvg(""));
  }, [text, border]);

  if (!svg) {
    return <div className="h-[200px] w-[200px] rounded-lg bg-slate-100" />;
  }

  return (
    <div
      style={{ background: "white", borderRadius: 8, padding: 4 }}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
