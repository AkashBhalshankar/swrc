export default function Panel({
  title,
  eyebrow,
  children,
  className = "",
}: {
  title: string;
  eyebrow?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl border border-neutral-200/90 bg-white p-5 text-neutral-800 shadow-[0_8px_30px_rgba(31,77,58,0.06)] sm:p-6 ${className}`}>
      {eyebrow && <p className="mb-1 text-sm font-semibold uppercase tracking-[0.14em] text-[#3E8B67]">{eyebrow}</p>}
      <h2 className="mb-4 text-xl font-bold text-[#1F4D3A]">{title}</h2>
      {children}
    </section>
  );
}
