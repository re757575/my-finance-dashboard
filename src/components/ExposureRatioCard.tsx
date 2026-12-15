import { FormulaInfoButton } from "@/components/FormulaInfoButton";
import { EXPOSURE_RATIO_STATUS_LABEL } from "@/lib/calculations";
import { formatCurrency, formatPercent } from "@/lib/format";
import type { ExposureRatioStatus } from "@/types/schema";

const STATUS_STYLES: Record<
  ExposureRatioStatus,
  { bar: string; badge: string }
> = {
  unleveraged: {
    bar: "bg-emerald-500",
    badge:
      "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300",
  },
  moderate: {
    bar: "bg-green-500",
    badge: "bg-green-50 dark:bg-green-950 text-green-700 dark:text-green-300",
  },
  elevated: {
    bar: "bg-amber-500",
    badge: "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300",
  },
  high: {
    bar: "bg-rose-500",
    badge: "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300",
  },
};

/** 進度條以 300% 為滿條參考值：100% 落在約 1/3 處，200%（高槓桿門檻）落在約 2/3 處。 */
const FULL_BAR_RATIO = 300;

interface ExposureRatioCardProps {
  ratio: number | null;
  status: ExposureRatioStatus | null;
  totalStockValue: number;
  leveragedExtraExposure: number;
  stockExposure: number;
  investableNetWorth: number;
}

/**
 * 曝險比率卡（PRD 4.2、5.12 節）：股票曝險金額 ÷ 可投資淨資產。
 * 沒有股票時不顯示；可投資淨資產 ≤ 0 時無法計算，只顯示說明文字與曝險金額。
 * 文字標籤與顏色同時呈現，不只用顏色傳達狀態（PRD 7 節無障礙規範）。
 */
export function ExposureRatioCard({
  ratio,
  status,
  totalStockValue,
  leveragedExtraExposure,
  stockExposure,
  investableNetWorth,
}: ExposureRatioCardProps) {
  if (totalStockValue <= 0) return null;

  const hasLeveraged = leveragedExtraExposure > 0;
  const formulaButton = (
    <FormulaInfoButton
      title="曝險比率"
      formula="曝險比率 = 股票曝險金額 ÷ 可投資淨資產 × 100%；股票曝險金額 = 股票市值合計 + 槓桿 ETF 市值 ×（倍數 − 1）；可投資淨資產 = 金融資產 − 金融負債"
      substitution={
        (hasLeveraged
          ? `${formatCurrency(totalStockValue)} + ${formatCurrency(leveragedExtraExposure)} = ${formatCurrency(stockExposure)}；`
          : "") +
        (ratio === null
          ? `可投資淨資產 ${formatCurrency(investableNetWorth)} ≤ 0，無法計算`
          : `${formatCurrency(stockExposure)} ÷ ${formatCurrency(investableNetWorth)} × 100% = ${formatPercent(ratio)}`)
      }
      note="分母不含不動產與房貸；借款不計入分子（借來買的股票已在股票市值裡）。只計入股票，期貨保證金不換算契約價值"
    />
  );

  const title = (
    <div className="flex shrink-0 items-center gap-1">
      <p className="text-sm text-slate-500 dark:text-neutral-400">曝險比率</p>
      {formulaButton}
    </div>
  );

  if (ratio === null || status === null) {
    return (
      <div className="rounded-xl bg-white dark:bg-card p-4 shadow-sm">
        {title}
        <p
          data-testid="exposure-ratio-unavailable"
          className="mt-2 text-sm text-slate-500 dark:text-neutral-400"
        >
          可投資淨資產 ≤ 0，無法計算曝險比率
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-neutral-400">
          曝險 {formatCurrency(stockExposure)}
        </p>
      </div>
    );
  }

  const style = STATUS_STYLES[status];
  const width = Math.min(100, Math.max(0, (ratio / FULL_BAR_RATIO) * 100));

  return (
    <div className="rounded-xl bg-white dark:bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {title}
        <span
          data-testid="exposure-ratio-status"
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${style.badge}`}
        >
          {EXPOSURE_RATIO_STATUS_LABEL[status]}
        </span>
      </div>
      <p
        data-testid="exposure-ratio-value"
        className="mt-1 text-2xl font-bold text-slate-900 dark:text-neutral-50"
      >
        {formatPercent(ratio)}
      </p>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-muted">
        <div
          data-testid="exposure-ratio-bar-fill"
          className={`h-full rounded-full transition-all duration-100 ${style.bar}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p
        data-testid="exposure-ratio-amounts"
        className="mt-2 text-xs text-slate-500 dark:text-neutral-400"
      >
        曝險 {formatCurrency(stockExposure)} ／ 可投資淨資產{" "}
        {formatCurrency(investableNetWorth)}
      </p>
      {hasLeveraged && (
        <p
          data-testid="exposure-ratio-leveraged"
          className="text-xs text-slate-500 dark:text-neutral-400"
        >
          含槓桿 ETF 額外曝險 {formatCurrency(leveragedExtraExposure)}
        </p>
      )}
      <p
        data-testid="exposure-ratio-impact"
        className="text-xs text-slate-500 dark:text-neutral-400"
      >
        大盤下跌 10%，可投資淨資產約減少 {formatPercent(ratio / 10)}
      </p>
    </div>
  );
}
