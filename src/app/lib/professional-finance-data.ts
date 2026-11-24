import "server-only";
import { prisma } from "./prisma";

export function professionalFinanceData(professionalId: number) {
  // Read every invoice and applied deduction from a consistent snapshot.
  return prisma.$transaction(async tx => {
    const invoices = await tx.clientInvoice.findMany({
      where: { quote: { request: { professionalId } } },
      select: {
        id: true, totalMillimes: true, paidMillimes: true, status: true, createdAt: true,
        receiptUrl: true, paymentReference: true,
        quote: { select: { status: true, request: { select: { id: true, title: true, status: true, client: { select: { name: true } } } } } },
        payments: {
          where: { status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"] }, livemode: false, paymentIntentId: { not: null } },
          select: { id: true, amountMillimes: true, updatedAt: true, paymentIntentId: true, allocation: true },
        },
      },
    });
    const sanctions = await tx.professionalSanction.findMany({
      where: { professionalId, status: "APPLIED", amountMillimes: { gt: 0 } },
      select: {
        id: true, amountMillimes: true, appliedAt: true, decisionReason: true, reason: true, requestId: true,
        request: { select: { title: true, client: { select: { name: true } } } },
      },
    });
    return { invoices, sanctions };
  }, { isolationLevel: "RepeatableRead" });
}
