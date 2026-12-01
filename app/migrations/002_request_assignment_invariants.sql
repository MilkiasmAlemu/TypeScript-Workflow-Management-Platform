CREATE FUNCTION enforce_request_assignee_status() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target_request_id text;
  current_status text;
  assignee_count integer;
BEGIN
  IF TG_TABLE_NAME = 'requests' THEN
    target_request_id := COALESCE(NEW.id, OLD.id);
  ELSE
    target_request_id := COALESCE(NEW.request_id, OLD.request_id);
  END IF;
  SELECT status INTO current_status
    FROM requests
   WHERE id = target_request_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT count(*) INTO assignee_count
    FROM request_assignees
   WHERE request_id = target_request_id;

  IF current_status = 'New' AND assignee_count > 0 THEN
    RAISE EXCEPTION 'New requests cannot have assignees'
      USING ERRCODE = '23514';
  END IF;
  IF current_status IN ('Assigned', 'In Progress', 'Waiting', 'Completed')
     AND assignee_count = 0 THEN
    RAISE EXCEPTION '% requests require at least one assignee', current_status
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER requests_assignee_status_check
AFTER INSERT OR UPDATE ON requests
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_request_assignee_status();

CREATE CONSTRAINT TRIGGER assignees_request_status_check
AFTER INSERT OR UPDATE OR DELETE ON request_assignees
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION enforce_request_assignee_status();
