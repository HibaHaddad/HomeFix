import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAdminComplaintFilters, complaintDateRange, complaintInboxHref, resolvedFilter, supportMessage } from "../src/lib/admin-complaint-filters.ts";
import { validateSupportComplaint } from "../src/lib/support-complaints.ts";

test("inbox links preserve filters and page while a new selection starts on page one", () => {
  const query = { q: "ALL", priority: "HIGH", role: "PROFESSIONAL", status: resolvedFilter, from: "2026-11-01", to: "2026-11-10", sort: "oldest", page: "2" };
  const filters = parseAdminComplaintFilters(query);
  const url = new URL(complaintInboxHref(filters, filters.page), "https://example.com");
  assert.deepEqual(Object.fromEntries(url.searchParams), query);
  assert.equal(complaintInboxHref({ ...filters, status: "ALL" }).includes("page="), false);
  assert.equal(complaintInboxHref(parseAdminComplaintFilters({})), "/admin/reclamations");
});

test("the inbox reads client and professional support headers and preserves legacy messages", () => {
  const message = "Description complète de la demande.\n\nDeuxième paragraphe.";
  for (const professional of [false, true]) {
    for (const type of ["help", "complaint"]) {
      const input = validateSupportComplaint({ subject: "Question", type, category: "payment", message }, professional);
      assert.deepEqual(supportMessage(input.message), {
        type: type === "help" ? "Demande d’aide" : "Réclamation",
        category: professional ? "Paiement ou revenus" : "Paiement ou facture", body: message,
      });
    }
  }
  assert.deepEqual(supportMessage(message), { body: message });
  const legacy = "Réclamation · Texte libre\n\n" + message;
  assert.deepEqual(supportMessage(legacy), { body: legacy });
});

test("complaint filters bound input, preserve combinations and reject invalid dates", () => {
  const filters = parseAdminComplaintFilters({ q: "  REC-0052  ", status: "IN_PROGRESS", priority: "URGENT", role: "PROFESSIONAL", from: "2026-11-01", to: "2026-11-10", sort: "oldest", page: "2" });
  assert.equal(filters.q, "REC-0052"); assert.equal(filters.priority, "URGENT"); assert.equal(filters.role, "PROFESSIONAL"); assert.equal(filters.page, 2);
  const invalid = parseAdminComplaintFilters({ priority: "invented", role: "UNKNOWN", from: "2026-02-30", to: "2026-13-01", page: "100000000000000000000", q: "a".repeat(200) });
  assert.equal(invalid.priority, "ALL"); assert.equal(invalid.role, "ALL"); assert.equal(invalid.from, ""); assert.equal(invalid.to, ""); assert.equal(invalid.page, 1); assert.equal(invalid.q.length, 120);
  assert.equal(parseAdminComplaintFilters({ from: "2026-11-10", to: "2026-11-01" }).to, "2026-11-10");
});
test("date ranges include the complete final day in Tunis local time", () => {
  const range = complaintDateRange({ from: "2026-11-01", to: "2026-11-01" });
  assert.equal(range.gte.toISOString(), "2026-10-31T23:00:00.000Z");
  assert.equal(range.lt.toISOString(), "2026-11-01T23:00:00.000Z");
  assert.deepEqual(complaintDateRange({ from: "", to: "" }), {});
});

test("report navigation retains the professional, reason and decision independently of support", () => {
  const query = { professional: "42", reason: "fraud", status: "REJECTED", q: "REC-01", page: "3" };
  const filters = parseAdminComplaintFilters(query, true);
  const url = new URL(complaintInboxHref(filters, filters.page), "https://example.com");
  assert.equal(url.pathname, "/admin/signalements");
  assert.deepEqual(Object.fromEntries(url.searchParams), query);
  assert.equal(complaintInboxHref({ ...filters, status: "RESOLVED" }), "/admin/signalements?q=REC-01&status=RESOLVED&reason=fraud&professional=42");
  assert.equal(complaintInboxHref(parseAdminComplaintFilters({}, true)), "/admin/signalements");
});
