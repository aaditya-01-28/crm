import { NextRequest, NextResponse } from "next/server";
import { requireActiveSession } from "@/lib/auth";
import { minioClient, BUCKET_NAME, ensureBucket, getPublicUrl } from "@/lib/minio";
import { v4 as uuidv4 } from "uuid";

const MAX_RECEIPT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "pdf"]);

export async function POST(request: NextRequest) {
  const session = await requireActiveSession(request);
  if (!session?.tenantId || !session?.sub) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No receipt file provided" }, { status: 400 });
    }
    if (file.size <= 0 || file.size > MAX_RECEIPT_SIZE_BYTES) {
      return NextResponse.json(
        { error: "Receipt file must be non-empty and under 10 MB." },
        { status: 413 }
      );
    }

    const rawExt = (file.name || "receipt.jpg").split(".").pop()?.toLowerCase() || "jpg";
    const ext = rawExt.replace(/[^a-z0-9]/g, "");
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WEBP, or PDF receipt files are allowed." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > MAX_RECEIPT_SIZE_BYTES) {
      return NextResponse.json({ error: "File exceeds 10 MB limit." }, { status: 413 });
    }

    const objectName = `${session.tenantId}/receipts/${uuidv4()}.${ext}`;
    await ensureBucket();
    await minioClient.putObject(BUCKET_NAME, objectName, buffer, buffer.length, {
      "Content-Type": file.type || (ext === "pdf" ? "application/pdf" : `image/${ext === "jpg" ? "jpeg" : ext}`),
    });

    const publicUrl = getPublicUrl(objectName);
    return NextResponse.json({ success: true, publicUrl, objectName });
  } catch (error) {
    console.error("[UPLOAD RECEIPT]", error);
    return NextResponse.json(
      { error: "Failed to upload payment screenshot" },
      { status: 500 }
    );
  }
}
