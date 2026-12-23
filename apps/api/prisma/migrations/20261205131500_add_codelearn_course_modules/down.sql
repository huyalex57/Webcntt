-- Rollback migration for CodeLearn course modules
DROP TABLE IF EXISTS "lesson_submissions";
DROP TABLE IF EXISTS "lesson_coding_exercises";
DROP TABLE IF EXISTS "lesson_quiz_questions";
DROP TABLE IF EXISTS "lesson_attachments";
ALTER TABLE "lessons"
  DROP COLUMN IF EXISTS "lessonType",
  DROP COLUMN IF EXISTS "slideKey",
  DROP COLUMN IF EXISTS "slideUrl";
DROP TYPE IF EXISTS "LessonSubmissionKind";
DROP TYPE IF EXISTS "CodingMode";
DROP TYPE IF EXISTS "LessonType";
