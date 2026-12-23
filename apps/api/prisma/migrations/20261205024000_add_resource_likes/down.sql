-- Rollback migration for resource_likes
DROP TABLE IF EXISTS "resource_likes";
DROP INDEX IF EXISTS "resources_likeCount_idx";
ALTER TABLE "resources" DROP COLUMN IF EXISTS "likeCount";
