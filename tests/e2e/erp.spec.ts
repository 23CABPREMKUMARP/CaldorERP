import { test, expect } from "@playwright/test";

test.describe("Caldor ERP End-to-End Smoke Suite", () => {
  test("loads dashboard and navigates core modules", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByText("Enterprise Operations Dashboard")).toBeVisible();

    await page.goto("/inventory");
    await expect(page.getByText("Inventory & Material Store")).toBeVisible();
    await expect(page.getByText("STM32F407VGT6")).toBeVisible();

    await page.goto("/boms");
    await expect(page.getByText("Bill of Materials (BOM) Management")).toBeVisible();
    await expect(page.getByText("BOM-MED-001")).toBeVisible();

    await page.goto("/procurement/element14");
    await expect(page.getByText("Element14 / Farnell Component Sourcing")).toBeVisible();
    await page.getByRole("button", { name: "Search Element14" }).click();
    await expect(page.getByText("2064363")).toBeVisible();

    await page.goto("/ocr");
    await expect(page.getByText("OCR & AI Document Processing")).toBeVisible();
  });
});
