"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useCart } from "@/context/CartContext";
import { ProductImage } from "@/components/product/ProductImage";
import { formatPrice } from "@/lib/format";

/**
 * Slide-in cart. Opens after "Add to cart" and from the header cart icon, so shoppers
 * go straight from the cart to checkout without visiting a separate cart page.
 */
export function CartDrawer() {
  const router = useRouter();
  const { lines, subtotal, totalCount, isLoading, isCartOpen, closeCart, updateQuantity, removeItem, selectAll } = useCart();
  const [busyKey, setBusyKey] = useState(null);
  const [error, setError] = useState(null);
  const closeRef = useRef(null);

  // Escape closes; the page behind does not scroll while the drawer is open.
  useEffect(() => {
    if (!isCartOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") closeCart();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKey);
    };
  }, [isCartOpen, closeCart]);

  async function run(key, action) {
    setBusyKey(key);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update your cart");
    } finally {
      setBusyKey(null);
    }
  }

  function goToCheckout() {
    // The drawer checks out everything in it.
    selectAll();
    closeCart();
    router.push("/checkout");
  }

  return (
    <div className={`fixed inset-0 z-[70] ${isCartOpen ? "" : "pointer-events-none"}`} aria-hidden={!isCartOpen}>
      <div
        onClick={closeCart}
        className={`absolute inset-0 bg-[#2a1a17]/50 transition-opacity duration-300 ${isCartOpen ? "opacity-100" : "opacity-0"}`}
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        inert={!isCartOpen}
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-[#fbf6ee] shadow-2xl  ease-out ${isCartOpen ? "translate-x-0" : "translate-x-full"}`}
      >
        <div className="flex items-center justify-between border-b border-[#eadfd0] px-5 py-4">
          <h2 id="cart-drawer-title" className="font-serif text-2xl font-semibold text-primary-500">
            Your cart {totalCount > 0 && <span className="font-sans text-base font-normal text-[#6b5a55]">({totalCount})</span>}
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={closeCart}
            aria-label="Close cart"
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#4f403b] hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {isLoading ? (
          <p className="flex-1 px-5 py-10 text-center text-sm text-[#6b5a55]">Loading…</p>
        ) : lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-5 text-center">
            <ShoppingBag className="h-10 w-10 text-secondary-500" aria-hidden />
            <p className="font-serif text-xl text-[#2a1a17]">Your cart is empty</p>
            <Link
              href="/jewellery"
              onClick={closeCart}
              className="mt-2 bg-primary-500 px-6 py-3 text-xs font-semibold text-white hover:bg-primary-600"
            >
              Shop jewellery
            </Link>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-[#eadfd0] overflow-y-auto px-5">
              {lines.map((line) => {
                const key = `${line.productId}:${line.variantId ?? "base"}`;
                const busy = busyKey === key;
                return (
                  <li key={key} className={`flex gap-3 py-4 ${busy ? "opacity-60" : ""}`}>
                    <Link href={`/product/${line.slug}`} onClick={closeCart} className="h-20 w-20 shrink-0 overflow-hidden border border-[#eadfd0] bg-white">
                      <ProductImage src={line.image} alt={line.name} colorway={line.colorway} rounded={false} />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link href={`/product/${line.slug}`} onClick={closeCart} className="line-clamp-2 font-serif text-lg font-semibold leading-snug text-[#2a1a17] hover:text-primary-500">
                        {line.name}
                      </Link>
                      {line.variantLabel && <p className="text-xs text-[#6b5a55]">{line.variantLabel}</p>}
                      <p className="mt-0.5 text-sm font-semibold text-primary-500">{formatPrice(line.price)}</p>
                      <div className="mt-auto flex items-center justify-between pt-2">
                        <div className="flex items-center border border-[#eadfd0] bg-white">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => run(key, () => updateQuantity(line.productId, line.quantity - 1, line.variantId))}
                            aria-label={`Decrease quantity of ${line.name}`}
                            className="flex h-8 w-8 items-center justify-center text-[#4f403b] hover:bg-[#fbf6ee]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-8 text-center text-sm" aria-live="polite">{line.quantity}</span>
                          <button
                            type="button"
                            disabled={busy || line.quantity >= line.stock}
                            onClick={() => run(key, () => updateQuantity(line.productId, line.quantity + 1, line.variantId))}
                            aria-label={`Increase quantity of ${line.name}`}
                            className="flex h-8 w-8 items-center justify-center text-[#4f403b] hover:bg-[#fbf6ee] disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => run(key, () => removeItem(line.productId, line.variantId))}
                          aria-label={`Remove ${line.name}`}
                          className="flex h-8 w-8 items-center justify-center text-[#6b5a55] hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="border-t border-[#eadfd0] bg-white px-5 py-4">
              {error && <p className="mb-2 text-sm text-red-600">{error}</p>}
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#6b5a55]">Subtotal</span>
                <span className="text-lg font-semibold text-[#2a1a17]">{formatPrice(subtotal)}</span>
              </div>
              <p className="mt-0.5 text-xs text-[#6b5a55]">Shipping and any coupon are worked out at checkout.</p>
              <button
                type="button"
                onClick={goToCheckout}
                className="mt-3 w-full bg-primary-500 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-primary-600"
              >
                Checkout
              </button>
              <button
                type="button"
                onClick={closeCart}
                className="mt-2 w-full py-2 text-sm font-medium text-primary-500 hover:underline"
              >
                Continue shopping
              </button>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
