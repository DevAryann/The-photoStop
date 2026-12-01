-- One shared draft for each completed synchronized capture session.
CREATE TABLE capture_compositions (
  session_id uuid PRIMARY KEY REFERENCES room_capture_sessions(id) ON DELETE CASCADE,
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  config jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
  locked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT NOW(),
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

ALTER TABLE capture_compositions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE capture_compositions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION load_capture_composition(
  p_room_code text,
  p_capability_hash text
)
RETURNS TABLE (
  status text,
  opaque_id uuid,
  revision integer,
  config jsonb,
  locked_at timestamptz,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_current record;
BEGIN
  -- Read the current session and draft revision/config in the same snapshot.
  SELECT room.expires_at, capture_session.opaque_id, capture_session.phase,
    member.participant_id, COALESCE(composition.revision, 0) AS revision,
    composition.config, composition.locked_at
  INTO v_current
  FROM rooms AS room
  JOIN participants AS participant ON participant.room_id = room.id
    AND participant.capability_hash = p_capability_hash
  LEFT JOIN room_capture_sessions AS capture_session ON capture_session.room_id = room.id
    AND capture_session.is_current
  LEFT JOIN capture_session_members AS member ON member.session_id = capture_session.id
    AND member.room_id = room.id
    AND member.participant_id = participant.id
  LEFT JOIN capture_compositions AS composition ON composition.session_id = capture_session.id
    AND composition.room_id = room.id
    AND capture_session.phase = 'completed'
  WHERE room.code = p_room_code
    AND room.state IN ('waiting', 'active', 'ended');

  IF NOT FOUND OR v_current.expires_at <= clock_timestamp()
    OR (v_current.opaque_id IS NOT NULL AND v_current.participant_id IS NULL)
  THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  RETURN QUERY SELECT
    CASE WHEN v_current.phase = 'completed' THEN 'ready' ELSE 'not_ready' END,
    v_current.opaque_id, v_current.revision, v_current.config, v_current.locked_at,
    v_current.expires_at;
END;
$$;

CREATE OR REPLACE FUNCTION save_capture_composition(
  p_room_code text,
  p_capability_hash text,
  p_config jsonb,
  p_expected_revision integer
)
RETURNS TABLE (
  status text,
  opaque_id uuid,
  revision integer,
  config jsonb,
  locked_at timestamptz,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room rooms%ROWTYPE;
  v_participant_id uuid;
  v_session room_capture_sessions%ROWTYPE;
  v_composition capture_compositions%ROWTYPE;
  v_now timestamptz;
  v_request_headers jsonb := NULLIF(current_setting('request.headers', true), '')::jsonb;
BEGIN
  -- Match capture's lock order. The session lock serializes saves even before
  -- the draft row exists; the room lock serializes against ending the room.
  SELECT room.* INTO v_room
  FROM rooms AS room
  WHERE room.code = p_room_code
  FOR UPDATE;

  SELECT participant.id INTO v_participant_id
  FROM participants AS participant
  WHERE participant.room_id = v_room.id
    AND participant.capability_hash = p_capability_hash;

  IF v_room.id IS NULL OR v_participant_id IS NULL THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  SELECT capture_session.* INTO v_session
  FROM room_capture_sessions AS capture_session
  WHERE capture_session.room_id = v_room.id
    AND capture_session.is_current
  FOR UPDATE;

  IF v_session.id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM capture_session_members AS member
    WHERE member.session_id = v_session.id
      AND member.room_id = v_room.id
      AND member.participant_id = v_participant_id
  ) THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  SELECT composition.* INTO v_composition
  FROM capture_compositions AS composition
  WHERE composition.session_id = v_session.id AND composition.room_id = v_room.id
  FOR UPDATE;

  v_now := clock_timestamp();
  IF v_room.expires_at <= v_now OR v_room.state NOT IN ('waiting', 'active', 'ended') THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  -- HTTP saves must match the route's server-set header under the session lock.
  -- Direct SQL callers have no PostgREST request context and use the current session.
  IF v_request_headers IS NOT NULL
    AND v_session.opaque_id::text IS DISTINCT FROM (v_request_headers->>'x-capture-session-id')
  THEN
    RAISE EXCEPTION 'session_changed';
  END IF;

  IF v_room.state != 'active' OR v_session.phase IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'composition_not_ready';
  END IF;

  IF v_composition.locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'composition_locked';
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 0 THEN
    RAISE EXCEPTION 'invalid_request';
  END IF;

  IF public.is_valid_photo_strip_render_config(p_config) IS NOT TRUE THEN
    RAISE EXCEPTION 'invalid_render_config';
  END IF;

  -- Keep the composition's exact JSON shape without changing classic validation.
  IF p_config - ARRAY['backgroundColor', 'stripStyle', 'photoFilter', 'stickers', 'caption'] <> '{}'::jsonb
    OR jsonb_typeof(p_config->'backgroundColor') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_config->'stripStyle') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_config->'photoFilter') IS DISTINCT FROM 'string'
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_config->'stickers') AS item(sticker)
      WHERE item.sticker - ARRAY['id', 'emoji', 'slot'] <> '{}'::jsonb
        OR jsonb_typeof(item.sticker->'emoji') IS DISTINCT FROM 'string'
    )
  THEN
    RAISE EXCEPTION 'invalid_render_config';
  END IF;

  IF COALESCE(v_composition.revision, 0) != p_expected_revision THEN
    RETURN QUERY SELECT 'revision_conflict'::text, v_session.opaque_id,
      COALESCE(v_composition.revision, 0), v_composition.config, v_composition.locked_at,
      v_room.expires_at;
    RETURN;
  END IF;

  IF p_expected_revision = 0 THEN
    INSERT INTO capture_compositions (session_id, room_id, config, created_at, updated_at)
    VALUES (v_session.id, v_room.id, p_config, v_now, v_now)
    RETURNING * INTO v_composition;
  ELSE
    UPDATE capture_compositions AS composition
    SET config = p_config, revision = composition.revision + 1, updated_at = v_now
    WHERE composition.session_id = v_session.id AND composition.room_id = v_room.id
      AND composition.revision = p_expected_revision
      AND composition.locked_at IS NULL
    RETURNING composition.* INTO v_composition;
  END IF;

  RETURN QUERY SELECT 'ready'::text, v_session.opaque_id, v_composition.revision,
    v_composition.config, v_composition.locked_at, v_room.expires_at;
END;
$$;

REVOKE ALL ON FUNCTION load_capture_composition(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION save_capture_composition(text, text, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION load_capture_composition(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION save_capture_composition(text, text, jsonb, integer) TO service_role;
