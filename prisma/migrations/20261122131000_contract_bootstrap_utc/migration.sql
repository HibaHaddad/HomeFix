-- Prisma reads timestamp columns as UTC. The bootstrap version was inserted
-- using PostgreSQL's session timezone. Preserve any version already signed.
UPDATE "ContractVersion" AS version
SET "effectiveAt" = (version."effectiveAt" AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'UTC',
    "publishedAt" = (version."publishedAt" AT TIME ZONE current_setting('TimeZone')) AT TIME ZONE 'UTC'
WHERE version."publishedById" IS NULL
  AND NOT EXISTS (SELECT 1 FROM "ContractSignature" WHERE "versionId" = version."id");
