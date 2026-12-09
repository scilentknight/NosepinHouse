"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { Button } from "@/components/ui/Button";
import { AddressForm } from "@/components/account/AddressForm";
import { ProductImage } from "@/components/product/ProductImage";
import { formatPrice } from "@/lib/format";
// The eSewa return page reads this draft to finish the order after payment.
const DRAFT_KEY = "bikesh-checkout-draft";
const ADDRESS_FORM_ID = "checkout-address";
function submitEsewaForm(formUrl, fields) {
    const form = document.createElement("form");
    form.method = "POST";
    form.action = formUrl;
    for (const [key, value] of Object.entries(fields)) {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        input.value = value;
        form.appendChild(input);
    }
    document.body.appendChild(form);
    form.submit();
}
/**
 * One-page checkout: delivery address, payment method and order summary together,
 * finished with a single "Place order" button (no separate payment step).
 */
export default function CheckoutPage() {
    const router = useRouter();
    const { lines, selectedLines, selectedSubtotal, isLoading, refresh } = useCart();
    const [methods, setMethods] = useState(null);
    const [chosenMethod, setChosenMethod] = useState(null);
    const [isPlacing, setIsPlacing] = useState(false);
    const [orderError, setOrderError] = useState(null);
    const codEnabled = methods?.codEnabled ?? true;
    const esewaEnabled = methods?.esewaEnabled ?? true;
    // Default to COD unless only eSewa is switched on.
    const method = chosenMethod ?? (!codEnabled && esewaEnabled ? "ESEWA" : "COD");
    const [addresses, setAddresses] = useState([]);
    const [selectedId, setSelectedId] = useState(null);
    const [showNewForm, setShowNewForm] = useState(false);
    const [saveAddress, setSaveAddress] = useState(true);
    const [newAddressMunicipalityId, setNewAddressMunicipalityId] = useState(null);
    const municipalityId = showNewForm
        ? newAddressMunicipalityId
        : (addresses.find((address) => address.id === selectedId)?.municipalityId ??
            null);
    const [couponCode, setCouponCode] = useState("");
    const [couponError, setCouponError] = useState(null);
    const [discount, setDiscount] = useState(0);
    const [appliedCode, setAppliedCode] = useState(null);
    const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
    // Each estimate remembers the inputs it was calculated for, so "calculating" is derived
    // instead of being toggled inside the effect.
    const [estimate, setEstimate] = useState({ key: null, data: null });
    const shippingEstimate = estimate.data;
    /*
     * Load saved addresses.
     */
    useEffect(() => {
        fetch("/api/addresses")
            .then((res) => res.json())
            .then((json) => {
            const list = json.data ?? [];
            setAddresses(list);
            if (list.length > 0) {
                setSelectedId(list.find((address) => address.isDefault)?.id ?? list[0].id);
            }
            else {
                setShowNewForm(true);
            }
        })
            .catch(() => {
            setAddresses([]);
            setShowNewForm(true);
        });
    }, []);
    useEffect(() => {
        fetch("/api/payment-methods")
            .then((res) => res.json())
            .then((json) => setMethods(json.data ?? null))
            .catch(() => setMethods(null));
    }, []);
    /*
     * Shipping and tax are calculated using
     * ONLY the selected items.
     */
    const estimateKey = isLoading || selectedLines.length === 0
        ? null
        : `${selectedSubtotal}|${discount}|${municipalityId ?? ""}`;
    const isEstimating = estimateKey !== null && estimate.key !== estimateKey;
    useEffect(() => {
        if (estimateKey === null) {
            return;
        }
        let cancelled = false;
        fetch("/api/shipping-estimate", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                country: "Nepal",
                subtotal: selectedSubtotal,
                discount,
                municipalityId,
            }),
        })
            .then((res) => res.json())
            .then((json) => {
            if (!cancelled) {
                setEstimate({ key: estimateKey, data: json.data ?? null });
            }
        })
            .catch(() => {
            if (!cancelled) {
                setEstimate({ key: estimateKey, data: null });
            }
        });
        return () => {
            cancelled = true;
        };
    }, [estimateKey, selectedSubtotal, discount, municipalityId]);
    async function applyCoupon() {
        if (!couponCode.trim())
            return;
        setIsApplyingCoupon(true);
        setCouponError(null);
        try {
            const res = await fetch("/api/coupons/validate", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    code: couponCode,
                    subtotal: selectedSubtotal,
                }),
            });
            const json = await res.json();
            if (!res.ok) {
                setCouponError(json.message ?? "Invalid coupon");
                setDiscount(0);
                setAppliedCode(null);
                return;
            }
            setDiscount(json.data.discount);
            setAppliedCode(json.data.code);
        }
        catch {
            setCouponError("Could not validate coupon");
            setDiscount(0);
            setAppliedCode(null);
        }
        finally {
            setIsApplyingCoupon(false);
        }
    }
    /*
     * Place the order for the ticked cart lines only; the rest of the cart stays.
     */
    async function placeOrder(addressPayload) {
        if (selectedLines.length === 0 || isPlacing) {
            return;
        }
        setIsPlacing(true);
        setOrderError(null);
        const payload = {
            ...addressPayload,
            couponCode: appliedCode,
            selectedItems: selectedLines.map((line) => ({
                productId: line.productId,
                variantId: line.variantId,
                quantity: line.quantity,
            })),
        };
        try {
            if (method === "COD") {
                const res = await fetch("/api/checkout", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...payload, paymentMethod: "COD" }),
                });
                const json = await res.json().catch(() => null);
                if (!res.ok) {
                    setOrderError(json?.message ?? "Could not place your order. Please try again.");
                    setIsPlacing(false);
                    return;
                }
                // refresh() keeps any unticked lines; clear() would empty the whole cart.
                await refresh();
                router.push(`/order/success/${json.data.orderNumber}`);
                return;
            }
            // eSewa: keep the draft for the return page, then go to eSewa's payment page.
            sessionStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
            const res = await fetch("/api/checkout/esewa/initiate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) {
                setOrderError(json?.message ?? "Could not start the eSewa payment.");
                setIsPlacing(false);
                return;
            }
            submitEsewaForm(json.data.formUrl, json.data.fields);
        }
        catch {
            setOrderError("Network error. Please check your connection and try again.");
            setIsPlacing(false);
        }
    }
    function onSubmitNewAddress(values) {
        placeOrder({ address: values, saveAddress });
    }
    if (isLoading) {
        return (<div className="mx-auto max-w-7xl px-4 py-16 text-center text-gray-500">
        Loading…
      </div>);
    }
    if (lines.length === 0) {
        return (<div className="mx-auto max-w-7xl px-4 py-16 text-center text-gray-500">
        Your cart is empty.
        <div className="mt-4">
          <Button onClick={() => router.push("/jewellery")}>Go Shopping</Button>
        </div>
      </div>);
    }
    /*
     * Cart exists, but customer hasn't selected
     * anything for checkout.
     */
    if (selectedLines.length === 0) {
        return (<div className="mx-auto max-w-7xl px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold text-gray-900">No items selected</h1>

        <p className="mt-2 text-gray-500">
          Please select at least one item from your cart before checkout.
        </p>

        <Button className="mt-5" onClick={() => router.push("/cart")}>
          Return to Cart
        </Button>
      </div>);
    }
    const total = shippingEstimate ? shippingEstimate.total : Math.max(0, selectedSubtotal - discount);
    const canPlace = showNewForm || Boolean(selectedId);
    const radioCard = (active) => `flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-colors ${active
        ? "border-primary-400 bg-primary-50 ring-1 ring-primary-200"
        : "border-gray-200 hover:border-gray-300"}`;
    return (<div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <h1 className="font-serif text-3xl font-semibold text-primary-500 sm:text-4xl">
        Checkout
      </h1>

      <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:gap-8">
        {/* LEFT: address + payment */}
        <div className="flex-1 space-y-5">
          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-soft sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-500 text-xs text-white">1</span>
              Delivery address
            </h2>

            {addresses.length > 0 && !showNewForm && (<div className="mt-4 space-y-3">
                {addresses.map((addr) => (<label key={addr.id} className={radioCard(selectedId === addr.id)}>
                    <input type="radio" name="address" checked={selectedId === addr.id} onChange={() => setSelectedId(addr.id)} className="mt-1 accent-primary-600"/>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">{addr.fullName}</p>
                      <p className="text-gray-600">
                        {addr.line1}
                        {addr.landmark ? ` (near ${addr.landmark})` : ""},{" "}
                        {addr.municipality.name} — Ward {addr.wardNo},{" "}
                        {addr.district.name}, {addr.province.name}
                      </p>
                      <p className="text-gray-500">{addr.phone}</p>
                    </div>
                  </label>))}

                <button type="button" onClick={() => setShowNewForm(true)} className="text-sm font-medium text-primary-600 hover:underline">
                  + Deliver to a new address
                </button>
              </div>)}

            {showNewForm && (<div className="mt-4">
                <AddressForm formId={ADDRESS_FORM_ID} hideActions onSubmit={onSubmitNewAddress} onLocationChange={(loc) => setNewAddressMunicipalityId(loc.municipalityId ?? null)} extraFooter={<label className="flex items-center gap-2 text-sm text-gray-600 sm:col-span-2">
                      <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)}/>
                      Save this address for next time
                    </label>}/>
                {addresses.length > 0 && (<button type="button" onClick={() => setShowNewForm(false)} className="mt-3 text-sm font-medium text-primary-600 hover:underline">
                    Use a saved address
                  </button>)}
              </div>)}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-soft sm:p-6">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-500 text-xs text-white">2</span>
              Payment
            </h2>

            <div className="mt-4 space-y-3">
              {codEnabled && (<label className={radioCard(method === "COD")}>
                  <input type="radio" name="payment" checked={method === "COD"} onChange={() => setChosenMethod("COD")} className="mt-1 accent-primary-600"/>
                  <div className="flex-1">
                    <p className="font-medium text-gray-900">Cash on Delivery</p>
                    <p className="text-gray-500">Pay in cash when your order arrives.</p>
                  </div>
                </label>)}

              {esewaEnabled && (<label className={radioCard(method === "ESEWA")}>
                  <input type="radio" name="payment" checked={method === "ESEWA"} onChange={() => setChosenMethod("ESEWA")} className="mt-1 accent-primary-600"/>
                  <div className="flex flex-1 items-center gap-3">
                    {methods?.esewaLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={methods.esewaLogo} alt="eSewa" className="h-9 w-auto max-w-[88px] shrink-0 rounded-md object-contain"/>) : (<span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#60BB46] text-sm font-semibold text-white">e</span>)}
                    <div>
                      <p className="font-medium text-gray-900">Pay with eSewa</p>
                      <p className="text-gray-500">You&apos;ll pay on eSewa and come straight back.</p>
                    </div>
                  </div>
                </label>)}

              {!codEnabled && !esewaEnabled && (<p className="text-sm text-red-600">Online ordering is paused right now. Please call the shop to order.</p>)}
            </div>
          </section>
        </div>

        {/* RIGHT: summary + place order */}
        <div className="w-full shrink-0 self-start rounded-2xl border border-gray-200 bg-white p-5 shadow-soft sm:p-6 lg:sticky lg:top-28 lg:w-[26rem]">
          <h2 className="text-sm font-semibold text-gray-900">Order summary</h2>

          <ul className="mt-4 max-h-72 space-y-3 overflow-y-auto">
            {selectedLines.map((line) => (<li key={`${line.productId}-${line.variantId ?? "base"}`} className="flex items-center gap-3">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-gray-100">
                  <ProductImage src={line.image} alt={line.name} colorway={line.colorway}/>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-800">{line.name}</p>
                  {line.variantLabel && (<p className="truncate text-xs text-gray-400">{line.variantLabel}</p>)}
                  <p className="text-xs text-gray-500">{line.quantity} × {formatPrice(line.price)}</p>
                </div>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-gray-800">
                  {formatPrice(line.price * line.quantity)}
                </span>
              </li>))}
          </ul>

          <div className="mt-5 flex gap-2">
            <input type="text" placeholder="Coupon code" aria-label="Coupon code" value={couponCode} onChange={(e) => setCouponCode(e.target.value)} className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-primary-400 focus:ring-2 focus:ring-primary-100"/>
            <Button type="button" variant="outline" size="sm" isLoading={isApplyingCoupon} onClick={applyCoupon}>
              Apply
            </Button>
          </div>
          {couponError && (<p className="mt-1 text-xs text-red-600">{couponError}</p>)}
          {appliedCode && (<p className="mt-1 text-xs text-accent-700">Coupon &quot;{appliedCode}&quot; applied</p>)}

          <div className="mt-4 space-y-1 border-t border-gray-100 pt-4 text-sm">
            <div className="flex items-start justify-between gap-3 text-gray-600">
              <span>Subtotal</span>
              <span className="shrink-0 whitespace-nowrap">{formatPrice(selectedSubtotal)}</span>
            </div>
            {discount > 0 && (<div className="flex items-start justify-between gap-3 text-accent-700">
                <span>Discount</span>
                <span className="shrink-0 whitespace-nowrap">-{formatPrice(discount)}</span>
              </div>)}
            <div className="flex items-start justify-between gap-3 text-gray-600">
              <span className="min-w-0">
                Shipping
                {shippingEstimate?.shippingLabel && (<span className="block truncate text-xs text-gray-400">{shippingEstimate.shippingLabel}</span>)}
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {isEstimating
            ? "…"
            : shippingEstimate
                ? shippingEstimate.shippingFee > 0
                    ? formatPrice(shippingEstimate.shippingFee)
                    : "Free"
                : "—"}
              </span>
            </div>
            {shippingEstimate && shippingEstimate.tax > 0 && (<div className="flex items-start justify-between gap-3 text-gray-600">
                <span className="min-w-0 truncate">{shippingEstimate.taxLabel ?? "Tax"}</span>
                <span className="shrink-0 whitespace-nowrap">{formatPrice(shippingEstimate.tax)}</span>
              </div>)}
            <div className="flex items-start justify-between gap-3 pt-1 text-base font-semibold text-gray-900">
              <span>Total</span>
              <span className="shrink-0 whitespace-nowrap">{formatPrice(total)}</span>
            </div>
          </div>

          {orderError && (<p role="alert" className="mt-3 text-sm text-red-600">{orderError}</p>)}

          <Button className="mt-4 w-full" size="lg" isLoading={isPlacing} disabled={!canPlace || isEstimating || (!codEnabled && !esewaEnabled)} type={showNewForm ? "submit" : "button"} form={showNewForm ? ADDRESS_FORM_ID : undefined} onClick={showNewForm ? undefined : () => placeOrder({ addressId: selectedId })}>
            {method === "ESEWA" ? `Pay ${formatPrice(total)} with eSewa` : `Place order · ${formatPrice(total)}`}
          </Button>
          <p className="mt-2 text-center text-xs text-gray-500">
            {method === "ESEWA" ? "You'll be taken to eSewa to pay." : "Pay in cash when your order arrives."}
          </p>
        </div>
      </div>
    </div>);
}
