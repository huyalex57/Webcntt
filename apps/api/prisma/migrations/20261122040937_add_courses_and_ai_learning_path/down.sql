BEGIN;

ALTER TABLE IF EXISTS "ai_usages" DROP CONSTRAINT IF EXISTS "ai_usages_userId_fkey";
ALTER TABLE IF EXISTS "milestone_remediations" DROP CONSTRAINT IF EXISTS "milestone_remediations_attemptId_fkey";
ALTER TABLE IF EXISTS "milestone_remediations" DROP CONSTRAINT IF EXISTS "milestone_remediations_milestoneId_fkey";
ALTER TABLE IF EXISTS "milestone_attempts" DROP CONSTRAINT IF EXISTS "milestone_attempts_userId_fkey";
ALTER TABLE IF EXISTS "milestone_attempts" DROP CONSTRAINT IF EXISTS "milestone_attempts_milestoneId_fkey";
ALTER TABLE IF EXISTS "milestones" DROP CONSTRAINT IF EXISTS "milestones_learningPathId_fkey";
ALTER TABLE IF EXISTS "learning_paths" DROP CONSTRAINT IF EXISTS "learning_paths_userId_fkey";
ALTER TABLE IF EXISTS "skill_profiles" DROP CONSTRAINT IF EXISTS "skill_profiles_userId_fkey";

DROP TABLE IF EXISTS "ai_usages";
DROP TABLE IF EXISTS "milestone_remediations";
DROP TABLE IF EXISTS "milestone_attempts";
DROP TABLE IF EXISTS "milestones";
DROP TABLE IF EXISTS "learning_paths";
DROP TABLE IF EXISTS "skill_profiles";

DROP TYPE IF EXISTS "MilestoneStatus";

COMMIT;
