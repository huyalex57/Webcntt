BEGIN;

ALTER TABLE IF EXISTS "learning_paths" DROP CONSTRAINT IF EXISTS "learning_paths_courseId_fkey";

COMMIT;
