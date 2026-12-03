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
    <section className="w-full rounded-3xl border border-neutral-200 bg-white p-5 text-neutral-800 shadow-[0_8px_30px_rgba(31,77,58,0.06)] sm:p-6">
      <p className="text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">Giving</p>
      <h3 className="mt-1 text-xl font-bold text-[#1F4D3A]">🙏 {t("Give offering")}</h3>
      <p className="mt-1 text-sm text-neutral-600">Use any UPI application to give securely.</p>
      {body}
    </section>
  );
}
