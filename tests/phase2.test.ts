import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { db } from "@/server/db";
import { ForbiddenError } from "@/server/permissions";
import { resolveActiveActorById } from "@/server/session-check";
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  recordFailedLogin,
} from "@/server/rate-limit";
import { setMailTransportForTest } from "@/server/email/mailer";
import {
  consumePasswordTokenAndSetPassword,
  FORGOT_PASSWORD_CONFIRMATION,
  hashPasswordToken,
  issuePasswordToken,
  requestPasswordReset,
  verifyPasswordToken,
} from "@/server/services/password-tokens.service";
import {
  addStudentToCourse,
  commitStudentImport,
  listCourseStudents,
  previewStudentImport,
  removeStudentFromCourse,
  setStudentActiveStatusByAdmin,
} from "@/server/services/users.service";
import { parseStudentSpreadsheet } from "@/server/services/spreadsheet-import";

const RUN_TAG = `p2_${Date.now()}`;
const sentEmails: Array<{ to: string; subject: string; text: string }> = [];

let adminActor: { id: string; role: "ADMIN"; email: string; name: string };
let faculty1Actor: { id: string; role: "FACULTY"; email: string; name: string };
let faculty2Actor: { id: string; role: "FACULTY"; email: string; name: string };
let course1Id = "";
let course2Id = "";
const createdUserIds: string[] = [];
const createdCourseIds: string[] = [];

describe("Phase 2: people, courses, invites, and security", () => {
  before(async () => {
    setMailTransportForTest(async (msg) => {
      sentEmails.push({ to: msg.to, subject: msg.subject, text: msg.text });
    });

    const admin = await db.user.create({
      data: {
        name: "Test Admin",
        email: `${RUN_TAG}_admin@mvjce.edu.in`,
        passwordHash: "hash",
        role: "ADMIN",
        isActive: true,
      },
    });
    const fac1 = await db.user.create({
      data: {
        name: "Test Faculty One",
        email: `${RUN_TAG}_fac1@mvjce.edu.in`,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    const fac2 = await db.user.create({
      data: {
        name: "Test Faculty Two",
        email: `${RUN_TAG}_fac2@mvjce.edu.in`,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    createdUserIds.push(admin.id, fac1.id, fac2.id);

    const c1 = await db.course.create({
      data: {
        code: `${RUN_TAG}_C1`.toUpperCase(),
        name: "Test Course One",
        term: "2026-27 Sem 2",
        facultyId: fac1.id,
      },
    });
    const c2 = await db.course.create({
      data: {
        code: `${RUN_TAG}_C2`.toUpperCase(),
        name: "Test Course Two",
        term: "2026-27 Sem 2",
        facultyId: fac2.id,
      },
    });
    createdCourseIds.push(c1.id, c2.id);

    adminActor = { id: admin.id, role: "ADMIN", email: admin.email, name: admin.name };
    faculty1Actor = { id: fac1.id, role: "FACULTY", email: fac1.email, name: fac1.name };
    faculty2Actor = { id: fac2.id, role: "FACULTY", email: fac2.email, name: fac2.name };
    course1Id = c1.id;
    course2Id = c2.id;
  });

  after(async () => {
    setMailTransportForTest(null);
    await db.auditLog.deleteMany({
      where: {
        OR: [
          { actorId: { in: createdUserIds } },
          { entityId: { in: [...createdUserIds, ...createdCourseIds] } },
        ],
      },
    });
    await db.passwordToken.deleteMany({
      where: { userId: { in: createdUserIds } },
    });
    await db.enrollment.deleteMany({
      where: { courseId: { in: createdCourseIds } },
    });
    await db.course.deleteMany({
      where: { id: { in: createdCourseIds } },
    });
    await db.loginAttempt.deleteMany({
      where: { email: { startsWith: RUN_TAG } },
    });
    await db.user.deleteMany({
      where: { id: { in: createdUserIds } },
    });
    await db.$disconnect();
  });

  it("blocks a faculty member from viewing, adding, importing, or removing students in another faculty member's course", async () => {
    const added = await addStudentToCourse(faculty1Actor, {
      courseId: course1Id,
      name: "Course One Student",
      email: `${RUN_TAG}_s1@mvjce.edu.in`,
      rollNumber: `${RUN_TAG}01`.toUpperCase(),
      reactivateIfDeactivated: false,
    });
    assert.equal(added.ok, true);

    const s1 = await db.user.findUniqueOrThrow({
      where: { email: `${RUN_TAG}_s1@mvjce.edu.in` },
    });
    createdUserIds.push(s1.id);

    await assert.rejects(
      () => listCourseStudents(faculty2Actor, course1Id),
      ForbiddenError
    );
    await assert.rejects(
      () =>
        addStudentToCourse(faculty2Actor, {
          courseId: course1Id,
          name: "Intruder",
          email: `${RUN_TAG}_intruder@mvjce.edu.in`,
          rollNumber: `${RUN_TAG}99`.toUpperCase(),
          reactivateIfDeactivated: false,
        }),
      ForbiddenError
    );
    await assert.rejects(
      () =>
        previewStudentImport(faculty2Actor, course1Id, [
          {
            rowNumber: 2,
            name: "Intruder",
            email: `${RUN_TAG}_intruder@mvjce.edu.in`,
            rollNumber: `${RUN_TAG}99`.toUpperCase(),
          },
        ]),
      ForbiddenError
    );
    await assert.rejects(
      () => removeStudentFromCourse(faculty2Actor, course1Id, s1.id),
      ForbiddenError
    );
  });

  it("imports CSV/XLSX without creating duplicate users or enrollments when imported twice", async () => {
    const csv = [
      "Name,EMAIL,Roll_Number,Extra",
      `Batch Student A,${RUN_TAG}_imp1@mvjce.edu.in,${RUN_TAG}A1,ignored`,
      `Batch Student B,${RUN_TAG}_imp2@mvjce.edu.in,${RUN_TAG}A2,ignored`,
    ].join("\n");

    const parsedCsv = await parseStudentSpreadsheet({
      fileName: "students.csv",
      sizeBytes: Buffer.byteLength(csv),
      buffer: new TextEncoder().encode(csv).buffer,
    });
    assert.equal(parsedCsv.length, 2);

    const firstCommit = await commitStudentImport(faculty2Actor, course2Id, parsedCsv);
    assert.equal(firstCommit.addedCount, 2);
    assert.equal(firstCommit.enrolledExistingCount, 0);
    assert.equal(firstCommit.skippedCount, 0);

    const importedUsers = await db.user.findMany({
      where: {
        email: { in: [`${RUN_TAG}_imp1@mvjce.edu.in`, `${RUN_TAG}_imp2@mvjce.edu.in`] },
      },
    });
    assert.equal(importedUsers.length, 2);
    for (const u of importedUsers) createdUserIds.push(u.id);

    // Import exact same data a second time via XLSX
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Students");
    ws.addRow(["name", "email", "roll_number"]);
    ws.addRow(["Batch Student A", `${RUN_TAG}_imp1@mvjce.edu.in`, `${RUN_TAG}A1`]);
    ws.addRow(["Batch Student B", `${RUN_TAG}_imp2@mvjce.edu.in`, `${RUN_TAG}A2`]);
    const xlsxBuf = await wb.xlsx.writeBuffer();
    const xlsxBytes = new Uint8Array(xlsxBuf as ArrayBuffer);
    const parsedXlsx = await parseStudentSpreadsheet({
      fileName: "students.xlsx",
      sizeBytes: xlsxBytes.byteLength,
      buffer: xlsxBytes.buffer.slice(
        xlsxBytes.byteOffset,
        xlsxBytes.byteOffset + xlsxBytes.byteLength
      ) as ArrayBuffer,
    });

    const secondCommit = await commitStudentImport(faculty2Actor, course2Id, parsedXlsx);
    assert.equal(secondCommit.addedCount, 0);
    assert.equal(secondCommit.enrolledExistingCount, 0);
    assert.equal(secondCommit.skippedCount, 2);
    assert.equal(secondCommit.skippedRows[0]?.reason, "Already enrolled in this course");

    const enrollmentCount = await db.enrollment.count({
      where: { courseId: course2Id },
    });
    assert.equal(enrollmentCount, 2);
  });

  it("rejects used and expired invite/reset tokens", async () => {
    const user = await db.user.create({
      data: {
        name: "Token Test User",
        email: `${RUN_TAG}_tok@mvjce.edu.in`,
        passwordHash: null,
        role: "STUDENT",
        rollNumber: `${RUN_TAG}TOK`.toUpperCase(),
        isActive: true,
      },
    });
    createdUserIds.push(user.id);

    // 1. Expired token
    const expiredIssued = await issuePasswordToken({
      userId: user.id,
      purpose: "RESET",
      now: new Date(Date.now() - 60 * 60 * 1000), // 1 hour ago -> 30m TTL already expired
    });
    const expiredCheck = await verifyPasswordToken(expiredIssued.rawToken);
    assert.equal(expiredCheck.valid, false);
    if (!expiredCheck.valid) {
      assert.equal(expiredCheck.reason, "expired");
    }

    const expiredConsume = await consumePasswordTokenAndSetPassword({
      rawToken: expiredIssued.rawToken,
      password: "NewPassword123!",
    });
    assert.equal(expiredConsume.ok, false);

    // 2. Valid token consumed once, then rejected on reuse
    const validIssued = await issuePasswordToken({
      userId: user.id,
      purpose: "INVITE",
    });
    const validCheck = await verifyPasswordToken(validIssued.rawToken);
    assert.equal(validCheck.valid, true);

    const firstConsume = await consumePasswordTokenAndSetPassword({
      rawToken: validIssued.rawToken,
      password: "NewPassword123!",
    });
    assert.equal(firstConsume.ok, true);

    const secondCheck = await verifyPasswordToken(validIssued.rawToken);
    assert.equal(secondCheck.valid, false);
    if (!secondCheck.valid) {
      assert.equal(secondCheck.reason, "used");
    }

    const secondConsume = await consumePasswordTokenAndSetPassword({
      rawToken: validIssued.rawToken,
      password: "AnotherPassword123!",
    });
    assert.equal(secondConsume.ok, false);

    // Confirm raw token was never stored
    const stored = await db.passwordToken.findUnique({
      where: { tokenHash: hashPasswordToken(validIssued.rawToken) },
    });
    assert.ok(stored);
    assert.notEqual(stored.tokenHash, validIssued.rawToken);
  });

  it("rejects a deactivated user's existing session immediately and persists login lockouts in the DB", async () => {
    const user = await db.user.create({
      data: {
        name: "Deactivate Target",
        email: `${RUN_TAG}_deact@mvjce.edu.in`,
        passwordHash: "hash",
        role: "STUDENT",
        rollNumber: `${RUN_TAG}DEACT`.toUpperCase(),
        isActive: true,
      },
    });
    createdUserIds.push(user.id);

    const beforeRes = await resolveActiveActorById(user.id);
    assert.ok(beforeRes.actor);
    assert.equal(beforeRes.deactivated, false);

    const deactRes = await setStudentActiveStatusByAdmin(
      adminActor,
      user.id,
      false
    );
    assert.equal(deactRes.ok, true);

    const afterRes = await resolveActiveActorById(user.id);
    assert.equal(afterRes.actor, null);
    assert.equal(afterRes.deactivated, true);

    // Rate limit persists in DB across 5 failed attempts
    const lockEmail = `${RUN_TAG}_lock@mvjce.edu.in`;
    await clearLoginAttempts(lockEmail);
    for (let i = 0; i < 5; i++) {
      await recordFailedLogin(lockEmail);
    }
    const rateCheck = await checkLoginRateLimit(lockEmail);
    assert.equal(rateCheck.allowed, false);
    assert.ok(rateCheck.lockedUntil instanceof Date);
  });

  it("returns identical forgot-password responses for existing and non-existing emails", async () => {
    const targetEmail = `${RUN_TAG}_fp@mvjce.edu.in`;
    const user = await db.user.create({
      data: {
        name: "Reset Target",
        email: targetEmail,
        passwordHash: "hash",
        role: "FACULTY",
        isActive: true,
      },
    });
    createdUserIds.push(user.id);

    const beforeEmails = sentEmails.length;
    const resExisting = await requestPasswordReset(targetEmail);
    const resMissing = await requestPasswordReset(`${RUN_TAG}_doesnotexist@mvjce.edu.in`);

    assert.equal(resExisting.message, FORGOT_PASSWORD_CONFIRMATION);
    assert.equal(resMissing.message, FORGOT_PASSWORD_CONFIRMATION);
    assert.deepEqual(resExisting, resMissing);

    // Only the existing active user should have received a reset email
    assert.equal(sentEmails.length, beforeEmails + 1);
    assert.equal(sentEmails[sentEmails.length - 1]?.to, targetEmail);
  });
});
