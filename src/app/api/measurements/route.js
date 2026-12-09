import { phoneSearchConditions } from "@/lib/customerPhoneSearch.mjs";

import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";

async function authorizeMeasurement(action, req) {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
        return NextResponse.json(
            { error: "Please sign in again." },
            { status: 401 }
        );
    }

    const can = (module, permission) =>
        checkPermission(session, module, permission);

    let allowed = can("measurements", action);

    if (action === "view") {
        const params = new URL(req.url).searchParams;
        const specificCustomer =
            Boolean(params.get("customerId")?.trim()) ||
            Boolean(params.get("measurementNo")?.trim());

        allowed = allowed || (
            specificCustomer &&
            (can("bookings", "view") ||
             can("customers", "view"))
        );
    }

    if (action === "create" || action === "edit") {
        allowed = allowed ||
            can("measurements", "create") ||
            can("customers", "edit");
    }

    if (!allowed) {
        return NextResponse.json(
            { error: "Permission denied." },
            { status: 403 }
        );
    }

    return null;
}


export async function GET(req) {
    try {
        const denied = await authorizeMeasurement("view", req);
        if (denied) return denied;

        const { searchParams } = new URL(req.url);
        const customerId = searchParams.get("customerId");
        const measurementNo = searchParams.get("measurementNo");

        if (customerId) {
            const measurements = await prisma.measurement.findMany({
                where: { customerId: parseInt(customerId) },
                orderBy: [{ takenAt: "desc" }, { id: "desc" }],
            });
            return NextResponse.json(measurements);
        }

        if (measurementNo && measurementNo.trim()) {
            const measurements = await prisma.measurement.findMany({
                where: {
                    customer: { measurementNo: measurementNo.trim() }
                },
                orderBy: [{ takenAt: "desc" }, { id: "desc" }],
            });
            return NextResponse.json(measurements);
        }

        const page = searchParams.get("page") || "1";
        const limit = searchParams.get("limit") || "50";
        const search = searchParams.get("search") || "";

        const pageNum = parseInt(page) || 1;
        const limitNum = parseInt(limit) || 50;
        const skip = (pageNum - 1) * limitNum;

        const where = {};

        if (search) {
            where.customer = {
                OR: [
                    { name: { contains: search } },
                    ...phoneSearchConditions(search),
                    { address: { contains: search } },
                    { measurementNo: { contains: search } },
                    { fatherName: { contains: search } },
                    { code: { contains: search } },
                    {
                        bookings: {
                            some: {
                                bookingNumber: { contains: search }
                            }
                        }
                    }
                ]
            };
        }

        const [measurements, totalCount] = await Promise.all([
            prisma.measurement.findMany({
                where,
                include: {
                    customer: {
                        select: {
                            id: true,
                            name: true,
                            phone: true,
                            fatherName: true,
                            measurementNo: true,
                            code: true,
                            address: true,
                            balance: true,
                            accountCategory: {
                                select: { name: true }
                            }
                        }
                    }
                },
                orderBy: [{ takenAt: "desc" }, { id: "desc" }],
                skip,
                take: limitNum,
            }),
            prisma.measurement.count({ where })
        ]);

        return NextResponse.json({ measurements, totalCount });
    } catch (error) {
        console.error("Failed to fetch measurements:", error);
        return NextResponse.json(
            { error: "Failed to fetch measurements" },
            { status: 500 }
        );
    }
}

export async function POST(req) {
    try {
        const denied = await authorizeMeasurement("create", req);
        if (denied) return denied;

        const body = await req.json();
        const {
            customerId,
            unit,
            notes,
            // Shalwar Qameez
            qameez_lambai,
            bazoo,
            teera,
            galaa,
            chaati,
            gheera,
            kaf,
            gehra_gird,
            shalwar_lambai,
            puhncha,
            shalwar_gheera,
            chaati_around,
            kamar_around,
            hip_around,
            kandha,
            // Wskot
            wskot_lambai,
            wskot_teera,
            wskot_gala,
            wskot_chaati,
            wskot_kamar,
            wskot_hip,
            // Pockets
            front_pocket,
            side_pocket,
            shalwar_pocket
        } = body;

        if (!customerId) {
            return NextResponse.json(
                { error: "Customer ID is required" },
                { status: 400 }
            );
        }

        const measurement = await prisma.measurement.create({
            data: {
                customerId: parseInt(customerId),
                unit: unit || "in",
                notes,
                qameez_lambai: qameez_lambai || null,
                bazoo: bazoo || null,
                teera: teera || null,
                galaa: galaa || null,
                chaati: chaati || null,
                gheera: gheera || null,
                kaf: kaf || null,
                gehra_gird: gehra_gird || null,
                shalwar_lambai: shalwar_lambai || null,
                puhncha: puhncha || null,
                shalwar_gheera: shalwar_gheera || null,
                chaati_around: chaati_around || null,
                kamar_around: kamar_around || null,
                hip_around: hip_around || null,
                kandha: kandha || null,
                wskot_lambai: wskot_lambai || null,
                wskot_teera: wskot_teera || null,
                wskot_gala: wskot_gala || null,
                wskot_chaati: wskot_chaati || null,
                wskot_kamar: wskot_kamar || null,
                wskot_hip: wskot_hip || null,
                front_pocket: front_pocket || null,
                side_pocket: side_pocket || null,
                shalwar_pocket: shalwar_pocket || null,
            },
        });

        return NextResponse.json(measurement, { status: 201 });
    } catch (error) {
        console.error("Failed to create measurement:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}

export async function PUT(req) {
    try {
        const denied = await authorizeMeasurement("edit", req);
        if (denied) return denied;

        const body = await req.json();
        const { id, ...data } = body;

        if (!id) {
            return NextResponse.json(
                { error: "Measurement ID is required" },
                { status: 400 }
            );
        }

        // Clean up data for update
        const updateData = {};
        const fields = [
            'unit', 'notes', 'qameez_lambai', 'bazoo', 'teera', 'galaa', 'chaati',
            'gheera', 'kaf', 'gehra_gird', 'shalwar_lambai', 'puhncha', 'shalwar_gheera',
            'chaati_around', 'kamar_around', 'hip_around', 'kandha',
            'wskot_lambai', 'wskot_teera', 'wskot_gala', 'wskot_chaati',
            'wskot_kamar', 'wskot_hip', 'front_pocket', 'side_pocket', 'shalwar_pocket'
        ];

        fields.forEach(field => {
            if (data[field] !== undefined) {
                updateData[field] = data[field] === "" ? null : (data[field] ?? null);
            }
        });

        const updatedMeasurement = await prisma.measurement.update({
            where: { id: parseInt(id) },
            data: updateData,
        });

        return NextResponse.json(updatedMeasurement);
    } catch (error) {
        console.error("Failed to update measurement:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}

export async function DELETE(req) {
    try {
        const denied = await authorizeMeasurement("delete", req);
        if (denied) return denied;

        const { searchParams } = new URL(req.url);
        const id = searchParams.get("id");

        if (!id) {
            return NextResponse.json(
                { error: "Measurement ID is required" },
                { status: 400 }
            );
        }

        await prisma.measurement.delete({
            where: { id: parseInt(id) },
        });

        return NextResponse.json({ message: "Measurement deleted successfully" });
    } catch (error) {
        console.error("Failed to delete measurement:", error);
        return NextResponse.json(
            { error: "Internal Server Error" },
            { status: 500 }
        );
    }
}
