import { useEffect, useRef, useState } from 'react';
import Editor from '@monaco-editor/react';
import type {
  LessonCodeExecutionResponse,
  LessonCodingExercisePublic,
  LessonSubmissionSummary,
} from '@devstudy/shared';
import { Button } from '../../../../components/ui/Button';
import { Select } from '../../../../components/ui/Select';
import { WebLivePreviewPane } from './WebLivePreviewPane';

const LANG_LABELS: Record<string, string> = {
  cpp: 'C++ (GCC)',
  python: 'Python 3',
  javascript: 'JavaScript (Node.js)',
  java: 'Java',
  c: 'C (GCC)',
  go: 'Go',
};

const MONACO_LANG_MAP: Record<string, string> = {
  cpp: 'cpp',
  c: 'c',
  python: 'python',
  java: 'java',
  javascript: 'javascript',
  go: 'go',
};

export interface LessonCodingWorkspaceProps {
  exercise: LessonCodingExercisePublic;
  lastSubmission?: LessonSubmissionSummary | null;
  isRunning: boolean;
  isSubmitting: boolean;
  onRunCode: (payload: {
    language: string;
    sourceCode: string;
    customStdin?: string;
  }) => Promise<LessonCodeExecutionResponse>;
  onSubmitCode: (payload: {
    language: string;
    sourceCode: string;
    webFiles?: { html?: string; css?: string; js?: string };
  }) => Promise<LessonCodeExecutionResponse>;
}

export function LessonCodingWorkspace({
  exercise,
  lastSubmission,
  isRunning,
  isSubmitting,
  onRunCode,
  onSubmitCode,
}: LessonCodingWorkspaceProps) {
  const defaultLang =
    (lastSubmission?.language && exercise.allowedLanguages.includes(lastSubmission.language)
      ? lastSubmission.language
      : exercise.allowedLanguages[0]) || 'cpp';

  const [language, setLanguage] = useState(defaultLang);
  const [codeByLang, setCodeByLang] = useState<Record<string, string>>(() => {
    const initial = { ...exercise.starterCodeByLang };
    if (lastSubmission?.language && lastSubmission.sourceCode) {
      initial[lastSubmission.language] = lastSubmission.sourceCode;
    }
    return initial;
  });

  const [showHints, setShowHints] = useState(false);
  const [consoleTab, setConsoleTab] = useState<'input' | 'output' | 'errors'>('output');
  const [useCustomInput, setUseCustomInput] = useState(false);
  const [customStdin, setCustomStdin] = useState(exercise.publicTestCases[0]?.input ?? '');
  const [execResult, setExecResult] = useState<LessonCodeExecutionResponse | null>(null);
  const [execKind, setExecKind] = useState<'run' | 'submit' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Resizable horizontal split pane (left pane percentage on desktop)
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [leftPct, setLeftPct] = useState(44);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setLeftPct(Math.min(68, Math.max(28, pct)));
    };
    const handleUp = () => setDragging(false);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragging]);

  useEffect(() => {
    const nextLang =
      (lastSubmission?.language && exercise.allowedLanguages.includes(lastSubmission.language)
        ? lastSubmission.language
        : exercise.allowedLanguages[0]) || 'cpp';
    setLanguage(nextLang);
    const nextMap = { ...exercise.starterCodeByLang };
    if (lastSubmission?.language && lastSubmission.sourceCode) {
      nextMap[lastSubmission.language] = lastSubmission.sourceCode;
    }
    setCodeByLang(nextMap);
    setCustomStdin(exercise.publicTestCases[0]?.input ?? '');
    setUseCustomInput(false);
    setExecResult(null);
    setExecKind(null);
    setError(null);
    setShowHints(false);
    setConsoleTab('output');
  }, [exercise.id, lastSubmission?.id]);

  const currentCode = codeByLang[language] ?? '';

  const errorEntries = (execResult?.results ?? []).filter(
    (r) => Boolean(r.compileOutput || r.stderr)
  );

  const handleRun = async () => {
    setError(null);
    setExecKind('run');
    try {
      const res = await onRunCode({
        language,
        sourceCode: currentCode,
        ...(useCustomInput ? { customStdin } : {}),
      });
      setExecResult(res);
      const hasErr = res.results.some((r) => Boolean(r.compileOutput || r.stderr));
      setConsoleTab(hasErr ? 'errors' : 'output');
    } catch (err: any) {
      setError(err?.message || 'Không thể chạy thử mã nguồn lúc này.');
      setConsoleTab('errors');
    }
  };

  const handleSubmit = async () => {
    setError(null);
    setExecKind('submit');
    try {
      const res = await onSubmitCode({ language, sourceCode: currentCode });
      setExecResult(res);
      const hasErr = res.results.some((r) => Boolean(r.compileOutput || r.stderr));
      setConsoleTab(hasErr ? 'errors' : 'output');
    } catch (err: any) {
      setError(err?.message || 'Không thể nộp bài lúc này.');
      setConsoleTab('errors');
    }
  };

  const handleReset = () => {
    setCodeByLang((prev) => ({
      ...prev,
      [language]: exercise.starterCodeByLang[language] ?? '',
    }));
  };

  return (
    <div
      ref={containerRef}
      className={`flex flex-col gap-4 lg:min-h-[76vh] lg:flex-row lg:gap-0 ${
        dragging ? 'select-none' : ''
      }`}
    >
      {/* Left Pane: Problem Statement, Examples & Hints */}
      <div
        style={{ flexBasis: `${leftPct}%` }}
        className="flex flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-white p-5 lg:max-h-[78vh] lg:shrink-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <span className="rounded bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
            {exercise.mode === 'WEB' ? 'Thực hành Web (HTML/CSS/JS)' : 'Thuật toán & Lập trình'}
          </span>
          {exercise.mode === 'ALGORITHM' && (
            <span className="font-mono text-[11px] text-slate-500">
              Time: {exercise.timeLimitSec}s · Mem: {Math.round(exercise.memoryLimitKb / 1024)} MB
            </span>
          )}
        </div>

        <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
          {exercise.problemMarkdown}
        </div>

        {exercise.publicTestCases.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
              {exercise.mode === 'WEB' ? 'Tiêu chí đánh giá' : 'Ví dụ Input / Output'}
              {exercise.hiddenTestCount > 0 && (
                <span className="ml-2 font-normal normal-case text-slate-400">
                  (+ {exercise.hiddenTestCount} test ẩn khi Submit)
                </span>
              )}
            </h4>
            {exercise.publicTestCases.map((tc, idx) => (
              <div
                key={tc.id}
                className="space-y-1.5 rounded-md border border-border bg-surface p-3 text-xs"
              >
                <p className="font-semibold text-ink">
                  Ví dụ #{idx + 1}
                  {tc.description ? ` — ${tc.description}` : ''}
                </p>
                {exercise.mode === 'ALGORITHM' && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] text-slate-500">Input</p>
                      <pre className="mt-0.5 overflow-x-auto rounded border border-border bg-white p-2 font-mono text-slate-800">
                        {tc.input || '(trống)'}
                      </pre>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Output</p>
                      <pre className="mt-0.5 overflow-x-auto rounded border border-border bg-white p-2 font-mono text-emerald-800">
                        {tc.expectedOutput}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {exercise.hints.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowHints((s) => !s)}
              className="text-xs font-semibold text-primary hover:underline"
            >
              {showHints ? '▾ Ẩn gợi ý' : `▸ Xem gợi ý (${exercise.hints.length})`}
            </button>
            {showHints && (
              <ul className="mt-2 space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {exercise.hints.map((h, i) => (
                  <li key={i}>
                    <strong>Gợi ý {i + 1}:</strong> {h}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Resizable Splitter Handle (Desktop only) */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Kéo để thay đổi kích thước khung đề bài và trình soạn code"
        onMouseDown={() => setDragging(true)}
        className="hidden w-3 shrink-0 cursor-col-resize items-center justify-center lg:flex group"
      >
        <div
          className={`h-14 w-1 rounded-full transition-colors ${
            dragging ? 'bg-primary' : 'bg-slate-300 group-hover:bg-primary/70'
          }`}
        />
      </div>

      {/* Right Pane: Web Live Preview OR LeetCode-style Editor + Input/Output/Error Console */}
      <div className="min-w-0 flex-1">
        {exercise.mode === 'WEB' ? (
          <WebLivePreviewPane
            exercise={exercise}
            isSubmitting={isSubmitting}
            onSubmitWeb={(webFiles) =>
              onSubmitCode({
                language: 'web',
                sourceCode: `${webFiles.html}\n/*CSS*/\n${webFiles.css}\n/*JS*/\n${webFiles.js}`,
                webFiles,
              })
            }
          />
        ) : (
          <div className="flex h-full flex-col gap-3">
            {/* Editor Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-slate-900 px-3 py-2">
              <div className="flex items-center gap-2">
                <Select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  aria-label="Chọn ngôn ngữ lập trình"
                  className="h-8 border-slate-700 bg-slate-800 text-xs text-white"
                >
                  {exercise.allowedLanguages.map((lang) => (
                    <option key={lang} value={lang}>
                      {LANG_LABELS[lang] || lang}
                    </option>
                  ))}
                </Select>
                <button
                  type="button"
                  onClick={handleReset}
                  className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Reset
                </button>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={handleRun}
                  disabled={isRunning || isSubmitting}
                  className="border-slate-600 bg-slate-800 text-white hover:bg-slate-700"
                >
                  {isRunning ? 'Đang chạy…' : '▶ Run Code'}
                </Button>
                <Button onClick={handleSubmit} disabled={isRunning || isSubmitting}>
                  {isSubmitting ? 'Đang chấm…' : 'Submit'}
                </Button>
              </div>
            </div>

            {/* Monaco Code Editor */}
            <div className="overflow-hidden rounded-lg border border-border">
              <Editor
                height="340px"
                language={MONACO_LANG_MAP[language] || 'plaintext'}
                theme="vs-dark"
                value={currentCode}
                onChange={(val) =>
                  setCodeByLang((prev) => ({ ...prev, [language]: val ?? '' }))
                }
                options={{
                  minimap: { enabled: false },
                  fontSize: 13,
                  tabSize: 2,
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                }}
              />
            </div>

            {/* LeetCode-style Console Tabs: Input / Output / Errors */}
            <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-border bg-white">
              <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-1.5 text-xs">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setConsoleTab('input')}
                    className={`rounded px-2.5 py-1 font-medium transition-colors ${
                      consoleTab === 'input'
                        ? 'bg-white text-primary shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-ink'
                    }`}
                  >
                    Input {useCustomInput ? '(Tuỳ chỉnh)' : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsoleTab('output')}
                    className={`rounded px-2.5 py-1 font-medium transition-colors ${
                      consoleTab === 'output'
                        ? 'bg-white text-primary shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-ink'
                    }`}
                  >
                    Output{' '}
                    {execResult ? `(${execResult.passedTests}/${execResult.totalTests})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConsoleTab('errors')}
                    className={`rounded px-2.5 py-1 font-medium transition-colors ${
                      consoleTab === 'errors'
                        ? 'bg-white text-red-600 shadow-sm font-semibold'
                        : error || errorEntries.length > 0
                          ? 'text-red-600'
                          : 'text-slate-600 hover:text-ink'
                    }`}
                  >
                    Lỗi {error || errorEntries.length > 0 ? `(${errorEntries.length || 1})` : ''}
                  </button>
                </div>

                {execResult?.lessonCompleted && (
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                    ✓ Đã hoàn thành bài
                  </span>
                )}
              </div>

              <div className="min-h-[160px] max-h-64 overflow-y-auto p-3 text-xs">
                {consoleTab === 'input' && (
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-slate-700">
                      <input
                        type="checkbox"
                        checked={useCustomInput}
                        onChange={(e) => setUseCustomInput(e.target.checked)}
                      />
                      <span>Dùng Input tuỳ chỉnh bên dưới khi bấm Run Code</span>
                    </label>
                    <textarea
                      rows={4}
                      value={customStdin}
                      onChange={(e) => {
                        setCustomStdin(e.target.value);
                        setUseCustomInput(true);
                      }}
                      placeholder="Nhập dữ liệu stdin thử nghiệm..."
                      className="w-full rounded-md border border-border bg-slate-50 p-2.5 font-mono text-xs text-slate-800 focus:border-primary focus:outline-none"
                    />
                  </div>
                )}

                {consoleTab === 'output' && (
                  <>
                    {!execResult ? (
                      <p className="py-6 text-center text-slate-400">
                        Bấm <strong>Run Code</strong> để chạy thử hoặc <strong>Submit</strong> để
                        chấm toàn bộ test cases.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        <p
                          className={`font-bold ${
                            execResult.passed ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {execKind === 'submit'
                            ? execResult.passed
                              ? '🎉 Accepted — Đạt 100% test cases!'
                              : `Chưa đạt — Pass ${execResult.passedTests}/${execResult.totalTests} test cases`
                            : `Run Code: ${execResult.passedTests}/${execResult.totalTests} test đạt`}
                        </p>
                        {execResult.results.map((r) => (
                          <div
                            key={r.testId}
                            className={`rounded border p-2.5 ${
                              r.passed
                                ? 'border-emerald-200 bg-emerald-50/50'
                                : 'border-red-200 bg-red-50/50'
                            }`}
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span>
                                {r.passed ? '✅' : '❌'} {r.description || `Test #${r.index}`}{' '}
                                {r.isHidden ? '(Test ẩn)' : ''}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {r.status} · {r.timeMs}ms
                              </span>
                            </div>
                            {!r.isHidden && (
                              <div className="mt-1.5 grid gap-1.5 font-mono text-[11px] sm:grid-cols-2">
                                {r.expectedOutput !== undefined && (
                                  <p>
                                    <span className="text-slate-500">Expected:</span>{' '}
                                    <span className="text-emerald-800">{r.expectedOutput}</span>
                                  </p>
                                )}
                                {r.actualOutput !== undefined && (
                                  <p>
                                    <span className="text-slate-500">Output:</span>{' '}
                                    <span
                                      className={r.passed ? 'text-emerald-800' : 'text-red-700'}
                                    >
                                      {r.actualOutput || '(trống)'}
                                    </span>
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {consoleTab === 'errors' && (
                  <div className="space-y-2">
                    {error && (
                      <div className="rounded border border-red-200 bg-red-50 p-2.5 text-red-700">
                        {error}
                      </div>
                    )}
                    {errorEntries.length === 0 && !error ? (
                      <p className="py-6 text-center text-slate-400">
                        Không có lỗi biên dịch hoặc lỗi runtime.
                      </p>
                    ) : (
                      errorEntries.map((r) => (
                        <div key={r.testId} className="space-y-1">
                          <p className="font-semibold text-red-700">
                            {r.description || `Test #${r.index}`} ({r.status})
                          </p>
                          {r.compileOutput && (
                            <pre className="overflow-x-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-red-300">
                              {r.compileOutput}
                            </pre>
                          )}
                          {r.stderr && (
                            <pre className="overflow-x-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-amber-300">
                              {r.stderr}
                            </pre>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
