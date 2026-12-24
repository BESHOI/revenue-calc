import { useQuery } from "@tanstack/react-query";

import { getMarketOverview } from "@/functions/market-overview";
import { getLocale } from "@/paraglide/runtime";

export const marketOverviewQueryOptions = () => {
  const locale = getLocale();

  return {
    queryKey: ["market-overview", locale] as const,
    queryFn: () => getMarketOverview({ data: { locale } }),
    staleTime: 30 * 60 * 1000,
  };
};

export function useMarketOverview() {
  return useQuery(marketOverviewQueryOptions());
}
