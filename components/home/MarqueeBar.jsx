const LINES = [
  "SGL certified diamonds",
  "BIS hallmarked gold",
  "Cash on delivery across Nepal",
  "Free shipping on qualifying orders",
  "Easy returns at the counter",
  "Natural diamonds only",
];

/** The store's promises as one still strip; scrolls sideways on small screens instead of looping. */
export default function MarqueeBar() {
  return (
    <div className="overflow-x-auto border-y border-[#d8ba65]/40 bg-[#3e1017] py-3 [scrollbar-width:none]">
      <ul className="mx-auto flex w-max items-center gap-6 px-4 text-xs font-medium text-[#e2c98f]">
        {LINES.map((line, i) => (
          <li key={line} className="flex items-center gap-6">
            {i > 0 && <span className="h-px w-6 bg-[#b08a3e]" aria-hidden />}
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}
