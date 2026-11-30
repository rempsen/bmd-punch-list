-- Work-order and subcontract-order labour rates are kept exact instead of whole cents per unit (Dan, 30 Nov): $5.50/SY
-- on a line measured in SF is $0.611111/SF, so 900 SF pays $550.00 rather than $549.00. Stored to a ten-thousandth of
-- a cent; line values are still rounded to the cent. Existing rates keep their values.
ALTER TABLE public.install_visit_lines ALTER COLUMN unit_labour_cost_cents TYPE numeric(16,4);
--> statement-breakpoint
ALTER TABLE public.subcontract_order_lines ALTER COLUMN unit_cost_cents TYPE numeric(16,4);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.install_visit_replace_lines(_visit uuid, _lines jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  _project uuid;
  l jsonb;
  i int := 0;
  _rate numeric;
BEGIN
  SELECT project_id INTO _project FROM public.install_visits WHERE id = _visit;
  IF _project IS NULL THEN RAISE EXCEPTION 'Work order not found'; END IF;
  IF NOT public.has_capability('manage_projects', _project) THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF _lines IS NULL OR jsonb_typeof(_lines) <> 'array' THEN RAISE EXCEPTION 'Lines must be a list'; END IF;
  DELETE FROM public.install_visit_lines WHERE visit_id = _visit;
  FOR l IN SELECT * FROM jsonb_array_elements(_lines) LOOP
    _rate := round((l->>'unit_labour_cost_cents')::numeric, 4);
    INSERT INTO public.install_visit_lines (visit_id, project_id, estimate_line_id, finish_id, description, quantity, uom, cost_code, sort_order,
                                            unit_labour_cost_cents, labour_rate_source, labour_rate_id)
    VALUES (_visit, _project, (l->>'estimate_line_id')::uuid, (l->>'finish_id')::uuid, coalesce(l->>'description', ''),
            coalesce((l->>'quantity')::numeric, 0), coalesce(nullif(btrim(l->>'uom'), ''), 'EA'), nullif(btrim(l->>'cost_code'), ''), coalesce((l->>'sort_order')::int, i),
            _rate, CASE WHEN _rate IS NULL THEN NULL ELSE nullif(btrim(l->>'labour_rate_source'), '') END, (l->>'labour_rate_id')::uuid);
    i := i + 1;
  END LOOP;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.install_visit_replace_lines(uuid, jsonb) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.install_visit_replace_lines(uuid, jsonb) TO authenticated;
--> statement-breakpoint
-- The rate column's type changes, so the function is replaced rather than altered.
DROP FUNCTION IF EXISTS public.work_order_values(uuid);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.work_order_values(_project uuid)
RETURNS TABLE (visit_id uuid, line_id uuid, unit_labour_cost_cents numeric, labour_rate_source text, labour_rate_id uuid, line_value_cents bigint, uncosted int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH l AS (
    SELECT il.visit_id, il.id AS line_id, il.unit_labour_cost_cents, il.labour_rate_source, il.labour_rate_id,
           CASE WHEN il.unit_labour_cost_cents IS NULL THEN NULL ELSE round(il.unit_labour_cost_cents * il.quantity)::bigint END AS line_value_cents
      FROM public.install_visit_lines il
     WHERE il.project_id = _project AND public.has_capability('view_pricing', _project)
  )
  SELECT l.visit_id, l.line_id, l.unit_labour_cost_cents, l.labour_rate_source, l.labour_rate_id, l.line_value_cents, 0 FROM l
  UNION ALL
  SELECT l.visit_id, NULL, NULL, NULL, NULL, coalesce(sum(l.line_value_cents), 0)::bigint, count(*) FILTER (WHERE l.unit_labour_cost_cents IS NULL)::int
    FROM l GROUP BY l.visit_id;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.work_order_values(uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.work_order_values(uuid) TO authenticated;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.subcontract_replace_lines(_order uuid, _lines jsonb, _notes text DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o public.subcontract_orders%ROWTYPE; total bigint;
BEGIN
  SELECT * INTO o FROM public.subcontract_orders WHERE id = _order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That purchase order could not be found.'; END IF;
  IF NOT public.has_capability('manage_projects', o.project_id) THEN RAISE EXCEPTION 'You don''t have permission to edit purchase orders.'; END IF;
  IF o.status <> 'draft' THEN RAISE EXCEPTION 'Only a draft can be changed; this one has been sent.'; END IF;
  IF jsonb_typeof(_lines) <> 'array' THEN RAISE EXCEPTION 'Lines must be a list.'; END IF;
  DELETE FROM public.subcontract_order_lines WHERE order_id = _order;
  INSERT INTO public.subcontract_order_lines (order_id, visit_line_id, description, quantity, uom, unit_cost_cents, cost_code, sort_order)
  SELECT _order, l.visit_line_id, coalesce(l.description, ''), coalesce(l.quantity, 0), coalesce(nullif(l.uom, ''), 'EA'), l.unit_cost_cents, nullif(l.cost_code, ''), coalesce(l.sort_order, ord::int - 1)
    FROM jsonb_array_elements(_lines) WITH ORDINALITY AS e(line, ord)
    CROSS JOIN LATERAL jsonb_to_record(e.line) AS l(visit_line_id uuid, description text, quantity numeric, uom text, unit_cost_cents numeric, cost_code text, sort_order int);
  SELECT coalesce(sum(round(unit_cost_cents * quantity)), 0)::bigint INTO total
    FROM public.subcontract_order_lines WHERE order_id = _order AND unit_cost_cents IS NOT NULL;
  UPDATE public.subcontract_orders SET subtotal_cents = total, notes = _notes WHERE id = _order;
  RETURN total;
END; $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.subcontract_replace_lines(uuid, jsonb, text) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.subcontract_replace_lines(uuid, jsonb, text) TO authenticated;
