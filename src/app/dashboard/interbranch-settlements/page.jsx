import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import SettlementClient from "./SettlementClient";

export default async function InterbranchSettlementPage() {
    const session = await getServerSession(authOptions);

    if (session?.user?.role !== "ADMIN") {
        redirect("/dashboard");
    }

    return <SettlementClient />;
}
