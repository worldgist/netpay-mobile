-- eBills and Flutterwave are no longer bill vending providers.
-- Betting stays on eBills because that service has no other vendor.
-- Wallet funding through Flutterwave is unchanged.

UPDATE public.app_settings
SET
  setting_value = jsonb_build_object(
    'provider',
    CASE setting_key
      WHEN 'airtime_provider' THEN 'smeplug'
      WHEN 'data_provider' THEN 'smeplug'
      WHEN 'cable_provider' THEN 'mobilenig'
      WHEN 'electricity_provider' THEN 'vtpass'
    END
  ),
  description = CASE setting_key
    WHEN 'airtime_provider' THEN 'Airtime vending provider: smeplug, mobilenig, or plustive'
    WHEN 'data_provider' THEN 'Data vending provider: smeplug, mobilenig, or plustive'
    WHEN 'cable_provider' THEN 'Cable TV vending provider: mobilenig, vtpass, or plustive'
    WHEN 'electricity_provider' THEN 'Electricity vending provider: vtpass, mobilenig, or plustive'
    ELSE description
  END,
  updated_at = now()
WHERE setting_key IN (
  'airtime_provider',
  'data_provider',
  'cable_provider',
  'electricity_provider'
)
AND lower(
  COALESCE(
    setting_value->>'provider',
    setting_value->>'value',
    CASE
      WHEN jsonb_typeof(setting_value) = 'string' THEN setting_value #>> '{}'
      ELSE ''
    END
  )
) IN (
  'ebills',
  'ebill',
  'ebills.africa',
  'flutterwave',
  'flutter-wave',
  'flutter_wave',
  'flw'
);
