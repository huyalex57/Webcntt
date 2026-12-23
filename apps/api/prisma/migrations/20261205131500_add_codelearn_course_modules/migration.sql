-- CreateEnum
CREATE TYPE "LessonType" AS ENUM ('THEORY', 'VIDEO', 'DOCUMENT', 'SLIDE', 'QUIZ', 'CODING');

-- CreateEnum
CREATE TYPE "CodingMode" AS ENUM ('ALGORITHM', 'WEB');

-- CreateEnum
CREATE TYPE "LessonSubmissionKind" AS ENUM ('QUIZ', 'CODING');

-- AlterTable
ALTER TABLE "lessons"
  ADD COLUMN "lessonType" "LessonType" NOT NULL DEFAULT 'THEORY',
  ADD COLUMN "slideKey" TEXT,
  ADD COLUMN "slideUrl" TEXT;

-- CreateTable
CREATE TABLE "lesson_attachments" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileKey" TEXT,
    "fileUrl" TEXT,
    "fileType" TEXT NOT NULL DEFAULT 'PDF',
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_quiz_questions" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "prompt" TEXT NOT NULL,
    "codeSnippet" TEXT,
    "options" JSONB NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "explanation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_quiz_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_coding_exercises" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "mode" "CodingMode" NOT NULL DEFAULT 'ALGORITHM',
    "problemMarkdown" TEXT NOT NULL,
    "allowedLanguages" TEXT[] DEFAULT ARRAY['cpp', 'python', 'javascript']::TEXT[],
    "starterCodeByLang" JSONB NOT NULL,
    "testCases" JSONB NOT NULL,
    "hints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "timeLimitSec" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "memoryLimitKb" INTEGER NOT NULL DEFAULT 262144,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lesson_coding_exercises_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_submissions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "kind" "LessonSubmissionKind" NOT NULL,
    "language" TEXT,
    "sourceCode" TEXT,
    "answersJson" JSONB,
    "passedTests" INTEGER NOT NULL DEFAULT 0,
    "totalTests" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "passed" BOOLEAN NOT NULL DEFAULT false,
    "resultJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lesson_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "lesson_attachments_lessonId_orderIndex_idx" ON "lesson_attachments"("lessonId", "orderIndex");

-- CreateIndex
CREATE INDEX "lesson_quiz_questions_lessonId_orderIndex_idx" ON "lesson_quiz_questions"("lessonId", "orderIndex");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_coding_exercises_lessonId_key" ON "lesson_coding_exercises"("lessonId");

-- CreateIndex
CREATE INDEX "lesson_submissions_userId_lessonId_createdAt_idx" ON "lesson_submissions"("userId", "lessonId", "createdAt");

-- AddForeignKey
ALTER TABLE "lesson_attachments" ADD CONSTRAINT "lesson_attachments_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_quiz_questions" ADD CONSTRAINT "lesson_quiz_questions_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_coding_exercises" ADD CONSTRAINT "lesson_coding_exercises_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_submissions" ADD CONSTRAINT "lesson_submissions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_submissions" ADD CONSTRAINT "lesson_submissions_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
