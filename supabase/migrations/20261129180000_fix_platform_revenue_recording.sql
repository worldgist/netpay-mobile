-- Record the fee that was actually charged, book cable TV fees, and remove
-- revenue when a purchase is no longer successful.

CREATE OR REPLACE FUNCTION public.record_platform_revenue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transaction_type TEXT;
  v_charge_fee_rate NUMERIC := 0;
  v_revenue_amount NUMERIC;
  v_purchase_amount NUMERIC;
  v_metadata JSONB;
  v_counts BOOLEAN := FALSE;
BEGIN
  IF TG_TABLE_NAME = 'data_transactions' THEN
    v_transaction_type := 'data';
    IF NEW.status IN ('success', 'completed') THEN
      IF NEW.admin_revenue IS NOT NULL THEN
        v_revenue_amount := NEW.admin_revenue;
      ELSIF NEW.api_cost IS NOT NULL AND NEW.amount IS NOT NULL THEN
        v_revenue_amount := NEW.amount - NEW.api_cost;
      END IF;

      IF v_revenue_amount IS NOT NULL AND v_revenue_amount > 0 THEN
        v_counts := TRUE;
        v_purchase_amount := COALESCE(NEW.api_cost, 0);
        v_metadata := jsonb_build_object(
          'network', NEW.network,
          'plan_name', NEW.plan_name,
          'phone_number', NEW.phone_number,
          'provider', NEW.provider
        );
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME IN (
    'education_transactions',
    'electricity_transactions',
    'cable_tv_transactions',
    'betting_transactions'
  ) THEN
    v_transaction_type := CASE TG_TABLE_NAME
      WHEN 'education_transactions' THEN 'education'
      WHEN 'electricity_transactions' THEN 'electricity'
      WHEN 'cable_tv_transactions' THEN 'cable'
      ELSE 'betting'
    END;

    IF NEW.status = 'completed' AND NEW.charge_fee IS NOT NULL AND NEW.charge_fee > 0 THEN
      v_counts := TRUE;
      v_revenue_amount := NEW.charge_fee;
      v_purchase_amount := COALESCE(NEW.purchase_amount, NEW.amount - NEW.charge_fee, 0);
      IF v_purchase_amount > 0 THEN
        v_charge_fee_rate := ROUND(v_revenue_amount / v_purchase_amount, 4);
      END IF;

      IF TG_TABLE_NAME = 'education_transactions' THEN
        v_metadata := jsonb_build_object(
          'exam_type', NEW.exam_type,
          'phone_number', NEW.phone_number
        );
      ELSIF TG_TABLE_NAME = 'electricity_transactions' THEN
        v_metadata := jsonb_build_object(
          'provider', NEW.provider,
          'meter_number', NEW.meter_number,
          'meter_type', NEW.meter_type,
          'customer_name', NEW.customer_name
        );
      ELSIF TG_TABLE_NAME = 'cable_tv_transactions' THEN
        v_metadata := jsonb_build_object(
          'provider', NEW.provider,
          'smartcard_number', NEW.smartcard_number,
          'plan_name', NEW.plan_name,
          'customer_name', NEW.customer_name
        );
      ELSE
        v_metadata := jsonb_build_object(
          'betting_provider', NEW.betting_provider,
          'account_number', NEW.account_number,
          'phone_number', NEW.phone_number,
          'bet_type', NEW.bet_type,
          'game_type', NEW.game_type,
          'ticket_number', NEW.ticket_number
        );
      END IF;
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  IF NOT v_counts THEN
    DELETE FROM public.platform_revenue
    WHERE transaction_id = NEW.id
      AND transaction_table = TG_TABLE_NAME;
    RETURN NEW;
  END IF;

  UPDATE public.platform_revenue
  SET
    transaction_type = v_transaction_type,
    revenue_amount = v_revenue_amount,
    purchase_amount = v_purchase_amount,
    charge_fee_rate = v_charge_fee_rate,
    transaction_reference = NEW.reference,
    transaction_status = 'completed',
    metadata = v_metadata,
    updated_at = now()
  WHERE transaction_id = NEW.id
    AND transaction_table = TG_TABLE_NAME;

  IF NOT FOUND THEN
    INSERT INTO public.platform_revenue (
      transaction_id,
      transaction_type,
      transaction_table,
      revenue_amount,
      purchase_amount,
      charge_fee_rate,
      user_id,
      transaction_reference,
      transaction_status,
      metadata
    )
    VALUES (
      NEW.id,
      v_transaction_type,
      TG_TABLE_NAME,
      v_revenue_amount,
      v_purchase_amount,
      v_charge_fee_rate,
      NEW.user_id,
      NEW.reference,
      'completed',
      v_metadata
    );
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.record_platform_revenue() IS
  'Records platform revenue from completed bill fees and data markups. Removes the row when the purchase is no longer successful.';

DROP TRIGGER IF EXISTS trigger_record_education_revenue ON public.education_transactions;
CREATE TRIGGER trigger_record_education_revenue
AFTER INSERT OR UPDATE ON public.education_transactions
FOR EACH ROW
EXECUTE FUNCTION public.record_platform_revenue();

DROP TRIGGER IF EXISTS trigger_record_electricity_revenue ON public.electricity_transactions;
CREATE TRIGGER trigger_record_electricity_revenue
AFTER INSERT OR UPDATE ON public.electricity_transactions
FOR EACH ROW
EXECUTE FUNCTION public.record_platform_revenue();

DROP TRIGGER IF EXISTS trigger_record_data_revenue ON public.data_transactions;
CREATE TRIGGER trigger_record_data_revenue
AFTER INSERT OR UPDATE ON public.data_transactions
FOR EACH ROW
EXECUTE FUNCTION public.record_platform_revenue();

DROP TRIGGER IF EXISTS trigger_record_betting_revenue ON public.betting_transactions;
CREATE TRIGGER trigger_record_betting_revenue
AFTER INSERT OR UPDATE ON public.betting_transactions
FOR EACH ROW
EXECUTE FUNCTION public.record_platform_revenue();

DROP TRIGGER IF EXISTS trigger_record_cable_revenue ON public.cable_tv_transactions;
CREATE TRIGGER trigger_record_cable_revenue
AFTER INSERT OR UPDATE ON public.cable_tv_transactions
FOR EACH ROW
EXECUTE FUNCTION public.record_platform_revenue();

-- Drop revenue that no longer belongs to a successful fee.
DELETE FROM public.platform_revenue AS revenue
USING public.education_transactions AS source
WHERE revenue.transaction_table = 'education_transactions'
  AND revenue.transaction_id = source.id
  AND (source.status IS DISTINCT FROM 'completed' OR source.charge_fee IS NULL OR source.charge_fee <= 0);

DELETE FROM public.platform_revenue AS revenue
USING public.electricity_transactions AS source
WHERE revenue.transaction_table = 'electricity_transactions'
  AND revenue.transaction_id = source.id
  AND (source.status IS DISTINCT FROM 'completed' OR source.charge_fee IS NULL OR source.charge_fee <= 0);

DELETE FROM public.platform_revenue AS revenue
USING public.betting_transactions AS source
WHERE revenue.transaction_table = 'betting_transactions'
  AND revenue.transaction_id = source.id
  AND (source.status IS DISTINCT FROM 'completed' OR source.charge_fee IS NULL OR source.charge_fee <= 0);

DELETE FROM public.platform_revenue AS revenue
USING public.cable_tv_transactions AS source
WHERE revenue.transaction_table = 'cable_tv_transactions'
  AND revenue.transaction_id = source.id
  AND (source.status IS DISTINCT FROM 'completed' OR source.charge_fee IS NULL OR source.charge_fee <= 0);

DELETE FROM public.platform_revenue AS revenue
USING public.data_transactions AS source
WHERE revenue.transaction_table = 'data_transactions'
  AND revenue.transaction_id = source.id
  AND (
    source.status NOT IN ('success', 'completed')
    OR COALESCE(source.admin_revenue, source.amount - source.api_cost, 0) <= 0
  );

INSERT INTO public.platform_revenue (
  transaction_id,
  transaction_type,
  transaction_table,
  revenue_amount,
  purchase_amount,
  charge_fee_rate,
  user_id,
  transaction_reference,
  transaction_status,
  metadata,
  created_at
)
SELECT
  source.id,
  'cable',
  'cable_tv_transactions',
  source.charge_fee,
  COALESCE(source.purchase_amount, source.amount - source.charge_fee, 0),
  CASE
    WHEN COALESCE(source.purchase_amount, source.amount - source.charge_fee, 0) > 0
      THEN ROUND(source.charge_fee / COALESCE(source.purchase_amount, source.amount - source.charge_fee), 4)
    ELSE 0
  END,
  source.user_id,
  source.reference,
  'completed',
  jsonb_build_object(
    'provider', source.provider,
    'smartcard_number', source.smartcard_number,
    'plan_name', source.plan_name,
    'customer_name', source.customer_name
  ),
  source.created_at
FROM public.cable_tv_transactions AS source
WHERE source.status = 'completed'
  AND source.charge_fee IS NOT NULL
  AND source.charge_fee > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.platform_revenue AS revenue
    WHERE revenue.transaction_id = source.id
      AND revenue.transaction_table = 'cable_tv_transactions'
  );

INSERT INTO public.platform_revenue (
  transaction_id,
  transaction_type,
  transaction_table,
  revenue_amount,
  purchase_amount,
  charge_fee_rate,
  user_id,
  transaction_reference,
  transaction_status,
  metadata,
  created_at
)
SELECT
  source.id,
  'data',
  'data_transactions',
  COALESCE(source.admin_revenue, source.amount - source.api_cost),
  COALESCE(source.api_cost, 0),
  0,
  source.user_id,
  source.reference,
  'completed',
  jsonb_build_object(
    'network', source.network,
    'plan_name', source.plan_name,
    'phone_number', source.phone_number,
    'provider', source.provider
  ),
  source.created_at
FROM public.data_transactions AS source
WHERE source.status IN ('success', 'completed')
  AND COALESCE(source.admin_revenue, source.amount - source.api_cost, 0) > 0
  AND NOT EXISTS (
    SELECT 1
    FROM public.platform_revenue AS revenue
    WHERE revenue.transaction_id = source.id
      AND revenue.transaction_table = 'data_transactions'
  );

UPDATE public.platform_revenue
SET
  charge_fee_rate = ROUND(revenue_amount / purchase_amount, 4),
  updated_at = now()
WHERE purchase_amount > 0
  AND transaction_type IN ('education', 'electricity', 'cable', 'betting')
  AND charge_fee_rate IS DISTINCT FROM ROUND(revenue_amount / purchase_amount, 4);
