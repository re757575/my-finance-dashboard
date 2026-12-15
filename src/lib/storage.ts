import {
  CURRENT_SCHEMA_VERSION,
  type CashSource,
  type Debt,
  type FinanceData,
  type Snapshot,
} from "@/types/schema";

export const STORAGE_KEY = "my_finance_dashboard_data";
/** 上次備份時間（ISO 8601），獨立於快照 schema，不隨備份匯出（PRD 6.2 節）。 */
export const LAST_BACKUP_KEY = "my_finance_dashboard_last_backup";
/** 範例模式標記：目前的快照是使用者載入的範例資料，獨立於快照 schema，不隨備份匯出（PRD 6.2 節）。 */
export const DEMO_MODE_KEY = "my_finance_dashboard_demo";

export type LoadResult =
  | { status: "empty" }
  | { status: "ok"; data: FinanceData }
  | { status: "corrupted" }
  | { status: "version-mismatch"; foundVersion: unknown };

interface RawSnapshotV1 {
  month: string;
  updatedAt: string;
  cashSources: { id: string; name: string; amount: number }[];
  twStockValue: number;
  usStockValue: number;
  exchangeRate: number;
  loan: number;
  otherDebt: number;
  cashFlow: number;
}

interface RawSnapshotV2 extends RawSnapshotV1 {
  usStockCurrency: "USD" | "TWD";
}

/** V9 以前的快照（尚無槓桿 ETF 欄位）。 */
type RawSnapshotV9 = Omit<
  Snapshot,
  "twLeveragedValue" | "usLeveragedValue" | "usLeveragedMultiplier"
>;

/** V8 以前的快照（尚無 note）。 */
type RawSnapshotV8 = Omit<RawSnapshotV9, "note">;

/** V7 以前的快照（尚無 recurringInvestments）。 */
type RawSnapshotV7 = Omit<RawSnapshotV8, "recurringInvestments">;

/** V6 以前的負債／現金來源／快照（尚無 collateralValue、restricted、realEstateValue）。 */
type RawDebtV6 = Omit<Debt, "collateralValue">;
type RawCashSourceV6 = Omit<CashSource, "restricted">;
type RawSnapshotV6 = Omit<
  RawSnapshotV7,
  "realEstateValue" | "cashSources" | "debts"
> & {
  cashSources: RawCashSourceV6[];
  debts: RawDebtV6[];
};

interface RawSnapshotV3 extends Omit<
  RawSnapshotV6,
  "date" | "targetNetWorth" | "targetCashRatio"
> {
  month: string; // "YYYY-MM"
}

type RawSnapshotV4 = Omit<RawSnapshotV6, "targetNetWorth" | "targetCashRatio">;

type RawSnapshotV5 = Omit<RawSnapshotV6, "targetCashRatio">;

/** V1（無 usStockCurrency）→ V2：美股市值當時一律以 USD 計價換算，遷移時補上此預設值。 */
function migrateV1ToV2(raw: { schemaVersion: 1; snapshots: RawSnapshotV1[] }): {
  schemaVersion: 2;
  snapshots: RawSnapshotV2[];
} {
  return {
    schemaVersion: 2,
    snapshots: raw.snapshots.map((s) => ({ ...s, usStockCurrency: "USD" })),
  };
}

/**
 * V2（loan/otherDebt 單一數字、cashFlow 語意為淨現金流）→ V3：
 * loan 轉為一筆「房貸」類別負債、otherDebt 轉為一筆「其他」類別負債，利率/期數皆補 0
 * （沿用本金，日後由使用者自行補上利率/期數才能看到正確的每月應還款金額）；
 * 新增空的 incomeSources；不沿用舊 cashFlow 數值（語意為淨現金流，與新欄位「支出」相反，沿用會誤導使用者）。
 */
function migrateV2ToV3(raw: { schemaVersion: 2; snapshots: RawSnapshotV2[] }): {
  schemaVersion: 3;
  snapshots: RawSnapshotV3[];
} {
  return {
    schemaVersion: 3,
    snapshots: raw.snapshots.map((s) => {
      const { loan, otherDebt, cashFlow: _cashFlow, ...rest } = s;
      const debts: RawDebtV6[] = [
        {
          id: crypto.randomUUID(),
          name: "銀行貸款",
          category: "房貸",
          principal: loan,
          annualRate: 0,
          remainingMonths: 0,
          repaymentMethod: "amortizing",
        },
        {
          id: crypto.randomUUID(),
          name: "短期/其他負債",
          category: "其他",
          principal: otherDebt,
          annualRate: 0,
          remainingMonths: 0,
          repaymentMethod: "amortizing",
        },
      ];
      return {
        ...rest,
        debts,
        incomeSources: [],
        monthlyExpense: 0,
      };
    }),
  };
}

/**
 * V3（快照顆粒度為「月」，month: "YYYY-MM"）→ V4（顆粒度改為「日」，date: "YYYY-MM-DD"）：
 * date 取自該筆快照 updatedAt 的實際日期（而非統一映射到月初或月底），盡量還原使用者實際存檔當下的日期。
 */
function migrateV3ToV4(raw: { schemaVersion: 3; snapshots: RawSnapshotV3[] }): {
  schemaVersion: 4;
  snapshots: RawSnapshotV4[];
} {
  return {
    schemaVersion: 4,
    snapshots: raw.snapshots.map((s) => {
      const { month: _month, ...rest } = s;
      return { ...rest, date: s.updatedAt.slice(0, 10) };
    }),
  };
}

/**
 * V4（無 targetNetWorth）→ V5：每筆快照補上 targetNetWorth: 0（視為「尚未設定目標」），
 * 不依該筆快照的 monthlyExpense 臆測回填建議值，避免捏造使用者從未實際設定過的歷史目標。
 */
function migrateV4ToV5(raw: { schemaVersion: 4; snapshots: RawSnapshotV4[] }): {
  schemaVersion: 5;
  snapshots: RawSnapshotV5[];
} {
  return {
    schemaVersion: 5,
    snapshots: raw.snapshots.map((s) => ({ ...s, targetNetWorth: 0 })),
  };
}

/**
 * V5（無 targetCashRatio）→ V6：每筆快照補上 targetCashRatio: 0（視為「尚未設定目標配置」），
 * 供「資產配置再平衡建議」提示詞模式使用，同樣不臆測回填任何建議值。
 */
function migrateV5ToV6(raw: { schemaVersion: 5; snapshots: RawSnapshotV5[] }): {
  schemaVersion: 6;
  snapshots: RawSnapshotV6[];
} {
  return {
    schemaVersion: 6,
    snapshots: raw.snapshots.map((s) => ({ ...s, targetCashRatio: 0 })),
  };
}

/**
 * V6（無不可動用標記／不動產市值／質押股票市值）→ V7：每筆快照補上 realEstateValue: 0，
 * 每筆現金來源補上 restricted: false（視為可動用，緊急預備金與現金比例算法與遷移前完全一致），
 * 每筆負債補上 collateralValue: 0（質押負債需使用者日後自行填入才會顯示維持率），不臆測回填任何數值。
 */
function migrateV6ToV7(raw: { schemaVersion: 6; snapshots: RawSnapshotV6[] }): {
  schemaVersion: 7;
  snapshots: RawSnapshotV7[];
} {
  return {
    schemaVersion: 7,
    snapshots: raw.snapshots.map((s) => ({
      ...s,
      realEstateValue: 0,
      cashSources: s.cashSources.map((c) => ({ ...c, restricted: false })),
      debts: s.debts.map((d) => ({ ...d, collateralValue: 0 })),
    })),
  };
}

/**
 * V7（無每月定期定額清單）→ V8：每筆快照補上 recurringInvestments: []（視為沒有定期定額），
 * 不臆測回填任何項目；定期定額不算支出，現金流、儲蓄率等既有計算結果與遷移前完全一致。
 */
function migrateV7ToV8(raw: { schemaVersion: 7; snapshots: RawSnapshotV7[] }): {
  schemaVersion: 8;
  snapshots: RawSnapshotV8[];
} {
  return {
    schemaVersion: 8,
    snapshots: raw.snapshots.map((s) => ({ ...s, recurringInvestments: [] })),
  };
}

/**
 * V8（無快照備註）→ V9：每筆快照補上 note: ""（視為沒有備註），不臆測回填任何內容；
 * 備註只供顯示、不參與計算，所有計算結果與遷移前完全一致。
 */
function migrateV8ToV9(raw: { schemaVersion: 8; snapshots: RawSnapshotV8[] }): {
  schemaVersion: 9;
  snapshots: RawSnapshotV9[];
} {
  return {
    schemaVersion: 9,
    snapshots: raw.snapshots.map((s) => ({ ...s, note: "" })),
  };
}

/**
 * V9（無槓桿 ETF 欄位）→ V10：每筆快照補上 twLeveragedValue: 0、usLeveragedValue: 0、
 * usLeveragedMultiplier: 2（視為沒有槓桿 ETF），不臆測回填任何數值；既有計算結果與遷移前完全一致。
 */
function migrateV9ToV10(raw: {
  schemaVersion: 9;
  snapshots: RawSnapshotV9[];
}): FinanceData {
  return {
    schemaVersion: 10,
    snapshots: raw.snapshots.map((s) => ({
      ...s,
      twLeveragedValue: 0,
      usLeveragedValue: 0,
      usLeveragedMultiplier: 2,
    })),
  };
}

/** 已知舊版本資料的轉換邏輯（PRD 第 6.1 節）。回傳 null 代表版本無法識別/轉換，不得覆蓋原始資料。逐版遞進遷移，確保任何舊版本都能一路轉到目前版本。 */
function migrateFinanceData(parsed: {
  schemaVersion: unknown;
  snapshots: unknown[];
}): FinanceData | null {
  if (parsed.schemaVersion === 9) {
    return migrateV9ToV10(
      parsed as { schemaVersion: 9; snapshots: RawSnapshotV9[] }
    );
  }
  const v9 = migrateToV9(parsed);
  return v9 ? migrateV9ToV10(v9) : null;
}

/** V1～V8 一路轉到 V9；版本無法識別時回傳 null。 */
function migrateToV9(parsed: {
  schemaVersion: unknown;
  snapshots: unknown[];
}): { schemaVersion: 9; snapshots: RawSnapshotV9[] } | null {
  if (parsed.schemaVersion === 1) {
    const v2 = migrateV1ToV2(
      parsed as { schemaVersion: 1; snapshots: RawSnapshotV1[] }
    );
    const v3 = migrateV2ToV3(v2);
    const v4 = migrateV3ToV4(v3);
    const v5 = migrateV4ToV5(v4);
    return migrateV8ToV9(migrateV7ToV8(migrateV6ToV7(migrateV5ToV6(v5))));
  }
  if (parsed.schemaVersion === 2) {
    const v3 = migrateV2ToV3(
      parsed as { schemaVersion: 2; snapshots: RawSnapshotV2[] }
    );
    const v4 = migrateV3ToV4(v3);
    const v5 = migrateV4ToV5(v4);
    return migrateV8ToV9(migrateV7ToV8(migrateV6ToV7(migrateV5ToV6(v5))));
  }
  if (parsed.schemaVersion === 3) {
    const v4 = migrateV3ToV4(
      parsed as { schemaVersion: 3; snapshots: RawSnapshotV3[] }
    );
    const v5 = migrateV4ToV5(v4);
    return migrateV8ToV9(migrateV7ToV8(migrateV6ToV7(migrateV5ToV6(v5))));
  }
  if (parsed.schemaVersion === 4) {
    const v5 = migrateV4ToV5(
      parsed as { schemaVersion: 4; snapshots: RawSnapshotV4[] }
    );
    return migrateV8ToV9(migrateV7ToV8(migrateV6ToV7(migrateV5ToV6(v5))));
  }
  if (parsed.schemaVersion === 5) {
    return migrateV8ToV9(
      migrateV7ToV8(
        migrateV6ToV7(
          migrateV5ToV6(
            parsed as { schemaVersion: 5; snapshots: RawSnapshotV5[] }
          )
        )
      )
    );
  }
  if (parsed.schemaVersion === 6) {
    return migrateV8ToV9(
      migrateV7ToV8(
        migrateV6ToV7(
          parsed as { schemaVersion: 6; snapshots: RawSnapshotV6[] }
        )
      )
    );
  }
  if (parsed.schemaVersion === 7) {
    return migrateV8ToV9(
      migrateV7ToV8(parsed as { schemaVersion: 7; snapshots: RawSnapshotV7[] })
    );
  }
  if (parsed.schemaVersion === 8) {
    return migrateV8ToV9(
      parsed as { schemaVersion: 8; snapshots: RawSnapshotV8[] }
    );
  }
  return null;
}

/** 依 PRD 第 6.1 節規則解析快照資料：格式錯誤或版本不符時不拋錯，回傳明確狀態供上層處理。 */
export function parseFinanceData(raw: string | null): LoadResult {
  if (raw === null) return { status: "empty" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: "corrupted" };
  }

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("snapshots" in parsed) ||
    !Array.isArray((parsed as { snapshots: unknown }).snapshots)
  ) {
    return { status: "corrupted" };
  }

  const data = parsed as FinanceData;
  if (data.schemaVersion === CURRENT_SCHEMA_VERSION) {
    return { status: "ok", data };
  }

  const migrated = migrateFinanceData(
    parsed as { schemaVersion: unknown; snapshots: unknown[] }
  );
  if (migrated) {
    return { status: "ok", data: migrated };
  }

  return { status: "version-mismatch", foundVersion: data.schemaVersion };
}

/** 瀏覽器拒絕存取 LocalStorage（如停用網站資料）時視為無資料，不拋出例外（PRD 6.1 節「讀寫失敗」）。 */
export function loadFinanceData(): LoadResult {
  let raw: string | null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return { status: "empty" };
  }
  return parseFinanceData(raw);
}

/**
 * 寫入全部快照；儲存空間已滿或被停用時回傳 false 而不拋出例外，
 * 由呼叫端顯示訊息並維持「未存檔」狀態（PRD 4.2「寫入失敗防護」）。
 */
export function persistFinanceData(data: FinanceData): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function clearFinanceData(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** 讀取上次備份時間；鍵不存在或不是合法日期字串一律視為「從未備份」（回傳 null）。 */
export function loadLastBackupAt(): string | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
  if (raw === null || Number.isNaN(new Date(raw).getTime())) return null;
  return raw;
}

/**
 * 記錄「現在」為上次備份時間，回傳寫入的 ISO 字串。
 * 寫入失敗不拋出例外：備份檔已下載，不應因此讓匯出流程中斷（PRD 4.2「寫入失敗防護」）。
 */
export function recordBackupNow(now: Date = new Date()): string {
  const iso = now.toISOString();
  try {
    localStorage.setItem(LAST_BACKUP_KEY, iso);
  } catch {
    // 本次瀏覽仍以回傳值顯示上次備份時間
  }
  return iso;
}

export function clearLastBackupAt(): void {
  localStorage.removeItem(LAST_BACKUP_KEY);
}

/** 是否處於範例模式；鍵不存在、內容不合法或瀏覽器拒絕存取一律視為否（PRD 6.2 節）。 */
export function loadDemoMode(): boolean {
  try {
    return localStorage.getItem(DEMO_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

/** 寫入範例模式標記；儲存空間已滿或被停用時回傳 false 而不拋出例外。 */
export function persistDemoMode(): boolean {
  try {
    localStorage.setItem(DEMO_MODE_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/** 移除範例模式標記；失敗不拋出例外，避免中斷已完成寫入的匯入／清除流程。 */
export function clearDemoMode(): void {
  try {
    localStorage.removeItem(DEMO_MODE_KEY);
  } catch {
    // 標記殘留時，下次從零筆快照存檔會再清一次（見 useLocalSnapshots 的 save）
  }
}

export function createEmptyFinanceData(): FinanceData {
  return { schemaVersion: CURRENT_SCHEMA_VERSION, snapshots: [] };
}

export function getCurrentDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sortedByDate(snapshots: Snapshot[]): Snapshot[] {
  return [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
}

/** 同日覆蓋、跨日新增（PRD 5.2 / 6 節：快照顆粒度為日）。 */
export function upsertSnapshot(
  data: FinanceData,
  snapshot: Snapshot
): FinanceData {
  const withoutDate = data.snapshots.filter((s) => s.date !== snapshot.date);
  return {
    ...data,
    snapshots: sortedByDate([...withoutDate, snapshot]),
  };
}

export function getSnapshotForDate(
  data: FinanceData,
  date: string
): Snapshot | undefined {
  return data.snapshots.find((s) => s.date === date);
}

/** 最近一筆快照（日期最大者），用於「今日表單自動帶入最近一筆資料」。 */
export function getLatestSnapshot(data: FinanceData): Snapshot | undefined {
  if (data.snapshots.length === 0) return undefined;
  return sortedByDate(data.snapshots).at(-1);
}

/**
 * 日期早於 date 的最近一筆快照（不要求輸入已排序），沒有更早的快照時為 undefined。
 * 用於總覽卡的增減比對基準（PRD 4.2「總覽卡增減比對」）。
 */
export function getSnapshotBefore(
  snapshots: Snapshot[],
  date: string
): Snapshot | undefined {
  return snapshots.reduce<Snapshot | undefined>(
    (latest, snapshot) =>
      snapshot.date < date && (!latest || snapshot.date > latest.date)
        ? snapshot
        : latest,
    undefined
  );
}

/**
 * 兩個 YYYY-MM-DD 日期字串的「曆月差」（只看年月，忽略日），用於負債剩餘本金／期數自動估算
 * （PRD 4.2 節）。例如 2026-01-15 → 2026-03-02 視為經過 2 期，接受曆月差帶來的天數誤差。
 */
export function monthsBetweenDates(fromDate: string, toDate: string): number {
  const [fromYear, fromMonth] = fromDate.split("-").map(Number);
  const [toYear, toMonth] = toDate.split("-").map(Number);
  return Math.max(0, (toYear - fromYear) * 12 + (toMonth - fromMonth));
}

function subtractDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() - days);
  return getCurrentDate(d);
}

/** 趨勢圖範圍：最近 N 天（含今天），資料本身不刪除（PRD 4.2、5.4 節）。 */
export function getSnapshotsInRange(
  data: FinanceData,
  days: number,
  today: string = getCurrentDate()
): Snapshot[] {
  const cutoff = subtractDays(today, days - 1);
  return sortedByDate(data.snapshots).filter((s) => s.date >= cutoff);
}

/**
 * 趨勢圖範圍「今年以來」：日期落在「今天所屬年份的 1 月 1 日」（含）之後的快照，資料本身不刪除
 * （PRD 4.2「趨勢圖範圍選項」、5.4 節）。基準日由呼叫端帶入，跨年後自動改以新年度起算。
 */
export function getSnapshotsYearToDate(
  data: FinanceData,
  today: string = getCurrentDate()
): Snapshot[] {
  const cutoff = `${today.slice(0, 4)}-01-01`;
  return sortedByDate(data.snapshots).filter((s) => s.date >= cutoff);
}
