INSERT INTO public.app_settings (setting_key, setting_value, setting_category, description)
VALUES (
  'betting_provider',
  '{"provider": "ebills"}'::jsonb,
  'system',
  'Betting vending provider: eBills Africa or PairGate'
)
ON CONFLICT (setting_key) DO UPDATE
SET description = EXCLUDED.description;
