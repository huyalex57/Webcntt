import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export function cleanJson(text: string): string {
  if (!text) return '{}';
  let cleaned = text.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }
  return cleaned.trim();
}

export function scrubGeminiSecret(message: string, secret: string): string {
  let out = message || 'Unknown error';
  if (secret && secret.length >= 4) {
    out = out.split(secret).join('[REDACTED]');
  }
  return out.replace(/key=[^&\s]+/gi, 'key=[REDACTED]');
}

export function getGeminiCandidateModels(primaryModel: string): string[] {
  const fallbacks = (env.GEMINI_FALLBACK_MODELS || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  return Array.from(new Set([primaryModel, ...fallbacks].filter(Boolean)));
}

export async function callGeminiJson(model: string, prompt: string, temperature: number): Promise<any> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${env.GEMINI_API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature,
        },
      }),
      signal: AbortSignal.timeout(env.GEMINI_TIMEOUT_MS),
    }
  );

  if (!response.ok) {
    throw new Error(`Gemini API error (${model}): ${response.statusText} (${response.status})`);
  }

  return response.json();
}

export interface GeminiJsonSuccess<T> {
  data: T;
  modelName: string;
  promptTokens: number;
  completionTokens: number;
}

/**
 * Calls Google Gemini across primary + fallback models, parses & validates JSON with `parsePayload`.
 * Returns `null` if `GEMINI_API_KEY` is empty or all candidate models fail.
 */
export async function generateGeminiJsonWithFallback<T>(
  prompt: string,
  temperature: number,
  parsePayload: (parsed: any, modelName: string) => T
): Promise<GeminiJsonSuccess<T> | null> {
  const primaryModel = env.GEMINI_MODEL || 'gemini-4-hydrogen-medium';
  if (!env.GEMINI_API_KEY) {
    return null;
  }

  for (const candidateModel of getGeminiCandidateModels(primaryModel)) {
    try {
      const resJson: any = await callGeminiJson(candidateModel, prompt, temperature);
      const rawText = resJson.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = JSON.parse(cleanJson(rawText));
      const data = parsePayload(parsed, candidateModel);

      return {
        data,
        modelName: candidateModel,
        promptTokens: resJson.usageMetadata?.promptTokenCount || 600,
        completionTokens: resJson.usageMetadata?.candidatesTokenCount || 1100,
      };
    } catch (err: any) {
      logger.warn(
        `Gemini call failed for ${candidateModel} (${scrubGeminiSecret(err?.message || '', env.GEMINI_API_KEY)}).`
      );
    }
  }

  return null;
}
