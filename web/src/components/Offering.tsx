"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { call } from "@/lib/api";
import { useT } from "@/lib/i18n";

export function OfferingCard({ bare = false }: { bare?: boolean }) {
  const t = useT();
  const [upi, setUpi] = useState("");
  const [qr, setQr] = useState("");
  const link = upi ? `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent("SRWC Church")}&cu=INR&tn=Offering` : "";

  useEffect(() => {
    call("/api/upi", "")
      .then((d) => setUpi(d.upi_id))
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (link) QRCode.toDataURL(link, { width: 240, margin: 1 }).then(setQr);
  }, [link]);

  const body = (
    <div className="mt-3 flex flex-col items-center gap-2 text-sm">
      {qr && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={qr} alt="UPI QR" className="h-48 w-48 rounded bg-white p-1" />
      )}
      <p className="font-mono">{upi}</p>
      <a
        href={link}
        className="rounded-lg bg-[#1F4D3A] px-4 py-2 font-semibold text-white hover:bg-[#3E8B67]"
      >
        {t("Pay with UPI app")}
      </a>
      <p className="text-xs opacity-70">{t("Scan with any UPI app")}</p>
    </div>
  );

  if (bare) return body;
  return (
    <details className="w-full max-w-sm rounded-2xl bg-white p-4 text-neutral-800 shadow">
      <summary className="cursor-pointer font-semibold text-[#1F4D3A]">
        🙏 {t("Give offering")}
      </summary>
      {body}
    </details>
  );
}
