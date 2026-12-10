-- Shared pre-shoot choices use the existing room membership and deadline.
ALTER TABLE public.rooms
  ADD COLUMN setup jsonb,
  ADD COLUMN setup_updated_at timestamptz;

CREATE OR REPLACE FUNCTION public.load_room_setup(
  p_room_code text,
  p_capability_hash text
)
RETURNS TABLE (setup jsonb, setup_updated_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room record;
BEGIN
  SELECT room.setup, room.setup_updated_at, room.expires_at INTO v_room
  FROM public.rooms AS room
  JOIN public.participants AS participant ON participant.room_id = room.id
    AND participant.capability_hash = p_capability_hash
  WHERE room.code = p_room_code
    AND room.state IN ('waiting', 'active');

  IF NOT FOUND OR v_room.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  RETURN QUERY SELECT v_room.setup, v_room.setup_updated_at, v_room.expires_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_room_setup(
  p_room_code text,
  p_capability_hash text,
  p_booth_id text,
  p_size_id text,
  p_frame_id text
)
RETURNS TABLE (setup jsonb, setup_updated_at timestamptz, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_room record;
BEGIN
  -- Serialize with other saves and room state transitions before checking expiry.
  SELECT room.id, room.expires_at INTO v_room
  FROM public.rooms AS room
  JOIN public.participants AS participant ON participant.room_id = room.id
    AND participant.capability_hash = p_capability_hash
  WHERE room.code = p_room_code
    AND room.state IN ('waiting', 'active')
  FOR NO KEY UPDATE OF room;

  IF NOT FOUND OR v_room.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  IF p_booth_id IS NULL OR p_booth_id NOT IN ('classic', 'christmas', 'birthday', 'vintage', 'meme', 'namsan')
    OR p_size_id IS NULL OR p_size_id NOT IN ('4cut', 'polaroid')
    OR p_frame_id IS NULL OR p_frame_id NOT IN ('black', 'white', 'cream', 'pink', 'blue', 'mint', 'slate')
  THEN
    RAISE EXCEPTION 'invalid_request';
  END IF;

  UPDATE public.rooms AS room
  SET setup = jsonb_build_object('boothId', p_booth_id, 'sizeId', p_size_id, 'frameId', p_frame_id),
      setup_updated_at = clock_timestamp()
  WHERE room.id = v_room.id AND room.expires_at > clock_timestamp()
  RETURNING room.setup, room.setup_updated_at, room.expires_at INTO v_room;

  -- Raising here rolls back a write that crossed the absolute deadline.
  IF NOT FOUND OR v_room.expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'room_access_denied';
  END IF;

  RETURN QUERY SELECT v_room.setup, v_room.setup_updated_at, v_room.expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.load_room_setup(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_room_setup(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.load_room_setup(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_room_setup(text, text, text, text, text) TO service_role;
