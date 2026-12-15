import { expect, test, type Page } from "@playwright/test";
import {
  CURRENT_SCHEMA_VERSION,
  dateDaysAgo,
  makeSnapshot,
  seedFinanceData,
  STORAGE_KEY,
} from "./helpers";

// PRD 4.2「台股市值」「美股市值與匯率」「曝險比率卡」、5.9、5.9a、5.12 節、第 9 節 #73～#73p

test.beforeEach(async ({ page }) => {
  // 只在測試開始前清空一次；不可用 addInitScript，否則測試中的 page.reload() 也會被清空
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
});

const twLeveraged = (page: Page) =>
  page.getByLabel("台股其中槓桿 ETF 市值（2 倍）");
const usLeveraged = (page: Page) => page.getByLabel("美股其中槓桿 ETF 市值");
const multiplier = (page: Page, label: "2 倍" | "3 倍") =>
  page
    .getByRole("group", { name: "美股槓桿 ETF 倍數" })
    .getByRole("button", { name: label });

async function addCash(page: Page, amount: string) {
  await page.getByText("+ 新增現金來源").click();
  await page.getByLabel("金額").fill(amount);
}

async function addDebt(page: Page, category: string, principal: string) {
  await page.getByText("+ 新增負債").click();
  await page.getByLabel("負債類別").last().selectOption(category);
  await page.getByLabel("剩餘本金").last().fill(principal);
}

async function storedData(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? "{}"),
    STORAGE_KEY
  );
}

// #73、#73j、#73l
test("質押＋信貸＋台股正 2：曝險比率 200%，壓力測試與臨界點依倍數下跌", async ({
  page,
}) => {
  await addCash(page, "200000");
  await page.locator('label:has-text("台股市值") input').fill("1500000");
  await twLeveraged(page).fill("500000");
  await addDebt(page, "質押", "400000");
  await addDebt(page, "信貸", "300000");

  await expect(page.getByTestId("exposure-ratio-value")).toHaveText("200.0%");
  await expect(page.getByTestId("exposure-ratio-status")).toHaveText(
    "槓桿偏高"
  );
  await expect(page.getByTestId("exposure-ratio-amounts")).toHaveText(
    "曝險 $2,000,000 ／ 可投資淨資產 $1,000,000"
  );
  await expect(page.getByTestId("exposure-ratio-leveraged")).toHaveText(
    "含槓桿 ETF 額外曝險 $500,000"
  );
  await expect(page.getByTestId("exposure-ratio-impact")).toHaveText(
    "大盤下跌 10%，可投資淨資產約減少 20.0%"
  );
  // 槓桿 ETF 已含在台股市值裡，總資產不重複計入
  await expect(page.getByTestId("total-assets")).toHaveText("$1,700,000");

  // −20%：一般部位 1,000,000 → 800,000、槓桿 ETF 500,000 → 300,000
  await expect(page.getByTestId("stress-test-stock")).toHaveText(
    "$1,500,000 → $1,100,000"
  );
  // 沒有槓桿 ETF 時為 66.7%
  await expect(page.getByTestId("stress-breakpoint-net-worth-zero")).toHaveText(
    "股票再下跌 50.0% → 淨資產歸零"
  );
});

// #73c
test("美股 3 倍、USD 計價：曝險比率 135%，適度槓桿", async ({ page }) => {
  await addCash(page, "100000");
  await page.getByLabel("美股市值", { exact: true }).fill("10000");
  await page.getByLabel(/^美股匯率/).fill("30");
  await usLeveraged(page).fill("4000");
  await expect(multiplier(page, "2 倍")).toHaveAttribute(
    "aria-pressed",
    "true"
  );

  await multiplier(page, "3 倍").click();

  await expect(multiplier(page, "3 倍")).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.getByTestId("exposure-ratio-value")).toHaveText("135.0%");
  await expect(page.getByTestId("exposure-ratio-status")).toHaveText(
    "適度槓桿"
  );
});

// #73e、#73f、#73g
test("超過台股市值時提示並以市值為上限；可投資淨資產 ≤ 0 時無法計算；沒有股票時不顯示", async ({
  page,
}) => {
  await expect(page.getByTestId("exposure-ratio-value")).toHaveCount(0);
  await expect(page.getByTestId("exposure-ratio-unavailable")).toHaveCount(0);

  await page.locator('label:has-text("台股市值") input').fill("300000");
  await twLeveraged(page).fill("500000");

  await expect(
    page.getByText("超過台股市值，計算時以台股市值為上限")
  ).toBeVisible();
  await expect(page.getByTestId("exposure-ratio-value")).toHaveText("200.0%");

  await addDebt(page, "信貸", "400000");

  await expect(page.getByTestId("exposure-ratio-unavailable")).toHaveText(
    "可投資淨資產 ≤ 0，無法計算曝險比率"
  );
  await expect(page.getByTestId("exposure-ratio-value")).toHaveCount(0);
});

// #73n
test("今日草稿沿用最近一筆快照的槓桿 ETF 市值與倍數", async ({ page }) => {
  await seedFinanceData(page, [
    makeSnapshot(dateDaysAgo(1), {
      twStockValue: 800000,
      twLeveragedValue: 200000,
      usStockValue: 5000,
      usLeveragedValue: 1000,
      usLeveragedMultiplier: 3,
      exchangeRate: 30,
    }),
  ]);

  await expect(twLeveraged(page)).toHaveValue("200,000");
  await expect(usLeveraged(page)).toHaveValue("1,000");
  await expect(multiplier(page, "3 倍")).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});

// #73o
test("V9 舊資料遷移後槓桿 ETF 為 0、2 倍，存檔寫入目前版本", async ({
  page,
}) => {
  const {
    twLeveragedValue: _tw,
    usLeveragedValue: _us,
    usLeveragedMultiplier: _m,
    ...v9
  } = makeSnapshot(dateDaysAgo(1), {
    cashSources: [
      { id: "c1", name: "銀行", amount: 300000, restricted: false },
    ],
    twStockValue: 700000,
  });
  await seedFinanceData(page, [v9], 9);

  await expect(twLeveraged(page)).toHaveValue("");
  await expect(multiplier(page, "2 倍")).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(page.getByTestId("exposure-ratio-value")).toHaveText("70.0%");

  await page.getByTestId("save-button").click();
  const data = await storedData(page);
  expect(data.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  expect(data.snapshots[0]).toMatchObject({
    twLeveragedValue: 0,
    usLeveragedValue: 0,
    usLeveragedMultiplier: 2,
  });
});

// #73p
test("備份往返：槓桿 ETF 市值與 3 倍設定完整還原", async ({ page }) => {
  await seedFinanceData(page, [
    makeSnapshot(dateDaysAgo(0), {
      twStockValue: 800000,
      twLeveragedValue: 200000,
      usStockValue: 5000,
      usLeveragedValue: 1000,
      usLeveragedMultiplier: 3,
      exchangeRate: 30,
    }),
  ]);
  const downloadPromise = page.waitForEvent("download");
  await page.getByText("匯出備份").click();
  const backupPath = await (await downloadPromise).path();

  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(twLeveraged(page)).toHaveValue("");

  await page.setInputFiles('input[type="file"]', backupPath);
  await page.getByText("確認覆蓋匯入").click();

  await expect(twLeveraged(page)).toHaveValue("200,000");
  await expect(usLeveraged(page)).toHaveValue("1,000");
  await expect(multiplier(page, "3 倍")).toHaveAttribute(
    "aria-pressed",
    "true"
  );
});
