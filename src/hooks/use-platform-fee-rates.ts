import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_PLATFORM_FEE_RATES,
  loadPlatformFeeRates,
  type PlatformFeeRates,
} from "@/lib/platform-fees";

export function usePlatformFeeRates() {
  const [rates, setRates] = useState<PlatformFeeRates>(DEFAULT_PLATFORM_FEE_RATES);

  useEffect(() => {
    let cancelled = false;
    loadPlatformFeeRates(supabase).then((next) => {
      if (!cancelled) setRates(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return rates;
}
