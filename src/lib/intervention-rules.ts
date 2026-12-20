type Booking = { status: string; startsAt: Date | string; endsAt?: Date | string };

export function progressBlock(booking: Booking | null, now: number) {
  if (booking?.status !== "CONFIRMED" || !Number.isFinite(+new Date(booking.startsAt))) {
    return "Un rendez-vous confirmé est nécessaire.";
  }
  if (now < +new Date(booking.startsAt)) {
    return "Le rendez-vous n’a pas encore commencé. Pour intervenir plus tôt, proposez un nouveau créneau et attendez sa confirmation.";
  }
  return null;
}

export function quoteDecision(requestStatus: string, booking: Pick<Booking, "status" | "endsAt"> | null, quote: { status: string; validUntil: string | Date }, now: number) {
  if (requestStatus !== "QUOTED" || quote.status !== "PENDING" || !(+new Date(quote.validUntil) > now)) return null;
  if (booking && !["CANCELLED", "REJECTED"].includes(booking.status) && booking.endsAt && +new Date(booking.endsAt) <= now) return null;
  return booking?.status === "ACCEPTED" ? "price-and-slot" : "price-only";
}

export function quoteLabel(status: string, latest?: { status: string }) {
  if (status !== "QUOTED") return null;
  if (latest?.status === "REJECTED") return "Devis refusé";
  if (latest?.status === "NEGOTIATING") return "En négociation";
  return null;
}
