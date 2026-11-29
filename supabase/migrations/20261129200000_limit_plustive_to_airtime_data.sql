-- Plustive vends airtime and data only.
-- Electricity, cable TV, and education stay on MobileNig.
-- Betting stays on eBills.

UPDATE public.app_settings
SET
  setting_value = jsonb_build_object(
    'provider',
    CASE setting_key
      WHEN 'betting_provider' THEN 'ebills'
      ELSE 'mobilenig'
    END
  ),
  description = CASE setting_key
    WHEN 'cable_provider' THEN 'Cable TV vending provider: mobilenig or vtpass'
    WHEN 'electricity_provider' THEN 'Electricity vending provider: vtpass or mobilenig'
    WHEN 'education_provider' THEN 'Education vending provider: mobilenig, vtpass, or smeplug'
    WHEN 'betting_provider' THEN 'Betting vending provider: ebills'
    ELSE description
  END,
  updated_at = now()
WHERE setting_key IN (
  'cable_provider',
  'electricity_provider',
  'education_provider',
  'betting_provider'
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
) IN ('plustive', 'plustiveimpact', 'plustive-impact', 'plustive_impact');
