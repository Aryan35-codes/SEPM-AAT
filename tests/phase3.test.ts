import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { db } from "@/server/db";
import { canDownloadFile, ForbiddenError } from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";
import { setMailTransportForTest } from "@/server/email/mailer";
import { formatIST, parseISTInput, toISTInputValue } from "@/lib/dates";
import { validateFileSignature } from "@/lib/file-validation";
import {
  closeAssignment,
  createAssignment,
  getFacultyAssignmentDetail,
} from "@/server/services/assignments.service";
import {
  getStudentAssignmentDetail,
  submitAssignment,
} from "@/server/services/submissions.service";

const RUN_TAG = `p3_${Date.now()}`;
const sentReceipts: Array<{ to: string; subject: string; text: string }> = [];

let fac1: { id: string; role: "FACULTY"; email: string; name: string };
let fac2: { id: string; role: "FACULTY"; email: string; name: string };
let stu1: { id: string; role: "STUDENT"; email: string; name: string };
let stu2: { id: string; role: "STUDENT"; email: string; name: string };
let stuUnenrolled: { id: string; role: "STUDENT"; email: string; name: string };
let course1Id = "";
let course2Id = "";

const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdAssignmentIds: string[] = [];
const createdStorageKeys: string[] = [];

async function createTempPdfFile(
  uploaderId: string,
  originalName: string,
  bytes: Uint8Array
): Promise<string> {
  const storage = getStorageDriver();
  const id = crypto.randomUUID().replace(/-/g, "");
  const storageKey = `tmp/${uploaderId}/${id}.pdf`;
  await storage.saveBytes(storageKey, bytes);
  createdStorageKeys.push(storageKey);

  const row = await db.file.create({
    data: {
      storageKey,
      originalName,
      mimeType: "application/pdf",
      sizeBytes: bytes.byteLength,
      uploadedById: uploaderId,
    },
  });
  return row.id;
}

describe("Phase 3: dates, assignments, uploads, submissions, and permissions", () => {
  before(async () => {
    setMailTransportForTest(async (msg) => {
      sentReceipts.push({ to: msg.to, subject: msg.subject, text: msg.text });
    });

    const f1 = await db.user.create({
      data: {
        name: "P3 Faculty 1",
        email: `${RUN_TAG}_f1@mvjce.edu.in`,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    const f2 = await db.user.create({
      data: {
        name: "P3 Faculty 2",
        email: `${RUN_TAG}_f2@mvjce.edu.in`,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    const s1 = await db.user.create({
      data: {
        name: "P3 Student 1",
        email: `${RUN_TAG}_s1@mvjce.edu.in`,
        passwordHash: "hash",
        role: "STUDENT",
        rollNumber: `${RUN_TAG}01`.toUpperCase(),
        isActive: true,
      },
    });
    const s2 = await db.user.create({
      data: {
        name: "P3 Student 2",
        email: `${RUN_TAG}_s2@mvjce.edu.in`,
        passwordHash: "hash",
        role: "STUDENT",
        rollNumber: `${RUN_TAG}02`.toUpperCase(),
        isActive: true,
      },
    });
    const s3 = await db.user.create({
      data: {
        name: "P3 Unenrolled",
        email: `${RUN_TAG}_s3@mvjce.edu.in`,
        passwordHash: "hash",
        role: "STUDENT",
        rollNumber: `${RUN_TAG}03`.toUpperCase(),
        isActive: true,
      },
    });
    createdUserIds.push(f1.id, f2.id, s1.id, s2.id, s3.id);

    const c1 = await db.course.create({
      data: {
        code: `${RUN_TAG}C1`.toUpperCase(),
        name: "Phase 3 Course 1",
        term: "2026-27 Sem 2",
        facultyId: f1.id,
      },
    });
    const c2 = await db.course.create({
      data: {
        code: `${RUN_TAG}C2`.toUpperCase(),
        name: "Phase 3 Course 2",
        term: "2026-27 Sem 2",
        facultyId: f2.id,
      },
    });
    createdCourseIds.push(c1.id, c2.id);

    await db.enrollment.createMany({
      data: [
        { courseId: c1.id, studentId: s1.id },
        { courseId: c1.id, studentId: s2.id },
      ],
    });

    fac1 = { id: f1.id, role: "FACULTY", email: f1.email, name: f1.name };
    fac2 = { id: f2.id, role: "FACULTY", email: f2.email, name: f2.name };
    stu1 = { id: s1.id, role: "STUDENT", email: s1.email, name: s1.name };
    stu2 = { id: s2.id, role: "STUDENT", email: s2.email, name: s2.name };
    stuUnenrolled = { id: s3.id, role: "STUDENT", email: s3.email, name: s3.name };
    course1Id = c1.id;
    course2Id = c2.id;
  });

  after(async () => {
    setMailTransportForTest(null);
    const storage = getStorageDriver();

    const files = await db.file.findMany({
      where: {
        OR: [
          { uploadedById: { in: createdUserIds } },
          { assignmentId: { in: createdAssignmentIds } },
        ],
      },
      select: { storageKey: true },
    });

    for (const f of files) {
      await storage.delete(f.storageKey);
    }
    for (const key of createdStorageKeys) {
      await storage.delete(key);
    }

    await db.notification.deleteMany({
      where: { userId: { in: createdUserIds } },
    });
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: createdUserIds } },
          { entityId: { in: createdAssignmentIds } },
        ],
      },
    });
    await db.file.deleteMany({
      where: {
        OR: [
          { uploadedById: { in: createdUserIds } },
          { assignmentId: { in: createdAssignmentIds } },
        ],
      },
    });
    await db.submission.deleteMany({
      where: { assignmentId: { in: createdAssignmentIds } },
    });
    await db.assignment.deleteMany({
      where: { id: { in: createdAssignmentIds } },
    });
    await db.enrollment.deleteMany({
      where: { courseId: { in: createdCourseIds } },
    });
    await db.course.deleteMany({
      where: { id: { in: createdCourseIds } },
    });
    await db.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
    await db.$disconnect();
  });

  it("converts IST input to UTC accurately and formats IST output", () => {
    const utc = parseISTInput("2026-12-15T23:59");
    assert.equal(utc.toISOString(), "2026-12-15T18:29:00.000Z");
    assert.equal(formatIST(utc), "15 Dec 2026, 11:59 pm IST");
    assert.equal(toISTInputValue(utc), "2026-12-15T23:59");
  });

  it("rejects an .exe disguised as .pdf by signature inspection", async () => {
    const exeHeader = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ...
    assert.equal(validateFileSignature("pdf", exeHeader), false);

    const txtWithNull = new Uint8Array([0x48, 0x69, 0x00, 0x21]);
    assert.equal(validateFileSignature("txt", txtWithNull), false);

    const futureDue = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Signature Check Assignment",
        instructions: "Submit PDF only",
        maxMarks: 20,
        dueAtIST: toISTInputValue(futureDue),
        allowLate: false,
        lateUntilIST: "",
        allowedTypes: ["pdf"],
        maxFileSizeMb: 10,
        maxFiles: 2,
        tempAttachmentIds: [],
        keepAttachmentIds: [],
      },
      true
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdAssignmentIds.push(created.assignmentId);

    const fakePdfId = await createTempPdfFile(
      stu1.id,
      "malware.exe.pdf",
      exeHeader
    );

    const submitRes = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [fakePdfId],
    });
    assert.equal(submitRes.ok, false);
    if (!submitRes.ok) {
      assert.match(submitRes.error, /signature/i);
    }
  });

  it("rejects submissions after the cutoff even when called directly without UI", async () => {
    const due = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Cutoff Enforcement",
        instructions: "Submit PDF",
        maxMarks: 20,
        dueAtIST: toISTInputValue(due),
        allowLate: false,
        lateUntilIST: "",
        allowedTypes: ["pdf"],
        maxFileSizeMb: 10,
        maxFiles: 2,
        tempAttachmentIds: [],
        keepAttachmentIds: [],
      },
      true
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdAssignmentIds.push(created.assignmentId);

    const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const tempId = await createTempPdfFile(stu1.id, "report.pdf", validPdf);

    const afterCutoff = new Date(due.getTime() + 60 * 1000);
    const res = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [tempId],
      now: afterCutoff,
    });
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.match(res.error, /closed at/i);
    }
  });

  it("blocks unenrolled students from viewing, submitting, and downloading", async () => {
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Enrollment Access Control",
        instructions: "Submit PDF",
        maxMarks: 20,
        dueAtIST: toISTInputValue(due),
        allowLate: false,
        lateUntilIST: "",
        allowedTypes: ["pdf"],
        maxFileSizeMb: 10,
        maxFiles: 2,
        tempAttachmentIds: [],
        keepAttachmentIds: [],
      },
      true
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdAssignmentIds.push(created.assignmentId);

    await assert.rejects(
      () => getStudentAssignmentDetail(stuUnenrolled, created.assignmentId),
      ForbiddenError
    );

    const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const tempId = await createTempPdfFile(
      stuUnenrolled.id,
      "unenrolled.pdf",
      validPdf
    );

    await assert.rejects(
      () =>
        submitAssignment(stuUnenrolled, {
          assignmentId: created.assignmentId,
          tempFileIds: [tempId],
        }),
      ForbiddenError
    );

    assert.equal(
      canDownloadFile(
        stuUnenrolled,
        {
          assignmentId: created.assignmentId,
          submissionId: null,
          uploadedById: fac1.id,
        },
        {
          courseFacultyId: fac1.id,
          isEnrolledStudent: false,
          assignmentStatus: "PUBLISHED",
        }
      ),
      false
    );
  });

  it("increments version on resubmission, replaces old files, prevents other students from downloading, and logs receipt history", async () => {
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Resubmission Lifecycle",
        instructions: "Submit PDF",
        maxMarks: 25,
        dueAtIST: toISTInputValue(due),
        allowLate: false,
        lateUntilIST: "",
        allowedTypes: ["pdf"],
        maxFileSizeMb: 10,
        maxFiles: 2,
        tempAttachmentIds: [],
        keepAttachmentIds: [],
      },
      true
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdAssignmentIds.push(created.assignmentId);

    const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const temp1 = await createTempPdfFile(stu1.id, "v1.pdf", validPdf);
    const first = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [temp1],
    });
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.version, 1);
    assert.match(first.receiptCode, /^[A-Z0-9]+-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

    const v1FileRecord = await db.file.findUniqueOrThrow({
      where: { id: first.files[0].id },
    });
    const storage = getStorageDriver();
    assert.equal(await storage.exists(v1FileRecord.storageKey), true);

    // Another student cannot download stu1's file
    assert.equal(
      canDownloadFile(
        stu2,
        {
          assignmentId: null,
          submissionId: first.submissionId,
          uploadedById: stu1.id,
        },
        {
          courseFacultyId: fac1.id,
          isEnrolledStudent: true,
          submissionStudentId: stu1.id,
        }
      ),
      false
    );

    // Resubmit v2
    const temp2 = await createTempPdfFile(stu1.id, "v2.pdf", validPdf);
    const second = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [temp2],
    });
    assert.equal(second.ok, true);
    if (!second.ok) return;
    assert.equal(second.version, 2);
    assert.equal(second.files[0].originalName, "v2.pdf");

    // Old v1 file is deleted from disk and DB
    assert.equal(await storage.exists(v1FileRecord.storageKey), false);
    assert.equal(
      await db.file.findUnique({ where: { id: v1FileRecord.id } }),
      null
    );

    // AuditLog keeps receipt history
    const replaceAudit = await db.auditLog.findFirst({
      where: {
        entity: "Submission",
        entityId: second.submissionId,
        action: "SUBMISSION_REPLACED",
      },
    });
    assert.ok(replaceAudit);
    const meta = replaceAudit.meta as Record<string, unknown>;
    assert.equal(meta.previousVersion, 1);
    assert.equal(meta.previousReceiptCode, first.receiptCode);
    assert.equal(meta.newVersion, 2);
    assert.equal(meta.newReceiptCode, second.receiptCode);
  });

  it("blocks faculty from creating or viewing assignments in courses they do not teach", async () => {
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await assert.rejects(
      () =>
        createAssignment(
          fac2,
          {
            courseId: course1Id,
            title: "Unauthorized Assignment",
            instructions: "Nope",
            maxMarks: 10,
            dueAtIST: toISTInputValue(due),
            allowLate: false,
            lateUntilIST: "",
            allowedTypes: ["pdf"],
            maxFileSizeMb: 10,
            maxFiles: 1,
            tempAttachmentIds: [],
            keepAttachmentIds: [],
          },
          true
        ),
      ForbiddenError
    );

    const existingId = createdAssignmentIds[0];
    assert.ok(existingId);
    await assert.rejects(
      () => getFacultyAssignmentDetail(fac2, existingId),
      ForbiddenError
    );
    // Avoid unused warning on course2Id
    assert.ok(course2Id);
  });

  it("blocks new submissions when a faculty member closes an assignment early", async () => {
    const due = new Date(Date.now() + 72 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Early Close Test",
        instructions: "Submit PDF",
        maxMarks: 10,
        dueAtIST: toISTInputValue(due),
        allowLate: false,
        lateUntilIST: "",
        allowedTypes: ["pdf"],
        maxFileSizeMb: 10,
        maxFiles: 1,
        tempAttachmentIds: [],
        keepAttachmentIds: [],
      },
      true
    );
    assert.equal(created.ok, true);
    if (!created.ok) return;
    createdAssignmentIds.push(created.assignmentId);

    const closed = await closeAssignment(fac1, created.assignmentId);
    assert.equal(closed.ok, true);

    const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const tempId = await createTempPdfFile(stu1.id, "late.pdf", validPdf);
    const submitRes = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [tempId],
    });
    assert.equal(submitRes.ok, false);
    if (!submitRes.ok) {
      assert.match(submitRes.error, /closed at/i);
    }
  });
});

