
import { NextResponse } from "next/server";
import { connection } from "next/server";
import { prisma } from "@/lib/db";

export async function GET() {
  await connection();

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok", database: "up" });
  } catch {
    // Never leak connection details to the browser.
    return NextResponse.json(
      { status: "degraded", database: "down" },
      { status: 503 }
    );
  }
}
