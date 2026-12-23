import {
  QuestionDifficulty,
  QuestionLevel,
  QuestionStatus,
  QuestionType,
  ResourceTopic,
} from '@prisma/client';
import {
  PREMIUM_AI_QUOTA_PER_DAY,
  QUESTION_DIFFICULTY_LABELS,
  TOPIC_LABELS,
  type PlanTier,
  type PracticeAnswerGraded,
  type PracticeAttemptSummary,
  type PracticeQuestionItem,
  type PracticeQuotaSnapshot,
  type SkillProfile,
  type StartTopicPracticeSetRequest,
  type StartTopicPracticeSetResponse,
  type SubmitPracticeAttemptRequest,
  type SubmitPracticeAttemptResponse,
} from '@devstudy/shared';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { coreEventBus } from '../../events/bus.js';
import { consumeQuotaUnits, getQuotaUsage } from '../../middlewares/checkQuota.js';
import { generateGeminiJsonWithFallback } from '../../utils/gemini-client.js';

export interface GenerateGeminiPracticeSetInput {
  goal: string;
  topics?: ResourceTopic[];
  level?: QuestionLevel;
  count?: number;
}

export interface GeneratedGeminiPracticeSetResult {
  setId: string;
  goal: string;
  source: 'llm' | 'rule_based';
  modelName: string;
  rationale: string;
  questions: PracticeQuestionItem[];
}

interface GeminiQuestionDraft {
  topic: ResourceTopic;
  level: QuestionLevel;
  difficulty: QuestionDifficulty;
  prompt: string;
  code: string | null;
  options: string[];
  correctIndex: number;
  explanation: string;
  tags: string[];
  estimatedTimeSec: number;
}

const VALID_TOPICS = new Set<string>(Object.values(ResourceTopic));
const VALID_LEVELS = new Set<string>(Object.values(QuestionLevel));
const VALID_DIFFICULTIES = new Set<string>(Object.values(QuestionDifficulty));

function buildFallbackPracticeDrafts(
  topics: ResourceTopic[],
  level: QuestionLevel,
  goal: string,
  count: number
): GeminiQuestionDraft[] {
  const poolTopics = topics.length > 0 ? topics : [ResourceTopic.CTDL, ResourceTopic.CSDL, ResourceTopic.HDH];
  const difficulty: QuestionDifficulty =
    level === QuestionLevel.CO_BAN
      ? QuestionDifficulty.EASY
      : level === QuestionLevel.NANG_CAO
        ? QuestionDifficulty.HARD
        : QuestionDifficulty.MEDIUM;

  const templatesByTopic: Record<ResourceTopic, Array<{ prompt: string; code?: string; options: string[]; correctIndex: number; explanation: string }>> = {
    CTDL: [
      {
        prompt: 'Độ phức tạp thời gian trung bình khi tìm kiếm một phần tử trong bảng băm (Hash Table) là bao nhiêu?',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
        correctIndex: 0,
        explanation: 'Với hàm băm phân bố đều, thao tác tra cứu trung bình trên Hash Table đạt O(1).',
      },
      {
        prompt: 'Cấu trúc dữ liệu nào phù hợp nhất cho thuật toán duyệt theo chiều rộng (BFS) trên đồ thị?',
        options: ['Hàng đợi (Queue)', 'Ngăn xếp (Stack)', 'Cây nhị phân tìm kiếm', 'Danh sách liên kết kép'],
        correctIndex: 0,
        explanation: 'BFS duyệt các đỉnh theo từng lớp khoảng cách tăng dần nên dùng Queue (FIFO).',
      },
    ],
    OOP: [
      {
        prompt: 'Nguyên lý nào trong SOLID khuyến khích tách interface lớn thành các interface nhỏ chuyên biệt?',
        options: ['Interface Segregation Principle (ISP)', 'Single Responsibility Principle', 'Open/Closed Principle', 'Liskov Substitution Principle'],
        correctIndex: 0,
        explanation: 'ISP giúp lớp triển khai không phải phụ thuộc vào những phương thức không sử dụng.',
      },
      {
        prompt: 'Đa hình lúc chạy (Runtime Polymorphism) trong Java/C++ được thực hiện thông qua cơ chế nào?',
        options: ['Ghi đè phương thức (Method Overriding)', 'Nạp chồng phương thức (Overloading)', 'Biến tĩnh (Static field)', 'Hàm tạo mặc định'],
        correctIndex: 0,
        explanation: 'Method Overriding kết hợp dynamic dispatch quyết định phiên bản hàm được gọi lúc runtime.',
      },
    ],
    CSDL: [
      {
        prompt: 'Trong PostgreSQL, loại chỉ mục nào tối ưu nhất cho tìm kiếm toàn văn (tsvector)?',
        options: ['GIN Index', 'Hash Index', 'BRIN Index', 'Clustered Heap'],
        correctIndex: 0,
        explanation: 'GIN (Generalized Inverted Index) lập chỉ mục hiệu quả các token trong tsvector và mảng.',
      },
      {
        prompt: 'Thuộc tính nào trong ACID đảm bảo giao dịch thành công sẽ được lưu bền vững ngay cả khi mất điện?',
        options: ['Durability', 'Atomicity', 'Consistency', 'Isolation'],
        correctIndex: 0,
        explanation: 'Durability đảm bảo dữ liệu đã commit không bị mất nhờ WAL (Write-Ahead Logging).',
      },
    ],
    MANG: [
      {
        prompt: 'Giao thức nào ở tầng vận chuyển (Transport Layer) đảm bảo truyền dữ liệu tin cậy theo thứ tự?',
        options: ['TCP', 'UDP', 'ICMP', 'ARP'],
        correctIndex: 0,
        explanation: 'TCP dùng số thứ tự, ACK và kiểm soát luồng/tắc nghẽn để đảm bảo tin cậy.',
      },
      {
        prompt: 'HTTP status code 429 biểu thị điều gì?',
        options: ['Quá nhiều yêu cầu (Too Many Requests / Rate Limited)', 'Chưa xác thực', 'Không tìm thấy tài nguyên', 'Lỗi máy chủ nội bộ'],
        correctIndex: 0,
        explanation: '429 được trả về khi client vượt ngưỡng rate limit hoặc quota trong chu kỳ.',
      },
    ],
    HDH: [
      {
        prompt: 'Điều kiện nào sau đây KHÔNG nằm trong 4 điều kiện Coffman gây Deadlock?',
        options: ['Preemption (Cho phép thu hồi tài nguyên cưỡng bức)', 'Mutual Exclusion', 'Hold and Wait', 'Circular Wait'],
        correctIndex: 0,
        explanation: '4 điều kiện gây deadlock gồm Mutual Exclusion, Hold & Wait, No Preemption và Circular Wait.',
      },
      {
        prompt: 'Mục đích chính của TLB (Translation Lookaside Buffer) trong quản lý bộ nhớ ảo là gì?',
        options: ['Đệm các ánh xạ trang ảo–vật lý để tăng tốc dịch địa chỉ', 'Lưu trữ dữ liệu file trên đĩa cứng', 'Thay thế hoàn toàn RAM', 'Đồng bộ các luồng CPU'],
        correctIndex: 0,
        explanation: 'TLB là bộ nhớ cache tốc độ cao giữ các mục Page Table hay dùng gần đây.',
      },
    ],
    AI_DS: [
      {
        prompt: 'Kỹ thuật Regularization nào đặt một phần trọng số về đúng 0 để tạo mô hình thưa?',
        options: ['L1 Regularization (Lasso)', 'L2 Regularization (Ridge)', 'Batch Normalization', 'Max Pooling'],
        correctIndex: 0,
        explanation: 'Phạt chuẩn L1 có xu hướng đưa các trọng số ít quan trọng về đúng 0.',
      },
      {
        prompt: 'Trong RAG, bước tìm kiếm vector tương đồng thường được kết hợp với bước nào để tăng độ chính xác top-k?',
        options: ['Reranking (tái xếp hạng ngữ nghĩa)', 'Tokenization ngẫu nhiên', 'Xoá stop-words khỏi prompt', 'Tăng temperature lên 2.0'],
        correctIndex: 0,
        explanation: 'Reranker đánh giá sâu cặp query–passage để sắp xếp lại kết quả chính xác hơn.',
      },
    ],
    WEB_CLOUD: [
      {
        prompt: 'Thuộc tính cookie nào ngăn JavaScript phía trình duyệt đọc cookie qua document.cookie?',
        options: ['HttpOnly', 'Secure', 'Path=/', 'Max-Age'],
        correctIndex: 0,
        explanation: 'Cờ HttpOnly bảo vệ token trong cookie trước các cuộc tấn công XSS đọc trực tiếp từ JS.',
      },
      {
        prompt: 'Idempotency-Key trong REST API POST dùng để giải quyết vấn đề gì?',
        options: ['Tránh thực thi trùng lặp khi client retry cùng một yêu cầu', 'Nén payload JSON', 'Thay thế xác thực JWT', 'Tăng số kết nối đồng thời'],
        correctIndex: 0,
        explanation: 'Idempotency-Key giúp server nhận diện request lặp lại và trả về kết quả đã xử lý trước đó.',
      },
    ],
  };

  const drafts: GeminiQuestionDraft[] = [];
  for (let i = 0; i < count; i++) {
    const topic = poolTopics[i % poolTopics.length];
    const bank = templatesByTopic[topic] ?? templatesByTopic.CTDL;
    const item = bank[Math.floor(i / poolTopics.length) % bank.length];
    drafts.push({
      topic,
      level,
      difficulty,
      prompt: `[${TOPIC_LABELS[topic]} · Câu ${i + 1}] ${item.prompt} (Mục tiêu: ${goal.slice(0, 60)})`,
      code: item.code ?? null,
      options: item.options,
      correctIndex: item.correctIndex,
      explanation: item.explanation,
      tags: ['gemini-generated', topic.toLowerCase()],
      estimatedTimeSec: 45,
    });
  }
  return drafts;
}

function sanitizeGeminiPracticeDrafts(
  rawQuestions: unknown,
  fallbackTopics: ResourceTopic[],
  fallbackLevel: QuestionLevel,
  goal: string,
  targetCount: number
): GeminiQuestionDraft[] {
  const defaultTopic = fallbackTopics[0] ?? ResourceTopic.CTDL;
  const parsed: GeminiQuestionDraft[] = [];

  if (Array.isArray(rawQuestions)) {
    for (const raw of rawQuestions) {
      if (!raw || typeof raw !== 'object') continue;
      const q = raw as any;
      const prompt = typeof q.prompt === 'string' ? q.prompt.trim() : '';
      const options = Array.isArray(q.options)
        ? q.options.map((o: unknown) => String(o ?? '').trim()).filter(Boolean).slice(0, 6)
        : [];
      if (!prompt || options.length < 2) continue;

      const rawTopic = String(q.topic || '').trim().toUpperCase();
      const topic = VALID_TOPICS.has(rawTopic) ? (rawTopic as ResourceTopic) : defaultTopic;

      const rawLevel = String(q.level || '').trim().toUpperCase();
      const level = VALID_LEVELS.has(rawLevel) ? (rawLevel as QuestionLevel) : fallbackLevel;

      const rawDiff = String(q.difficulty || '').trim().toUpperCase();
      const difficulty = VALID_DIFFICULTIES.has(rawDiff)
        ? (rawDiff as QuestionDifficulty)
        : level === QuestionLevel.CO_BAN
          ? QuestionDifficulty.EASY
          : level === QuestionLevel.NANG_CAO
            ? QuestionDifficulty.HARD
            : QuestionDifficulty.MEDIUM;

      const rawCorrect = Math.trunc(Number(q.correctIndex));
      const correctIndex =
        Number.isFinite(rawCorrect) && rawCorrect >= 0 && rawCorrect < options.length
          ? rawCorrect
          : 0;

      const tags = Array.isArray(q.tags)
        ? q.tags.map((t: unknown) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 4)
        : [topic.toLowerCase()];
      if (!tags.includes('gemini-generated')) {
        tags.push('gemini-generated');
      }

      parsed.push({
        topic,
        level,
        difficulty,
        prompt,
        code: typeof q.code === 'string' && q.code.trim() ? q.code : null,
        options,
        correctIndex,
        explanation:
          typeof q.explanation === 'string' && q.explanation.trim()
            ? q.explanation.trim()
            : 'Xem lại kiến thức trọng tâm liên quan đến câu hỏi này.',
        tags,
        estimatedTimeSec: Math.min(180, Math.max(20, Math.round(Number(q.estimatedTimeSec) || 45))),
      });
    }
  }

  if (parsed.length === 0) {
    throw new Error('Gemini output contained 0 valid practice questions');
  }

  const sliced = parsed.slice(0, targetCount);
  if (sliced.length < targetCount) {
    const pad = buildFallbackPracticeDrafts(
      fallbackTopics,
      fallbackLevel,
      goal,
      targetCount - sliced.length
    );
    return [...sliced, ...pad];
  }
  return sliced;
}

export interface ListQuestionsFilter {
  topic?: ResourceTopic;
  level?: QuestionLevel;
  difficulty?: QuestionDifficulty;
  type?: QuestionType;
  tag?: string;
  limit?: number;
}

export interface ListAttemptsFilter {
  topic?: ResourceTopic;
  limit?: number;
  cursor?: string;
}

export class PracticeService {
  static async getPracticeQuota(userId: string, plan: PlanTier): Promise<PracticeQuotaSnapshot> {
    const usage = await getQuotaUsage('practice_questions', userId, plan);
    return {
      feature: 'practice_questions',
      plan,
      used: usage.used,
      limit: usage.limit,
      remaining: usage.remaining,
      isUnlimited: plan === 'PREMIUM' || usage.limit >= PREMIUM_AI_QUOTA_PER_DAY,
    };
  }

  static async startTopicPracticeSet(
    userId: string,
    plan: PlanTier,
    input: StartTopicPracticeSetRequest
  ): Promise<StartTopicPracticeSetResponse> {
    let widened = false;
    let questions = await PracticeService.listQuestions({
      topic: input.topic as ResourceTopic,
      level: input.level as QuestionLevel | undefined,
      type: input.type as QuestionType | undefined,
      limit: input.count,
    });

    if (questions.length === 0) {
      const widenedQuestions = await PracticeService.listQuestions({
        topic: input.topic as ResourceTopic,
        limit: input.count,
      });
      if (widenedQuestions.length > 0) {
        questions = widenedQuestions;
        widened = true;
      }
    }

    if (questions.length === 0) {
      const quota = await PracticeService.getPracticeQuota(userId, plan);
      return { questions: [], widened: false, quota };
    }

    const quotaRes = await consumeQuotaUnits(
      'practice_questions',
      userId,
      plan,
      questions.length
    );

    if (!quotaRes.allowed) {
      throw {
        status: 429,
        code: 'QUOTA_EXCEEDED',
        message: `Bạn chỉ còn ${quotaRes.remaining}/${quotaRes.limit} câu hỏi luyện tập miễn phí hôm nay (cần ${questions.length} câu). Hãy giảm số câu hoặc nâng cấp Premium.`,
        details: {
          feature: 'practice_questions',
          plan,
          used: quotaRes.used,
          limit: quotaRes.limit,
          remaining: quotaRes.remaining,
        },
      };
    }

    return {
      questions,
      widened,
      quota: {
        feature: 'practice_questions',
        plan,
        used: quotaRes.used,
        limit: quotaRes.limit,
        remaining: quotaRes.remaining,
        isUnlimited: plan === 'PREMIUM' || quotaRes.limit >= PREMIUM_AI_QUOTA_PER_DAY,
      },
    };
  }

  /**
   * Lấy danh sách câu hỏi APPROVED từ ngân hàng câu hỏi.
   * Tuyệt đối KHÔNG trả về correctIndex và explanation trước khi nộp bài.
   */
  static async listQuestions(filter: ListQuestionsFilter = {}): Promise<PracticeQuestionItem[]> {
    const take = Math.min(Math.max(filter.limit ?? 20, 1), 50);

    const rows = await prisma.question.findMany({
      where: {
        status: QuestionStatus.APPROVED,
        ...(filter.topic ? { topic: filter.topic } : {}),
        ...(filter.level ? { level: filter.level } : {}),
        ...(filter.difficulty ? { difficulty: filter.difficulty } : {}),
        ...(filter.type ? { type: filter.type } : {}),
        ...(filter.tag ? { tags: { has: filter.tag.toLowerCase() } } : {}),
      },
      select: {
        id: true,
        topic: true,
        level: true,
        type: true,
        difficulty: true,
        prompt: true,
        code: true,
        options: true,
        tags: true,
        estimatedTimeSec: true,
      },
      orderBy: [{ topic: 'asc' }, { id: 'asc' }],
      take,
    });

    return rows.map((q) => ({
      id: q.id,
      topic: q.topic,
      level: q.level,
      type: q.type,
      difficulty: q.difficulty,
      difficultyLabel: QUESTION_DIFFICULTY_LABELS[q.difficulty],
      prompt: q.prompt,
      code: q.code,
      options: Array.isArray(q.options) ? (q.options as string[]) : [],
      tags: q.tags,
      estimatedTimeSec: q.estimatedTimeSec,
    }));
  }

  /**
   * Dùng Google Gemini sinh bộ câu hỏi trắc nghiệm mới (mặc định 10 câu) theo mục tiêu & chủ đề.
   * Lưu vào bảng questions với status=ARCHIVED + tag 'gemini-generated' để không làm sai lệch ngân hàng APPROVED,
   * đồng thời vẫn cho phép chấm điểm phía server và cập nhật SkillProfile qua /practice/attempts.
   */
  static async generateGeminiSet(
    userId: string,
    input: GenerateGeminiPracticeSetInput
  ): Promise<GeneratedGeminiPracticeSetResult> {
    const startTime = Date.now();
    const targetCount = Math.min(Math.max(input.count ?? 10, 5), 15);
    const level = input.level ?? QuestionLevel.TRUNG_BINH;

    const skillProfiles = await prisma.skillProfile.findMany({
      where: { userId },
      select: { topic: true, accuracy: true, weak: true },
    });

    const weakTopics = skillProfiles
      .filter((s) => s.weak && VALID_TOPICS.has(s.topic))
      .map((s) => s.topic as ResourceTopic);

    const targetTopics: ResourceTopic[] =
      input.topics && input.topics.length > 0
        ? input.topics
        : weakTopics.length > 0
          ? weakTopics
          : [ResourceTopic.CTDL, ResourceTopic.CSDL, ResourceTopic.HDH];

    const prompt = `
Bạn là chuyên gia ra đề CNTT đại học cho nền tảng DevStudy Hub.
Hãy tạo ĐÚNG ${targetCount} câu hỏi trắc nghiệm (MCQ) HOÀN TOÀN MỚI bằng tiếng Việt phục vụ mục tiêu ôn tập sau:
- Mục tiêu sinh viên: "${input.goal}"
- Trình độ mục tiêu: ${level}
- Các chủ đề ưu tiên (chọn giá trị topic thuộc danh sách enum sau):
${targetTopics.map((t) => `  - ${t}: ${TOPIC_LABELS[t]}`).join('\n')}
- Hồ sơ năng lực hiện tại của sinh viên:
${skillProfiles.length > 0 ? skillProfiles.map((s) => `  - ${s.topic}: ${s.accuracy}% (${s.weak ? 'YẾU' : 'TỐT'})`).join('\n') : '  - Chưa có dữ liệu'}

Yêu cầu nghiêm ngặt:
1. Sinh chính xác ${targetCount} câu hỏi mới, rõ ràng, chuẩn kiến thức đại học CNTT, tránh lặp ý nhau.
2. Mỗi câu phải có "topic" thuộc một trong các mã: CTDL, OOP, CSDL, MANG, HDH, AI_DS, WEB_CLOUD.
3. Mỗi câu phải có đúng 4 phương án trả lời ("options"), "correctIndex" (0..3) và "explanation" giải thích súc tích tại sao đáp án đó đúng.
4. Nếu câu hỏi liên quan code/SQL/C++/Python/Java, thêm trường "code" (chuỗi code ngắn) hoặc để null nếu không cần.
5. Trả về ĐÚNG JSON với cấu trúc:
{
  "rationale": "Lý do ngắn gọn về cách bố trí bộ ${targetCount} câu hỏi này",
  "questions": [
    {
      "topic": "${targetTopics[0]}",
      "level": "${level}",
      "difficulty": "MEDIUM",
      "prompt": "Nội dung câu hỏi",
      "code": null,
      "options": ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],
      "correctIndex": 0,
      "explanation": "Giải thích đáp án đúng",
      "tags": ["tu-khoa-1", "tu-khoa-2"],
      "estimatedTimeSec": 45
    }
  ]
}
`;

    const geminiResult = await generateGeminiJsonWithFallback(prompt, 0.4, (parsed) => {
      const questions = sanitizeGeminiPracticeDrafts(
        parsed?.questions,
        targetTopics,
        level,
        input.goal,
        targetCount
      );
      const rationale =
        typeof parsed?.rationale === 'string' && parsed.rationale.trim()
          ? parsed.rationale.trim()
          : `Bộ ${targetCount} câu hỏi mới được Google Gemini tạo riêng theo mục tiêu "${input.goal}".`;
      return { questions, rationale };
    });

    const source: 'llm' | 'rule_based' = geminiResult ? 'llm' : 'rule_based';
    const modelName = geminiResult?.modelName ?? (env.GEMINI_MODEL || 'gemini-3.1-flash-lite');
    const drafts = geminiResult
      ? geminiResult.data.questions
      : buildFallbackPracticeDrafts(targetTopics, level, input.goal, targetCount);
    const rationale = geminiResult
      ? geminiResult.data.rationale
      : `Bộ ${targetCount} câu hỏi ôn tập được tạo tự động (chế độ dự phòng) cho mục tiêu "${input.goal}".`;

    const createdQuestions = await prisma.$transaction(async (tx) => {
      const created = [];
      for (const d of drafts) {
        const q = await tx.question.create({
          data: {
            topic: d.topic,
            level: d.level,
            type: QuestionType.MCQ,
            difficulty: d.difficulty,
            prompt: d.prompt,
            code: d.code,
            options: d.options,
            correctIndex: d.correctIndex,
            explanation: d.explanation,
            tags: d.tags,
            status: QuestionStatus.ARCHIVED,
            estimatedTimeSec: d.estimatedTimeSec,
            authorId: userId,
          },
          select: {
            id: true,
            topic: true,
            level: true,
            type: true,
            difficulty: true,
            prompt: true,
            code: true,
            options: true,
            tags: true,
            estimatedTimeSec: true,
          },
        });
        created.push(q);
      }

      await tx.aiUsage.create({
        data: {
          userId,
          feature: 'practice_gemini_set',
          modelName,
          promptTokens: geminiResult?.promptTokens ?? 0,
          completionTokens: geminiResult?.completionTokens ?? 0,
          latencyMs: Date.now() - startTime,
        },
      });

      return created;
    });

    return {
      setId: `gemini-${Date.now()}`,
      goal: input.goal,
      source,
      modelName,
      rationale,
      questions: createdQuestions.map((q) => ({
        id: q.id,
        topic: q.topic,
        level: q.level,
        type: q.type,
        difficulty: q.difficulty,
        difficultyLabel: QUESTION_DIFFICULTY_LABELS[q.difficulty],
        prompt: q.prompt,
        code: q.code,
        options: Array.isArray(q.options) ? (q.options as string[]) : [],
        tags: q.tags,
        estimatedTimeSec: q.estimatedTimeSec,
      })),
    };
  }

  /**
   * Nộp bài luyện tập: chấm điểm phía server, lưu practice_attempts + practice_answers,
   * cập nhật skill_profiles trong cùng transaction, và phát event attempt.completed.
   */
  static async submitAttempt(
    userId: string,
    input: SubmitPracticeAttemptRequest
  ): Promise<SubmitPracticeAttemptResponse> {
    const questionIds = input.answers.map((a) => a.questionId);

    const questions = await prisma.question.findMany({
      where: {
        id: { in: questionIds },
        OR: [
          { status: QuestionStatus.APPROVED },
          {
            status: QuestionStatus.ARCHIVED,
            authorId: userId,
            tags: { has: 'gemini-generated' },
          },
        ],
      },
    });

    const questionMap = new Map(questions.map((q) => [q.id, q]));
    const invalidIds = questionIds.filter((id) => !questionMap.has(id));
    if (invalidIds.length > 0) {
      throw {
        status: 400,
        code: 'INVALID_QUESTION_IDS',
        message: 'Có câu hỏi không tồn tại hoặc chưa được phê duyệt',
        details: { invalidIds },
      };
    }

    const submittedAt = new Date();
    const gradedRows: Array<{
      question: (typeof questions)[number];
      options: string[];
      selectedIndex: number | null;
      isCorrect: boolean;
      timeSpentMs: number;
    }> = [];

    for (const ans of input.answers) {
      const q = questionMap.get(ans.questionId)!;
      const options = Array.isArray(q.options) ? (q.options as string[]) : [];
      const selectedIndex =
        ans.selectedIndex === undefined || ans.selectedIndex === null ? null : ans.selectedIndex;

      if (selectedIndex !== null && (selectedIndex < 0 || selectedIndex >= options.length)) {
        throw {
          status: 400,
          code: 'INVALID_ANSWER_INDEX',
          message: `Lựa chọn cho câu hỏi ${q.id} vượt ngoài phạm vi đáp án`,
          details: { questionId: q.id, selectedIndex, optionCount: options.length },
        };
      }

      const isCorrect = selectedIndex !== null && selectedIndex === q.correctIndex;
      gradedRows.push({
        question: q,
        options,
        selectedIndex,
        isCorrect,
        timeSpentMs: ans.timeSpentMs ?? 0,
      });
    }

    const totalQuestions = gradedRows.length;
    const correctCount = gradedRows.filter((r) => r.isCorrect).length;
    const score = Math.round((correctCount / totalQuestions) * 100);
    const totalAnswerTimeMs = gradedRows.reduce((acc, r) => acc + r.timeSpentMs, 0);
    const durationMs = input.durationMs ?? totalAnswerTimeMs;
    const startedAt = input.startedAt ? new Date(input.startedAt) : null;

    const distinctTopics = [...new Set(gradedRows.map((r) => r.question.topic))];
    const attemptTopic: ResourceTopic | null =
      (input.topic as ResourceTopic | undefined) ??
      (distinctTopics.length === 1 ? distinctTopics[0] : null);

    // Nhóm thống kê theo chủ đề để cập nhật SkillProfile
    const topicStats = new Map<ResourceTopic, { total: number; correct: number }>();
    for (const r of gradedRows) {
      const stat = topicStats.get(r.question.topic) ?? { total: 0, correct: 0 };
      stat.total += 1;
      if (r.isCorrect) stat.correct += 1;
      topicStats.set(r.question.topic, stat);
    }

    const { attempt, updatedSkillProfiles } = await prisma.$transaction(async (tx) => {
      const createdAttempt = await tx.practiceAttempt.create({
        data: {
          userId,
          practiceSetId: input.practiceSetId ?? null,
          topic: attemptTopic,
          totalQuestions,
          correctCount,
          score,
          durationMs,
          startedAt,
          submittedAt,
          answers: {
            create: gradedRows.map((r) => ({
              userId,
              questionId: r.question.id,
              topic: r.question.topic,
              difficulty: r.question.difficulty,
              selectedIndex: r.selectedIndex,
              isCorrect: r.isCorrect,
              timeSpentMs: r.timeSpentMs,
              answeredAt: submittedAt,
            })),
          },
        },
      });

      const updatedProfiles: SkillProfile[] = [];
      for (const [topic, stat] of topicStats.entries()) {
        const existing = await tx.skillProfile.findUnique({
          where: { userId_topic: { userId, topic } },
        });

        const prevAnswered = existing?.answered ?? 0;
        const prevCorrect = existing
          ? Math.round((existing.accuracy * existing.answered) / 100)
          : 0;
        const newAnswered = prevAnswered + stat.total;
        const newCorrect = prevCorrect + stat.correct;
        const newAccuracy = Math.round((newCorrect / newAnswered) * 100);
        const weak = newAccuracy < 70;

        const upserted = await tx.skillProfile.upsert({
          where: { userId_topic: { userId, topic } },
          update: {
            answered: newAnswered,
            accuracy: newAccuracy,
            weak,
          },
          create: {
            userId,
            topic,
            answered: newAnswered,
            accuracy: newAccuracy,
            weak,
          },
        });

        updatedProfiles.push({
          topic: upserted.topic as SkillProfile['topic'],
          accuracy: upserted.accuracy,
          answered: upserted.answered,
          weak: upserted.weak,
        });
      }

      return { attempt: createdAttempt, updatedSkillProfiles: updatedProfiles };
    });

    coreEventBus.emit('attempt.completed', {
      userId,
      attemptId: attempt.id,
      practiceSetId: attempt.practiceSetId,
      topic: attempt.topic,
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      score: attempt.score,
      answeredAt: attempt.submittedAt.toISOString(),
    });

    const answersResponse: PracticeAnswerGraded[] = gradedRows.map((r) => ({
      questionId: r.question.id,
      topic: r.question.topic,
      difficulty: r.question.difficulty,
      prompt: r.question.prompt,
      code: r.question.code,
      options: r.options,
      selectedIndex: r.selectedIndex,
      correctIndex: r.question.correctIndex,
      isCorrect: r.isCorrect,
      explanation: r.question.explanation,
      timeSpentMs: r.timeSpentMs,
      answeredAt: submittedAt.toISOString(),
    }));

    return {
      attempt: this.formatAttemptSummary(attempt),
      answers: answersResponse,
      updatedSkillProfiles,
    };
  }

  /**
   * Lịch sử lượt làm bài của chính người dùng hiện tại.
   */
  static async listAttempts(
    userId: string,
    filter: ListAttemptsFilter = {}
  ): Promise<{ items: PracticeAttemptSummary[]; hasNext: boolean; nextCursor?: string }> {
    const take = Math.min(Math.max(filter.limit ?? 20, 1), 50);

    const rows = await prisma.practiceAttempt.findMany({
      where: {
        userId,
        ...(filter.topic ? { topic: filter.topic } : {}),
      },
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    });

    const hasNext = rows.length > take;
    const sliced = hasNext ? rows.slice(0, take) : rows;
    const nextCursor = hasNext ? sliced[sliced.length - 1]?.id : undefined;

    return {
      items: sliced.map((a) => this.formatAttemptSummary(a)),
      hasNext,
      nextCursor,
    };
  }

  /**
   * Chi tiết 1 lượt làm bài (chỉ chủ sở hữu mới xem được).
   */
  static async getAttemptById(userId: string, attemptId: string) {
    const attempt = await prisma.practiceAttempt.findFirst({
      where: { id: attemptId, userId },
      include: {
        answers: {
          orderBy: { id: 'asc' },
          include: { question: true },
        },
      },
    });

    if (!attempt) {
      throw {
        status: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Không tìm thấy lượt làm bài luyện tập',
      };
    }

    const answers: PracticeAnswerGraded[] = attempt.answers.map((a) => ({
      questionId: a.questionId,
      topic: a.topic,
      difficulty: a.difficulty,
      prompt: a.question.prompt,
      code: a.question.code,
      options: Array.isArray(a.question.options) ? (a.question.options as string[]) : [],
      selectedIndex: a.selectedIndex,
      correctIndex: a.question.correctIndex,
      isCorrect: a.isCorrect,
      explanation: a.question.explanation,
      timeSpentMs: a.timeSpentMs,
      answeredAt: a.answeredAt.toISOString(),
    }));

    return {
      attempt: this.formatAttemptSummary(attempt),
      answers,
    };
  }

  /**
   * Lấy SkillProfile của người dùng hiện tại.
   */
  static async getSkillProfiles(userId: string): Promise<SkillProfile[]> {
    const rows = await prisma.skillProfile.findMany({
      where: { userId },
      orderBy: { topic: 'asc' },
    });

    return rows.map((r) => ({
      topic: r.topic as SkillProfile['topic'],
      accuracy: r.accuracy,
      answered: r.answered,
      weak: r.weak,
    }));
  }

  private static formatAttemptSummary(attempt: {
    id: string;
    practiceSetId: string | null;
    topic: ResourceTopic | null;
    totalQuestions: number;
    correctCount: number;
    score: number;
    durationMs: number;
    startedAt: Date | null;
    submittedAt: Date;
  }): PracticeAttemptSummary {
    return {
      id: attempt.id,
      practiceSetId: attempt.practiceSetId,
      topic: attempt.topic,
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      score: attempt.score,
      durationMs: attempt.durationMs,
      startedAt: attempt.startedAt ? attempt.startedAt.toISOString() : null,
      submittedAt: attempt.submittedAt.toISOString(),
    };
  }
}
