CREATE TABLE categories (
  id text PRIMARY KEY,
  name text NOT NULL UNIQUE
);

CREATE TABLE subcategories (
  id text PRIMARY KEY,
  parent_category_id text NOT NULL REFERENCES categories(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  name text NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  UNIQUE (id, parent_category_id),
  CHECK (updated_at >= created_at)
);

CREATE UNIQUE INDEX subcategories_parent_name_unique
  ON subcategories (parent_category_id, lower(name));

CREATE TABLE staff (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  is_active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (updated_at >= created_at)
);

CREATE TABLE requesters (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  is_active boolean NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CHECK (updated_at >= created_at)
);

CREATE TABLE requests (
  id text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  requester_id text NOT NULL REFERENCES requesters(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  category_id text NOT NULL REFERENCES categories(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  subcategory_id text,
  status text NOT NULL CHECK (status IN ('New', 'Assigned', 'In Progress', 'Waiting', 'Completed')),
  urgency_score numeric NOT NULL CHECK (urgency_score >= 0 AND urgency_score <= 100),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  completed_at timestamptz,
  archived_at timestamptz,
  archived_by_staff_id text REFERENCES staff(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (subcategory_id, category_id)
    REFERENCES subcategories(id, parent_category_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CHECK (updated_at >= created_at),
  CHECK (
    (status = 'Completed' AND completed_at IS NOT NULL AND completed_at >= created_at AND completed_at <= updated_at)
    OR (status <> 'Completed' AND completed_at IS NULL)
  ),
  CHECK (
    (archived_at IS NULL AND archived_by_staff_id IS NULL)
    OR (archived_at IS NOT NULL AND archived_at >= created_at AND archived_at <= updated_at)
  )
);

CREATE INDEX requests_created_at_idx ON requests (created_at);
CREATE INDEX requests_updated_at_idx ON requests (updated_at);
CREATE INDEX requests_status_idx ON requests (status);
CREATE INDEX requests_requester_idx ON requests (requester_id);
CREATE INDEX requests_category_idx ON requests (category_id, subcategory_id);
CREATE INDEX requests_archive_idx ON requests (archived_at);

CREATE TABLE request_assignees (
  request_id text NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  staff_id text NOT NULL REFERENCES staff(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  position integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (request_id, staff_id),
  UNIQUE (request_id, position)
);

CREATE INDEX request_assignees_staff_idx ON request_assignees (staff_id, request_id);

CREATE TABLE activities (
  id text PRIMARY KEY,
  request_id text NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  created_at timestamptz NOT NULL,
  actor_staff_id text REFERENCES staff(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'created', 'edited', 'progress_note', 'assigned', 'unassigned',
    'assignees_reordered', 'archived', 'restored', 'status_changed', 'reopened'
  )),
  message text NOT NULL,
  from_status text CHECK (from_status IN ('New', 'Assigned', 'In Progress', 'Waiting', 'Completed')),
  to_status text CHECK (to_status IN ('New', 'Assigned', 'In Progress', 'Waiting', 'Completed')),
  UNIQUE (request_id, position),
  CHECK (
    (event_type IN ('status_changed', 'reopened') AND from_status IS NOT NULL AND to_status IS NOT NULL)
    OR (event_type NOT IN ('status_changed', 'reopened') AND from_status IS NULL AND to_status IS NULL)
  ),
  CHECK (
    event_type <> 'reopened'
    OR (from_status = 'Completed' AND to_status = 'In Progress')
  )
);

CREATE INDEX activities_request_order_idx ON activities (request_id, position);
CREATE INDEX activities_created_at_idx ON activities (created_at);

CREATE TABLE workspace_state (
  id text PRIMARY KEY CHECK (id = 'main'),
  revision bigint NOT NULL CHECK (revision >= 0)
);

INSERT INTO workspace_state (id, revision) VALUES ('main', 0);

INSERT INTO categories (id, name) VALUES
  ('category-hardware', 'Hardware'),
  ('category-software', 'Software'),
  ('category-network', 'Network'),
  ('category-account-access', 'Account & Access'),
  ('category-other', 'Other');
