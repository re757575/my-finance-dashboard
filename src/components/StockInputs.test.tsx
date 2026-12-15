import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StockInputs } from "@/components/StockInputs";

describe("StockInputs", () => {
  it("預設 USD 模式：股票市值合計會乘上匯率", () => {
    render(
      <StockInputs
        twStockValue={100000}
        usStockValue={1000}
        usStockCurrency="USD"
        exchangeRate={32}
        twLeveragedValue={0}
        usLeveragedValue={0}
        usLeveragedMultiplier={2}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByText("股票市值合計：$132,000")).toBeInTheDocument();
    // NumberField 的 suffix（USD/TWD）也在同一個 <label> 內，故 label 全文並非精確等於「美股匯率」
    expect(screen.getByLabelText(/^美股匯率/)).toBeInTheDocument();
  });

  it("TWD 模式：股票市值合計不乘匯率，且隱藏匯率欄位", () => {
    render(
      <StockInputs
        twStockValue={100000}
        usStockValue={32000}
        usStockCurrency="TWD"
        exchangeRate={32}
        twLeveragedValue={0}
        usLeveragedValue={0}
        usLeveragedMultiplier={2}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByText("股票市值合計：$132,000")).toBeInTheDocument();
    expect(screen.queryByLabelText("美股匯率")).not.toBeInTheDocument();
  });

  it("點擊 TWD 切換按鈕會呼叫 onChange 帶入 usStockCurrency: TWD", () => {
    const onChange = vi.fn();
    render(
      <StockInputs
        twStockValue={0}
        usStockValue={0}
        usStockCurrency="USD"
        exchangeRate={0}
        twLeveragedValue={0}
        usLeveragedValue={0}
        usLeveragedMultiplier={2}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "TWD" }));

    expect(onChange).toHaveBeenCalledWith({ usStockCurrency: "TWD" });
  });

  it("美股市值欄位的幣別後綴會隨切換而改變", () => {
    const { rerender } = render(
      <StockInputs
        twStockValue={0}
        usStockValue={0}
        usStockCurrency="USD"
        exchangeRate={0}
        twLeveragedValue={0}
        usLeveragedValue={0}
        usLeveragedMultiplier={2}
        onChange={vi.fn()}
      />
    );
    expect(screen.getByLabelText("美股市值").parentElement).toHaveTextContent(
      "USD"
    );

    rerender(
      <StockInputs
        twStockValue={0}
        usStockValue={0}
        usStockCurrency="TWD"
        exchangeRate={0}
        twLeveragedValue={0}
        usLeveragedValue={0}
        usLeveragedMultiplier={2}
        onChange={vi.fn()}
      />
    );
    expect(screen.getByLabelText("美股市值").parentElement).toHaveTextContent(
      "TWD"
    );
  });

  describe("其中槓桿 ETF 市值（PRD 4.2 節）", () => {
    const renderWith = (
      overrides: Partial<Parameters<typeof StockInputs>[0]> = {}
    ) => {
      const onChange = vi.fn();
      render(
        <StockInputs
          twStockValue={300000}
          usStockValue={10000}
          usStockCurrency="USD"
          exchangeRate={30}
          twLeveragedValue={0}
          usLeveragedValue={0}
          usLeveragedMultiplier={2}
          onChange={onChange}
          {...overrides}
        />
      );
      return onChange;
    };

    it("台股與美股各有一欄，並說明已包含在市值內", () => {
      renderWith();

      expect(
        screen.getByLabelText("台股其中槓桿 ETF 市值（2 倍）")
      ).toBeInTheDocument();
      expect(
        screen.getByLabelText("美股其中槓桿 ETF 市值")
      ).toBeInTheDocument();
      expect(
        screen.getByText("已包含在台股市值內，不用扣除")
      ).toBeInTheDocument();
      expect(
        screen.getByText("已包含在美股市值內，不用扣除")
      ).toBeInTheDocument();
    });

    it("輸入槓桿 ETF 市值時以對應欄位呼叫 onChange", () => {
      const onChange = renderWith();

      fireEvent.change(screen.getByLabelText("台股其中槓桿 ETF 市值（2 倍）"), {
        target: { value: "120000" },
      });
      fireEvent.change(screen.getByLabelText("美股其中槓桿 ETF 市值"), {
        target: { value: "4000" },
      });

      expect(onChange).toHaveBeenCalledWith({ twLeveragedValue: 120000 });
      expect(onChange).toHaveBeenCalledWith({ usLeveragedValue: 4000 });
    });

    it("美股倍數預設 2 倍，點擊 3 倍會帶入 usLeveragedMultiplier: 3", () => {
      const onChange = renderWith();
      const group = screen.getByRole("group", { name: "美股槓桿 ETF 倍數" });

      expect(
        within(group).getByRole("button", { name: "2 倍" })
      ).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(within(group).getByRole("button", { name: "3 倍" }));

      expect(onChange).toHaveBeenCalledWith({ usLeveragedMultiplier: 3 });
    });

    it("美股槓桿 ETF 的幣別後綴跟著美股計價幣別", () => {
      renderWith({ usStockCurrency: "TWD" });

      expect(
        screen.getByLabelText("美股其中槓桿 ETF 市值").parentElement
      ).toHaveTextContent("TWD");
    });

    // PRD 第 9 節 #73e
    it("超過所屬市值時顯示提示，未超過時不顯示", () => {
      renderWith({ twLeveragedValue: 500000, usLeveragedValue: 10000 });

      expect(
        screen.getByText("超過台股市值，計算時以台股市值為上限")
      ).toBeInTheDocument();
      // 等於市值不算超過
      expect(screen.queryByText(/超過美股市值/)).not.toBeInTheDocument();
    });

    it("股票市值合計不受槓桿 ETF 影響", () => {
      renderWith({ twLeveragedValue: 100000 });

      expect(screen.getByText("股票市值合計：$600,000")).toBeInTheDocument();
    });
  });
});
