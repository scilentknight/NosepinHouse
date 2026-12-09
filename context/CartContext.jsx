"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, } from "react";
import { useSession } from "next-auth/react";
const CartContext = createContext(null);
const GUEST_CART_KEY = "bikesh-guest-cart";
// Stores the lines the shopper has *unticked*. Everything else is selected, so newly added
// items are ticked automatically and unticks survive cart changes and reloads.
const DESELECTED_KEY = "nph-cart-deselected";
function sameLine(a, productId, variantId) {
    return a.productId === productId && a.variantId === variantId;
}
function lineKey(productId, variantId) {
    return `${productId}:${variantId ?? "base"}`;
}
function readDeselected() {
    if (typeof window === "undefined")
        return new Set();
    try {
        const raw = window.sessionStorage.getItem(DESELECTED_KEY);
        return new Set(raw ? JSON.parse(raw) : []);
    }
    catch {
        return new Set();
    }
}
function writeDeselected(keys) {
    if (typeof window === "undefined")
        return;
    window.sessionStorage.setItem(DESELECTED_KEY, JSON.stringify([...keys]));
}
function readGuestCart() {
    if (typeof window === "undefined")
        return [];
    try {
        const raw = window.localStorage.getItem(GUEST_CART_KEY);
        if (!raw)
            return [];
        const parsed = JSON.parse(raw);
        return parsed.map((line) => ({
            ...line,
            variantId: line.variantId ?? null,
        }));
    }
    catch {
        return [];
    }
}
function writeGuestCart(lines) {
    if (typeof window === "undefined")
        return;
    window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(lines));
}
async function hydrateGuestLines(guestLines) {
    if (guestLines.length === 0)
        return [];
    const ids = guestLines.map((line) => line.productId).join(",");
    const res = await fetch(`/api/products?ids=${encodeURIComponent(ids)}`);
    if (!res.ok)
        return [];
    const json = await res.json();
    const products = json.data ?? [];
    return guestLines
        .map((guestLine) => {
        const product = products.find((item) => item.id === guestLine.productId);
        if (!product)
            return null;
        const variant = guestLine.variantId
            ? product.variants.find((item) => item.id === guestLine.variantId)
            : undefined;
        if (guestLine.variantId && !variant) {
            return null;
        }
        const price = variant?.price ?? product.price;
        const compareAt = variant?.compareAtPrice ?? product.compareAtPrice;
        const compareAtPrice = compareAt != null ? Number(compareAt) : null;
        const discountPercent = product.discountPercent != null
            ? Number(product.discountPercent)
            : compareAtPrice && compareAtPrice > price
                ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100)
                : null;
        return {
            productId: product.id,
            variantId: guestLine.variantId,
            variantLabel: variant?.label ?? null,
            name: product.name,
            slug: product.slug,
            price,
            compareAtPrice,
            discountPercent,
            image: variant?.image ?? product.image,
            colorway: product.colorway,
            stock: variant?.stock ?? product.stock,
            quantity: guestLine.quantity,
        };
    })
        .filter((line) => line !== null);
}
async function fetchServerCart() {
    const res = await fetch("/api/cart");
    if (!res.ok)
        return [];
    const json = await res.json();
    return json.data ?? [];
}
export function CartProvider({ children }) {
    const { status } = useSession();
    const [lines, setLines] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    // Slide-in cart drawer (opened after adding an item or from the header cart icon).
    const [isCartOpen, setIsCartOpen] = useState(false);
    const openCart = useCallback(() => setIsCartOpen(true), []);
    const closeCart = useCallback(() => setIsCartOpen(false), []);
    const [deselected, setDeselectedState] = useState(() => readDeselected());
    const setDeselected = useCallback((next) => {
        setDeselectedState(next);
        writeDeselected(next);
    }, []);
    // Reads the cart for the current session (merging a guest cart into the account first).
    // Kept free of state updates so the effect below only sets state in callbacks.
    const fetchLines = useCallback(async () => {
        if (status === "authenticated") {
            const guestLines = readGuestCart();
            if (guestLines.length > 0) {
                await fetch("/api/cart/merge", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        items: guestLines,
                    }),
                });
                writeGuestCart([]);
            }
            return fetchServerCart();
        }
        return hydrateGuestLines(readGuestCart());
    }, [status]);
    useEffect(() => {
        if (status === "loading")
            return;
        let active = true;
        fetchLines()
            .then((next) => active && setLines(next))
            .catch(() => {})
            .finally(() => active && setIsLoading(false));
        return () => {
            active = false;
        };
    }, [status, fetchLines]);
    /** Re-reads the cart (e.g. after a payment), showing the loading state meanwhile. */
    const load = useCallback(async () => {
        if (status === "loading")
            return;
        setIsLoading(true);
        try {
            setLines(await fetchLines());
        }
        finally {
            setIsLoading(false);
        }
    }, [status, fetchLines]);
    const addItem = useCallback(async (productId, quantity = 1, variantId = null) => {
        if (status === "authenticated") {
            const res = await fetch("/api/cart", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    productId,
                    quantity,
                    variantId,
                }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error(json?.message ?? "Could not add this item to your cart");
            }
            const next = json.data ?? [];
            setLines(next);
            return next;
        }
        const guestLines = readGuestCart();
        const existing = guestLines.find((line) => sameLine(line, productId, variantId));
        const nextGuestLines = existing
            ? guestLines.map((line) => sameLine(line, productId, variantId)
                ? {
                    ...line,
                    quantity: line.quantity + quantity,
                }
                : line)
            : [
                ...guestLines,
                {
                    productId,
                    variantId,
                    quantity,
                },
            ];
        const hydrated = await hydrateGuestLines(nextGuestLines);
        const hydratedLine = hydrated.find((line) => sameLine(line, productId, variantId));
        if (!hydratedLine) {
            throw new Error("This product is no longer available");
        }
        if (hydratedLine.quantity > hydratedLine.stock) {
            throw new Error(`Only ${hydratedLine.stock} left in stock`);
        }
        writeGuestCart(nextGuestLines);
        setLines(hydrated);
        return hydrated;
    }, [status]);
    // A removed line forgets its untick, so adding the product again selects it.
    const forgetDeselected = useCallback((productId, variantId) => {
        const key = lineKey(productId, variantId);
        setDeselectedState((current) => {
            if (!current.has(key))
                return current;
            const next = new Set(current);
            next.delete(key);
            writeDeselected(next);
            return next;
        });
    }, []);
    const removeItem = useCallback(async (productId, variantId = null) => {
        if (status === "authenticated") {
            const params = new URLSearchParams({
                productId,
            });
            if (variantId !== null) {
                params.set("variantId", String(variantId));
            }
            const res = await fetch(`/api/cart?${params.toString()}`, {
                method: "DELETE",
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error(json?.message ?? "Could not remove this item");
            }
            forgetDeselected(productId, variantId);
            setLines(json.data ?? []);
            return;
        }
        const guestLines = readGuestCart().filter((line) => !sameLine(line, productId, variantId));
        writeGuestCart(guestLines);
        forgetDeselected(productId, variantId);
        setLines(await hydrateGuestLines(guestLines));
    }, [status, forgetDeselected]);
    const updateQuantity = useCallback(async (productId, quantity, variantId = null) => {
        if (quantity <= 0) {
            await removeItem(productId, variantId);
            return;
        }
        if (status === "authenticated") {
            const res = await fetch("/api/cart", {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    productId,
                    quantity,
                    variantId,
                }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error(json?.message ?? "Could not update quantity");
            }
            setLines(json.data ?? []);
            return;
        }
        const guestLines = readGuestCart().map((line) => sameLine(line, productId, variantId)
            ? {
                ...line,
                quantity,
            }
            : line);
        const hydrated = await hydrateGuestLines(guestLines);
        const hydratedLine = hydrated.find((line) => sameLine(line, productId, variantId));
        if (hydratedLine && hydratedLine.quantity > hydratedLine.stock) {
            throw new Error(`Only ${hydratedLine.stock} left in stock`);
        }
        writeGuestCart(guestLines);
        setLines(hydrated);
    }, [status, removeItem]);
    const clear = useCallback(async () => {
        if (status === "authenticated") {
            await fetch("/api/cart", {
                method: "DELETE",
            });
        }
        else {
            writeGuestCart([]);
        }
        setLines([]);
        setDeselected(new Set());
    }, [status, setDeselected]);
    const isSelected = useCallback((productId, variantId) => !deselected.has(lineKey(productId, variantId)), [deselected]);
    const toggleSelected = useCallback((productId, variantId) => {
        const key = lineKey(productId, variantId);
        const next = new Set(deselected);
        if (next.has(key)) {
            next.delete(key);
        }
        else {
            next.add(key);
        }
        setDeselected(next);
    }, [deselected, setDeselected]);
    /** "Buy now": order only this line, leaving the rest of the cart unticked. */
    const selectOnly = useCallback((productId, variantId, allLines) => {
        const keep = lineKey(productId, variantId);
        setDeselected(new Set(allLines.map((line) => lineKey(line.productId, line.variantId)).filter((key) => key !== keep)));
    }, [setDeselected]);
    const selectAll = useCallback(() => {
        setDeselected(new Set());
    }, [setDeselected]);
    const clearSelection = useCallback(() => {
        setDeselected(new Set(lines.map((line) => lineKey(line.productId, line.variantId))));
    }, [lines, setDeselected]);
    const selectedLines = useMemo(() => lines.filter((line) => !deselected.has(lineKey(line.productId, line.variantId))), [lines, deselected]);
    const subtotal = useMemo(() => lines.reduce((sum, line) => sum + line.price * line.quantity, 0), [lines]);
    const totalCount = useMemo(() => lines.reduce((sum, line) => sum + line.quantity, 0), [lines]);
    const selectedSubtotal = useMemo(() => selectedLines.reduce((sum, line) => sum + line.price * line.quantity, 0), [selectedLines]);
    const selectedCount = useMemo(() => selectedLines.reduce((sum, line) => sum + line.quantity, 0), [selectedLines]);
    const value = {
        lines,
        isLoading,
        subtotal,
        totalCount,
        addItem,
        updateQuantity,
        removeItem,
        clear,
        refresh: load,
        isSelected,
        toggleSelected,
        selectAll,
        selectOnly,
        clearSelection,
        isCartOpen,
        openCart,
        closeCart,
        selectedLines,
        selectedSubtotal,
        selectedCount,
    };
    return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() {
    const ctx = useContext(CartContext);
    if (!ctx) {
        throw new Error("useCart must be used within a CartProvider");
    }
    return ctx;
}
