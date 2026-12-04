INSERT INTO public.app_settings (setting_key, setting_value, setting_category, description)
VALUES (
  'platform_fee_rates',
  '{
    "airtime": 0,
    "electricity": 0.10,
    "cable": 0.02,
    "education": 0.07,
    "betting": 0.10,
    "funding": 0.05,
    "transfer": 0.05,
    "transfer_min_ngn": 10,
    "funding_min_ngn": 10
  }'::jsonb,
  'commissions',
  'Platform surcharge percentages charged on purchases, wallet funding, and transfers'
)
ON CONFLICT (setting_key) DO NOTHING;

DROP POLICY IF EXISTS "Authenticated users can read platform fee rates" ON public.app_settings;

CREATE POLICY "Authenticated users can read platform fee rates"
ON public.app_settings FOR SELECT
TO authenticated
USING (setting_key = 'platform_fee_rates');
