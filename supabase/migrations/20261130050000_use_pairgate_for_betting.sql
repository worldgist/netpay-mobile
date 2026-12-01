INSERT INTO public.app_settings (setting_key, setting_value, setting_category, description)
VALUES (
  'betting_provider',
  '{"provider": "pairgate"}'::jsonb,
  'system',
  'Betting purchases are vended through PairGate'
)
ON CONFLICT (setting_key) DO UPDATE
SET
  setting_value = EXCLUDED.setting_value,
  setting_category = EXCLUDED.setting_category,
  description = EXCLUDED.description;
