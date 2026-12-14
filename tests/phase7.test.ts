import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { db } from "@/server/db";
import { canDownloadFile, ForbiddenError } from "@/server/permissions";
import { getStorageDriver } from "@/server/storage";
import { setMailTransportForTest } from "@/server/email/mailer";
import { toISTInputValue } from "@/lib/dates";
import {
  closeAssignment,
  createAssignment,
  getFacultyAssignmentDetail,
  getFacultyCoursePageData,
} from "@/server/services/assignments.service";
import {
  getStudentAssignmentDetail,
  submitAssignment,
} from "@/server/services/submissions.service";
import {
  releaseGrades,
  saveGrade,
} from "@/server/services/grading.service";
import { getFacultyCourseAnalytics } from "@/server/services/analytics.service";
import { runDueReminders } from "@/server/services/reminders.service";

const RUN_TAG = `p7_${Date.now()}`;
const sentEmails: Array<{ to: string; subject: string }> = [];

let fac1: { id: string; role: "FACULTY"; email: string; name: string };
let fac2: { id: string; role: "FACULTY"; email: string; name: string };
let stu1: { id: string; role: "STUDENT"; email: string; name: string };
let stu2: { id: string; role: "STUDENT"; email: string; name: string };
let course1Id = "";

const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];
const createdAssignmentIds: string[] = [];

async function createTempPdf(uploaderId: string, name: string): Promise<string> {
  const storage = getStorageDriver();
  const id = crypto.randomUUID().replace(/-/g, "");
  const storageKey = `tmp/${uploaderId}/${id}.pdf`;
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
  await storage.saveBytes(storageKey, pdfBytes);

  const row = await db.file.create({
    data: {
      storageKey,
      originalName: name,
      mimeType: "application/pdf",
      sizeBytes: pdfBytes.byteLength,
      uploadedById: uploaderId,
    },
  });
  return row.id;
}

describe("Phase 7: critical rules verification", () => {
  before(async () => {
    setMailTransportForTest(async (msg) => {
      sentEmails.push({ to: msg.to, subject: msg.subject });
    });

    const f1 = await db.user.create({
      data: {
        name: "P7 Faculty 1",
        email: `${RUN_TAG}_f1@mvjce.edu.in`,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    const f2 = await db.user.create({
      data: {
        name: "P7 Faculty 2",
        email: `${RUN_TAG}_f2@mvjce.edu.in`,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    const s1 = await db.user.create({
      data: {
        name: "P7 Student 1",
        email: `${RUN_TAG}_s1@mvjce.edu.in`,
        passwordHash: "hash",
        role: "STUDENT",
        rollNumber: `${RUN_TAG}01`.toUpperCase(),
        isActive: true,
      },
    });
    const s2 = await db.user.create({
      data: {
        name: "P7 Student 2",
        email: `${RUN_TAG}_s2@mvjce.edu.in`,
        passwordHash: "hash",
        role: "STUDENT",
        rollNumber: `${RUN_TAG}02`.toUpperCase(),
        isActive: true,
      },
    });
    createdUserIds.push(f1.id, f2.id, s1.id, s2.id);

    const c1 = await db.course.create({
      data: {
        code: `${RUN_TAG}C1`.toUpperCase(),
        name: "Phase 7 Course",
        term: "2026-27 Sem 2",
        facultyId: f1.id,
      },
    });
    createdCourseIds.push(c1.id);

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
    course1Id = c1.id;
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

    await db.reminderLog.deleteMany({
      where: { assignmentId: { in: createdAssignmentIds } },
    });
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

  it("1. prevents a student from seeing or downloading another student's work", async () => {
    const due = new Date(Date.now() + 36 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Isolation Check",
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

    const fileId = await createTempPdf(stu1.id, "stu1-secret.pdf");
    const sub = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [fileId],
    });
    assert.equal(sub.ok, true);
    if (!sub.ok) return;

    // stu2 sees null for their own submission on this assignment
    const stu2Detail = await getStudentAssignmentDetail(stu2, created.assignmentId);
    assert.equal(stu2Detail.submission, null);

    // stu2 is denied file download for stu1's submission
    assert.equal(
      canDownloadFile(
        stu2,
        {
          assignmentId: null,
          submissionId: sub.submissionId,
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
  });

  it("2. prevents a faculty member from accessing a course they don't teach", async () => {
    await assert.rejects(
      () => getFacultyCoursePageData(fac2, course1Id),
      ForbiddenError
    );
    await assert.rejects(
      () => getFacultyCourseAnalytics(fac2, course1Id),
      ForbiddenError
    );
    const assignmentId = createdAssignmentIds[0];
    assert.ok(assignmentId);
    await assert.rejects(
      () => getFacultyAssignmentDetail(fac2, assignmentId),
      ForbiddenError
    );
  });

  it("3. rejects a submission after the cutoff on the server", async () => {
    const due = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Server Cutoff Guard",
        instructions: "Submit PDF",
        maxMarks: 20,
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

    const fileId = await createTempPdf(stu1.id, "after-cutoff.pdf");
    const lateSubmit = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [fileId],
      now: new Date(due.getTime() + 1000),
    });
    assert.equal(lateSubmit.ok, false);
    if (!lateSubmit.ok) {
      assert.match(lateSubmit.error, /closed at/i);
    }
  });

  it("4. hides grades and feedback from students until grades are released and logs post-release edits", async () => {
    const due = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Grade Release Visibility",
        instructions: "Submit PDF",
        maxMarks: 20,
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

    const fileId = await createTempPdf(stu1.id, "graded-work.pdf");
    const sub = await submitAssignment(stu1, {
      assignmentId: created.assignmentId,
      tempFileIds: [fileId],
    });
    assert.equal(sub.ok, true);
    if (!sub.ok) return;

    await closeAssignment(fac1, created.assignmentId);

    const saved = await saveGrade(fac1, {
      assignmentId: created.assignmentId,
      studentId: stu1.id,
      marks: 18,
      feedback: "Clear work.",
    });
    assert.equal(saved.ok, true);

    // Before release: student sees null marks & feedback
    const beforeRelease = await getStudentAssignmentDetail(
      stu1,
      created.assignmentId
    );
    assert.equal(beforeRelease.assignment.gradesReleasedAt, null);
    assert.equal(beforeRelease.submission?.marks, null);
    assert.equal(beforeRelease.submission?.feedback, null);

    // Release grades
    const released = await releaseGrades(fac1, created.assignmentId);
    assert.equal(released.ok, true);

    const afterRelease = await getStudentAssignmentDetail(
      stu1,
      created.assignmentId
    );
    assert.ok(afterRelease.assignment.gradesReleasedAt);
    assert.equal(afterRelease.submission?.marks, 18);
    assert.equal(afterRelease.submission?.feedback, "Clear work.");

    // Edit after release creates GRADE_UPDATED audit entry
    const edited = await saveGrade(fac1, {
      assignmentId: created.assignmentId,
      studentId: stu1.id,
      marks: 19,
      feedback: "Updated after recheck.",
    });
    assert.equal(edited.ok, true);

    const audit = await db.auditLog.findFirst({
      where: {
        entity: "Submission",
        entityId: sub.submissionId,
        action: "GRADE_UPDATED",
      },
    });
    assert.ok(audit);
    const meta = audit.meta as Record<string, unknown>;
    assert.equal(meta.oldMarks, 18);
    assert.equal(meta.newMarks, 19);
  });

  it("5. never sends duplicate reminders when runDueReminders runs twice in a row", async () => {
    const dueIn10Hours = new Date(Date.now() + 10 * 60 * 60 * 1000);
    const created = await createAssignment(
      fac1,
      {
        courseId: course1Id,
        title: "Reminder Idempotency",
        instructions: "Submit PDF",
        maxMarks: 20,
        dueAtIST: toISTInputValue(dueIn10Hours),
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

    const beforeFirstRun = await db.notification.count({
      where: {
        userId: { in: [stu1.id, stu2.id] },
        type: "REMINDER",
      },
    });

    await runDueReminders();

    const afterFirstRun = await db.notification.count({
      where: {
        userId: { in: [stu1.id, stu2.id] },
        type: "REMINDER",
      },
    });
    assert.ok(afterFirstRun - beforeFirstRun >= 2);
    const logsAfterFirst = await db.reminderLog.count({
      where: { assignmentId: created.assignmentId },
    });
    assert.equal(logsAfterFirst, 2);

    // Run a second time immediately -> zero new reminders
    await runDueReminders();

    const afterSecondRun = await db.notification.count({
      where: {
        userId: { in: [stu1.id, stu2.id] },
        type: "REMINDER",
      },
    });
    assert.equal(afterSecondRun, afterFirstRun);
  });
});
