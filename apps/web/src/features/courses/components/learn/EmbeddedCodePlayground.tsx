import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ACTIVE_PLAYGROUND_LANGUAGES,
  LANGUAGE_LABELS,
  type CodeLanguage,
  type RunResult,
} from '@devstudy/shared';
import {
  useCodeQuota,
  useLanguages,
  useRunCode,
} from '../../../playground/api';
import {
  MonacoCodeEditor,
  TerminalOutput,
} from '../../../playground/components';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../../../lib/toast';
import { runQuotaLimit } from '../../../../lib/gating';
import { Badge, Button, Card, Select, Textarea } from '../../../../components/ui';

const DEFAULT_TEMPLATES: Record<CodeLanguage, string> = {
  cpp: '#include <iostream>\nusing namespace std;\n\nint main() {\n    // Viết code thực hành tại đây\n    cout << "Hello, DevStudy Hub!" << endl;\n    return 0;\n}\n',
  c: '#include <stdio.h>\n\nint main() {\n    // Viết code thực hành tại đây\n    printf("Hello, DevStudy Hub!\\n");\n    return 0;\n}\n',
  python: '# Viết code thực hành tại đây\ndef main():\n    print("Hello, DevStudy Hub!")\n\nif __name__ == "__main__":\n    main()\n',
  java: 'public class Main {\n    public static void main(String[] args) {\n        // Viết code thực hành tại đây\n        System.out.println("Hello, DevStudy Hub!");\n    }\n}\n',
  go: 'package main\n\nimport "fmt"\n\nfunc main() {\n    // Viết code thực hành tại đây\n    fmt.Println("Hello, DevStudy Hub!")\n}\n',
};

function draftStorageKey(lessonId: string, lang: CodeLanguage): string {
  return `devstudy_practice_draft:${lessonId}:${lang}`;
}

function langStorageKey(lessonId: string): string {
  return `devstudy_practice_lang:${lessonId}`;
}

function readDraft(lessonId: string, lang: CodeLanguage): string | null {
  try {
    return localStorage.getItem(draftStorageKey(lessonId, lang));
  } catch {
    return null;
  }
}

function writeDraft(lessonId: string, lang: CodeLanguage, code: string): void {
  try {
    localStorage.setItem(draftStorageKey(lessonId, lang), code);
  } catch {
    // ignore storage errors
  }
}

function clearDraft(lessonId: string, lang: CodeLanguage): void {
  try {
    localStorage.removeItem(draftStorageKey(lessonId, lang));
  } catch {
    // ignore storage errors
  }
}

function readSavedLang(lessonId: string, fallback: CodeLanguage): CodeLanguage {
  try {
    const saved = localStorage.getItem(langStorageKey(lessonId)) as CodeLanguage | null;
    if (saved && (ACTIVE_PLAYGROUND_LANGUAGES as readonly string[]).includes(saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export interface EmbeddedCodePlaygroundProps {
  lessonId: string;
  lessonTitle?: string;
  redirectPath?: string;
  defaultLanguage?: CodeLanguage;
  editorHeight?: string;
}

export function EmbeddedCodePlayground({
  lessonId,
  lessonTitle,
  redirectPath,
  defaultLanguage = 'python',
  editorHeight = '380px',
}: EmbeddedCodePlaygroundProps) {
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const location = useLocation();

  const session = user ? { role: user.role, plan: user.plan } : null;
  const { data: languages = [] } = useLanguages();
  const { data: quotaData } = useCodeQuota(Boolean(user));
  const runMutation = useRunCode();

  const availableLanguages = useMemo<CodeLanguage[]>(() => {
    const active = languages.map((l) => l.slug).filter((slug) => slug in DEFAULT_TEMPLATES);
    if (active.length > 0) return active;
    return [...ACTIVE_PLAYGROUND_LANGUAGES];
  }, [languages]);

  const templateMap = useMemo(() => {
    const map: Record<CodeLanguage, string> = { ...DEFAULT_TEMPLATES };
    for (const l of languages) {
      if (l.starterCode) {
        map[l.slug] = l.starterCode;
      }
    }
    return map;
  }, [languages]);

  const [lang, setLang] = useState<CodeLanguage>(() =>
    readSavedLang(lessonId, defaultLanguage)
  );
  const [code, setCode] = useState<string>(
    () => readDraft(lessonId, readSavedLang(lessonId, defaultLanguage)) ?? DEFAULT_TEMPLATES[readSavedLang(lessonId, defaultLanguage)]
  );
  const [stdin, setStdin] = useState('');
  const [result, setResult] = useState<RunResult | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [consoleTab, setConsoleTab] = useState<'output' | 'input'>('output');
  const [editorTheme, setEditorTheme] = useState<'vs-dark' | 'light'>('vs-dark');
  const [runsUsedOverride, setRunsUsedOverride] = useState<number | null>(null);

  useEffect(() => {
    if (quotaData) {
      setRunsUsedOverride(quotaData.used);
    } else if (!user) {
      setRunsUsedOverride(0);
    }
  }, [quotaData, user]);

  // If user has no saved draft yet and backend starterCode loads, populate it
  useEffect(() => {
    const existing = readDraft(lessonId, lang);
    if (existing !== null) return;
    if (templateMap[lang] && code === DEFAULT_TEMPLATES[lang] && templateMap[lang] !== code) {
      setCode(templateMap[lang]);
    }
  }, [lessonId, lang, templateMap]); // eslint-disable-line react-hooks/exhaustive-deps

  const currentLangInfo = useMemo(
    () => languages.find((l) => l.slug === lang),
    [languages, lang]
  );

  const runsUsed = runsUsedOverride ?? quotaData?.used ?? 0;
  const maxRuns = quotaData?.limit ?? runQuotaLimit(session);

  const handleLanguageChange = (nextLang: CodeLanguage) => {
    writeDraft(lessonId, lang, code);
    setLang(nextLang);
    try {
      localStorage.setItem(langStorageKey(lessonId), nextLang);
    } catch {
      // ignore storage errors
    }
    const nextDraft = readDraft(lessonId, nextLang);
    setCode(nextDraft ?? templateMap[nextLang] ?? DEFAULT_TEMPLATES[nextLang]);
    setResult(null);
    setRunError(null);
  };

  const handleCodeChange = (nextCode: string) => {
    setCode(nextCode);
    writeDraft(lessonId, lang, nextCode);
  };

  const handleResetTemplate = () => {
    const tpl = templateMap[lang] ?? DEFAULT_TEMPLATES[lang];
    clearDraft(lessonId, lang);
    setCode(tpl);
    setResult(null);
    setRunError(null);
    toast.push('Đã khôi phục code mẫu', 'info');
  };

  const doRun = useCallback(async () => {
    if (runMutation.isPending) return;

    if (!user) {
      toast.push('Vui lòng đăng nhập để chạy code trong Code Playground', 'info');
      nav('/login', { state: { redirect: redirectPath || location.pathname } });
      return;
    }

    if (runsUsed >= maxRuns) {
      const msg = `Bạn đã dùng hết hạn mức chạy code hôm nay (${runsUsed}/${maxRuns} lượt).`;
      setRunError(msg);
      setConsoleTab('output');
      toast.push(msg, 'error');
      return;
    }

    setRunError(null);
    setConsoleTab('output');

    try {
      const res = await runMutation.mutateAsync({
        code,
        language: lang,
        languageId: currentLangInfo?.id,
        stdin,
      });
      setResult(res);
      if (res.quota) {
        setRunsUsedOverride(res.quota.used);
      } else {
        setRunsUsedOverride((prev) => (prev ?? runsUsed) + 1);
      }
    } catch (err: any) {
      if (err?.status === 429 || err?.code === 'QUOTA_EXCEEDED') {
        if (err?.details?.limit) {
          setRunsUsedOverride(err.details.limit);
        }
        const msg = err?.message || 'Bạn đã dùng hết hạn mức chạy code trong ngày hôm nay.';
        setRunError(msg);
        toast.push(msg, 'error');
        return;
      }
      const msg = err?.message || 'Không thể thực thi mã nguồn lúc này.';
      setRunError(msg);
      toast.push(msg, 'error');
    }
  }, [
    runMutation,
    user,
    runsUsed,
    maxRuns,
    code,
    lang,
    currentLangInfo,
    stdin,
    toast,
    nav,
    redirectPath,
    location.pathname,
  ]);

  return (
    <Card className="overflow-hidden border border-border bg-white shadow-sm">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-slate-50 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Badge color="green">💻 Code Playground</Badge>
          {lessonTitle && (
            <span className="hidden truncate text-xs text-slate-500 xl:inline" title={lessonTitle}>
              {lessonTitle}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Chọn ngôn ngữ lập trình"
            value={lang}
            onChange={(e) => handleLanguageChange(e.target.value as CodeLanguage)}
            className="w-auto min-w-[130px] py-1 text-xs font-medium"
          >
            {availableLanguages.map((slug) => (
              <option key={slug} value={slug}>
                {LANGUAGE_LABELS[slug] ?? slug.toUpperCase()}
              </option>
            ))}
          </Select>

          <button
            type="button"
            onClick={() => setEditorTheme((t) => (t === 'vs-dark' ? 'light' : 'vs-dark'))}
            className="rounded border border-border bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Đổi giao diện editor sáng/tối"
          >
            {editorTheme === 'vs-dark' ? '🌙 Tối' : '☀️ Sáng'}
          </button>

          <button
            type="button"
            onClick={handleResetTemplate}
            className="rounded border border-border bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100"
            title="Khôi phục code mẫu ban đầu"
          >
            ↺ Mẫu
          </button>

          <Button
            onClick={doRun}
            disabled={runMutation.isPending}
            className="px-3 py-1.5 text-xs"
          >
            {runMutation.isPending ? 'Đang chạy…' : '▶ Chạy Code'}
          </Button>
        </div>
      </div>

      {/* Editor */}
      <div className="p-3">
        <MonacoCodeEditor
          language={lang}
          value={code}
          onChange={handleCodeChange}
          onRun={doRun}
          theme={editorTheme}
          height={editorHeight}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Nhấn Ctrl+Enter (hoặc Cmd+Enter) để chạy nhanh • Nháp được tự động lưu</span>
          {user ? (
            <span className="font-mono">
              Lượt chạy: {runsUsed}/{maxRuns}
            </span>
          ) : (
            <span className="text-amber-700">Đăng nhập để chạy code trên Judge0</span>
          )}
        </div>
      </div>

      {/* Console: Output / Stdin tabs */}
      <div className="border-t border-border bg-white">
        <div className="flex items-center gap-1 border-b border-border bg-slate-50 px-3 pt-2">
          <button
            type="button"
            onClick={() => setConsoleTab('output')}
            className={`rounded-t-md border border-b-0 px-3 py-1.5 text-xs font-medium transition-colors ${
              consoleTab === 'output'
                ? 'border-border bg-white text-primary'
                : 'border-transparent text-slate-600 hover:text-ink'
            }`}
          >
            Kết quả (Output)
          </button>
          <button
            type="button"
            onClick={() => setConsoleTab('input')}
            className={`rounded-t-md border border-b-0 px-3 py-1.5 text-xs font-medium transition-colors ${
              consoleTab === 'input'
                ? 'border-border bg-white text-primary'
                : 'border-transparent text-slate-600 hover:text-ink'
            }`}
          >
            Đầu vào (stdin){stdin.trim() ? ' •' : ''}
          </button>
        </div>

        <div className="p-3">
          {runError && (
            <div
              role="alert"
              className="mb-3 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {runError}
            </div>
          )}

          {consoleTab === 'output' ? (
            <TerminalOutput result={result} isPending={runMutation.isPending} />
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor={`stdin-${lessonId}`}
                className="block text-xs font-medium text-slate-600"
              >
                Dữ liệu nhập chuẩn (stdin) gửi vào chương trình khi chạy:
              </label>
              <Textarea
                id={`stdin-${lessonId}`}
                rows={5}
                value={stdin}
                onChange={(e) => setStdin(e.target.value)}
                placeholder="Nhập dữ liệu test đầu vào tại đây (tuỳ chọn)..."
                className="font-mono text-xs"
              />
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
