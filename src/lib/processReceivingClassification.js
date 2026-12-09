import { canCorrectReceivingClassification } from "@/lib/canCorrectReceivingClassification";
import { getSavedReceivingClassification } from "@/lib/getSavedReceivingClassification";
import { calculateManualClassification } from "@/lib/manualReceivingClassification.mjs";

export async function processReceivingClassification(tx, {
    receivingId,
    actorId,
    addProduct,
    addStitching,
    reason,
    expectedUnclassified
}) {
    const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: {
            id: true,
            role: true,
            isActive: true,
            branchId: true,
            permissions: true
        }
    });

    await tx.$queryRaw`
        SELECT id FROM receiving
        WHERE id = ${receivingId}
        FOR UPDATE
    `;

    const receipt = await tx.receiving.findUnique({
        where: { id: receivingId }
    });

    if (!receipt) {
        throw new Error("Receipt not found");
    }

    if (!canCorrectReceivingClassification(actor, receipt)) {
        throw new Error("FORBIDDEN");
    }

    if (receipt.voidedAt ||
        ![1, 2, 3].includes(receipt.classificationVersion) ||
        ![1, 2].includes(receipt.branchId)) {
        throw new Error("Receipt is not eligible for correction");
    }

    if (typeof reason !== "string" ||
        !reason.trim() ||
        reason.length > 2000) {
        throw new Error("A valid correction reason is required");
    }

    const classifications =
        await getSavedReceivingClassification(tx, [receipt]);

    const current = classifications.get(receivingId);

    if (!current) {
        throw new Error("Classification not found");
    }

    if (expectedUnclassified == null ||
        Math.round(Number(expectedUnclassified) * 100) !==
        Math.round(current.unclassifiedReceivingAmount * 100)) {
        throw new Error("Classification changed. Refresh and retry.");
    }

    const revised = calculateManualClassification({
        receiptAmount: receipt.amount,
        currentProduct: current.productAmount,
        currentStitching: current.stitchingAmount,
        currentUnclassified: current.unclassifiedReceivingAmount,
        addProduct,
        addStitching
    });

    await tx.receiving.update({
        where: { id: receivingId },
        data: {
            classificationVersion: 3,
            productReceivingAmount: revised.productAmount,
            stitchingReceivingAmount: revised.stitchingAmount,
            unclassifiedReceivingAmount: revised.unclassifiedAmount
        }
    });

    await tx.receivingclassificationhistory.create({
        data: {
            receivingId,
            branchId: receipt.branchId,
            correctedById: actorId,
            reason: reason.trim(),
            beforeData: {
                ...current,
                classificationVersion: receipt.classificationVersion
            },
            afterData: {
                ...revised,
                classificationVersion: 3
            }
        }
    });

    return revised;
}
