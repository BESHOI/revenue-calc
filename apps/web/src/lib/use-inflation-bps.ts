import { useMarketOverview } from "@/hooks/use-market-overview";

function parsePercent(value: string | null | undefined) {
  if (!value) {
    return null;
  }
  const percent = Number.parseFloat(value.replaceAll(/[^\d.-]/g, ""));
  return Number.isFinite(percent) ? Math.round(percent * 100) : null;
}

export function inflationBpsFromText(value: string | null | undefined) {
  return parsePercent(value);
}

export function useInflationBps() {
  const marketQuery = useMarketOverview();

  return parsePercent(marketQuery.data?.stats.headlineInflation);
}
