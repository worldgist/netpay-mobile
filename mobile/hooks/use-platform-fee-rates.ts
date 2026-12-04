import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_PLATFORM_FEE_RATES,
  PLATFORM_FEE_SETTING_KEY,
  parsePlatformFeeRates,
  type PlatformFeeRates,
} from '@/lib/platform-fees';

export function usePlatformFeeRates() {
  const [rates, setRates] = useState<PlatformFeeRates>(DEFAULT_PLATFORM_FEE_RATES);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from('app_settings')
        .select('setting_value')
        .eq('setting_key', PLATFORM_FEE_SETTING_KEY)
        .maybeSingle();

      if (cancelled || error || !data?.setting_value) return;
      setRates(parsePlatformFeeRates(data.setting_value));
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return rates;
}
