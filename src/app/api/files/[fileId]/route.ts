import { NextResponse, type NextRequest } from "next/server";
import { getCurrentActor } from "@/server/auth";
import { db } from "@/server/db";
import { canDownloadFile } from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";

function encodeContentDisposition(filename: string): string {
  const safeAscii = filename.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(filename).replace(
    /['()*!]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ fileId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication is required." },
      { status: 401 }
    );
  }

  const { fileId } = await params;

  const file = await db.file.findUnique({
    where: { id: fileId },
    include: {
      assignment: {
        include: {
          course: { select: { id: true, facultyId: true } },
        },
      },
      submission: {
        include: {
          assignment: {
            include: {
              course: { select: { id: true, facultyId: true } },
            },
          },
        },
      },
    },
  });

  if (!file) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const courseId =
    file.assignment?.course.id ?? file.submission?.assignment.course.id ?? null;
  const courseFacultyId =
    file.assignment?.course.facultyId ??
    file.submission?.assignment.course.facultyId ??
    null;

  let isEnrolledStudent = false;
  if (actor.role === "STUDENT" && courseId) {
    const enrollment = await db.enrollment.findUnique({
      where: {
        courseId_studentId: { courseId, studentId: actor.id },
      },
      select: { id: true },
    });
    isEnrolledStudent = Boolean(enrollment);
  }

  const allowed = canDownloadFile(actor, file, {
    courseFacultyId,
    isEnrolledStudent,
    assignmentStatus: file.assignment?.status,
    submissionStudentId: file.submission?.studentId ?? null,
  });

  if (!allowed) {
    return NextResponse.json(
      { error: "You do not have permission to download this file." },
      { status: 403 }
    );
  }

  const storage = getStorageDriver();
  if (!(await storage.exists(file.storageKey))) {
    return NextResponse.json(
      { error: "File is missing from storage." },
      { status: 404 }
    );
  }

  const stream = await storage.openReadStream(file.storageKey);

  return new NextResponse(stream, {
    status: 200,
    headers: {
      "Content-Type": file.mimeType || "application/octet-stream",
      "Content-Length": String(file.sizeBytes),
      "Content-Disposition": encodeContentDisposition(file.originalName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

