-- Issued bills are filed as documents under a Bills section (and so copied to the job's OneDrive folder like every
-- other document). The bill keeps a link to its filed PDF.
ALTER TYPE public.document_section ADD VALUE IF NOT EXISTS 'bills';
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.set_progress_bill_document(_bill uuid, _document uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b public.progress_bills;
BEGIN
  SELECT * INTO b FROM public.progress_bills WHERE id = _bill FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill not found'; END IF;
  IF NOT public.has_capability('send_quotes') OR NOT public.has_capability('view_pricing', b.project_id) THEN RAISE EXCEPTION 'Not allowed to file bills'; END IF;
  IF b.status <> 'issued' THEN RAISE EXCEPTION 'Only an issued bill is filed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.project_documents d WHERE d.id = _document AND d.project_id = b.project_id) THEN RAISE EXCEPTION 'That document is not on this job'; END IF;
  -- Filed once: a second upload (two people opening Billing at the same moment) is left as a spare copy.
  UPDATE public.progress_bills SET document_id = _document WHERE id = _bill AND document_id IS NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_progress_bill_document(uuid, uuid) FROM PUBLIC, anon;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_progress_bill_document(uuid, uuid) TO authenticated;
