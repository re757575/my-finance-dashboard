import type { ReactNode } from "react";
import { NumberField } from "@/components/NumberField";
import { Input } from "@/components/ui/input";
import { SegmentedToggle } from "@/components/SegmentedToggle";
import { useNumberInputText } from "@/hooks/useNumberInputText";
import {
  TW_LEVERAGED_MULTIPLIER,
  calculateTotalStockValue,
  toSafeNumber,
} from "@/lib/calculations";
import { formatCurrency } from "@/lib/format";
import type { LeveragedMultiplier, StockCurrency } from "@/types/schema";

const CURRENCY_OPTIONS: { value: StockCurrency; label: string }[] = [
  { value: "USD", label: "USD" },
  { value: "TWD", label: "TWD" },
];

const MULTIPLIER_OPTIONS: { value: LeveragedMultiplier; label: string }[] = [
  { value: 2, label: "2 倍" },
  { value: 3, label: "3 倍" },
];

type StockPatch = {
  twStockValue?: number;
  usStockValue?: number;
  usStockCurrency?: StockCurrency;
  exchangeRate?: number;
  twLeveragedValue?: number;
  usLeveragedValue?: number;
  usLeveragedMultiplier?: LeveragedMultiplier;
};

interface StockInputsProps {
  twStockValue: number;
  usStockValue: number;
  usStockCurrency: StockCurrency;
  exchangeRate: number;
  twLeveragedValue: number;
  usLeveragedValue: number;
  usLeveragedMultiplier: LeveragedMultiplier;
  onChange: (patch: StockPatch) => void;
}

/**
 * 台股/美股拆分。美股市值可由使用者選擇直接以台幣或美金計價（PRD 4.2、5 節）。
 * 兩個市場各有「其中槓桿 ETF 市值」：已包含在市值內、不用扣除，只用於曝險比率與壓力測試（PRD 5.9、5.12 節）。
 */
export function StockInputs({
  twStockValue,
  usStockValue,
  usStockCurrency,
  exchangeRate,
  twLeveragedValue,
  usLeveragedValue,
  usLeveragedMultiplier,
  onChange,
}: StockInputsProps) {
  const totalStockValue = calculateTotalStockValue(
    twStockValue,
    usStockValue,
    exchangeRate,
    usStockCurrency
  );

  return (
    <div className="space-y-2">
      <NumberField
        label="台股市值"
        min={0}
        suffix="TWD"
        value={twStockValue}
        onChange={(v) => onChange({ twStockValue: v })}
      />
      <LeveragedValueInput
        market="台股"
        label={`其中槓桿 ETF 市值（${TW_LEVERAGED_MULTIPLIER} 倍）`}
        suffix="TWD"
        value={twLeveragedValue}
        marketValue={twStockValue}
        onChange={(v) => onChange({ twLeveragedValue: v })}
      />

      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-slate-700 dark:text-neutral-200">
            美股市值
          </span>
          <SegmentedToggle
            label="美股市值計價幣別"
            options={CURRENCY_OPTIONS}
            value={usStockCurrency}
            onChange={(nextCurrency) =>
              onChange({ usStockCurrency: nextCurrency })
            }
          />
        </div>
        <UsStockValueInput
          value={usStockValue}
          currency={usStockCurrency}
          onChange={(v) => onChange({ usStockValue: v })}
        />
      </div>
      <LeveragedValueInput
        market="美股"
        label="其中槓桿 ETF 市值"
        suffix={usStockCurrency}
        value={usLeveragedValue}
        marketValue={usStockValue}
        onChange={(v) => onChange({ usLeveragedValue: v })}
        toggle={
          <SegmentedToggle
            label="美股槓桿 ETF 倍數"
            options={MULTIPLIER_OPTIONS}
            value={usLeveragedMultiplier}
            onChange={(next) => onChange({ usLeveragedMultiplier: next })}
          />
        }
      />

      {usStockCurrency === "USD" && (
        <NumberField
          label="美股匯率"
          min={0}
          suffix="USD/TWD"
          value={exchangeRate}
          onChange={(v) => onChange({ exchangeRate: v })}
        />
      )}

      <p className="text-right text-sm text-slate-500 dark:text-neutral-400">
        股票市值合計：{formatCurrency(totalStockValue)}
      </p>
    </div>
  );
}

function UsStockValueInput({
  value,
  currency,
  onChange,
}: {
  value: number;
  currency: StockCurrency;
  onChange: (value: number) => void;
}) {
  const { text, handleChange, handleFocus, handleBlur } = useNumberInputText({
    value,
    onChange,
    min: 0,
  });

  return (
    <div className="relative">
      <Input
        type="text"
        inputMode="decimal"
        placeholder="0"
        value={text}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className="pr-14"
        aria-label="美股市值"
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-400 dark:text-neutral-400">
        {currency}
      </span>
    </div>
  );
}

/**
 * 「其中槓桿 ETF 市值」：縮排在所屬市場的市值欄位之下。超過市值時只提示、不阻擋輸入，
 * 計算時以市值為上限（PRD 4.2 節）。
 */
function LeveragedValueInput({
  market,
  label,
  suffix,
  value,
  marketValue,
  onChange,
  toggle,
}: {
  market: "台股" | "美股";
  label: string;
  suffix: string;
  value: number;
  marketValue: number;
  onChange: (value: number) => void;
  toggle?: ReactNode;
}) {
  const { text, handleChange, handleFocus, handleBlur } = useNumberInputText({
    value,
    onChange,
    min: 0,
  });
  const exceeds = toSafeNumber(value) > toSafeNumber(marketValue);

  return (
    <div
      data-testid={`${market === "台股" ? "tw" : "us"}-leveraged`}
      className="space-y-1 border-l-2 border-slate-200 dark:border-border pl-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="text-xs font-medium text-slate-600 dark:text-neutral-300">
          {label}
        </span>
        {toggle}
      </div>
      <div className="relative">
        <Input
          type="text"
          inputMode="decimal"
          placeholder="0"
          value={text}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className="pr-14"
          aria-label={`${market}${label}`}
        />
        <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-slate-400 dark:text-neutral-400">
          {suffix}
        </span>
      </div>
      <p className="text-xs text-slate-400 dark:text-neutral-400">
        已包含在{market}市值內，不用扣除
      </p>
      {exceeds && (
        <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
          超過{market}市值，計算時以{market}市值為上限
        </p>
      )}
    </div>
  );
}
