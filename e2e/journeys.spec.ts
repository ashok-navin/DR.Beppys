import pg from "pg";
import { expect, test, type Page } from "@playwright/test";
import { E2E } from "./global-setup";

/**
 * Full journeys, desktop project only (see playwright.config.ts). Each run creates one Cash-on-Delivery test order; nothing is charged,
 * e-mail and messaging providers are switched off for the test server).
 */
test.describe.configure({ mode: "serial" });

let orderId = "";
const run = Date.now().toString(36);
const buyerEmail = `e2e-buyer-${run}@example.test`;
const buyerPhone = `9${String(Date.now()).slice(-9)}`;
let trackUrl = "";

async function db<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const c = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL });
  await c.connect();
  try {
    return (await c.query(sql, params)).rows as T[];
  } finally {
    await c.end();
  }
}

async function adminLogin(page: Page, email: string) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: /sign in|log in/i }).click();
  await expect(page).toHaveURL(/\/admin\/(dashboard|orders|$)/);
}

test("a new customer places a Cash on Delivery order and can track it", async ({ page }) => {
  const [{ stock: before }] = await db<{ stock: number }>("SELECT stock FROM products WHERE id = $1", [E2E.productId]);

  await page.goto("/product/dual-tooth-comb");
  await page.getByRole("button", { name: /add to cart/i }).first().click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("drbeepys_cart") || "[]").length)).toBe(1);

  await page.goto("/checkout");
  await page.locator("#ck-name").fill("E2E Buyer");
  await page.locator("#ck-email").fill(buyerEmail);
  await page.locator("#ck-phone").fill(buyerPhone);
  await page.locator("#ck-address").fill("12 Test Street, Testville, Chennai 600001");
  await page.locator("#ck-password").fill("e2e-Buyer-pass-1");
  await page.getByRole("radio", { name: /cash on delivery/i }).click();
  // New customers see "Create Account & Place Order (COD)"; signed-in ones "Place Order (Cash on Delivery)"
  await page.getByRole("button", { name: /place order \((cod|cash on delivery)\)/i }).click();

  await expect(page.getByText("Order placed").first()).toBeVisible({ timeout: 30_000 });
  orderId = ((await page.locator("body").innerText()).match(/DB-\d{6}-[2-9A-HJ-NP-Z]{5}/) || [""])[0];
  expect(orderId).not.toBe("");

  const track = page.getByRole("link", { name: /track your order/i });
  trackUrl = (await track.getAttribute("href")) || "";
  expect(trackUrl).toContain(orderId);
  await track.click();
  await expect(page.getByRole("heading", { level: 1, name: "Order placed" })).toBeVisible();

  const [{ stock: after }] = await db<{ stock: number }>("SELECT stock FROM products WHERE id = $1", [E2E.productId]);
  expect(after).toBe(before - 1);
  const [order] = await db("SELECT payment_method, payment_status, order_status FROM orders WHERE id = $1", [orderId]);
  expect(order).toMatchObject({ payment_method: "Cash on Delivery", payment_status: "pending", order_status: "placed" });
});

test("the owner confirms the order and the customer sees it", async ({ page, browser }) => {
  test.skip(!orderId, "needs the order from the previous test");
  await adminLogin(page, E2E.ownerEmail);
  await page.goto(`/admin/orders?id=${orderId}`);
  await page.getByRole("button", { name: "Confirm order" }).click();
  await expect.poll(async () => (await db<{ order_status: string }>("SELECT order_status FROM orders WHERE id = $1", [orderId]))[0].order_status).toBe("confirmed");

  // The customer's tracking link (signed token, no login) shows the new status
  const guest = await browser.newContext();
  const customerPage = await guest.newPage();
  await customerPage.goto(trackUrl);
  await expect(customerPage.getByRole("heading", { level: 1, name: "Confirmed" })).toBeVisible();
  await guest.close();
});

test("order staff cannot open store settings", async ({ page }) => {
  await adminLogin(page, E2E.staffEmail);
  await page.goto("/admin/settings");
  await expect(page).toHaveURL(/\/admin\/dashboard\?denied=1/);
  expect((await page.request.put("/api/settings", { data: { storeName: "x" } })).status()).toBe(403);
});

test("an admin product edit shows on the storefront immediately", async ({ page, browser }) => {
  await adminLogin(page, E2E.ownerEmail);
  const shopper = await (await browser.newContext()).newPage();
  await shopper.goto("/product/dual-tooth-comb"); // warms the catalogue cache
  const original = (await shopper.getByRole("heading", { level: 1 }).innerText()).trim();

  const marker = `E2E Comb ${Date.now().toString(36)}`;
  const res = await page.request.put("/api/products", { data: { id: E2E.productId, displayName: marker } });
  expect(res.ok()).toBe(true);
  try {
    await shopper.reload();
    await expect(shopper.getByRole("heading", { level: 1 })).toHaveText(marker);
  } finally {
    await page.request.put("/api/products", { data: { id: E2E.productId, displayName: original } });
  }
});
