import { PrismaClient, Role, AssignmentStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const HOURS = 60 * 60 * 1000;
const DAYS = 24 * HOURS;

const STUDENT_NAMES = [
  "Aarav Sharma",
  "Diya Krishnan",
  "Rohan Hegde",
  "Ananya Rao",
  "Karthikeya Bhat",
  "SnehaPatil",
  "Vikram Menon",
  "Pooja Kulkarni",
  "Siddharth Joshi",
  "Nandini Iyer",
  "Pranav Gowda",
  "Meghana Shetty",
  "Aditya Verma",
  "Riya Deshpande",
  "Harshith Kumar",
  "Tanvi Reddy",
  "Nikhil Murthy",
  "Kavya Subramanian",
  "Varun Chawla",
  "Ishita Banerjee",
].map((name) => (name === "SnehaPatil" ? "Sneha Patil" : name));

async function main() {
  const passwordHash = await bcrypt.hash("Password123!", 10);
  const now = new Date();

  // Clear existing data in dependency order for idempotent re-seeding
  await prisma.auditLog.deleteMany();
  await prisma.passwordToken.deleteMany();
  await prisma.reminderLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.file.deleteMany();
  await prisma.submission.deleteMany();
  await prisma.assignment.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.course.deleteMany();
  await prisma.user.deleteMany();

  const admin = await prisma.user.create({
    data: {
      name: "Dr. Rajeshwari Nair",
      email: "admin@mvjce.edu.in",
      passwordHash,
      role: Role.ADMIN,
      isActive: true,
    },
  });

  const faculty1 = await prisma.user.create({
    data: {
      name: "Prof. Arvind Kulkarni",
      email: "arvind.kulkarni@mvjce.edu.in",
      passwordHash,
      role: Role.FACULTY,
      isActive: true,
      createdById: admin.id,
    },
  });

  const faculty2 = await prisma.user.create({
    data: {
      name: "Dr. Meera Deshmukh",
      email: "meera.deshmukh@mvjce.edu.in",
      passwordHash,
      role: Role.FACULTY,
      isActive: true,
      createdById: admin.id,
    },
  });

  const course1 = await prisma.course.create({
    data: {
      code: "CS301",
      name: "Software Engineering & Project Management",
      term: "2026-27 Sem 2",
      facultyId: faculty1.id,
    },
  });

  const course2 = await prisma.course.create({
    data: {
      code: "CS304",
      name: "Database Management Systems",
      term: "2026-27 Sem 2",
      facultyId: faculty2.id,
    },
  });

  const students = [];
  for (let i = 0; i < 20; i++) {
    const num = String(i + 1).padStart(2, "0");
    const student = await prisma.user.create({
      data: {
        name: STUDENT_NAMES[i],
        email: `student${num}@mvjce.edu.in`,
        passwordHash,
        role: Role.STUDENT,
        rollNumber: `1MV24CS0${num}`,
        isActive: true,
        createdById: i < 12 ? faculty1.id : faculty2.id,
      },
    });
    students.push(student);
  }

  // Enroll students 0..11 in CS301, and students 8..19 in CS304
  const cs301Students = students.slice(0, 12);
  const cs304Students = students.slice(8, 20);

  await prisma.enrollment.createMany({
    data: [
      ...cs301Students.map((s) => ({
        courseId: course1.id,
        studentId: s.id,
      })),
      ...cs304Students.map((s) => ({
        courseId: course2.id,
        studentId: s.id,
      })),
    ],
  });

  // 4 assignments in mixed states
  const assignment1 = await prisma.assignment.create({
    data: {
      courseId: course1.id,
      title: "SRS Specification Document",
      instructions:
        "Prepare an IEEE-830 compliant Software Requirements Specification for your team project.\nInclude functional requirements, non-functional requirements, and data flow diagrams.\nSubmit a single PDF or DOCX file.",
      maxMarks: 20,
      dueAt: new Date(now.getTime() + 4 * DAYS),
      lateUntil: new Date(now.getTime() + 6 * DAYS),
      allowedTypes: ["pdf", "docx"],
      maxFileSizeMb: 20,
      maxFiles: 2,
      status: AssignmentStatus.PUBLISHED,
      createdById: faculty1.id,
    },
  });

  const assignment2 = await prisma.assignment.create({
    data: {
      courseId: course1.id,
      title: "ER & Class Diagram Modeling",
      instructions:
        "Submit UML class diagrams and entity-relationship schemas covering all core entities and cardinalities.\nInclude a brief one-page rationale explaining design trade-offs.",
      maxMarks: 25,
      dueAt: new Date(now.getTime() - 12 * HOURS),
      lateUntil: new Date(now.getTime() + 36 * HOURS),
      allowedTypes: ["pdf", "pptx", "zip"],
      maxFileSizeMb: 20,
      maxFiles: 3,
      status: AssignmentStatus.PUBLISHED,
      createdById: faculty1.id,
    },
  });

  const assignment3 = await prisma.assignment.create({
    data: {
      courseId: course2.id,
      title: "Normalization & BCNF Worksheet",
      instructions:
        "Decompose the provided relation schemas up to BCNF and verify dependency preservation and lossless-join properties.\nShow every intermediate step clearly.",
      maxMarks: 20,
      dueAt: new Date(now.getTime() - 5 * DAYS),
      lateUntil: new Date(now.getTime() - 3 * DAYS),
      allowedTypes: ["pdf"],
      maxFileSizeMb: 10,
      maxFiles: 1,
      status: AssignmentStatus.CLOSED,
      gradesReleasedAt: new Date(now.getTime() - 2 * DAYS),
      createdById: faculty2.id,
    },
  });

  const assignment4 = await prisma.assignment.create({
    data: {
      courseId: course2.id,
      title: "Query Optimization Lab Report",
      instructions:
        "Compare EXPLAIN ANALYZE outputs before and after composite indexing on the sample order dataset.\nAttach SQL scripts and execution plan captures.",
      maxMarks: 30,
      dueAt: new Date(now.getTime() + 10 * DAYS),
      lateUntil: null,
      allowedTypes: ["pdf", "zip"],
      maxFileSizeMb: 20,
      maxFiles: 4,
      status: AssignmentStatus.DRAFT,
      createdById: faculty2.id,
    },
  });

  // Submissions for assignment1 (4 on-time)
  for (let i = 0; i < 4; i++) {
    const s = cs301Students[i];
    await prisma.submission.create({
      data: {
        assignmentId: assignment1.id,
        studentId: s.id,
        submittedAt: new Date(now.getTime() - (i + 1) * 5 * HOURS),
        isLate: false,
        version: 1,
        receiptCode: `CS301-1A${i + 1}K9`,
      },
    });
  }

  // Submissions for assignment2 (5 on-time, 2 late, 5 pending in late window)
  for (let i = 0; i < 7; i++) {
    const s = cs301Students[i];
    const isLate = i >= 5;
    await prisma.submission.create({
      data: {
        assignmentId: assignment2.id,
        studentId: s.id,
        submittedAt: isLate
          ? new Date(now.getTime() - 4 * HOURS)
          : new Date(now.getTime() - (20 + i * 3) * HOURS),
        isLate,
        version: 1,
        receiptCode: `CS301-2B${i + 1}M4`,
      },
    });
  }

  // Submissions for assignment3 (9 on-time graded + 1 late graded; last 2 missing)
  const sampleMarks = [19, 17, 15, 20, 14, 18, 16, 13, 18, 12];
  const sampleFeedback = [
    "Clear decomposition steps and accurate lossless-join proof.",
    "Good canonical cover derivation; double-check F3 dependency preservation.",
    "Valid 3NF steps, but BCNF justification for R2 was incomplete.",
    "Thorough, well-structured work across all five relations.",
    "Missing functional dependency closure check in part (b).",
    "Solid work; neatly presented.",
    "Correct final schemas. Explain why R4 violates BCNF before splitting.",
    "Several closure steps were skipped; review Armstrong's axioms.",
    "Accurate decomposition and clear dependency mapping.",
    "Submitted late. Functional dependencies in question 3 need correction.",
  ];

  for (let i = 0; i < 10; i++) {
    const s = cs304Students[i];
    const isLate = i === 9;
    await prisma.submission.create({
      data: {
        assignmentId: assignment3.id,
        studentId: s.id,
        submittedAt: isLate
          ? new Date(now.getTime() - 4 * DAYS)
          : new Date(now.getTime() - (5 * DAYS + 4 * HOURS)),
        isLate,
        version: 1,
        receiptCode: `CS304-3C${i + 1}R7`,
        marks: sampleMarks[i],
        feedback: sampleFeedback[i],
        gradedAt: new Date(now.getTime() - 2 * DAYS - 3 * HOURS),
        gradedById: faculty2.id,
      },
    });
  }

  // Sample notifications for students
  await prisma.notification.createMany({
    data: [
      ...cs301Students.map((s) => ({
        userId: s.id,
        type: "ASSIGNMENT_PUBLISHED",
        title: "New assignment: SRS Specification Document",
        body: "Prof. Arvind Kulkarni published SRS Specification Document in CS301.",
        link: `/student/assignments/${assignment1.id}`,
      })),
      ...cs304Students.slice(0, 10).map((s) => ({
        userId: s.id,
        type: "GRADES_RELEASED",
        title: "Grades released: Normalization & BCNF Worksheet",
        body: "Dr. Meera Deshmukh released grades for Normalization & BCNF Worksheet in CS304.",
        link: `/student/assignments/${assignment3.id}`,
      })),
    ],
  });

  await prisma.auditLog.createMany({
    data: [
      {
        actorId: faculty1.id,
        action: "ASSIGNMENT_PUBLISHED",
        entity: "Assignment",
        entityId: assignment1.id,
        meta: { title: assignment1.title, courseCode: course1.code },
      },
      {
        actorId: faculty2.id,
        action: "GRADES_RELEASED",
        entity: "Assignment",
        entityId: assignment3.id,
        meta: { title: assignment3.title, courseCode: course2.code, count: 10 },
      },
    ],
  });

  console.log("Seed completed:");
  console.log(`- 1 Admin: admin@mvjce.edu.in`);
  console.log(`- 2 Faculty: arvind.kulkarni@mvjce.edu.in, meera.deshmukh@mvjce.edu.in`);
  console.log(`- 2 Courses: ${course1.code}, ${course2.code}`);
  console.log(`- 20 Students: student01@mvjce.edu.in .. student20@mvjce.edu.in`);
  console.log(
    `- 4 Assignments: ${assignment1.title} (PUBLISHED), ${assignment2.title} (PUBLISHED/LATE), ${assignment3.title} (CLOSED/GRADED), ${assignment4.title} (DRAFT)`
  );
  console.log("- Password for all seeded accounts: Password123!");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

