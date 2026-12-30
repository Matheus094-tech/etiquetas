-- First access: no plaintext credentials or client-managed unlock flag.
-- Run as database owner. The provisioned test account remains blocked until
-- the managed auth service changes its credential and a new JWT is issued.
CREATE TABLE IF NOT EXISTS private.password_rotation (
  user_id uuid PRIMARY KEY,
  original_fingerprint bytea NOT NULL,
  required_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON private.password_rotation FROM PUBLIC, authenticated, anonymous;

CREATE OR REPLACE FUNCTION private.password_access_state(p_user uuid, p_issued_at numeric)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT CASE
    WHEN p_user IS NULL THEN 'reauth_required'
    WHEN r.user_id IS NULL THEN 'ready'
    WHEN a.password IS NULL OR sha256(convert_to(a.password,'UTF8')) = r.original_fingerprint THEN 'change_required'
    WHEN p_issued_at IS NULL OR p_issued_at <= extract(epoch FROM greatest(r.required_at,a."updatedAt")) THEN 'reauth_required'
    ELSE 'ready' END
  FROM (SELECT p_user AS uid) AS u
  LEFT JOIN private.password_rotation r ON r.user_id=u.uid
  LEFT JOIN LATERAL (
    SELECT password,"updatedAt" FROM neon_auth.account
    WHERE "userId"=u.uid AND "providerId"='credential'
    ORDER BY "updatedAt" DESC LIMIT 1
  ) a ON r.user_id IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION private.password_access_state(uuid,numeric) FROM PUBLIC, authenticated, anonymous;

CREATE OR REPLACE FUNCTION public.password_access_state()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT private.password_access_state(auth.uid(), CASE WHEN jsonb_typeof(auth.jwt()->'iat')='number' THEN (auth.jwt()->>'iat')::numeric ELSE NULL END);
$$;
REVOKE ALL ON FUNCTION public.password_access_state() FROM PUBLIC, anonymous;
GRANT EXECUTE ON FUNCTION public.password_access_state() TO authenticated;

CREATE OR REPLACE FUNCTION private.is_house_member(p_house_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT public.password_access_state()='ready' AND EXISTS(
    SELECT 1 FROM public.house_members m
    WHERE m.house_id=p_house_id AND m.user_id=(SELECT auth.uid()) AND m.active=true
  );
$$;
CREATE OR REPLACE FUNCTION private.is_house_owner(p_house_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT public.password_access_state()='ready' AND EXISTS(
    SELECT 1 FROM public.house_members m
    WHERE m.house_id=p_house_id AND m.user_id=(SELECT auth.uid()) AND m.role='owner' AND m.active=true
  );
$$;
-- Additional restrictive guards for entry points that do not call membership helpers.
CREATE POLICY first_access_house_insert ON public.houses AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (public.password_access_state()='ready');

CREATE OR REPLACE FUNCTION public.redeem_house_invite(p_token text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE v_invite_id uuid; v_house_id uuid;
BEGIN
  IF public.password_access_state()<>'ready' THEN RAISE EXCEPTION 'Regularize sua senha antes de continuar'; END IF;
  SELECT id,house_id INTO v_invite_id,v_house_id FROM public.house_invites
    WHERE token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') AND redeemed_by IS NULL AND expires_at>now() FOR UPDATE;
  IF v_invite_id IS NULL THEN RAISE EXCEPTION 'Convite inválido ou expirado'; END IF;
  INSERT INTO public.house_members(house_id,user_id,role) VALUES(v_house_id,(SELECT auth.uid()),'member') ON CONFLICT(house_id,user_id) DO NOTHING;
  UPDATE public.house_invites SET redeemed_by=(SELECT auth.uid()),redeemed_at=now() WHERE id=v_invite_id;
  RETURN v_house_id;
END;
$$;
-- Only the existing test credential is marked. Do not re-mark after rotation.
INSERT INTO private.password_rotation(user_id,original_fingerprint)
SELECT a.claimed_by, sha256(convert_to(c.password,'UTF8'))
FROM private.household_activation a JOIN neon_auth.account c ON c."userId"=a.claimed_by AND c."providerId"='credential'
WHERE a.username='matheus' AND c.password IS NOT NULL ON CONFLICT(user_id) DO NOTHING;
-- To issue a new resident's single-use temporary credential, generate a
-- cryptographically random code off-repository and update only the unclaimed
-- activation row with its SHA-256 hex and a new 48-hour expiry. Never store
-- the code itself alongside the migration.
-- Provisioning an additional resident: generate the activation code and a
-- separate high-entropy temporary password outside source control. If sign-up
-- is disabled, enable it only for the administrator's provisioning window and
-- restore the original setting immediately afterwards. Claim membership and
-- mark the new account before sharing its temporary password.
-- INSERT INTO private.password_rotation(user_id,original_fingerprint)
-- SELECT a.claimed_by, sha256(convert_to(c.password,'UTF8'))
-- FROM private.household_activation a JOIN neon_auth.account c
--   ON c."userId"=a.claimed_by AND c."providerId"='credential'
-- WHERE a.username='<resident>' AND c.password IS NOT NULL
-- ON CONFLICT(user_id) DO NOTHING;
