-- AddForeignKey (delayed until courses table exists from 20261127023000_add_courses_and_payments_modules)
ALTER TABLE "learning_paths" ADD CONSTRAINT "learning_paths_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
