-- Repair the shared-draft and final-render validators.
--
-- Production recorded migration 010 with an earlier draft of
-- is_valid_capture_composition_config that rejected the v2 setup fields
-- (boothId/sizeId/frameId), and 004's render validator predates the expanded
-- photo filter presets now offered by the wizard and editor. CREATE OR REPLACE
-- re-applies the current bodies without touching table shapes, grants or data.

CREATE OR REPLACE FUNCTION public.is_valid_photo_strip_render_config(p_config jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sticker jsonb;
  v_sticker_count integer;
  v_distinct_slot_count integer;
  v_distinct_id_count integer;
BEGIN
  IF p_config IS NULL OR jsonb_typeof(p_config) != 'object' THEN
    RETURN false;
  END IF;

  IF NOT (
    p_config ? 'backgroundColor'
    AND p_config ? 'stripStyle'
    AND p_config ? 'photoFilter'
    AND p_config ? 'stickers'
    AND p_config ? 'caption'
  ) THEN
    RETURN false;
  END IF;

  IF p_config->>'backgroundColor' NOT IN ('#ffffff', '#000000', '#faf8f3', '#d4f1f0', '#fde8e8')
    OR p_config->>'stripStyle' NOT IN ('plain', 'polaroid', 'retro')
    OR p_config->>'photoFilter' NOT IN (
      'original', 'vintage', 'grayscale', 'warm',
      'mono', 'retro', 'film', 'cool', 'peach', 'automat', 'tower'
    )
    OR jsonb_typeof(p_config->'caption') != 'string'
    OR char_length(p_config->>'caption') > 80
    OR jsonb_typeof(p_config->'stickers') != 'array'
    OR jsonb_array_length(p_config->'stickers') > 8
  THEN
    RETURN false;
  END IF;

  v_sticker_count := jsonb_array_length(p_config->'stickers');
  SELECT
    COUNT(DISTINCT sticker->>'slot'),
    COUNT(DISTINCT sticker->>'id')
  INTO v_distinct_slot_count, v_distinct_id_count
  FROM jsonb_array_elements(p_config->'stickers') AS sticker;

  IF v_distinct_slot_count != v_sticker_count
    OR v_distinct_id_count != v_sticker_count
  THEN
    RETURN false;
  END IF;

  FOR v_sticker IN SELECT * FROM jsonb_array_elements(p_config->'stickers')
  LOOP
    IF jsonb_typeof(v_sticker) != 'object'
      OR jsonb_typeof(v_sticker->'id') != 'string'
      OR (v_sticker->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      OR jsonb_typeof(v_sticker->'emoji') != 'string'
      OR v_sticker->>'emoji' NOT IN ('❤️', '⭐', '✨', '🌸', '😊')
      OR jsonb_typeof(v_sticker->'slot') != 'number'
      OR (v_sticker->>'slot') !~ '^[0-7]$'
    THEN
      RETURN false;
    END IF;
  END LOOP;

  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_photo_strip_render_config(jsonb) FROM PUBLIC, anon, authenticated;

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
