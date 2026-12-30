import { prisma } from "./prisma";

export interface Element14ProductResult {
  sku: string;
  mpn: string;
  manufacturer: string;
  description: string;
  stock: number;
  unitPrice: number;
  currency: string;
  moq: number;
  leadTimeDays: number;
  rohsStatus: string;
  productUrl: string;
  datasheetUrl?: string;
  imageUrl?: string;
  priceBreaks: { from: number; to: number; cost: number }[];
  isSimulated: boolean;
}

export interface Element14SearchResponse {
  query: string;
  searchType: "any" | "manuPartNum" | "id";
  storeId: string;
  isSimulated: boolean;
  fetchedAt: string;
  products: Element14ProductResult[];
}

const SIMULATED_CATALOG: Element14ProductResult[] = [
  {
    sku: "2064363",
    mpn: "STM32F407VGT6",
    manufacturer: "STMicroelectronics",
    description: "ARM Cortex-M4 32-bit MCU, 1MB Flash, 168MHz, LQFP-100",
    stock: 1420,
    unitPrice: 9.15,
    currency: "USD",
    moq: 1,
    leadTimeDays: 3,
    rohsStatus: "Compliant",
    productUrl: "https://in.element14.com/p/2064363",
    datasheetUrl: "https://www.st.com/resource/en/datasheet/stm32f407vg.pdf",
    priceBreaks: [
      { from: 1, to: 9, cost: 9.45 },
      { from: 10, to: 99, cost: 9.15 },
      { from: 100, to: 499, cost: 8.40 },
    ],
    isSimulated: true,
  },
  {
    sku: "1469170",
    mpn: "LM2596S-5.0/NOPB",
    manufacturer: "Texas Instruments",
    description: "Simple Switcher Buck Regulator 5V 3A TO-263-5",
    stock: 860,
    unitPrice: 2.75,
    currency: "USD",
    moq: 1,
    leadTimeDays: 2,
    rohsStatus: "Compliant",
    productUrl: "https://in.element14.com/p/1469170",
    priceBreaks: [
      { from: 1, to: 24, cost: 2.85 },
      { from: 25, to: 99, cost: 2.75 },
      { from: 100, to: 499, cost: 2.35 },
    ],
    isSimulated: true,
  },
  {
    sku: "1831234",
    mpn: "53261-0471",
    manufacturer: "Molex",
    description: "PicoBlade 1.25mm Pitch Right-Angle SMD Header 4-Way",
    stock: 4200,
    unitPrice: 0.58,
    currency: "USD",
    moq: 10,
    leadTimeDays: 2,
    rohsStatus: "Compliant",
    productUrl: "https://in.element14.com/p/1831234",
    priceBreaks: [
      { from: 10, to: 99, cost: 0.62 },
      { from: 100, to: 499, cost: 0.52 },
    ],
    isSimulated: true,
  },
  {
    sku: "2492107",
    mpn: "BME280",
    manufacturer: "Bosch Sensortec",
    description: "Combined Humidity, Pressure & Temperature Sensor LGA-8",
    stock: 615,
    unitPrice: 3.95,
    currency: "USD",
    moq: 1,
    leadTimeDays: 4,
    rohsStatus: "Compliant",
    productUrl: "https://in.element14.com/p/2492107",
    priceBreaks: [
      { from: 1, to: 24, cost: 4.10 },
      { from: 25, to: 99, cost: 3.95 },
    ],
    isSimulated: true,
  },
];

/**
 * Normalizes raw Element14 Partner API v1.5 JSON payload into Caldor ERP product format.
 */
export function normalizeElement14Payload(
  raw: Record<string, unknown>,
  storeId: string
): Element14ProductResult[] {
  const root =
    (raw.manufacturerPartNumberSearchReturn as Record<string, unknown>) ||
    (raw.keywordSearchReturn as Record<string, unknown>) ||
    (raw.premierFarnellPartNumberReturn as Record<string, unknown>) ||
    raw;

  const list = (root?.products as Record<string, unknown>[]) || [];
  return list.map((p) => {
    const prices = (p.prices as { from?: number; to?: number; cost?: number }[]) || [];
    const stockInfo = p.stock as { level?: number; leastLeadTime?: number } | undefined;
    const sku = String(p.sku || "");
    return {
      sku,
      mpn: String(p.translatedManufacturerPartNumber || p.manufacturerPartNumber || ""),
      manufacturer: String(p.brandName || "Unknown"),
      description: String(p.displayName || ""),
      stock: Number(stockInfo?.level ?? p.inv ?? 0),
      unitPrice: Number(prices[0]?.cost ?? 0),
      currency: "USD",
      moq: Number(p.translatedMinimumOrderQuality ?? 1),
      leadTimeDays: Math.ceil(Number(stockInfo?.leastLeadTime ?? 48) / 24),
      rohsStatus: String(p.rohsStatusCode || "Compliant"),
      productUrl: `https://${storeId}/p/${sku}`,
      datasheetUrl: (p.datasheets as { url?: string }[])?.[0]?.url,
      priceBreaks: prices.map((pr) => ({
        from: Number(pr.from ?? 1),
        to: Number(pr.to ?? 9999),
        cost: Number(pr.cost ?? 0),
      })),
      isSimulated: false,
    };
  });
}

export async function searchElement14Products(
  query: string,
  searchType: "any" | "manuPartNum" | "id" = "any"
): Promise<Element14SearchResponse> {
  const start = Date.now();
  const apiKey = process.env.ELEMENT14_API_KEY;
  const storeId = process.env.ELEMENT14_STORE_ID || "in.element14.com";
  const baseUrl = process.env.ELEMENT14_BASE_URL || "https://api.element14.com/catalog/products";
  const fetchedAt = new Date().toISOString();

  if (!apiKey) {
    const q = query.toLowerCase();
    const matched = SIMULATED_CATALOG.filter(
      (p) =>
        p.mpn.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.manufacturer.toLowerCase().includes(q)
    );

    await prisma.externalApiLog.create({
      data: {
        provider: "ELEMENT14",
        endpoint: `${baseUrl}?term=${searchType}:${query}`,
        method: "GET",
        statusCode: 200,
        isSimulated: true,
        requestMeta: { query, searchType, storeId },
        responseMeta: { count: matched.length },
        durationMs: Date.now() - start,
      },
    });

    return {
      query,
      searchType,
      storeId,
      isSimulated: true,
      fetchedAt,
      products: matched.length > 0 ? matched : SIMULATED_CATALOG,
    };
  }

  const params = new URLSearchParams({
    versionNumber: "1.5",
    term: `${searchType}:${query}`,
    "storeInfo.id": storeId,
    "resultsSettings.offset": "0",
    "resultsSettings.numberOfResults": "15",
    "resultsSettings.responseGroup": "large,prices,inventory",
    "callInfo.responseDataFormat": "json",
    "callInfo.apiKey": apiKey,
  });

  const url = `${baseUrl}?${params.toString()}`;
  const res = await fetch(url, { next: { revalidate: 0 } });
  const durationMs = Date.now() - start;

  if (!res.ok) {
    await prisma.externalApiLog.create({
      data: {
        provider: "ELEMENT14",
        endpoint: baseUrl,
        method: "GET",
        statusCode: res.status,
        isSimulated: false,
        requestMeta: { query, searchType, storeId },
        durationMs,
      },
    });
    throw new Error(`Element14 API error: HTTP ${res.status}`);
  }

  const json = (await res.json()) as Record<string, unknown>;
  const products = normalizeElement14Payload(json, storeId);

  await prisma.externalApiLog.create({
    data: {
      provider: "ELEMENT14",
      endpoint: baseUrl,
      method: "GET",
      statusCode: 200,
      isSimulated: false,
      requestMeta: { query, searchType, storeId },
      responseMeta: { count: products.length },
      durationMs,
    },
  });

  return {
    query,
    searchType,
    storeId,
    isSimulated: false,
    fetchedAt,
    products,
  };
}


export interface Element14OrderConfigStatus {
  orderApiConfigured: boolean;
  catalogApiConfigured: boolean;
  storeId: string;
  orderHistoryPortalUrl: string;
  supportedOrderApiCapabilities: string[];
  trackingNote: string;
}

export function getElement14OrderConfigStatus(): Element14OrderConfigStatus {
  const storeId = process.env.ELEMENT14_STORE_ID || "in.element14.com";
  return {
    orderApiConfigured: Boolean(process.env.ELEMENT14_ORDER_API_KEY?.trim()),
    catalogApiConfigured: Boolean(process.env.ELEMENT14_API_KEY?.trim()),
    storeId,
    orderHistoryPortalUrl: `https://${storeId}/webapp/wcs/stores/servlet/OrderStatusView`,
    supportedOrderApiCapabilities: [
      "JWT Authentication (Trade Account)",
      "Cart Management (Add / Update / View / Clear)",
      "Shipping Address & Method Retrieval",
      "Order Review & Order Submit",
    ],
    trackingNote:
      "Per Element14 Partner API documentation, the Order API covers Cart, Checkout, and Order Submit; live carrier tracking is provided through the Element14 Order History portal or EDI feeds, paired here with Caldor ERP PO-to-DeliveryNote-to-GRN tracking.",
  };
}
