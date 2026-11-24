import "server-only";
import { prisma } from "./prisma";
import { professionalFinanceData } from "./professional-finance-data";
import { ratingPenalty } from "./sanctions";
import { adjustedRating } from "@/lib/sanctions";
import { blockingBookingStatuses, HOUR_MS, monthBounds, tunisDay } from "@/lib/availability";
import { buildProfessionalFinance } from "@/lib/professional-finance";
import { reservationStatus } from "@/lib/reservation-status";
import { reviewCountsForRating } from "./review-visibility";

export async function professionalOverview(professionalId: number, now = new Date()) {
  const [year, month] = tunisDay(now).split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, index) => {
    const key = new Date(Date.UTC(year, month - 6 + index, 1)).toISOString().slice(0, 7);
    return { key, ...monthBounds(key), amount: 0 };
  });
  const current = months[5];
  const agendaEnd = new Date(+now + 14 * 24 * HOUR_MS);
  const owned = { professionalId, kind: { not: "MESSAGE" } };
  const upcoming = {
    professionalId, status: "CONFIRMED", startsAt: { gte: now },
    request: { ...owned, status: { in: ["BOOKED", "EN_ROUTE", "IN_PROGRESS"] } },
  };
  const reviewWhere = { professionalId, ...reviewCountsForRating };
  const activity = prisma.$transaction([
    prisma.booking.count({ where: upcoming }),
    prisma.booking.findMany({
      where: upcoming, orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 3,
      select: { requestId: true, startsAt: true, endsAt: true, request: { select: { title: true, client: { select: { name: true } } } } },
    }),
    prisma.serviceRequest.findMany({
      where: { ...owned, status: { in: ["SENT", "QUOTED", "PRICE_ACCEPTED"] } },
      select: {
        status: true, booking: { select: { status: true, startsAt: true, endsAt: true } },
        quotes: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { status: true, validUntil: true } },
      },
    }),
    prisma.serviceRequest.count({ where: { ...owned, status: { in: ["EN_ROUTE", "IN_PROGRESS"] } } }),
    prisma.serviceRequest.count({
      where: { ...owned, status: "COMPLETED", events: { some: { actorId: professionalId, status: "COMPLETED", createdAt: { gte: current.from, lte: now } } } },
    }),
    prisma.professionalReview.aggregate({ where: reviewWhere, _count: { _all: true }, _avg: { rating: true } }),
    prisma.professionalReview.aggregate({
      where: { ...reviewWhere, createdAt: { gte: current.from, lte: now } }, _avg: { rating: true },
    }),
    prisma.professionalReview.aggregate({
      where: { ...reviewWhere, createdAt: { gte: months[4].from, lt: current.from } }, _avg: { rating: true },
    }),
    prisma.booking.findMany({
      where: {
        professionalId, status: "CONFIRMED", startsAt: { gte: current.from }, endsAt: { lte: now },
        request: { ...owned, status: { in: ["BOOKED", "EN_ROUTE", "IN_PROGRESS", "COMPLETED"] } },
      },
      select: {
        startsAt: true,
        request: { select: { status: true, events: {
          where: { actorId: professionalId, status: "IN_PROGRESS" }, orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true },
        } } },
      },
    }),
    prisma.availabilitySlot.findMany({
      where: { professionalId, active: true, startsAt: { gte: now, lt: agendaEnd } },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }], select: { id: true, startsAt: true, endsAt: true },
    }),
    prisma.booking.findMany({
      where: { professionalId, status: { in: blockingBookingStatuses }, startsAt: { lt: new Date(+agendaEnd + HOUR_MS) }, endsAt: { gt: now } },
      select: { startsAt: true, endsAt: true },
    }),
  ], { isolationLevel: "RepeatableRead" });
  const [financeData, penalty, [
    appointmentCount, appointments, candidates, activeCount, completedCount,
    ratings, currentReviews, previousReviews, elapsed, slots, holds,
  ]] = await Promise.all([professionalFinanceData(professionalId), ratingPenalty(professionalId), activity]);

  const finance = buildProfessionalFinance(financeData.invoices, null, financeData.sanctions);
  for (const transaction of finance.transactions) {
    if (transaction.kind === "pending") continue;
    const date = new Date(transaction.date);
    const bucket = months.find(item => date >= item.from && date < item.until);
    if (bucket) bucket.amount += transaction.kind === "gain" ? transaction.amountMillimes : -transaction.amountMillimes;
  }

  let waitingForClient = 0;
  let pendingCount = 0;
  for (const { status, booking, quotes: [quote] } of candidates) {
    const state = booking && reservationStatus(status, booking, +now);
    if (state === "EXPIRED" || state === "CONFIRMED") continue;
    if (state === "PROPOSED" || quote?.status === "NEGOTIATING") {
      pendingCount++;
    } else if (status === "QUOTED" && quote?.status === "PENDING" && quote.validUntil > now) {
      waitingForClient++;
    } else if (state !== "COUNTER_PROPOSED") {
      pendingCount++;
    }
  }

  const started = elapsed.flatMap(({ startsAt, request }) => request.events.map(event => event.createdAt <= startsAt));
  const ratio = (count: number, total: number) => total ? count / total : null;
  const rating = ratings._avg.rating;
  const currentRating = currentReviews._avg.rating;
  const previousRating = previousReviews._avg.rating;
  return {
    months,
    monthNet: current.amount,
    balance: finance.netMillimes,
    appointmentCount, appointments, pendingCount, waitingForClient, activeCount, completedCount,
    rating: adjustedRating(rating, penalty), reviewCount: ratings._count._all,
    ratingChange: currentRating !== null && previousRating !== null ? currentRating - previousRating : null,
    realization: ratio(elapsed.filter(({ request }) => request.status === "COMPLETED").length, elapsed.length),
    punctuality: ratio(started.filter(Boolean).length, started.length),
    satisfaction: currentRating,
    freeSlots: slots.filter(slot => !holds.some(hold => slot.startsAt < hold.endsAt && slot.endsAt > hold.startsAt)).slice(0, 3),
    agendaAppointments: appointments.filter(appointment => appointment.startsAt < agendaEnd),
  };
}
