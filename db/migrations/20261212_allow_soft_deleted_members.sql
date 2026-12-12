-- Allows founder-approved soft deletion while preserving identity and audit references.
-- Apply only after reviewing this additive status constraint change.
ALTER TABLE member_profiles DROP CONSTRAINT IF EXISTS member_profiles_status_check;
ALTER TABLE member_profiles
  ADD CONSTRAINT member_profiles_status_check
  CHECK (status IN ('pending', 'active', 'suspended', 'deleted'));
