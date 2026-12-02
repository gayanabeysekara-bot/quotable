-- Presence v1 schema (docs/06-DATA-MODEL.md)

CREATE TABLE users (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email                  text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash          text NOT NULL,
  name                   text NOT NULL DEFAULT '',
  plan                   text NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'executive')),
  founding_member        boolean NOT NULL DEFAULT false,
  stripe_customer_id     text UNIQUE,
  stripe_subscription_id text UNIQUE,
  subscription_status    text,
  created_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE media (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('clip', 'photo', 'logo', 'font')),
  storage_key   text NOT NULL UNIQUE,
  file_name     text NOT NULL,
  content_type  text NOT NULL,
  size_bytes    bigint NOT NULL,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_user_idx ON media(user_id, created_at DESC);

-- One brand per user in v1.
CREATE TABLE brands (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name           text NOT NULL DEFAULT '',
  role           text NOT NULL DEFAULT '',
  palette        text NOT NULL DEFAULT 'green' CHECK (palette IN ('green', 'greenonly', 'orangeonly')),
  template       text NOT NULL DEFAULT 'kinetic' CHECK (template IN ('kinetic', 'editorial')),
  logo_media_id  uuid REFERENCES media(id) ON DELETE SET NULL,
  font_media_id  uuid REFERENCES media(id) ON DELETE SET NULL,
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE render_jobs (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id     text NOT NULL DEFAULT 'launch-film',
  status         text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'rendering', 'done', 'failed', 'expired')),
  progress       int  NOT NULL DEFAULT 0,
  progress_step  text NOT NULL DEFAULT 'Waiting for the render worker',
  palette        text NOT NULL,
  template       text NOT NULL,
  mode           text NOT NULL CHECK (mode IN ('faceless', 'enhanced')),
  questionnaire  jsonb NOT NULL,
  media          jsonb NOT NULL DEFAULT '{}'::jsonb,  -- {clip, photos[], logo, font}: media ids used
  file_name      text NOT NULL,
  watermark      boolean NOT NULL,
  priority       int NOT NULL DEFAULT 0,
  outputs        jsonb,                              -- {wideKey, verticalKey}
  notes          text[] NOT NULL DEFAULT '{}',       -- e.g. "clip missing, used faceless"
  error          text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  started_at     timestamptz,
  finished_at    timestamptz,
  expires_at     timestamptz
);
CREATE INDEX render_jobs_user_idx ON render_jobs(user_id, created_at DESC);
CREATE INDEX render_jobs_queue_idx ON render_jobs(priority DESC, created_at) WHERE status = 'queued';

CREATE TABLE waitlist (
  email       text PRIMARY KEY CHECK (email = lower(email)),
  plan        text NOT NULL,
  billing     text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Stripe webhook idempotency.
CREATE TABLE stripe_events (
  id          text PRIMARY KEY,
  type        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
