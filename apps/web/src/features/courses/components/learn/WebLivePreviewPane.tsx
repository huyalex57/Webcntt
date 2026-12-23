import { useMemo, useState } from 'react';
import Editor from '@monaco-editor/react';
import type {
  LessonCodeExecutionResponse,
  LessonCodingExercisePublic,
} from '@devstudy/shared';
import { Button } from '../../../../components/ui/Button';

export interface WebLivePreviewPaneProps {
  exercise: LessonCodingExercisePublic;
  isSubmitting: boolean;
  onSubmitWeb: (webFiles: {
    html: string;
    css: string;
    js: string;
  }) => Promise<LessonCodeExecutionResponse>;
}

export function WebLivePreviewPane({
  exercise,
  isSubmitting,
  onSubmitWeb,
}: WebLivePreviewPaneProps) {
  const initialHtml = exercise.starterCodeByLang.html ?? '<div>Hello DevStudy</div>';
  const initialCss = exercise.starterCodeByLang.css ?? '';
  const initialJs = exercise.starterCodeByLang.js ?? '';

  const [activeTab, setActiveTab] = useState<'html' | 'css' | 'js'>('html');
  const [html, setHtml] = useState(initialHtml);
  const [css, setCss] = useState(initialCss);
  const [js, setJs] = useState(initialJs);
  const [submitRes, setSubmitRes] = useState<LessonCodeExecutionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const srcDoc = useMemo(
    () => `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>${css}</style>
</head>
<body>
${html}
<script>
try {
${js}
} catch (e) {
  document.body.insertAdjacentHTML('beforeend', '<pre style="color:#dc2626;font-size:12px;padding:8px;">' + String(e) + '</pre>');
}
<\/script>
</body>
</html>`,
    [html, css, js]
  );

  const handleReset = () => {
    setHtml(initialHtml);
    setCss(initialCss);
    setJs(initialJs);
    setSubmitRes(null);
    setError(null);
  };

  const handleSubmit = async () => {
    setError(null);
    try {
      const res = await onSubmitWeb({ html, css, js });
      setSubmitRes(res);
    } catch (err: any) {
      setError(err?.message || 'Không thể nộp bài Web lúc này.');
    }
  };

  const currentValue = activeTab === 'html' ? html : activeTab === 'css' ? css : js;
  const monacoLang =
    activeTab === 'html' ? 'html' : activeTab === 'css' ? 'css' : 'javascript';

  const handleEditorChange = (val: string | undefined) => {
    const next = val ?? '';
    if (activeTab === 'html') setHtml(next);
    else if (activeTab === 'css') setCss(next);
    else setJs(next);
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Editor toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-slate-900 px-3 py-2 text-xs text-slate-200">
        <div className="flex gap-1">
          {(['html', 'css', 'js'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded px-3 py-1 font-mono uppercase transition-colors ${
                activeTab === tab
                  ? 'bg-primary text-white font-semibold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="rounded border border-slate-700 px-2.5 py-1 text-slate-300 hover:bg-slate-800"
          >
            Khôi phục code mẫu
          </button>
          <Button onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? 'Đang kiểm tra…' : 'Nộp bài'}
          </Button>
        </div>
      </div>

      {/* Code editor */}
      <div className="overflow-hidden rounded-lg border border-border">
        <Editor
          height="260px"
          language={monacoLang}
          theme="vs-dark"
          value={currentValue}
          onChange={handleEditorChange}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            tabSize: 2,
            automaticLayout: true,
            scrollBeyondLastLine: false,
          }}
        />
      </div>

      {/* Sandboxed Live Preview iframe (strictly NO allow-same-origin) */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-border bg-white">
        <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-1.5 text-xs font-medium text-slate-600">
          <span>Live Preview (Sandbox)</span>
          <span className="text-[11px] text-slate-400">Tự động cập nhật khi gõ</span>
        </div>
        <iframe
          title="Web Live Preview"
          sandbox="allow-scripts"
          srcDoc={srcDoc}
          className="min-h-[220px] w-full flex-1 bg-white"
        />
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {submitRes && (
        <div
          className={`rounded-lg border p-3 text-xs ${
            submitRes.passed
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <p className="font-bold">
            {submitRes.passed ? '✅ Đạt 100% tiêu chí!' : '⚠️ Chưa đạt đủ tiêu chí'} (
            {submitRes.passedTests}/{submitRes.totalTests})
          </p>
          <ul className="mt-1.5 space-y-1">
            {submitRes.results.map((r) => (
              <li key={r.testId}>
                {r.passed ? '✓' : '✗'} {r.description}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
