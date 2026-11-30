CREATE TABLE "ContractVersion" (
  "id" SERIAL PRIMARY KEY,
  "commissionBps" INTEGER NOT NULL CHECK ("commissionBps" BETWEEN 0 AND 10000),
  "penaltyRules" JSONB NOT NULL,
  "clauses" TEXT NOT NULL,
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "publishedById" INTEGER
);
CREATE INDEX "ContractVersion_effectiveAt_id_idx" ON "ContractVersion"("effectiveAt", "id");

CREATE TABLE "ContractSignature" (
  "id" SERIAL PRIMARY KEY,
  "professionalId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "versionId" INTEGER NOT NULL REFERENCES "ContractVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "signerName" TEXT NOT NULL,
  "signerEmail" TEXT NOT NULL,
  "consent" TEXT NOT NULL,
  "drawing" JSONB NOT NULL,
  "termsHash" TEXT NOT NULL,
  "pdfHash" TEXT NOT NULL,
  "pdf" BYTEA NOT NULL
);
CREATE UNIQUE INDEX "ContractSignature_professionalId_versionId_key" ON "ContractSignature"("professionalId", "versionId");
CREATE INDEX "ContractSignature_versionId_idx" ON "ContractSignature"("versionId");

ALTER TABLE "ServiceRequest" ADD COLUMN "contractVersionId" INTEGER,
ADD CONSTRAINT "ServiceRequest_contractVersionId_fkey" FOREIGN KEY ("contractVersionId") REFERENCES "ContractVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "ContractVersion" ("commissionBps", "penaltyRules", "clauses", "effectiveAt")
SELECT
  COALESCE((SELECT ("value"->>'commissionBps')::INTEGER FROM "AdminSetting" WHERE "key" = 'PAYMENT_COMMISSION'), 1000),
  (SELECT jsonb_agg(jsonb_build_object('id', "id", 'enabled', "enabled", 'thresholdMinutes', "thresholdMinutes",
    'amountMillimes', "amountMillimes", 'ratingHundredths', "ratingHundredths") ORDER BY "id") FROM "SanctionRule"),
  E'Maintenir des informations professionnelles exactes et informer HomeFix de tout changement affectant les services proposés.\n\nRespecter les créneaux et devis acceptés, prévenir le client en cas de retard ou d’empêchement et renseigner le suivi de chaque intervention.\n\nRéaliser les prestations convenues avec soin, protéger les données du client et transmettre à HomeFix les justificatifs nécessaires à l’examen des incidents.',
  CURRENT_TIMESTAMP;

UPDATE "ServiceRequest" SET "contractVersionId" = (SELECT "id" FROM "ContractVersion" ORDER BY "id" LIMIT 1)
WHERE "kind" <> 'MESSAGE';
