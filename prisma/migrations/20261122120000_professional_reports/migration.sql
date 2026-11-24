ALTER TABLE "Complaint"
  ADD COLUMN "professionalId" INTEGER,
  ADD COLUMN "reportReason" TEXT,
  ADD COLUMN "reportedName" TEXT,
  ADD COLUMN "closedAt" TIMESTAMP(3),
  ADD CONSTRAINT "Complaint_professionalId_fkey" FOREIGN KEY ("professionalId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Complaint_report_lookup_idx" ON "Complaint"("professionalId", "clientId", "reportReason");

CREATE TABLE "ComplaintInformationRequest" (
  "id" SERIAL PRIMARY KEY,
  "complaintId" INTEGER NOT NULL REFERENCES "Complaint"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "message" TEXT NOT NULL,
  "reply" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "repliedAt" TIMESTAMP(3)
);
CREATE INDEX "ComplaintInformationRequest_complaintId_idx" ON "ComplaintInformationRequest"("complaintId");
