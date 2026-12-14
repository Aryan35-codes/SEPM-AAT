import { NextResponse, type NextRequest } from "next/server";
import { PassThrough, Readable } from "node:stream";
import { ZipArchive, type ArchiverError } from "archiver";
import { getCurrentActor } from "@/server/auth";
import { ForbiddenError } from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";
import { getAssignmentSubmissionsForZip } from "@/server/services/grading.service";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ assignmentId: string }> }
) {
  const actor = await getCurrentActor();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication is required." },
      { status: 401 }
    );
  }

  const { assignmentId } = await params;

  let bundle;
  try {
    bundle = await getAssignmentSubmissionsForZip(actor, assignmentId);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  const storage = getStorageDriver();
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const passThrough = new PassThrough();

  archive.on("error", (err: ArchiverError) => {
    passThrough.destroy(err);
  });

  archive.pipe(passThrough);

  (async () => {
    try {
      for (const entry of bundle.entries) {
        const seenNames = new Map<string, number>();
        for (const file of entry.files) {
          if (!(await storage.exists(file.storageKey))) continue;
          const count = seenNames.get(file.originalName) ?? 0;
          seenNames.set(file.originalName, count + 1);
          const zipName =
            count === 0
              ? file.originalName
              : `${count + 1}_${file.originalName}`;

          const webStream = await storage.openReadStream(file.storageKey);
          const nodeStream = Readable.fromWeb(
            webStream as unknown as import("node:stream/web").ReadableStream
          );
          archive.append(nodeStream, {
            name: `${entry.folderName}/${zipName}`,
          });
        }
      }
      await archive.finalize();
    } catch (err) {
      passThrough.destroy(err instanceof Error ? err : new Error("Archive failed."));
    }
  })();

  const webBody = Readable.toWeb(passThrough) as ReadableStream<Uint8Array>;
  const safeFilename = bundle.filename.replace(/[^\x20-\x7E]/g, "_");

  return new NextResponse(webBody, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeFilename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

