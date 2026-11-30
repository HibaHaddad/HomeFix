BEGIN;

ALTER TABLE "ProfessionalReview"
    ADD COLUMN "toxicityScore" DOUBLE PRECISION,
    ADD COLUMN "toxicityLevel" TEXT,
    ADD COLUMN "toxicityModelVersion" TEXT,
    ADD COLUMN "analysisToken" TEXT;

ALTER TABLE "ReviewReport"
    ALTER COLUMN "reporterId" DROP NOT NULL,
    ADD COLUMN "source" TEXT;

CREATE UNIQUE INDEX "ReviewReport_reviewId_source_key" ON "ReviewReport"("reviewId", "source");

COMMIT;
