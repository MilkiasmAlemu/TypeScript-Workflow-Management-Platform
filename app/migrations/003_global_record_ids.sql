CREATE TABLE workspace_record_ids (
  id text PRIMARY KEY,
  entity_type text NOT NULL CHECK (entity_type IN (
    'categories', 'subcategories', 'staff', 'requesters', 'requests', 'activities'
  ))
);

INSERT INTO workspace_record_ids (id, entity_type)
SELECT id, 'categories' FROM categories
UNION ALL
SELECT id, 'subcategories' FROM subcategories
UNION ALL
SELECT id, 'staff' FROM staff
UNION ALL
SELECT id, 'requesters' FROM requesters
UNION ALL
SELECT id, 'requests' FROM requests
UNION ALL
SELECT id, 'activities' FROM activities;

CREATE FUNCTION maintain_workspace_record_ids() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM workspace_record_ids WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  INSERT INTO workspace_record_ids (id, entity_type)
  VALUES (NEW.id, TG_TABLE_NAME);
  RETURN NEW;
END;
$$;

CREATE FUNCTION prevent_workspace_id_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id <> OLD.id THEN
    RAISE EXCEPTION 'Workspace record IDs are immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER categories_record_id_insert_delete
AFTER INSERT OR DELETE ON categories
FOR EACH ROW EXECUTE FUNCTION maintain_workspace_record_ids();
CREATE TRIGGER subcategories_record_id_insert_delete
AFTER INSERT OR DELETE ON subcategories
FOR EACH ROW EXECUTE FUNCTION maintain_workspace_record_ids();
CREATE TRIGGER staff_record_id_insert_delete
AFTER INSERT OR DELETE ON staff
FOR EACH ROW EXECUTE FUNCTION maintain_workspace_record_ids();
CREATE TRIGGER requesters_record_id_insert_delete
AFTER INSERT OR DELETE ON requesters
FOR EACH ROW EXECUTE FUNCTION maintain_workspace_record_ids();
CREATE TRIGGER requests_record_id_insert_delete
AFTER INSERT OR DELETE ON requests
FOR EACH ROW EXECUTE FUNCTION maintain_workspace_record_ids();
CREATE TRIGGER activities_record_id_insert_delete
AFTER INSERT OR DELETE ON activities
FOR EACH ROW EXECUTE FUNCTION maintain_workspace_record_ids();

CREATE TRIGGER categories_immutable_id
BEFORE UPDATE OF id ON categories
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_id_change();
CREATE TRIGGER subcategories_immutable_id
BEFORE UPDATE OF id ON subcategories
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_id_change();
CREATE TRIGGER staff_immutable_id
BEFORE UPDATE OF id ON staff
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_id_change();
CREATE TRIGGER requesters_immutable_id
BEFORE UPDATE OF id ON requesters
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_id_change();
CREATE TRIGGER requests_immutable_id
BEFORE UPDATE OF id ON requests
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_id_change();
CREATE TRIGGER activities_immutable_id
BEFORE UPDATE OF id ON activities
FOR EACH ROW EXECUTE FUNCTION prevent_workspace_id_change();
