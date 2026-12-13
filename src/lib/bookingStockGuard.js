import { Prisma } from "@prisma/client";

function parseQuantity(value) {
    const raw = String(value ?? "").trim();

    if (!/^\d{1,8}(\.\d{1,2})?$/.test(raw)) {
        throw new Error("Invalid product quantity.");
    }

    const qty = new Prisma.Decimal(raw);

    if (qty.lte(0)) {
        throw new Error("Product quantity must be greater than zero.");
    }

    return qty;
}

function checkBranch(branchId) {
    const id = Number(branchId);

    if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Select a valid branch before selling products.");
    }

    return id;
}

async function checkStock(tx, productId, branchId, quantity) {
    const product = await tx.product.findUnique({
        where: { id: productId },
        select: { name: true, sku: true, quantity: true }
    });

    if (!product) {
        throw new Error("Product not found.");
    }

    const branchStock = await tx.branch_product_stock.findUnique({
        where: {
            branchId_productId: { branchId, productId }
        }
    });

    const available = branchStock?.quantity
        ?? new Prisma.Decimal(0);

    if (available.lt(quantity)) {
        throw new Error(
            `Insufficient stock: ${product.name} (${product.sku}). ` +
            `Branch available: ${available}. ` +
            `Requested: ${quantity}.`
        );
    }
}

export async function validateBookingStock(tx, items, branchId) {
    const totals = new Map();

    for (const item of items) {
        if (!item.productId) continue;

        const productId = Number(item.productId);

        if (!Number.isInteger(productId) || productId <= 0) {
            throw new Error("Invalid product.");
        }

        const quantity = parseQuantity(item.quantity);

        totals.set(
            productId,
            (totals.get(productId) ?? new Prisma.Decimal(0))
                .plus(quantity)
        );
    }

    if (!totals.size) return;

    const branch = checkBranch(branchId);

    for (const [productId, quantity] of
        [...totals.entries()].sort((a, b) => a[0] - b[0])) {
        await checkStock(tx, productId, branch, quantity);
    }
}

export async function deductBookingStock(
    tx, productId, branchId, value
) {
    const branch = checkBranch(branchId);
    const quantity = parseQuantity(value);

    const locked = await tx.$queryRaw`
        SELECT id FROM product
        WHERE id = ${productId}
        FOR UPDATE
    `;

    if (!locked.length) {
        throw new Error("Product not found.");
    }

    const branchResult = await tx.branch_product_stock.updateMany({
        where: {
            productId,
            branchId: branch,
            quantity: { gte: quantity }
        },
        data: {
            quantity: { decrement: quantity }
        }
    });

    if (branchResult.count !== 1) {
        throw new Error("Insufficient branch stock. Refresh and try again.");
    }

    const updated = await tx.branch_product_stock.findUnique({
        where: {
            branchId_productId: {
                branchId: branch,
                productId
            }
        }
    });

    const branchStocks = await tx.$queryRaw`
        SELECT quantity
        FROM branch_product_stock
        WHERE productId = ${productId}
        FOR UPDATE
    `;

    const totalQuantity = branchStocks.reduce(
        (sum, row) => sum.plus(row.quantity),
        new Prisma.Decimal(0)
    );

    await tx.product.update({
        where: { id: productId },
        data: { quantity: totalQuantity }
    });

    return updated.quantity;
}
