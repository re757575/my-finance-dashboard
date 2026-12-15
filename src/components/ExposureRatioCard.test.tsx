import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ExposureRatioCard } from "@/components/ExposureRatioCard";

type Props = Parameters<typeof ExposureRatioCard>[0];

// PRD 第 9 節 #73：曝險 2,000,000 ÷ 可投資淨資產 1,000,000 = 200%
const leveraged: Props = {
  ratio: 200,
  status: "elevated",
  totalStockValue: 1500000,
  leveragedExtraExposure: 500000,
  stockExposure: 2000000,
  investableNetWorth: 1000000,
};

describe("ExposureRatioCard", () => {
  it("#73 顯示比率、分級文字、金額與大盤下跌 10% 的解讀", () => {
    render(<ExposureRatioCard {...leveraged} />);

    expect(screen.getByTestId("exposure-ratio-value")).toHaveTextContent(
      "200.0%"
    );
    expect(screen.getByTestId("exposure-ratio-status")).toHaveTextContent(
      "槓桿偏高"
    );
    expect(screen.getByTestId("exposure-ratio-amounts")).toHaveTextContent(
      "曝險 $2,000,000 ／ 可投資淨資產 $1,000,000"
    );
    expect(screen.getByTestId("exposure-ratio-leveraged")).toHaveTextContent(
      "含槓桿 ETF 額外曝險 $500,000"
    );
    expect(screen.getByTestId("exposure-ratio-impact")).toHaveTextContent(
      "大盤下跌 10%，可投資淨資產約減少 20.0%"
    );
  });

  it("#73a 沒有槓桿 ETF 時不顯示額外曝險行", () => {
    render(
      <ExposureRatioCard
        ratio={70}
        status="unleveraged"
        totalStockValue={700000}
        leveragedExtraExposure={0}
        stockExposure={700000}
        investableNetWorth={1000000}
      />
    );

    expect(screen.getByTestId("exposure-ratio-status")).toHaveTextContent(
      "未使用槓桿"
    );
    expect(
      screen.queryByTestId("exposure-ratio-leveraged")
    ).not.toBeInTheDocument();
  });

  it("進度條以 300% 為滿條，超過時夾在 100%", () => {
    const { rerender } = render(<ExposureRatioCard {...leveraged} />);
    const fill = () => screen.getByTestId("exposure-ratio-bar-fill");

    expect(fill().style.width).toBe(`${(200 / 300) * 100}%`);
    rerender(<ExposureRatioCard {...leveraged} ratio={450} status="high" />);
    expect(fill().style.width).toBe("100%");
  });

  it("#73f 可投資淨資產 ≤ 0 時不顯示百分比與分級，改顯示說明", () => {
    render(
      <ExposureRatioCard
        ratio={null}
        status={null}
        totalStockValue={100000}
        leveragedExtraExposure={0}
        stockExposure={100000}
        investableNetWorth={-100000}
      />
    );

    expect(screen.getByTestId("exposure-ratio-unavailable")).toHaveTextContent(
      "可投資淨資產 ≤ 0，無法計算曝險比率"
    );
    expect(
      screen.queryByTestId("exposure-ratio-value")
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN|Infinity/)).not.toBeInTheDocument();
  });

  it("#73g 沒有股票時不顯示", () => {
    const { container } = render(
      <ExposureRatioCard
        ratio={null}
        status={null}
        totalStockValue={0}
        leveragedExtraExposure={0}
        stockExposure={0}
        investableNetWorth={100000}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });
});
