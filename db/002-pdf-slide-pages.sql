CREATE TABLE pdf_slide_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  digest text NOT NULL,
  jpeg bytea NOT NULL CHECK (octet_length(jpeg) BETWEEN 6 AND 600000),
  UNIQUE (owner_id, digest)
);
REVOKE ALL ON pdf_slide_pages FROM PUBLIC;
