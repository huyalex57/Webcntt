-- DropForeignKey
ALTER TABLE "chat_messages" DROP CONSTRAINT IF EXISTS "chat_messages_conversationId_fkey";

-- DropForeignKey
ALTER TABLE "chat_conversations" DROP CONSTRAINT IF EXISTS "chat_conversations_userId_fkey";

-- DropTable
DROP TABLE IF EXISTS "chat_messages";

-- DropTable
DROP TABLE IF EXISTS "chat_conversations";

-- DropEnum
DROP TYPE IF EXISTS "ChatMessageRole";
