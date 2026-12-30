import { prisma } from "./prisma";

export interface Element14ProductResult {
  sku: string;
  mpn: string;
  manufacturer: string;
  category: string;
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
  credentialsMissing?: boolean;
  error?: string;
  isSimulated: boolean;
  fetchedAt: string;
  products: Element14ProductResult[];
}

export interface Element14OrderLine {
  orderId: string;
  orderDate: string | null;
  sku: string;
  mpn: string | null;
  productName: string;
  productCategory: string;
  orderedQty: number;
  shippedQty: number | null;
  backorderedQty: number | null;
  unitPrice: number;
  totalPrice: number;
  currency: string;
  orderStatus: string;
  shipmentStatus: string;
  trackingNumber: string | null;
  expectedDeliveryDate: string | null;
}

export interface Element14OrdersResponse {
  state: "OK" | "CREDENTIALS_MISSING" | "AUTH_ERROR" | "API_UNAVAILABLE" | "ENDPOINT_UNSUPPORTED";
  message: string;
  storeId: string;
  orderApiConfigured: boolean;
  jwtConfigured: boolean;
  catalogApiConfigured: boolean;
  historicalOrdersEndpointAvailable: boolean;
  orderHistoryPortalUrl: string;
  syncedAt: string;
  orders: Element14OrderLine[];
}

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
    const category =
      String((p.productCategory as string) || (p.categoryName as string) || "Electronic Components");
    return {
      sku,
      mpn: String(p.translatedManufacturerPartNumber || p.manufacturerPartNumber || ""),
      manufacturer: String(p.brandName || "Unknown"),
      category,
      description: String(p.displayName || ""),
      stock: Number(stockInfo?.level ?? p.inv ?? 0),
      unitPrice: Number(prices[0]?.cost ?? 0),
      currency: storeId.startsWith("in.") ? "INR" : "USD",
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
  const apiKey = process.env.ELEMENT14_API_KEY?.trim();
  const storeId = process.env.ELEMENT14_STORE_ID || "in.element14.com";
  const baseUrl = process.env.ELEMENT14_BASE_URL || "https://api.element14.com/catalog/products";
  const fetchedAt = new Date().toISOString();

  if (!apiKey) {
    return {
      query,
      searchType,
      storeId,
      credentialsMissing: true,
      error: "Connect your Element14 account.",
      isSimulated: false,
      fetchedAt,
      products: [],
    };
  }

  const params = new URLSearchParams({
    versionNumber: "1.5",
    term: `${searchType}:${query}`,
    "storeInfo.id": storeId,
    "resultsSettings.offset": "0",
    "resultsSettings.numberOfResults": "20",
    "resultsSettings.responseGroup": "large,prices,inventory",
    "callInfo.responseDataFormat": "json",
    "callInfo.apiKey": apiKey,
  });

  const url = `${baseUrl}?${params.toString()}`;
  const res = await fetch(url, { cache: "no-store" });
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
    if (res.status === 401 || res.status === 403) {
      throw new Error("Element14 authentication failed. Verify ELEMENT14_API_KEY.");
    }
    throw new Error("Unable to retrieve live Element14 data. Please try again.");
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

/**
 * Queries Element14 Order API with real credentials (api_key + JWT authorization).
 * Per official Element14 Partner API documentation (https://partner.element14.com/order),
 * the Order API supports Cart, Shipping, Order Review, and Order Submit, and does NOT expose
 * a historical order-list or shipment-tracking REST endpoint.
 * Never fabricates or falls back to dummy/internal orders.
 */
export async function fetchElement14LiveOrders(): Promise<Element14OrdersResponse> {
  const start = Date.now();
  const storeId = process.env.ELEMENT14_STORE_ID || "in.element14.com";
  const orderApiKey = process.env.ELEMENT14_ORDER_API_KEY?.trim();
  const jwtToken = process.env.ELEMENT14_JWT_TOKEN?.trim();
  const catalogApiKey = process.env.ELEMENT14_API_KEY?.trim();
  const orderBaseUrl = process.env.ELEMENT14_ORDER_BASE_URL || "https://api.element14.com";
  const orderHistoryPortalUrl = `https://${storeId}/webapp/wcs/stores/servlet/OrderStatusView`;
  const syncedAt = new Date().toISOString();

  if (!orderApiKey || !jwtToken) {
    return {
      state: "CREDENTIALS_MISSING",
      message: !orderApiKey
        ? "Connect your Element14 account."
        : "Connect your Element14 account (JWT authorization token required in ELEMENT14_JWT_TOKEN alongside ELEMENT14_ORDER_API_KEY).",
      storeId,
      orderApiConfigured: Boolean(orderApiKey),
      jwtConfigured: Boolean(jwtToken),
      catalogApiConfigured: Boolean(catalogApiKey),
      historicalOrdersEndpointAvailable: false,
      orderHistoryPortalUrl,
      syncedAt,
      orders: [],
    };
  }

  try {
    const res = await fetch(`${orderBaseUrl}/order/order_review`, {
      method: "GET",
      headers: {
        api_key: orderApiKey,
        authorization: jwtToken.startsWith("Bearer ") ? jwtToken : `Bearer ${jwtToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    const durationMs = Date.now() - start;

    await prisma.externalApiLog.create({
      data: {
        provider: "ELEMENT14_ORDER",
        endpoint: `${orderBaseUrl}/order/order_review`,
        method: "GET",
        statusCode: res.status,
        isSimulated: false,
        requestMeta: { storeId },
        durationMs,
      },
    });

    if (res.status === 401 || res.status === 403) {
      return {
        state: "AUTH_ERROR",
        message: "Element14 authentication failed (HTTP " + res.status + "). Check ELEMENT14_ORDER_API_KEY and ELEMENT14_JWT_TOKEN.",
        storeId,
        orderApiConfigured: true,
        jwtConfigured: true,
        catalogApiConfigured: Boolean(catalogApiKey),
        historicalOrdersEndpointAvailable: false,
        orderHistoryPortalUrl,
        syncedAt,
        orders: [],
      };
    }

    if (!res.ok) {
      return {
        state: "ENDPOINT_UNSUPPORTED",
        message:
          "Element14's official Order API (partner.element14.com/order) supports Cart, Checkout, and Order Submit, and does not provide a historical order-list or shipment-tracking REST endpoint. View placed orders in the Element14 Order History portal.",
        storeId,
        orderApiConfigured: true,
        jwtConfigured: true,
        catalogApiConfigured: Boolean(catalogApiKey),
        historicalOrdersEndpointAvailable: false,
        orderHistoryPortalUrl,
        syncedAt,
        orders: [],
      };
    }

    const payload = (await res.json()) as Record<string, unknown>;
    const rawLines = Array.isArray(payload.items) ? (payload.items as Record<string, unknown>[]) : [];

    const orders: Element14OrderLine[] = rawLines.map((line) => {
      const qty = Number(line.quantity ?? 0);
      const unitPrice = Number(line.unitPrice ?? 0);
      return {
        orderId: String(payload.orderId || payload.cartId || "CART-REVIEW"),
        orderDate: payload.orderDate ? String(payload.orderDate) : null,
        sku: String(line.sku || ""),
        mpn: line.manufacturerPartNumber ? String(line.manufacturerPartNumber) : null,
        productName: String(line.description || line.productName || ""),
        productCategory: String(line.category || "Uncategorized"),
        orderedQty: qty,
        shippedQty: line.shippedQuantity !== undefined ? Number(line.shippedQuantity) : null,
        backorderedQty: line.backorderQuantity !== undefined ? Number(line.backorderQuantity) : null,
        unitPrice,
        totalPrice: Number((qty * unitPrice).toFixed(2)),
        currency: String(payload.currency || "INR"),
        orderStatus: payload.status ? String(payload.status) : "Status unavailable from Element14",
        shipmentStatus: payload.shipmentStatus
          ? String(payload.shipmentStatus)
          : "Status unavailable from Element14",
        trackingNumber: payload.trackingNumber ? String(payload.trackingNumber) : null,
        expectedDeliveryDate: payload.expectedDeliveryDate
          ? String(payload.expectedDeliveryDate)
          : null,
      };
    });

    return {
      state: "OK",
      message:
        orders.length === 0
          ? "No orders found in your Element14 account."
          : `Synchronized ${orders.length} live Element14 line items.`,
      storeId,
      orderApiConfigured: true,
      jwtConfigured: true,
      catalogApiConfigured: Boolean(catalogApiKey),
      historicalOrdersEndpointAvailable: false,
      orderHistoryPortalUrl,
      syncedAt,
      orders,
    };
  } catch (err) {
    console.error("[Element14 Order API Error]", err);
    return {
      state: "API_UNAVAILABLE",
      message: "Unable to retrieve live Element14 data. Please try again.",
      storeId,
      orderApiConfigured: true,
      jwtConfigured: true,
      catalogApiConfigured: Boolean(catalogApiKey),
      historicalOrdersEndpointAvailable: false,
      orderHistoryPortalUrl,
      syncedAt,
      orders: [],
    };
  }
}
