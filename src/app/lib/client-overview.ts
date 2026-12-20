import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { monthBounds, tunisDay } from "@/lib/availability";
import { prisma } from "./prisma";
import { favoriteProfessionals } from "./professional-directory";

const interventionSelect = {
  quotes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { status: true } },
  id: true, title: true, status: true, createdAt: true, conversationId: true,
  professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } },
  booking: { select: { status: true, startsAt: true, endsAt: true } },
} satisfies Prisma.ServiceRequestSelect;

export async function clientOverview(clientId: number, now: Date) {
  const [year, month] = tunisDay(now).split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, index) => {
    const monthKey = new Date(Date.UTC(year, month - 6 + index, 1)).toISOString().slice(0, 7);
    return { ...monthBounds(monthKey), amount: 0 };
  });
  const paymentPeriod = { gte: months[0].from, lte: now };
  const owned = { clientId, kind: { not: "MESSAGE" } };
  const active = {
    ...owned,
    status: { in: ["SENT", "QUOTED", "PRICE_ACCEPTED", "BOOKED", "EN_ROUTE", "IN_PROGRESS"] },
    NOT: {
      status: { in: ["SENT", "QUOTED", "PRICE_ACCEPTED"] },
      booking: { is: { status: { in: ["PROPOSED", "COUNTER_PROPOSED", "ACCEPTED"] }, endsAt: { lte: now } } },
    },
  };
  const upcoming = {
    request: { ...owned, status: { in: ["BOOKED", "EN_ROUTE", "IN_PROGRESS"] } },
    status: "CONFIRMED", startsAt: { gte: now },
  };
  const pendingQuote = { request: { ...active, status: "QUOTED" }, status: "PENDING", validUntil: { gt: now } };
  const toConfirm = { ...owned, status: "COMPLETED", clientConfirmedAt: null };
  // Match the checkout preconditions that can be checked from PostgreSQL.
  // Amounts in both comparisons are from the same row, rather than a client estimate.
  const payable = {
    status: { notIn: ["PAID", "REFUNDED"] },
    paidMillimes: { lt: prisma.clientInvoice.fields.totalMillimes },
    payments: { none: { status: "PROCESSING" } },
    quote: { status: "ACCEPTED", request: { ...owned, status: "COMPLETED", clientConfirmedAt: { not: null } } },
  };
  const priority = (where: Prisma.ServiceRequestWhereInput) => [
    prisma.serviceRequest.count({ where }),
    prisma.serviceRequest.findFirst({ where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: { id: true, title: true } }),
  ] as const;

  const [activity, favorites] = await Promise.all([
    prisma.$transaction([
      prisma.serviceRequest.count({ where: active }),
      prisma.serviceRequest.findFirst({
        where: { ...owned, status: { in: ["EN_ROUTE", "IN_PROGRESS"] } },
        orderBy: [{ status: "desc" }, { updatedAt: "desc" }, { id: "desc" }], select: interventionSelect,
      }),
      prisma.serviceRequest.findFirst({ where: active, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: interventionSelect }),
      prisma.booking.count({ where: upcoming }),
      prisma.booking.findMany({
        where: upcoming, orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 3,
        select: { startsAt: true, endsAt: true, request: { select: interventionSelect } },
      }),
      prisma.quote.count({ where: pendingQuote }),
      prisma.quote.findFirst({
        where: pendingQuote, orderBy: [{ validUntil: "asc" }, { id: "asc" }],
        select: { id: true, amountMillimes: true, request: { select: { id: true, title: true } } },
      }),
      ...priority(toConfirm),
      prisma.clientInvoice.count({ where: payable }),
      prisma.clientInvoice.findFirst({
        where: payable, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { totalMillimes: true, paidMillimes: true, quote: { select: { request: { select: { id: true, title: true } } } } },
      }),
      prisma.equipment.count({ where: { clientId } }),
      prisma.equipment.findMany({
        where: { clientId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3,
        select: { id: true, name: true },
      }),
      prisma.maintenanceReminder.findMany({
        where: { completedAt: null, equipment: { clientId } },
        orderBy: [{ dueAt: "asc" }, { id: "asc" }], take: 3,
        select: { id: true, title: true, dueAt: true, intervalMonths: true, equipment: { select: { id: true, name: true } } },
      }),
      prisma.checkoutPayment.findMany({
        where: {
          invoice: { quote: { request: owned } }, livemode: false, paymentIntentId: { not: null },
          status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] },
          OR: [
            { allocation: { is: { createdAt: paymentPeriod } } },
            { allocation: { is: null }, invoice: { paidAt: paymentPeriod } },
            { allocation: { is: null }, invoice: { paidAt: null }, updatedAt: paymentPeriod },
          ],
        },
        select: {
          amountMillimes: true, status: true, updatedAt: true, invoice: { select: { paidAt: true } },
          allocation: { select: { grossMillimes: true, refundedMillimes: true, createdAt: true } },
        },
      }),
    ], { isolationLevel: "RepeatableRead" }),
    favoriteProfessionals(clientId),
  ]);

  const [
    activeCount, inProgress, lastActive, appointmentCount, appointments, quoteCount, quote,
    confirmCount, confirmation, paymentCount, payment,
    equipmentCount, equipment, reminders, payments,
  ] = activity;
  for (const entry of payments) {
    const date = entry.allocation?.createdAt ?? entry.invoice.paidAt ?? entry.updatedAt;
    const bucket = months.find(item => date >= item.from && date < item.until);
    const amount = entry.allocation
      ? entry.allocation.grossMillimes - entry.allocation.refundedMillimes
      : entry.status === "SUCCEEDED" ? entry.amountMillimes : 0;
    if (bucket) bucket.amount += amount;
  }
  return {
    activeCount, intervention: inProgress ?? appointments[0]?.request ?? lastActive,
    appointmentCount, appointments, quoteCount, quote,
    confirmCount, confirmation, paymentCount, payment,
    equipmentCount, equipment, reminders, favorites, months,
  };
}
