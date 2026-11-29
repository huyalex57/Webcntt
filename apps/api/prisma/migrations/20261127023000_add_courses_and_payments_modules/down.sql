BEGIN;

-- DropForeignKey
ALTER TABLE IF EXISTS "courses" DROP CONSTRAINT IF EXISTS "courses_instructorId_fkey";
ALTER TABLE IF EXISTS "courses" DROP CONSTRAINT IF EXISTS "courses_reviewedById_fkey";
ALTER TABLE IF EXISTS "sections" DROP CONSTRAINT IF EXISTS "sections_courseId_fkey";
ALTER TABLE IF EXISTS "lessons" DROP CONSTRAINT IF EXISTS "lessons_sectionId_fkey";
ALTER TABLE IF EXISTS "enrollments" DROP CONSTRAINT IF EXISTS "enrollments_userId_fkey";
ALTER TABLE IF EXISTS "enrollments" DROP CONSTRAINT IF EXISTS "enrollments_courseId_fkey";
ALTER TABLE IF EXISTS "enrollments" DROP CONSTRAINT IF EXISTS "enrollments_orderId_fkey";
ALTER TABLE IF EXISTS "lesson_progress" DROP CONSTRAINT IF EXISTS "lesson_progress_enrollmentId_fkey";
ALTER TABLE IF EXISTS "lesson_progress" DROP CONSTRAINT IF EXISTS "lesson_progress_userId_fkey";
ALTER TABLE IF EXISTS "lesson_progress" DROP CONSTRAINT IF EXISTS "lesson_progress_courseId_fkey";
ALTER TABLE IF EXISTS "lesson_progress" DROP CONSTRAINT IF EXISTS "lesson_progress_lessonId_fkey";
ALTER TABLE IF EXISTS "course_ratings" DROP CONSTRAINT IF EXISTS "course_ratings_courseId_fkey";
ALTER TABLE IF EXISTS "course_ratings" DROP CONSTRAINT IF EXISTS "course_ratings_userId_fkey";
ALTER TABLE IF EXISTS "certificates" DROP CONSTRAINT IF EXISTS "certificates_userId_fkey";
ALTER TABLE IF EXISTS "certificates" DROP CONSTRAINT IF EXISTS "certificates_courseId_fkey";
ALTER TABLE IF EXISTS "orders" DROP CONSTRAINT IF EXISTS "orders_userId_fkey";
ALTER TABLE IF EXISTS "orders" DROP CONSTRAINT IF EXISTS "orders_couponId_fkey";
ALTER TABLE IF EXISTS "order_items" DROP CONSTRAINT IF EXISTS "order_items_orderId_fkey";
ALTER TABLE IF EXISTS "order_items" DROP CONSTRAINT IF EXISTS "order_items_courseId_fkey";
ALTER TABLE IF EXISTS "payments" DROP CONSTRAINT IF EXISTS "payments_orderId_fkey";

-- DropTable
DROP TABLE IF EXISTS "lesson_progress";
DROP TABLE IF EXISTS "course_ratings";
DROP TABLE IF EXISTS "certificates";
DROP TABLE IF EXISTS "enrollments";
DROP TABLE IF EXISTS "lessons";
DROP TABLE IF EXISTS "sections";
DROP TABLE IF EXISTS "order_items";
DROP TABLE IF EXISTS "payments";
DROP TABLE IF EXISTS "webhook_events";
DROP TABLE IF EXISTS "orders";
DROP TABLE IF EXISTS "coupons";
DROP TABLE IF EXISTS "courses";

-- DropEnum
DROP TYPE IF EXISTS "CourseStatus";
DROP TYPE IF EXISTS "CourseLevel";
DROP TYPE IF EXISTS "OrderType";
DROP TYPE IF EXISTS "OrderItemType";
DROP TYPE IF EXISTS "OrderStatus";
DROP TYPE IF EXISTS "PaymentProvider";
DROP TYPE IF EXISTS "PaymentStatus";

COMMIT;
