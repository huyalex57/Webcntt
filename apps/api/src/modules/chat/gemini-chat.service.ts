import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { getGeminiCandidateModels, scrubGeminiSecret } from '../../utils/gemini-client.js';

export interface ChatHistoryTurn {
  role: 'USER' | 'ASSISTANT';
  content: string;
}

export interface EnrichedChatContext {
  path: string;
  pageTitle?: string;
  entityType?: 'COURSE' | 'RESOURCE';
  entityTitle?: string;
  entitySummary?: string;
}

export interface GeminiChatGenerateInput {
  userMessage: string;
  history: ChatHistoryTurn[];
  previousInteractionId?: string | null;
  context?: EnrichedChatContext | null;
  userRole?: string;
}

export interface GeminiChatGenerateResult {
  replyText: string;
  modelName: string;
  interactionId: string | null;
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
}

export interface InteractionsCreateRequest {
  model: string;
  input: string;
  system_instruction?: string;
  previous_interaction_id?: string;
}

export interface InteractionsCreateResponse {
  id?: string;
  output_text?: string;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
  };
}

export type InteractionRunner = (
  params: InteractionsCreateRequest,
  timeoutMs: number
) => Promise<InteractionsCreateResponse>;

const DEPRECATED_MODEL_RE = /^gemini-(?:1\.5|2\.0|2\.5)-/i;
const MAX_HISTORY_TURNS = 12;
const MAX_HISTORY_TURN_CHARS = 1600;

let customRunner: InteractionRunner | null = null;

export function normalizeChatModel(rawModel: string): string {
  const trimmed = rawModel.trim();
  if (!trimmed) return 'gemini-4-hydrogen';
  if (trimmed.toLowerCase() === 'gemini-4-hydrogen-medium') {
    return 'gemini-4-hydrogen';
  }
  if (DEPRECATED_MODEL_RE.test(trimmed)) {
    return 'gemini-4-hydrogen';
  }
  return trimmed;
}

export function getChatCandidateModels(): string[] {
  const rawModels = getGeminiCandidateModels(env.GEMINI_MODEL || 'gemini-4-hydrogen');
  const normalized = rawModels.map(normalizeChatModel);
  return Array.from(
    new Set([...normalized, 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'].filter(Boolean))
  );
}

function buildSystemInstruction(context?: EnrichedChatContext | null, userRole?: string): string {
  const lines: string[] = [
    'Bạn là Trợ lý AI Gemini tích hợp trong nền tảng học tập công nghệ thông tin DevStudy Hub.',
    'Nhiệm vụ: hỗ trợ sinh viên và người học CNTT giải thích khái niệm (CTDL&GT, OOP, CSDL, Mạng máy tính, Hệ điều hành, AI/DS, Lập trình Web & Cloud), phân tích/gợi ý sửa lỗi code, giải thích bài tập và định hướng lộ trình học.',
    'Nguyên tắc trình bày:',
    '- Trả lời bằng tiếng Việt rõ ràng, mạch lạc, thân thiện và chính xác về mặt học thuật.',
    '- Định dạng bằng Markdown sạch: dùng tiêu đề nhỏ, danh sách gạch đầu dòng, in đậm ý chính.',
    '- Khi có mã nguồn, luôn bọc trong khối code có tên ngôn ngữ (ví dụ ```python, ```cpp, ```sql, ```typescript).',
    '- Khuyến khích tư duy hiểu bản chất; không bịa đặt thông tin không chắc chắn.',
  ];

  if (userRole) {
    lines.push(`Vai trò người dùng hiện tại trên nền tảng: ${userRole}.`);
  }

  if (context?.path) {
    const contextParts = [`Trang hiện tại người dùng đang xem: ${context.path}`];
    if (context.pageTitle) {
      contextParts.push(`Tiêu đề trang: ${context.pageTitle}`);
    }
    if (context.entityType && context.entityTitle) {
      const entityLabel = context.entityType === 'COURSE' ? 'Khoá học đang mở' : 'Tài liệu đang mở';
      contextParts.push(`${entityLabel}: ${context.entityTitle}`);
      if (context.entitySummary) {
        contextParts.push(`Mô tả ngắn: ${context.entitySummary}`);
      }
    }
    lines.push(contextParts.join(' | '));
  }

  return lines.join('\n');
}

function buildInputWithHistory(history: ChatHistoryTurn[], userMessage: string): string {
  if (!history.length) {
    return userMessage;
  }

  const recentTurns = history.slice(-MAX_HISTORY_TURNS);
  const formattedHistory = recentTurns
    .map((turn) => {
      const speaker = turn.role === 'USER' ? 'Người dùng' : 'Trợ lý';
      const content =
        turn.content.length > MAX_HISTORY_TURN_CHARS
          ? `${turn.content.slice(0, MAX_HISTORY_TURN_CHARS)}…`
          : turn.content;
      return `${speaker}: ${content}`;
    })
    .join('\n\n');

  return [
    'Dưới đây là ngữ cảnh các lượt trò chuyện gần nhất của cuộc hội thoại này:',
    formattedHistory,
    '---',
    `Câu hỏi mới của người dùng:\n${userMessage}`,
  ].join('\n\n');
}

function extractOutputText(interaction: InteractionsCreateResponse): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }

  if (Array.isArray(interaction.steps)) {
    const chunks: string[] = [];
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const item of step.content) {
          if (item?.type === 'text' && typeof item.text === 'string') {
            chunks.push(item.text);
          }
        }
      }
    }
    const combined = chunks.join('').trim();
    if (combined) return combined;
  }

  return '';
}

function buildOfflineFallbackReply(input: GeminiChatGenerateInput): string {
  const q = input.userMessage.trim();
  const lower = q.toLowerCase();
  const contextNote = input.context?.entityTitle
    ? `\n\n> Ngữ cảnh hiện tại: **${input.context.entityTitle}** (\`${input.context.path}\`)`
    : '';

  if (/(code|sql|python|c\+\+|cpp|java|react|typescript|thuật toán|binary search|big-o)/i.test(lower)) {
    return [
      `Mình đã nhận được câu hỏi của bạn về: **${q.slice(0, 120)}**.`,
      '',
      'Dưới đây là gợi ý mẫu giúp bạn tiếp cận nhanh:',
      '',
      '```python',
      'def binary_search(nums: list[int], target: int) -> int:',
      '    left, right = 0, len(nums) - 1',
      '    while left <= right:',
      '        mid = left + (right - left) // 2',
      '        if nums[mid] == target:',
      '            return mid',
      '        if nums[mid] < target:',
      '            left = mid + 1',
      '        else:',
      '            right = mid - 1',
      '    return -1',
      '```',
      '',
      '- **Độ phức tạp thời gian:** `O(log n)` trên mảng đã sắp xếp.',
      '- **Độ phức tạp không gian:** `O(1)` khi cài đặt vòng lặp.',
      contextNote,
      '',
      '*(Chế độ phản hồi cục bộ — cấu hình `GEMINI_API_KEY` để kích hoạt đầy đủ Gemini AI.)*',
    ]
      .filter((line) => line !== undefined)
      .join('\n')
      .trim();
  }

  return [
    `Xin chào! Mình là **Trợ lý AI Gemini** trên **DevStudy Hub**.`,
    '',
    `Bạn vừa hỏi: *"${q.slice(0, 180)}"*`,
    '',
    '### Gợi ý hướng tiếp cận',
    '- **Nắm bản chất lý thuyết:** Xác định định nghĩa cốt lõi, điều kiện áp dụng và trade-off.',
    '- **Thực hành ngay:** Thử viết ví dụ tối thiểu trên **Code Playground** hoặc luyện câu hỏi ở mục **Luyện AI**.',
    '- **Đặt câu hỏi sâu hơn:** Bạn có thể dán đoạn code lỗi hoặc nêu rõ môn học (CTDL, CSDL, HĐH, Mạng, Web) để mình phân tích từng bước.',
    contextNote,
    '',
    '*(Chế độ phản hồi cục bộ — cấu hình `GEMINI_API_KEY` để kích hoạt đầy đủ Gemini AI.)*',
  ]
    .join('\n')
    .trim();
}

async function defaultInteractionRunner(
  params: InteractionsCreateRequest,
  timeoutMs: number
): Promise<InteractionsCreateResponse> {
  const client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const requestPromise = client.interactions.create({
      model: params.model,
      input: params.input,
      ...(params.system_instruction ? { system_instruction: params.system_instruction } : {}),
      ...(params.previous_interaction_id
        ? { previous_interaction_id: params.previous_interaction_id }
        : {}),
    } as any);

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Gemini Interactions API timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    return (await Promise.race([requestPromise, timeoutPromise])) as InteractionsCreateResponse;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export class GeminiChatService {
  /**
   * Allows tests to inject a deterministic runner without hitting the real Gemini API.
   */
  static setInteractionRunner(runner: InteractionRunner | null): void {
    customRunner = runner;
  }

  static async generateReply(input: GeminiChatGenerateInput): Promise<GeminiChatGenerateResult> {
    const startedAt = Date.now();
    const apiKey = (env.GEMINI_API_KEY || '').trim();

    if (!apiKey && !customRunner) {
      const replyText = buildOfflineFallbackReply(input);
      return {
        replyText,
        modelName: 'offline-fallback',
        interactionId: null,
        promptTokens: Math.max(20, Math.ceil(input.userMessage.length / 4)),
        completionTokens: Math.max(40, Math.ceil(replyText.length / 4)),
        latencyMs: Math.max(1, Date.now() - startedAt),
      };
    }

    const runner = customRunner ?? defaultInteractionRunner;
    const systemInstruction = buildSystemInstruction(input.context, input.userRole);
    const candidateModels = getChatCandidateModels();
    const timeoutMs = env.GEMINI_TIMEOUT_MS || 25000;

    for (let i = 0; i < candidateModels.length; i++) {
      const model = candidateModels[i];

      // On the primary model, attempt server-side conversation chaining first when available.
      if (i === 0 && input.previousInteractionId) {
        try {
          const interaction = await runner(
            {
              model,
              input: input.userMessage,
              system_instruction: systemInstruction,
              previous_interaction_id: input.previousInteractionId,
            },
            timeoutMs
          );
          const replyText = extractOutputText(interaction);
          if (replyText) {
            return {
              replyText,
              modelName: model,
              interactionId: interaction.id ?? null,
              promptTokens:
                interaction.usage?.total_input_tokens ??
                Math.max(20, Math.ceil(input.userMessage.length / 4)),
              completionTokens:
                interaction.usage?.total_output_tokens ??
                Math.max(30, Math.ceil(replyText.length / 4)),
              latencyMs: Math.max(1, Date.now() - startedAt),
            };
          }
        } catch (err: any) {
          logger.warn(
            `Gemini chat stateful call failed for ${model} (${scrubGeminiSecret(err?.message || String(err), apiKey)}); retrying with PostgreSQL history context.`
          );
        }
      }

      // Stateless/DB-backed fallback (handles expired interaction IDs, fresh chats, or fallback models)
      try {
        const inputWithHistory = buildInputWithHistory(input.history, input.userMessage);
        const interaction = await runner(
          {
            model,
            input: inputWithHistory,
            system_instruction: systemInstruction,
          },
          timeoutMs
        );
        const replyText = extractOutputText(interaction);
        if (!replyText) {
          throw new Error(`Gemini returned empty output for model ${model}`);
        }

        return {
          replyText,
          modelName: model,
          interactionId: interaction.id ?? null,
          promptTokens:
            interaction.usage?.total_input_tokens ??
            Math.max(20, Math.ceil(inputWithHistory.length / 4)),
          completionTokens:
            interaction.usage?.total_output_tokens ??
            Math.max(30, Math.ceil(replyText.length / 4)),
          latencyMs: Math.max(1, Date.now() - startedAt),
        };
      } catch (err: any) {
        logger.warn(
          `Gemini chat failed for ${model} (${scrubGeminiSecret(err?.message || String(err), apiKey)}).`
        );
      }
    }

    throw {
      status: 502,
      code: 'AI_SERVICE_UNAVAILABLE',
      message:
        'Trợ lý Gemini đang tạm thời gián đoạn kết nối. Lượt hỏi của bạn đã được hoàn lại, vui lòng thử lại sau giây lát.',
    };
  }
}
