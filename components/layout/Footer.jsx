"use client";
import Link from "next/link";
import { Logo } from "@/components/layout/Logo";
import { ArrowUp } from "lucide-react";
export function Footer() {
    return (<footer className="mt-auto border-t border-[#E8DDD2] bg-[#FBF6EE] text-[#6b5a55] ps-5">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 grid-cols-2 sm:px-6 sm:grid-cols-2 lg:grid-cols-4 lg:px-8">
        {/* Brand */}
        <div>
          <Logo className="-mt-6"/>

          <p className="mt-3 text-sm leading-6 text-[#6b5a55]">
            Timeless jewellery crafted with elegance, quality, and attention to
            detail.
          </p>
        </div>

        {/* Shop */}
        <div>
          <h4 className="text-sm font-semibold text-[#5b1a23]">
            Shop
          </h4>

          <ul className="mt-3 space-y-2 text-sm text-[#6b5a55]">
            <li>
              <Link href="/jewellery" className="transition-colors hover:text-[#b08a3e]">
                All products
              </Link>
            </li>

            <li>
              <Link href="/cart" className="transition-colors hover:text-[#b08a3e]">
                Cart
              </Link>
            </li>

          </ul>
        </div>

        {/* Account */}
        <div>
          <h4 className="text-sm font-semibold text-[#5b1a23]">
            Account
          </h4>

          <ul className="mt-3 space-y-2 text-sm text-[#6b5a55]">
            <li>
              <Link href="/account/orders" className="transition-colors hover:text-[#b08a3e]">
                My orders
              </Link>
            </li>

            <li>
              <Link href="/login" className="transition-colors hover:text-[#b08a3e]">
                Login
              </Link>
            </li>

            <li>
              <Link href="/register" className="transition-colors hover:text-[#b08a3e]">
                Create account
              </Link>
            </li>
          </ul>
        </div>

        {/* Support */}
        <div>
          <h4 className="text-sm font-semibold text-[#5b1a23]">
            Support
          </h4>

          <div className="mt-3 space-y-1 text-sm leading-6 text-[#6b5a55]">
            <p>nosepinhouse2068@gmail.com</p>
            <p>General Line: 01-5332279</p>
            <p>Sales Counter: 01-5331582</p>
          </div>
        </div>
      </div>

      {/* Bottom Bar */}
      <div className="relative border-t border-[#E8DDD2] px-4 py-4 text-center text-xs text-[#6b5a55]">
        <p>&copy; {new Date().getFullYear()} NOSEPIN. All rights reserved.</p>

        <p className="mt-1">
          Cash on Delivery &amp; secure online checkout available.
        </p>

        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top" className="absolute right-35 top-1/2 -translate-y-1/2 cursor-pointer text-[#5b1a23] transition-colors hover:text-[#b08a3e]">
          <ArrowUp className="h-6 w-6" strokeWidth={2}/>
        </button>
      </div>
    </footer>);
}
