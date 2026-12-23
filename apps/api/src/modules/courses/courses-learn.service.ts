import { CodingMode, LessonSubmissionKind, Role, RunStatus } from '@prisma/client';
import type {
  LessonCodeExecutionResponse,
  LessonCodeTestResult,
  RunLessonCodeBody,
  SubmitLessonCodeBody,
  SubmitLessonQuizBody,
  SubmitLessonQuizResponse,
} from '@devstudy/shared';
import { prisma } from '../../config/prisma.js';
import { getS3Object } from '../../config/s3.js';
import { executeInJudge0 } from '../code/judge0.service.js';
import { completeLesson } from './courses.service.js';

export interface StoredCodingTestCase {
  id: string;
  input?: string;
  expectedOutput?: string;
  isHidden?: boolean;
  description?: string;
  // For WEB mode declarative checks
  target?: 'html' | 'css' | 'js' | 'combined';
  mustContain?: string[];
}

const ASSET_MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
  py: 'text/x-python; charset=utf-8',
  sql: 'application/sql; charset=utf-8',
  ts: 'text/typescript; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

function normalizeOutput(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trim();
}

function parseTestCases(raw: unknown): StoredCodingTestCase[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 10).map((item: any, idx) => ({
    id: typeof item?.id === 'string' ? item.id : `tc-${idx + 1}`,
    input: typeof item?.input === 'string' ? item.input : '',
    expectedOutput: typeof item?.expectedOutput === 'string' ? item.expectedOutput : '',
    isHidden: Boolean(item?.isHidden),
    description: typeof item?.description === 'string' ? item.description : undefined,
    target:
      item?.target === 'html' ||
      item?.target === 'css' ||
      item?.target === 'js' ||
      item?.target === 'combined'
        ? item.target
        : undefined,
    mustContain: Array.isArray(item?.mustContain)
      ? item.mustContain.filter((s: unknown): s is string => typeof s === 'string')
      : undefined,
  }));
}

async function resolveLessonWithCourse(courseIdOrSlug: string, lessonId: string) {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    include: {
      section: {
        include: {
          course: { select: { id: true, slug: true } },
        },
      },
      attachments: { orderBy: { orderIndex: 'asc' } },
      quizQuestions: { orderBy: { orderIndex: 'asc' } },
      codingExercise: true,
    },
  });

  const course = lesson?.section.course;
  if (!lesson || !course || (course.id !== courseIdOrSlug && course.slug !== courseIdOrSlug)) {
    throw { status: 404, code: 'LESSON_NOT_FOUND', message: 'Không tìm thấy bài học' };
  }

  return { lesson, courseId: course.id };
}

export async function getLessonAssetStream(
  courseIdOrSlug: string,
  lessonId: string,
  options: { attachmentId?: string; kind?: 'attachment' | 'slide' } = {}
) {
  const { lesson } = await resolveLessonWithCourse(courseIdOrSlug, lessonId);

  let fileKey: string | null = null;
  let externalUrl: string | null = null;
  let fileName = lesson.title;
  let fallbackExt = 'pdf';

  if (options.attachmentId) {
    const att = lesson.attachments.find((a) => a.id === options.attachmentId);
    if (!att) {
      throw { status: 404, code: 'ASSET_NOT_FOUND', message: 'Không tìm thấy tài liệu đính kèm' };
    }
    fileKey = att.fileKey;
    externalUrl = att.fileUrl;
    fileName = att.title;
    fallbackExt = att.fileType.toLowerCase();
  } else if (options.kind === 'slide') {
    fileKey = lesson.slideKey;
    externalUrl = lesson.slideUrl;
    fallbackExt = 'pdf';
  } else {
    fileKey = lesson.attachmentKey ?? lesson.attachments[0]?.fileKey ?? null;
    externalUrl = lesson.attachments[0]?.fileUrl ?? null;
    fileName = lesson.attachments[0]?.title || lesson.title;
    fallbackExt = (lesson.attachments[0]?.fileType || 'pdf').toLowerCase();
  }

  if (fileKey) {
    let s3Obj;
    try {
      s3Obj = await getS3Object(fileKey);
    } catch (err: any) {
      const statusCode = err?.$metadata?.httpStatusCode;
      if (statusCode === 404 || err?.name === 'NoSuchKey' || err?.name === 'NotFound') {
        throw {
          status: 404,
          code: 'FILE_NOT_FOUND',
          message: 'Không tìm thấy tệp bài giảng trong kho lưu trữ',
        };
      }
      throw {
        status: 502,
        code: 'STORAGE_UNAVAILABLE',
        message: 'Không thể đọc tệp bài giảng từ S3/MinIO lúc này',
      };
    }

    const baseName = fileKey.split('/').pop() || fileName;
    const ext = baseName.includes('.') ? baseName.split('.').pop()!.toLowerCase() : fallbackExt;
    const contentType = ASSET_MIME_BY_EXT[ext] || s3Obj.contentType || 'application/octet-stream';

    return {
      isExternal: false as const,
      fileName: baseName,
      ext,
      contentType,
      contentLength: s3Obj.contentLength,
      body: s3Obj.body,
    };
  }

  if (externalUrl) {
    return {
      isExternal: true as const,
      externalUrl,
      fileName,
      ext: fallbackExt,
    };
  }

  throw {
    status: 404,
    code: 'FILE_NOT_FOUND',
    message: 'Bài học này chưa có tệp đính kèm hoặc slide',
  };
}

export async function submitLessonQuiz(
  userId: string,
  userRole: Role,
  courseIdOrSlug: string,
  lessonId: string,
  body: SubmitLessonQuizBody
): Promise<SubmitLessonQuizResponse> {
  const { lesson, courseId } = await resolveLessonWithCourse(courseIdOrSlug, lessonId);

  if (lesson.quizQuestions.length === 0) {
    throw {
      status: 400,
      code: 'QUIZ_NOT_CONFIGURED',
      message: 'Bài học này chưa có câu hỏi trắc nghiệm',
    };
  }

  let correctCount = 0;
  const results = lesson.quizQuestions.map((q) => {
    const selected =
      typeof body.answers[q.id] === 'number' ? body.answers[q.id] : null;
    const isCorrect = selected === q.correctIndex;
    if (isCorrect) correctCount += 1;
    return {
      questionId: q.id,
      selectedIndex: selected,
      correctIndex: q.correctIndex,
      isCorrect,
      explanation: q.explanation,
    };
  });

  const totalQuestions = lesson.quizQuestions.length;
  const score = Math.round((correctCount / totalQuestions) * 100);
  const passed = score >= 70;

  const submission = await prisma.lessonSubmission.create({
    data: {
      userId,
      lessonId,
      kind: LessonSubmissionKind.QUIZ,
      answersJson: body.answers as any,
      passedTests: correctCount,
      totalTests: totalQuestions,
      score,
      passed,
      resultJson: results as any,
    },
  });

  let lessonCompleted = false;
  if (passed) {
    await completeLesson(userId, userRole, courseId, lessonId, true);
    lessonCompleted = true;
  }

  return {
    submissionId: submission.id,
    score,
    correctCount,
    totalQuestions,
    passed,
    lessonCompleted,
    results,
  };
}

async function runAlgorithmTestCases(
  sourceCode: string,
  languageSlug: string,
  testCases: StoredCodingTestCase[],
  timeLimitSec: number,
  memoryLimitKb: number,
  revealHidden: boolean
): Promise<LessonCodeTestResult[]> {
  const lang = await prisma.language.findUnique({ where: { slug: languageSlug } });
  if (!lang || !lang.isActive) {
    throw {
      status: 400,
      code: 'UNSUPPORTED_LANGUAGE',
      message: `Ngôn ngữ lập trình "${languageSlug}" không được hỗ trợ`,
    };
  }

  const results: LessonCodeTestResult[] = [];
  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    const exec = await executeInJudge0({
      sourceCode,
      languageId: lang.judge0Id,
      stdin: tc.input ?? '',
      cpuTimeLimitS: Math.min(Math.max(timeLimitSec, 1), 5),
      wallTimeLimitS: Math.min(Math.max(timeLimitSec + 3, 4), 10),
      memoryLimitKb: Math.min(Math.max(memoryLimitKb, 65536), 524288),
    });

    const expected = normalizeOutput(tc.expectedOutput ?? '');
    const actual = normalizeOutput(exec.stdout ?? '');
    const isOutputMatch = exec.status === RunStatus.AC && actual === expected;
    const status = exec.status === RunStatus.AC ? (isOutputMatch ? 'AC' : 'WA') : exec.status;

    const isHidden = Boolean(tc.isHidden);
    const hideDetails = isHidden && !revealHidden;

    results.push({
      testId: tc.id,
      index: i + 1,
      isHidden,
      description: isHidden ? `Test ẩn #${i + 1}` : tc.description || `Test công khai #${i + 1}`,
      input: hideDetails ? undefined : tc.input,
      expectedOutput: hideDetails ? undefined : tc.expectedOutput,
      actualOutput: hideDetails ? undefined : exec.stdout,
      stderr: hideDetails ? undefined : exec.stderr || undefined,
      compileOutput: exec.compileOutput || undefined,
      status,
      passed: isOutputMatch,
      timeMs: exec.timeMs,
      memoryKb: exec.memoryKb,
    });

    // Stop early on compile error so we don't waste Judge0 runs
    if (exec.status === RunStatus.CE) {
      for (let j = i + 1; j < testCases.length; j++) {
        const rest = testCases[j];
        results.push({
          testId: rest.id,
          index: j + 1,
          isHidden: Boolean(rest.isHidden),
          description: rest.isHidden ? `Test ẩn #${j + 1}` : rest.description || `Test #${j + 1}`,
          compileOutput: exec.compileOutput || undefined,
          status: 'CE',
          passed: false,
          timeMs: 0,
          memoryKb: 0,
        });
      }
      break;
    }
  }

  return results;
}

function evaluateWebTestCases(
  webFiles: { html?: string; css?: string; js?: string },
  testCases: StoredCodingTestCase[]
): LessonCodeTestResult[] {
  const html = webFiles.html || '';
  const css = webFiles.css || '';
  const js = webFiles.js || '';
  const combined = `${html}\n${css}\n${js}`;

  return testCases.map((tc, idx) => {
    const source =
      tc.target === 'html'
        ? html
        : tc.target === 'css'
        ? css
        : tc.target === 'js'
        ? js
        : combined;

    const normalizedSource = source.toLowerCase();
    const requiredTokens = tc.mustContain && tc.mustContain.length > 0
      ? tc.mustContain
      : tc.expectedOutput
      ? [tc.expectedOutput]
      : [];

    const passed =
      requiredTokens.length > 0
        ? requiredTokens.every((tok) => normalizedSource.includes(tok.toLowerCase()))
        : source.trim().length > 0;

    return {
      testId: tc.id,
      index: idx + 1,
      isHidden: Boolean(tc.isHidden),
      description: tc.description || `Tiêu chí kiểm tra #${idx + 1}`,
      status: passed ? 'AC' : 'WA',
      passed,
      timeMs: 1,
      memoryKb: 0,
    };
  });
}

export async function runLessonCode(
  courseIdOrSlug: string,
  lessonId: string,
  body: RunLessonCodeBody
): Promise<LessonCodeExecutionResponse> {
  const { lesson } = await resolveLessonWithCourse(courseIdOrSlug, lessonId);
  const exercise = lesson.codingExercise;
  if (!exercise) {
    throw {
      status: 400,
      code: 'CODING_EXERCISE_NOT_FOUND',
      message: 'Bài học này chưa được cấu hình bài tập lập trình',
    };
  }

  if (exercise.mode !== CodingMode.ALGORITHM) {
    throw {
      status: 400,
      code: 'WEB_MODE_USE_PREVIEW',
      message: 'Bài tập Web chạy trực tiếp trên khung Live Preview của trình duyệt',
    };
  }

  if (
    exercise.allowedLanguages.length > 0 &&
    !exercise.allowedLanguages.includes(body.language)
  ) {
    throw {
      status: 400,
      code: 'LANGUAGE_NOT_ALLOWED',
      message: `Bài tập này chỉ hỗ trợ các ngôn ngữ: ${exercise.allowedLanguages.join(', ')}`,
    };
  }

  const allCases = parseTestCases(exercise.testCases);

  if (typeof body.customStdin === 'string') {
    const lang = await prisma.language.findUnique({ where: { slug: body.language } });
    if (!lang || !lang.isActive) {
      throw {
        status: 400,
        code: 'UNSUPPORTED_LANGUAGE',
        message: `Ngôn ngữ lập trình "${body.language}" không được hỗ trợ`,
      };
    }
    const exec = await executeInJudge0({
      sourceCode: body.sourceCode,
      languageId: lang.judge0Id,
      stdin: body.customStdin,
      cpuTimeLimitS: Math.min(Math.max(exercise.timeLimitSec, 1), 5),
      wallTimeLimitS: Math.min(Math.max(exercise.timeLimitSec + 3, 4), 10),
      memoryLimitKb: Math.min(Math.max(exercise.memoryLimitKb, 65536), 524288),
    });

    const ok = exec.status === RunStatus.AC;
    return {
      mode: 'ALGORITHM',
      passedTests: ok ? 1 : 0,
      totalTests: 1,
      score: ok ? 100 : 0,
      passed: ok,
      results: [
        {
          testId: 'custom',
          index: 1,
          isHidden: false,
          description: 'Custom Input',
          input: body.customStdin,
          actualOutput: exec.stdout,
          stderr: exec.stderr || undefined,
          compileOutput: exec.compileOutput || undefined,
          status: exec.status,
          passed: ok,
          timeMs: exec.timeMs,
          memoryKb: exec.memoryKb,
        },
      ],
    };
  }

  const publicCases = allCases.filter((tc) => !tc.isHidden);
  const casesToRun = publicCases.length > 0 ? publicCases : allCases.slice(0, 1);
  const results = await runAlgorithmTestCases(
    body.sourceCode,
    body.language,
    casesToRun,
    exercise.timeLimitSec,
    exercise.memoryLimitKb,
    false
  );

  const passedTests = results.filter((r) => r.passed).length;
  const totalTests = results.length;
  const score = totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : 0;

  return {
    mode: 'ALGORITHM',
    passedTests,
    totalTests,
    score,
    passed: totalTests > 0 && passedTests === totalTests,
    results,
  };
}

export async function submitLessonCode(
  userId: string,
  userRole: Role,
  courseIdOrSlug: string,
  lessonId: string,
  body: SubmitLessonCodeBody
): Promise<LessonCodeExecutionResponse> {
  const { lesson, courseId } = await resolveLessonWithCourse(courseIdOrSlug, lessonId);
  const exercise = lesson.codingExercise;
  if (!exercise) {
    throw {
      status: 400,
      code: 'CODING_EXERCISE_NOT_FOUND',
      message: 'Bài học này chưa được cấu hình bài tập lập trình',
    };
  }

  const allCases = parseTestCases(exercise.testCases);
  let results: LessonCodeTestResult[];

  if (exercise.mode === CodingMode.WEB) {
    results = evaluateWebTestCases(
      body.webFiles ?? { html: body.sourceCode },
      allCases
    );
  } else {
    if (
      exercise.allowedLanguages.length > 0 &&
      !exercise.allowedLanguages.includes(body.language)
    ) {
      throw {
        status: 400,
        code: 'LANGUAGE_NOT_ALLOWED',
        message: `Bài tập này chỉ hỗ trợ các ngôn ngữ: ${exercise.allowedLanguages.join(', ')}`,
      };
    }

    results = await runAlgorithmTestCases(
      body.sourceCode,
      body.language,
      allCases,
      exercise.timeLimitSec,
      exercise.memoryLimitKb,
      false
    );
  }

  const passedTests = results.filter((r) => r.passed).length;
  const totalTests = results.length;
  const score = totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : 0;
  const passed = totalTests > 0 && passedTests === totalTests;

  const submission = await prisma.lessonSubmission.create({
    data: {
      userId,
      lessonId,
      kind: LessonSubmissionKind.CODING,
      language: body.language,
      sourceCode: body.sourceCode,
      passedTests,
      totalTests,
      score,
      passed,
      resultJson: results as any,
    },
  });

  let lessonCompleted = false;
  if (passed) {
    await completeLesson(userId, userRole, courseId, lessonId, true);
    lessonCompleted = true;
  }

  return {
    submissionId: submission.id,
    mode: exercise.mode,
    passedTests,
    totalTests,
    score,
    passed,
    lessonCompleted,
    results,
  };
}
