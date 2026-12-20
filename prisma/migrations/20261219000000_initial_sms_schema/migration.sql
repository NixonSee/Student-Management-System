-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'LECTURER', 'STUDENT');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'GRADUATED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "LecturerStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "AssessmentType" AS ENUM ('ASSIGNMENT', 'QUIZ', 'TEST', 'PROJECT', 'FINAL_EXAM');

-- CreateEnum
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'RELEASED');

-- CreateEnum
CREATE TYPE "ResultStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ResultOutcome" AS ENUM ('PASS', 'FAIL');

-- CreateTable
CREATE TABLE "Users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lecturers" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "department" TEXT,
    "status" "LecturerStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Lecturers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseLecturers" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "lecturerId" TEXT NOT NULL,
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseLecturers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Student" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "contactEmail" TEXT,
    "phoneNumber" TEXT,
    "dateOfBirth" DATE,
    "gender" "Gender",
    "address" TEXT,
    "programme" TEXT NOT NULL,
    "intake" TEXT NOT NULL,
    "yearOfStudy" INTEGER NOT NULL,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Student_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Courses" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER,
    "semester" TEXT NOT NULL,
    "groupNumber" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrolments" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "registeredById" TEXT NOT NULL,
    "registeredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Enrolments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assessments" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AssessmentType" NOT NULL,
    "maxMark" DECIMAL(7,2) NOT NULL,
    "weight" DECIMAL(5,2) NOT NULL,
    "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "submittedAt" TIMESTAMPTZ(3),
    "releasedAt" TIMESTAMPTZ(3),
    "submittedById" TEXT,

    CONSTRAINT "Assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Marks" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "enrolmentId" TEXT NOT NULL,
    "score" DECIMAL(7,2),
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Marks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Result" (
    "id" TEXT NOT NULL,
    "enrolmentId" TEXT NOT NULL,
    "finalPercentage" DECIMAL(5,2),
    "grade" TEXT,
    "outcome" "ResultOutcome",
    "status" "ResultStatus" NOT NULL DEFAULT 'DRAFT',
    "calculatedAt" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "publishedById" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "remarks" VARCHAR(255),

    CONSTRAINT "Result_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Users_email_key" ON "Users"("email");

-- CreateIndex
CREATE INDEX "Users_role_status_idx" ON "Users"("role", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Lecturers_userId_key" ON "Lecturers"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Lecturers_staffId_key" ON "Lecturers"("staffId");

-- CreateIndex
CREATE INDEX "Lecturers_status_idx" ON "Lecturers"("status");

-- CreateIndex
CREATE INDEX "CourseLecturers_lecturerId_idx" ON "CourseLecturers"("lecturerId");

-- CreateIndex
CREATE UNIQUE INDEX "CourseLecturers_courseId_lecturerId_key" ON "CourseLecturers"("courseId", "lecturerId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_userId_key" ON "Student"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Student_studentId_key" ON "Student"("studentId");

-- CreateIndex
CREATE INDEX "Student_programme_intake_status_idx" ON "Student"("programme", "intake", "status");

-- CreateIndex
CREATE INDEX "Student_status_idx" ON "Student"("status");

-- CreateIndex
CREATE INDEX "Courses_semester_idx" ON "Courses"("semester");

-- CreateIndex
CREATE UNIQUE INDEX "Courses_code_semester_groupNumber_key" ON "Courses"("code", "semester", "groupNumber");

-- CreateIndex
CREATE INDEX "Enrolments_courseId_idx" ON "Enrolments"("courseId");

-- CreateIndex
CREATE INDEX "Enrolments_registeredById_idx" ON "Enrolments"("registeredById");

-- CreateIndex
CREATE UNIQUE INDEX "Enrolments_studentId_courseId_key" ON "Enrolments"("studentId", "courseId");

-- CreateIndex
CREATE INDEX "Assessments_courseId_status_idx" ON "Assessments"("courseId", "status");

-- CreateIndex
CREATE INDEX "Assessments_status_idx" ON "Assessments"("status");

-- CreateIndex
CREATE INDEX "Assessments_submittedById_idx" ON "Assessments"("submittedById");

-- CreateIndex
CREATE INDEX "Marks_enrolmentId_idx" ON "Marks"("enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Marks_assessmentId_enrolmentId_key" ON "Marks"("assessmentId", "enrolmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Result_enrolmentId_key" ON "Result"("enrolmentId");

-- CreateIndex
CREATE INDEX "Result_status_idx" ON "Result"("status");

-- CreateIndex
CREATE INDEX "Result_publishedById_idx" ON "Result"("publishedById");

-- AddForeignKey
ALTER TABLE "Lecturers" ADD CONSTRAINT "Lecturers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseLecturers" ADD CONSTRAINT "CourseLecturers_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseLecturers" ADD CONSTRAINT "CourseLecturers_lecturerId_fkey" FOREIGN KEY ("lecturerId") REFERENCES "Lecturers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Student" ADD CONSTRAINT "Student_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolments" ADD CONSTRAINT "Enrolments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolments" ADD CONSTRAINT "Enrolments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrolments" ADD CONSTRAINT "Enrolments_registeredById_fkey" FOREIGN KEY ("registeredById") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessments" ADD CONSTRAINT "Assessments_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assessments" ADD CONSTRAINT "Assessments_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "Lecturers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Marks" ADD CONSTRAINT "Marks_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Marks" ADD CONSTRAINT "Marks_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "Enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "Enrolments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "Users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Additional row-level rules from the approved workbook.
-- Cross-table and authenticated workflow rules belong in transactional services.
ALTER TABLE "Users" ADD CONSTRAINT "Users_email_normalized_check"
    CHECK ("email" = lower(btrim("email")) AND length("email") > 0);
ALTER TABLE "Users" ADD CONSTRAINT "Users_password_hash_nonblank_check"
    CHECK (length(btrim("passwordHash")) > 0);

ALTER TABLE "Student" ADD CONSTRAINT "Student_year_positive_check" CHECK ("yearOfStudy" > 0);
ALTER TABLE "Student" ADD CONSTRAINT "Student_required_text_check"
    CHECK (length(btrim("studentId")) > 0 AND length(btrim("firstName")) > 0
      AND length(btrim("lastName")) > 0 AND length(btrim("programme")) > 0
      AND length(btrim("intake")) > 0);

ALTER TABLE "Lecturers" ADD CONSTRAINT "Lecturers_required_text_check"
    CHECK (length(btrim("staffId")) > 0 AND length(btrim("firstName")) > 0
      AND length(btrim("lastName")) > 0);

ALTER TABLE "Courses" ADD CONSTRAINT "Courses_required_text_check"
    CHECK (length(btrim("code")) > 0 AND length(btrim("name")) > 0
      AND length(btrim("semester")) > 0);
ALTER TABLE "Courses" ADD CONSTRAINT "Courses_credits_positive_check"
    CHECK ("credits" IS NULL OR "credits" > 0);
ALTER TABLE "Courses" ADD CONSTRAINT "Courses_group_positive_check" CHECK ("groupNumber" > 0);

ALTER TABLE "Assessments" ADD CONSTRAINT "Assessments_name_nonblank_check"
    CHECK (length(btrim("name")) > 0);
ALTER TABLE "Assessments" ADD CONSTRAINT "Assessments_max_mark_positive_check"
    CHECK ("maxMark" > 0 AND "maxMark" <> 'NaN'::numeric);
ALTER TABLE "Assessments" ADD CONSTRAINT "Assessments_weight_range_check"
    CHECK ("weight" > 0 AND "weight" <= 100);
ALTER TABLE "Assessments" ADD CONSTRAINT "Assessments_status_timestamps_check"
    CHECK (
        ("status" = 'DRAFT' AND "submittedAt" IS NULL AND "submittedById" IS NULL AND "releasedAt" IS NULL)
        OR ("status" = 'SUBMITTED' AND "submittedAt" IS NOT NULL AND "submittedById" IS NOT NULL AND "releasedAt" IS NULL)
        OR ("status" = 'RELEASED' AND "submittedAt" IS NOT NULL AND "submittedById" IS NOT NULL
            AND "releasedAt" IS NOT NULL AND "releasedAt" >= "submittedAt")
    );

ALTER TABLE "Marks" ADD CONSTRAINT "Marks_score_nonnegative_check"
    CHECK ("score" IS NULL OR ("score" >= 0 AND "score" <> 'NaN'::numeric));

ALTER TABLE "Result" ADD CONSTRAINT "Result_percentage_range_check"
    CHECK ("finalPercentage" IS NULL OR ("finalPercentage" >= 0 AND "finalPercentage" <= 100));
ALTER TABLE "Result" ADD CONSTRAINT "Result_publication_fields_check"
    CHECK (
        ("status" = 'DRAFT' AND "publishedAt" IS NULL AND "publishedById" IS NULL)
        OR ("status" = 'PUBLISHED' AND "finalPercentage" IS NOT NULL AND "grade" IS NOT NULL
            AND "outcome" IS NOT NULL AND "calculatedAt" IS NOT NULL AND "publishedAt" IS NOT NULL
            AND "publishedById" IS NOT NULL AND "publishedAt" >= "calculatedAt")
    );
