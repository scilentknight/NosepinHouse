const TRUST_ITEMS = [
  { title: "Genuine stones", text: "Natural diamonds, SGL certified. No lab-grown mix on the tray." },
  { title: "Hallmarked gold", text: "BIS-marked pieces, weighed and billed the way a jeweller should." },
  { title: "Pay at the door", text: "Cash on delivery across Nepal, or settle online if you prefer." },
  { title: "Bring it back", text: "Returns are handled at the counter — not a maze of tickets." },
];

export default function WhyNosepin() {
  return (
    <section className="w-full bg-[#3e1017] py-8 text-[#fbf6ee] sm:py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="text-[11px] font-medium text-[#e2c98f]">
          Why NOSEPIN
        </p>
        <h2 className="mt-2 max-w-xl font-serif text-3xl sm:text-4xl">
          Why shop with us
        </h2>
        <div className="mt-6 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_ITEMS.map((item) => (
            <div key={item.title} className="border-t border-[#b08a3e]/40 pt-4">
              <h3 className="font-serif text-lg text-[#e2c98f]">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#f3dcdf]">{item.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
