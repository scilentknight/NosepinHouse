/**
 * Idempotent seed: safe to run repeatedly (`npx prisma db seed`).
 *  1. Nepal address book (provinces → districts → municipalities)
 *  2. Store settings, shipping zone and VAT
 *  3. Initial admin from SEED_ADMIN_* environment variables (validated + bcrypt-hashed)
 *  4. Jewellery catalogue (categories + products built from the real product photos in
 *     public/uploads/products, classified in prisma/data/demo-catalogue.json). Skipped when
 *     SEED_DEMO_CATALOGUE=false. No orders, views or reviews are fabricated: analytics and
 *     recommendations only ever reflect real activity.
 */
import { PrismaClient } from "@prisma/client";
import fs from "fs/promises";
import path from "path";
import bcrypt from "bcryptjs";
import { formValidation, summarizeErrors } from "../lib/validation/formValidation.js";

const prisma = new PrismaClient();
const root = process.cwd();

/* ---------------------------------------------------------------- */
/* Deterministic PRNG so the catalogue is identical on every machine */
/* ---------------------------------------------------------------- */
function mulberry32(seed) {
  return function next() {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261207);
const pick = (list) => list[Math.floor(rand() * list.length)];
const between = (min, max) => min + rand() * (max - min);
const roundTo = (value, step) => Math.round(value / step) * step;
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

/* ---------------------------------------------------------------- */
async function seedAddressBook() {
  if ((await prisma.addressBook.count()) > 0) return console.log("• Address book already present");
  const raw = await fs.readFile(path.join(root, "prisma", "data", "nepal-address-book.json"), "utf-8");
  const { provinces, districts, municipalities } = JSON.parse(raw);
  const provinceIds = new Map();
  for (const p of provinces) {
    const row = await prisma.addressBook.create({ data: { level: "PROVINCE", name: p.name } });
    provinceIds.set(p.id, row.id);
  }
  const districtIds = new Map();
  for (const d of districts) {
    const parentId = provinceIds.get(d.provinceId);
    if (!parentId) continue;
    const row = await prisma.addressBook.create({ data: { level: "DISTRICT", name: d.name, parentId } });
    districtIds.set(d.id, row.id);
  }
  const rows = municipalities
    .filter((m) => districtIds.has(m.districtId))
    .map((m) => ({
      level: "MUNICIPALITY",
      name: m.name,
      parentId: districtIds.get(m.districtId),
      municipalityType: m.municipalityType,
      wardCount: m.wardCount,
    }));
  await prisma.addressBook.createMany({ data: rows });
  console.log(`• Address book: ${provinces.length} provinces, ${districts.length} districts, ${rows.length} municipalities`);
}

async function seedSettings() {
  await prisma.paymentSettings.upsert({ where: { id: "singleton" }, update: {}, create: { id: "singleton" } });
  await prisma.emailSettings.upsert({ where: { id: "singleton" }, update: {}, create: { id: "singleton", fromName: "NosepinHouse" } });
  await prisma.invoiceSettings.upsert({
    where: { id: "singleton" },
    update: {},
    create: { id: "singleton", companyName: "NOSEPIN HOUSE", addressLine1: "New Road, Kathmandu", phone: "01-5331582" },
  });
  await prisma.shippingZone.upsert({
    where: { country: "Nepal" },
    update: {},
    create: { country: "Nepal", label: "Nepal (standard delivery)", rate: 150, freeShippingMinOrder: 10000, isDefault: true },
  });
  await prisma.taxRate.upsert({ where: { country: "Nepal" }, update: {}, create: { country: "Nepal", label: "VAT", percent: 13, active: true } });
  console.log("• Settings, shipping zone and VAT ready");
}

async function seedAdmin() {
  const input = {
    name: process.env.SEED_ADMIN_NAME,
    email: process.env.SEED_ADMIN_EMAIL,
    phoneCountryCode: process.env.SEED_ADMIN_PHONE_CODE || "+977",
    phone: process.env.SEED_ADMIN_PHONE,
    password: process.env.SEED_ADMIN_PASSWORD,
    confirmPassword: process.env.SEED_ADMIN_PASSWORD,
  };
  if (!input.email || !input.password) {
    console.log("• SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — skipping admin seed");
    return null;
  }
  // Same validation policy as the registration API (name, Nepal phone, password strength).
  const { success, data, errors } = formValidation("register", input);
  if (!success) throw new Error(`Admin seed values are invalid:\n  ${summarizeErrors(errors, "register").join("\n  ")}`);

  const existing = await prisma.user.findUnique({ where: { email: data.email } });
  if (existing) {
    if (existing.role !== "ADMIN") await prisma.user.update({ where: { id: existing.id }, data: { role: "ADMIN" } });
    console.log("• Admin already exists (unchanged)");
    return existing;
  }
  const phoneOwner = await prisma.user.findFirst({ where: { phoneCountryCode: data.phoneCountryCode, phone: data.phone } });
  if (phoneOwner) throw new Error("Admin seed phone number is already used by another account.");

  const admin = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      phoneCountryCode: data.phoneCountryCode,
      phone: data.phone,
      passwordHash: await bcrypt.hash(data.password, Number(process.env.BCRYPT_ROUNDS) || 12),
      role: "ADMIN",
      emailVerified: new Date(),
    },
  });
  console.log(`• Admin created (id ${admin.id})`); // credentials are never logged
  return admin;
}

/* ---------------------------------------------------------------- */
/* Jewellery catalogue                                               */
/* ---------------------------------------------------------------- */
const CATEGORIES = [
  { type: "nosepin", slug: "nosepins", name: "Nosepins & Naths", description: "Studs, rings and traditional naths, from everyday diamond points to bridal kundan.", price: [3500, 38000] },
  { type: "earrings", slug: "earrings", name: "Earrings", description: "Jhumkas, studs, hoops and chandbalis for every occasion.", price: [4500, 65000] },
  { type: "necklace", slug: "necklaces", name: "Necklaces & Pendants", description: "Chains, chokers, pearl strands and pendants.", price: [9000, 185000] },
  { type: "bridal-set", slug: "bridal-sets", name: "Bridal Sets", description: "Complete wedding sets — necklace, earrings and tikka — crafted for the big day.", price: [85000, 650000] },
  { type: "bangles", slug: "bangles-bracelets", name: "Bangles & Bracelets", description: "Gold bangles, kadas, bracelets and anklets.", price: [7500, 145000] },
  { type: "ring", slug: "rings", name: "Rings", description: "Solitaires, bands and statement cocktail rings.", price: [5500, 120000] },
];

const NOUN = {
  nosepin: ["Nosepin", "Nose Stud", "Nath", "Nose Ring"],
  earrings: ["Jhumka", "Drop Earrings", "Stud Earrings", "Chandbali", "Hoop Earrings"],
  necklace: ["Necklace", "Choker", "Pendant Necklace", "Layered Chain", "Rani Haar"],
  "bridal-set": ["Bridal Set", "Wedding Set", "Bridal Necklace Set"],
  bangles: ["Bangle Pair", "Kada", "Bracelet", "Bangle Set"],
  ring: ["Ring", "Cocktail Ring", "Band", "Solitaire Ring"],
};
const MOTIF = ["Lotus", "Peacock", "Paisley", "Chandni", "Mayur", "Kamal", "Tara", "Leaf", "Heritage", "Temple", "Jaal", "Moonlit", "Sitara", "Rani", "Gulab", "Meenakari"];
const METAL_LABEL = { gold: "22K Gold", silver: "Sterling Silver", "rose-gold": "Rose Gold", mixed: "Two-Tone" };
const STONE_LABEL = { kundan: "Kundan", diamond: "Diamond", pearl: "Pearl", ruby: "Ruby", emerald: "Emerald", polki: "Polki", none: "" };
const METAL_PRICE = { gold: 1.0, "rose-gold": 0.9, mixed: 0.8, silver: 0.32 };
const STONE_PRICE = { diamond: 1.45, polki: 1.3, emerald: 1.2, ruby: 1.2, kundan: 1.05, pearl: 0.9, none: 0.85 };
const OCCASION_TEXT = { wedding: "weddings and ceremonies", festive: "Dashain, Tihar and festive evenings", "daily-wear": "everyday wear", party: "parties and celebrations" };

function describe(item, name) {
  const metal = METAL_LABEL[item.metal] ?? "gold";
  const stone = STONE_LABEL[item.stone];
  const craft = item.style === "minimal" ? "clean, lightweight lines" : item.style === "contemporary" ? "a modern silhouette" : "traditional hand-finished detailing";
  return {
    short: `${name} in ${metal.toLowerCase()}${stone ? ` with ${stone.toLowerCase()} stones` : ""} — ${craft}, made for ${OCCASION_TEXT[item.occasion] ?? "every occasion"}.`,
    full: `<p>The ${name} is crafted in ${metal.toLowerCase()}${stone ? ` and set with ${stone.toLowerCase()} stones` : ""}, with ${craft}. A ${item.style} piece designed for ${OCCASION_TEXT[item.occasion] ?? "every occasion"}.</p><ul><li>Metal: ${metal}</li>${stone ? `<li>Stones: ${stone}</li>` : ""}<li>Style: ${item.style}</li><li>Hallmarked and certified; free cleaning at our New Road counter.</li></ul>`,
  };
}

async function seedCatalogue() {
  if (process.env.SEED_DEMO_CATALOGUE === "false") return console.log("• Catalogue seed disabled");
  if ((await prisma.product.count()) > 0) return console.log("• Products already present — catalogue seed skipped");

  const items = JSON.parse(await fs.readFile(path.join(root, "prisma", "data", "demo-catalogue.json"), "utf-8"));
  const categoryIds = new Map();
  for (const [index, c] of CATEGORIES.entries()) {
    const cover = items.find((i) => i.type === c.type);
    const row = await prisma.category.upsert({
      where: { slug: c.slug },
      update: {},
      create: { slug: c.slug, name: c.name, description: c.description, sortOrder: index, isFeatured: true, image: cover ? `/uploads/products/${cover.f}` : null },
    });
    categoryIds.set(c.type, { id: row.id, cfg: c });
  }
  const brand = await prisma.brand.upsert({
    where: { slug: "nosepin-house" },
    update: {},
    create: { slug: "nosepin-house", name: "Nosepin House", description: "In-house designs from our Kathmandu workshop." },
  });

  const usedNames = new Set();
  const now = Date.now();
  let created = 0;
  for (const [index, item] of items.entries()) {
    const category = categoryIds.get(item.type);
    if (!category) continue;
    const stone = STONE_LABEL[item.stone];
    let name;
    do {
      name = [pick(MOTIF), stone || null, pick(NOUN[item.type])].filter(Boolean).join(" ");
      if (usedNames.has(name)) name = `${name} ${["II", "III", "IV", "V"][Math.floor(rand() * 4)]}`;
    } while (usedNames.has(name));
    usedNames.add(name);

    const [lo, hi] = category.cfg.price;
    const base = between(lo, hi) * (METAL_PRICE[item.metal] ?? 1) * (STONE_PRICE[item.stone] ?? 1);
    const price = Math.max(1500, roundTo(base, 50));
    const onSale = rand() < 0.22;
    const compareAtPrice = onSale ? roundTo(price * between(1.08, 1.3), 50) : null;
    const costPrice = roundTo(price * between(0.62, 0.78), 10);
    const stockRoll = rand();
    const stock = stockRoll < 0.06 ? 0 : stockRoll < 0.16 ? Math.ceil(between(1, 4)) : Math.ceil(between(6, 40));
    const createdAt = new Date(now - Math.floor(between(0, 120)) * 86400000 - index * 60000);
    const text = describe(item, name);
    const tags = [item.type, item.metal, item.stone !== "none" ? item.stone : null, item.style, item.occasion].filter(Boolean);

    await prisma.product.create({
      data: {
        name,
        slug: `${slugify(name)}-${index + 1}`,
        sku: `NH-${item.type.slice(0, 3).toUpperCase()}-${String(index + 1).padStart(4, "0")}`,
        categoryId: category.id,
        brandId: brand.id,
        shortDescription: text.short,
        fullDescription: text.full,
        price,
        compareAtPrice,
        costPrice,
        discountPercent: compareAtPrice ? Math.round((1 - price / compareAtPrice) * 100) : null,
        hasDiscount: Boolean(compareAtPrice),
        isOnSale: Boolean(compareAtPrice),
        stock,
        lowStockAlert: 5,
        stockStatus: stock > 0 ? "IN_STOCK" : "OUT_OF_STOCK",
        featuredImage: `/uploads/products/${item.f}`,
        colorway: item.metal === "silver" ? "silver" : item.metal === "rose-gold" ? "rose" : "gold",
        jewelleryType: item.type,
        metal: item.metal,
        stoneType: item.stone,
        style: item.style,
        occasion: item.occasion,
        tags,
        metaKeywords: tags.join(", "),
        isNewArrival: now - createdAt.getTime() < 21 * 86400000,
        status: "PUBLISHED",
        publishedAt: createdAt,
        createdAt,
        images: { create: [{ url: `/uploads/products/${item.f}`, alt: name, sortOrder: 0 }] },
      },
    });
    created++;
  }
  console.log(`• Catalogue: ${CATEGORIES.length} categories, ${created} products`);
}

async function main() {
  await seedAddressBook();
  await seedSettings();
  await seedAdmin();
  await seedCatalogue();
}

main()
  .catch((error) => {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
