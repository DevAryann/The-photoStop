-- Lock the host's acknowledged draft without changing its config or revision.
CREATE OR REPLACE FUNCTION public.finalize_capture_composition(
  p_room_code text,
  p_capability_hash text,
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
  v_request_headers jsonb := NULLIF(current_setting('request.headers', true), '')::jsonb;
BEGIN
  -- Same room, session, and draft lock order as save_capture_composition.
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

  IF v_room.expires_at <= clock_timestamp() OR v_room.state NOT IN ('waiting', 'active', 'ended') THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  IF v_participant_id IS DISTINCT FROM v_room.host_participant_id THEN
    RAISE EXCEPTION 'host_required';
  END IF;

  IF v_room.state <> 'active' OR v_session.phase IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'composition_not_ready';
  END IF;

  -- The route supplies the authorized session as a precondition for the write.
  IF v_request_headers IS NOT NULL
    AND v_session.opaque_id::text IS DISTINCT FROM (v_request_headers->>'x-capture-session-id')
  THEN
    RAISE EXCEPTION 'session_changed';
  END IF;

  IF p_expected_revision IS NULL OR p_expected_revision < 1 THEN
    RAISE EXCEPTION 'invalid_request';
  END IF;

  IF v_composition.session_id IS NULL THEN
    RAISE EXCEPTION 'composition_not_ready';
  END IF;

  IF v_composition.revision <> p_expected_revision THEN
    RAISE EXCEPTION 'revision_conflict';
  END IF;

  IF public.is_valid_capture_composition_config(v_composition.config) IS NOT TRUE THEN
    RAISE EXCEPTION 'invalid_render_config';
  END IF;

  IF v_composition.locked_at IS NULL THEN
    UPDATE capture_compositions AS composition
    SET locked_at = clock_timestamp()
    WHERE composition.session_id = v_session.id AND composition.room_id = v_room.id
      AND composition.revision = p_expected_revision
      AND composition.locked_at IS NULL
    RETURNING composition.* INTO STRICT v_composition;
  END IF;

  -- A request crossing the deadline during validation/update must roll back.
  IF v_room.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  RETURN QUERY SELECT 'ready'::text, v_session.opaque_id, v_composition.revision,
    v_composition.config, v_composition.locked_at, v_room.expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_capture_composition(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_capture_composition(text, text, integer) TO service_role;
