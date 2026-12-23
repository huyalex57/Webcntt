import { PlanTier } from '@prisma/client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { app } from '../index.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { redis } from '../config/redis.js';
import { getQuotaRedisKey } from '../middlewares/checkQuota.js';
import { GeminiChatService } from '../modules/chat/gemini-chat.service.js';

describe('Gemini AI Chatbot API (/api/v1/chat)', () => {
  const originalApiKey = env.GEMINI_API_KEY;
  const createdUserIds: string[] = [];

  let freeUserId = '';
  let freeToken = '';
  let otherUserId = '';
  let otherToken = '';
  let premiumUserId = '';
  let premiumToken = '';

  async function createFreshUser(prefix: string, plan: PlanTier = PlanTier.FREE) {
    const email = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}@edu.vn`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      displayName: `Test ${prefix}`,
      email,
      studentId: `2025${Math.floor(1000 + Math.random() * 9000)}`,
      university: 'ĐH Bách Khoa Hà Nội',
      password: 'password123',
      confirmPassword: 'password123',
      agree: true,
    });
    expect(reg.status).toBe(201);
    const userId = reg.body.data.user.id as string;
    createdUserIds.push(userId);

    if (plan === PlanTier.PREMIUM) {
      await prisma.subscription.upsert({
        where: { userId },
        create: { userId, tier: PlanTier.PREMIUM, status: 'ACTIVE' },
        update: { tier: PlanTier.PREMIUM, status: 'ACTIVE' },
      });
      const loginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'password123' });
      expect(loginRes.status).toBe(200);
      return { userId, token: loginRes.body.data.accessToken as string };
    }

    return { userId, token: reg.body.data.accessToken as string };
  }

  beforeAll(async () => {
    const u1 = await createFreshUser('chat_free', PlanTier.FREE);
    freeUserId = u1.userId;
    freeToken = u1.token;

    const u2 = await createFreshUser('chat_other', PlanTier.FREE);
    otherUserId = u2.userId;
    otherToken = u2.token;

    const u3 = await createFreshUser('chat_prem', PlanTier.PREMIUM);
    premiumUserId = u3.userId;
    premiumToken = u3.token;
  });

  afterEach(async () => {
    GeminiChatService.setInteractionRunner(null);
    env.GEMINI_API_KEY = originalApiKey;
  });

  afterAll(async () => {
    GeminiChatService.setInteractionRunner(null);
    env.GEMINI_API_KEY = originalApiKey;

    for (const userId of createdUserIds) {
      await redis.del(getQuotaRedisKey('ai_chat', userId));
      await redis.del(`ratelimit:ai_chat:u:${userId}`);
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('Chặn Guest (chưa đăng nhập) bằng 401 UNAUTHORIZED trên mọi route chat', async () => {
    const quotaRes = await request(app).get('/api/v1/chat/quota');
    expect(quotaRes.status).toBe(401);
    expect(quotaRes.body.error.code).toBe('UNAUTHORIZED');

    const msgRes = await request(app)
      .post('/api/v1/chat/messages')
      .send({ content: 'Xin chào Gemini' });
    expect(msgRes.status).toBe(401);
  });

  it('Tạo hội thoại tự động, nối mạch với previous_interaction_id, đổi tên, chặn user khác và xoá hội thoại', async () => {
    const runner = vi
      .fn()
      .mockResolvedValueOnce({
        id: 'inter-turn-1',
        output_text: 'Binary Search có độ phức tạp **O(log n)**.',
        usage: { total_input_tokens: 42, total_output_tokens: 18 },
      })
      .mockResolvedValueOnce({
        id: 'inter-turn-2',
        output_text: 'Điều kiện bắt buộc là mảng phải được **sắp xếp trước**.',
        usage: { total_input_tokens: 55, total_output_tokens: 24 },
      });

    env.GEMINI_API_KEY = 'test-key-chat';
    GeminiChatService.setInteractionRunner(runner);

    // 1. Gửi tin nhắn đầu tiên (chưa có conversationId) -> tự tạo hội thoại
    const turn1 = await request(app)
      .post('/api/v1/chat/messages')
      .set('Authorization', `Bearer ${freeToken}`)
      .send({
        content: 'Giải thích thuật toán Binary Search',
        context: { path: '/playground', pageTitle: 'Code Playground' },
      });

    expect(turn1.status).toBe(201);
    const convId = turn1.body.data.conversation.id as string;
    expect(convId).toBeTruthy();
    expect(turn1.body.data.conversation.title).toContain('Binary Search');
    expect(turn1.body.data.userMessage.role).toBe('USER');
    expect(turn1.body.data.assistantMessage.role).toBe('ASSISTANT');
    expect(turn1.body.data.assistantMessage.content).toContain('O(log n)');
    expect(turn1.body.data.quota.used).toBe(1);
    expect(turn1.body.data.quota.remaining).toBe(9);

    // 2. Gửi tin nhắn thứ 2 trong cùng hội thoại -> dùng previous_interaction_id
    const turn2 = await request(app)
      .post('/api/v1/chat/messages')
      .set('Authorization', `Bearer ${freeToken}`)
      .send({
        conversationId: convId,
        content: 'Điều kiện để dùng nó là gì?',
      });

    expect(turn2.status).toBe(201);
    expect(turn2.body.data.conversation.messageCount).toBe(4);
    expect(runner).toHaveBeenCalledTimes(2);
    expect(runner.mock.calls[1][0].previous_interaction_id).toBe('inter-turn-1');

    // 3. Lấy chi tiết hội thoại -> đủ 4 tin nhắn theo thứ tự thời gian
    const detailRes = await request(app)
      .get(`/api/v1/chat/conversations/${convId}`)
      .set('Authorization', `Bearer ${freeToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.messages).toHaveLength(4);
    expect(detailRes.body.data.messages.map((m: any) => m.role)).toEqual([
      'USER',
      'ASSISTANT',
      'USER',
      'ASSISTANT',
    ]);

    // 4. User khác không thể xem / đổi tên / xoá hội thoại của user này
    const crossGet = await request(app)
      .get(`/api/v1/chat/conversations/${convId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(crossGet.status).toBe(404);

    const crossDelete = await request(app)
      .delete(`/api/v1/chat/conversations/${convId}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(crossDelete.status).toBe(404);

    // 5. Đổi tên hội thoại
    const renameRes = await request(app)
      .patch(`/api/v1/chat/conversations/${convId}`)
      .set('Authorization', `Bearer ${freeToken}`)
      .send({ title: 'Ôn tập Binary Search' });
    expect(renameRes.status).toBe(200);
    expect(renameRes.body.data.title).toBe('Ôn tập Binary Search');

    // 6. Kiểm tra có ghi nhận AiUsage
    const usageCount = await prisma.aiUsage.count({
      where: { userId: freeUserId, feature: 'ai_chat' },
    });
    expect(usageCount).toBe(2);

    // 7. Xoá hội thoại
    const delRes = await request(app)
      .delete(`/api/v1/chat/conversations/${convId}`)
      .set('Authorization', `Bearer ${freeToken}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);

    const afterDel = await request(app)
      .get(`/api/v1/chat/conversations/${convId}`)
      .set('Authorization', `Bearer ${freeToken}`);
    expect(afterDel.status).toBe(404);
  });

  it('Tự động hoàn trả lượt quota khi Gemini upstream lỗi toàn bộ (502 AI_SERVICE_UNAVAILABLE)', async () => {
    const quotaKey = getQuotaRedisKey('ai_chat', otherUserId);
    await redis.del(quotaKey);
    await redis.del(`ratelimit:ai_chat:u:${otherUserId}`);

    env.GEMINI_API_KEY = 'test-key-failing';
    GeminiChatService.setInteractionRunner(async () => {
      throw new Error('Upstream 503 Service Unavailable');
    });

    const failRes = await request(app)
      .post('/api/v1/chat/messages')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ content: 'Kiểm thử hoàn trả lượt hỏi khi lỗi upstream' });

    expect(failRes.status).toBe(502);
    expect(failRes.body.error.code).toBe('AI_SERVICE_UNAVAILABLE');

    const quotaAfter = await request(app)
      .get('/api/v1/chat/quota')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(quotaAfter.status).toBe(200);
    expect(quotaAfter.body.data.used).toBe(0);
    expect(quotaAfter.body.data.remaining).toBe(10);
  });

  it('Áp dụng đúng hạn mức Free (10 lượt/ngày -> lượt 11 trả 429) và Premium không giới hạn', async () => {
    const quotaFreeKey = getQuotaRedisKey('ai_chat', otherUserId);
    await redis.del(quotaFreeKey);
    await redis.del(`ratelimit:ai_chat:u:${otherUserId}`);

    // Dùng offline fallback deterministic (không gọi mạng)
    env.GEMINI_API_KEY = '';
    GeminiChatService.setInteractionRunner(null);

    // Đặt sẵn usage = 9 để kiểm tra lượt 10 thành công và lượt 11 bị chặn 429
    await redis.set(quotaFreeKey, '9', 'EX', 3600);

    const tenth = await request(app)
      .post('/api/v1/chat/messages')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ content: 'Câu hỏi thứ 10 trong ngày' });
    expect(tenth.status).toBe(201);
    expect(tenth.body.data.quota.used).toBe(10);
    expect(tenth.body.data.quota.remaining).toBe(0);

    const eleventh = await request(app)
      .post('/api/v1/chat/messages')
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ content: 'Câu hỏi thứ 11 phải bị chặn' });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body.error.code).toBe('QUOTA_EXCEEDED');

    // Premium user đã dùng 10 lượt vẫn tiếp tục hỏi ở lượt 11 bình thường
    const quotaPremKey = getQuotaRedisKey('ai_chat', premiumUserId);
    await redis.set(quotaPremKey, '10', 'EX', 3600);
    await redis.del(`ratelimit:ai_chat:u:${premiumUserId}`);

    const premEleventh = await request(app)
      .post('/api/v1/chat/messages')
      .set('Authorization', `Bearer ${premiumToken}`)
      .send({ content: 'Câu hỏi thứ 11 của tài khoản Premium' });
    expect(premEleventh.status).toBe(201);
    expect(premEleventh.body.data.quota.isUnlimited).toBe(true);
  });
});
