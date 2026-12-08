-- Add setup choices and photo selection to shared drafts.
CREATE OR REPLACE FUNCTION public.is_valid_capture_composition_config(p_config jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_render_fields text[] := ARRAY['backgroundColor', 'stripStyle', 'photoFilter', 'stickers', 'caption'];
  v_v2_fields text[] := v_render_fields || ARRAY['schemaVersion', 'boothId', 'sizeId', 'frameId', 'selectedPhotos'];
  v_render_config jsonb := p_config;
  v_selection jsonb := p_config->'selectedPhotos';
BEGIN
  IF p_config IS NULL OR jsonb_typeof(p_config) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_config->'backgroundColor') IS DISTINCT FROM 'string'
  THEN
    RETURN false;
  END IF;

  IF p_config ? 'schemaVersion' THEN
    IF NOT (p_config ?& v_v2_fields) OR p_config - v_v2_fields <> '{}'::jsonb
      OR (p_config->'schemaVersion') IS DISTINCT FROM '2'::jsonb
      OR jsonb_typeof(p_config->'boothId') IS DISTINCT FROM 'string'
      OR (p_config->>'boothId') NOT IN ('classic', 'christmas', 'birthday', 'vintage', 'meme', 'namsan')
      OR jsonb_typeof(p_config->'sizeId') IS DISTINCT FROM 'string'
      OR (p_config->>'sizeId') NOT IN ('4cut', 'polaroid', '2x2', '2cut')
      OR jsonb_typeof(p_config->'frameId') IS DISTINCT FROM 'string'
      OR (p_config->>'backgroundColor') IS DISTINCT FROM (CASE p_config->>'frameId'
        WHEN 'black' THEN '#17171c'
        WHEN 'white' THEN '#ffffff'
        WHEN 'cream' THEN '#f2e3c6'
        WHEN 'pink' THEN '#f7a8c4'
        WHEN 'blue' THEN '#9cc4f5'
        WHEN 'mint' THEN '#a9e2c8'
        WHEN 'slate' THEN '#6b7280'
      END)
      OR jsonb_typeof(v_selection) IS DISTINCT FROM 'array'
    THEN
      RETURN false;
    END IF;

    -- Validate the other render fields with a classic colour after checking the canonical v2 colour.
    v_render_config := jsonb_set(p_config, '{backgroundColor}', '"#ffffff"'::jsonb);
  ELSIF p_config - v_render_fields <> '{}'::jsonb THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(p_config->'photoFilter') IS DISTINCT FROM 'string'
    OR (p_config->>'photoFilter') NOT IN (
      'original', 'mono', 'retro', 'film', 'cool', 'peach', 'automat', 'tower', 'vintage', 'grayscale', 'warm'
    )
  THEN
    RETURN false;
  END IF;

  -- The filter is checked above. Reuse the classic validator for the other fields.
  v_render_config := jsonb_set(v_render_config, '{photoFilter}', '"original"'::jsonb);
  IF public.is_valid_photo_strip_render_config(v_render_config) IS NOT TRUE THEN
    RETURN false;
  END IF;

  IF jsonb_typeof(p_config->'stripStyle') IS DISTINCT FROM 'string'
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_config->'stickers') AS item(sticker)
      WHERE item.sticker - ARRAY['id', 'emoji', 'slot'] <> '{}'::jsonb
        OR jsonb_typeof(item.sticker->'emoji') IS DISTINCT FROM 'string'
    )
  THEN
    RETURN false;
  END IF;

  -- Unversioned v1 drafts retain their original exact shape.
  IF NOT (p_config ? 'schemaVersion') THEN
    RETURN true;
  END IF;

  IF jsonb_array_length(v_selection) <> 4 THEN
    RETURN false;
  END IF;

  -- Only the application resolves these pairs to authorized session photos.
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_selection) AS item(photo)
    WHERE CASE WHEN jsonb_typeof(item.photo) <> 'object' THEN true ELSE
      item.photo - ARRAY['moment', 'position', 'slot'] <> '{}'::jsonb
      OR jsonb_typeof(item.photo->'moment') IS DISTINCT FROM 'number'
      OR (item.photo->'moment') NOT IN ('1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb, '6'::jsonb)
      OR jsonb_typeof(item.photo->'position') IS DISTINCT FROM 'string'
      OR (item.photo->>'position') NOT IN ('A', 'B')
      OR jsonb_typeof(item.photo->'slot') IS DISTINCT FROM 'number'
      OR (item.photo->'slot') NOT IN ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb)
    END
  ) THEN
    RETURN false;
  END IF;

  RETURN (
    SELECT COUNT(DISTINCT (item.photo->'moment', item.photo->'position')) = 4
      AND COUNT(DISTINCT item.photo->'slot') = 4
    FROM jsonb_array_elements(v_selection) AS item(photo)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_capture_composition_config(jsonb) FROM PUBLIC, anon, authenticated;

-- The save function retains migration 009's locks, grants, and preconditions.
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

  IF public.is_valid_capture_composition_config(p_config) IS NOT TRUE THEN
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
