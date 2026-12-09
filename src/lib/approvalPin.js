import prisma from "@/lib/prisma";
import { createHmac, timingSafeEqual } from "node:crypto";

export async function getVerifiedApprovalBranch(req, session) {
    const role = session?.user?.role;
    const userId = session?.user?.id;

    if (!userId || !["ADMIN", "CASHIER"].includes(role)) {
        return null;
    }

    try {
        const token = req.headers.get("x-approval-token");

        if (!token || token.length > 2048) return null;

        const parts = token.split(".");
        if (parts.length !== 2) return null;

        const [payload, signature] = parts;

        const expected = createHmac(
            "sha256",
            process.env.NEXTAUTH_SECRET
        ).update(payload).digest("base64url");

        const actualBuffer = Buffer.from(signature);
        const expectedBuffer = Buffer.from(expected);

        if (actualBuffer.length !== expectedBuffer.length ||
            !timingSafeEqual(actualBuffer, expectedBuffer)) {
            return null;
        }

        const data = JSON.parse(
            Buffer.from(payload, "base64url").toString("utf8")
        );

        if (data.userId !== String(userId) ||
            !Number.isFinite(data.expiresAt) ||
            data.expiresAt <= Date.now() ||
            !Number.isInteger(data.branchId) ||
            data.branchId <= 0) {
            return null;
        }

        if (role === "CASHIER" &&
            data.branchId !== Number(session.user.branchId)) {
            return null;
        }

        const settings = await prisma.branchapprovalpin.findUnique({
            where: { branchId: data.branchId },
            select: { pinVersion: true }
        });

        if (!settings || settings.pinVersion !== data.version) {
            return null;
        }

        const branch = await prisma.branch.findUnique({
            where: { id: data.branchId },
            select: { isActive: true }
        });

        if (!branch?.isActive) return null;

        return data.branchId;

    } catch {
        return null;
    }
}
