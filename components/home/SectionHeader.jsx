import Link from "next/link";

export function SectionHeader({ eyebrow, title, subtitle, href, linkLabel = "View all", icon: Icon, id }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 sm:mb-6">
      <div className="min-w-0">
        {eyebrow && (
          <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#8a6a2b]">
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden />}
            {eyebrow}
          </p>
        )}
        <h2 id={id} className="mt-2 font-serif text-[1.75rem] leading-tight text-[#3e1017] sm:text-4xl">
          {title}
        </h2>
        <span className="mt-3 block h-px w-12 bg-secondary-500" aria-hidden />
        {subtitle && <p className="mt-2 max-w-xl text-sm text-[#6b5a55]">{subtitle}</p>}
      </div>
      {href && (
        <Link
          href={href}
          className="shrink-0 text-xs font-medium text-[#5b1a23] underline-offset-4 hover:underline focus-visible:underline"
        >
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

export default SectionHeader;
