-- AlterTable
ALTER TABLE "resources" ADD COLUMN "likeCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "resource_likes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "resource_likes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "resources_likeCount_idx" ON "resources"("likeCount");

-- CreateIndex
CREATE INDEX "resource_likes_resourceId_idx" ON "resource_likes"("resourceId");

-- CreateIndex
CREATE INDEX "resource_likes_userId_idx" ON "resource_likes"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "resource_likes_userId_resourceId_key" ON "resource_likes"("userId", "resourceId");

-- AddForeignKey
ALTER TABLE "resource_likes" ADD CONSTRAINT "resource_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "resource_likes" ADD CONSTRAINT "resource_likes_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
