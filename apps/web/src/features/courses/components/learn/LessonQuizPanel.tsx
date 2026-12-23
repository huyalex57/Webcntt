import { useState } from 'react';
import type { LessonQuizQuestionPublic, SubmitLessonQuizResponse } from '@devstudy/shared';
import { Button } from '../../../../components/ui/Button';
import { Card } from '../../../../components/ui/Card';

export interface LessonQuizPanelProps {
  questions: LessonQuizQuestionPublic[];
  isSubmitting: boolean;
  onSubmit: (answers: Record<string, number>) => Promise<SubmitLessonQuizResponse>;
}

export function LessonQuizPanel({
  questions,
  isSubmitting,
  onSubmit,
}: LessonQuizPanelProps) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<SubmitLessonQuizResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (questions.length === 0) {
    return (
      <Card className="p-6 text-center text-sm text-slate-500">
        Bài trắc nghiệm này chưa có câu hỏi nào.
      </Card>
    );
  }

  const answeredCount = Object.keys(answers).length;
  const resultByQuestion = new Map(result?.results.map((r) => [r.questionId, r]) ?? []);

  const handleSelect = (questionId: string, optionIdx: number) => {
    if (result) return;
    setAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const handleSubmit = async () => {
    setError(null);
    try {
      const res = await onSubmit(answers);
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Không thể nộp bài trắc nghiệm lúc này.');
    }
  };

  const handleRetry = () => {
    setAnswers({});
    setResult(null);
    setError(null);
  };

  return (
    <div className="space-y-4">
      {result && (
        <div
          className={`rounded-lg border p-4 ${
            result.passed
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-base font-bold">
                {result.passed ? '🎉 Đạt yêu cầu!' : 'Chưa đạt yêu cầu (cần ≥ 70%)'} — Điểm:{' '}
                {result.score}% ({result.correctCount}/{result.totalQuestions} câu đúng)
              </p>
              {result.lessonCompleted && (
                <p className="mt-0.5 text-xs">
                  Bài học đã được tự động đánh dấu hoàn thành vào tiến độ khoá học.
                </p>
              )}
            </div>
            <Button variant="outline" onClick={handleRetry}>
              Làm lại bài
            </Button>
          </div>
        </div>
      )}

      {questions.map((q, idx) => {
        const qRes = resultByQuestion.get(q.id);
        const selected = answers[q.id];

        return (
          <Card key={q.id} className="p-5">
            <p className="text-sm font-semibold text-ink">
              Câu {idx + 1}. {q.prompt}
            </p>
            {q.codeSnippet && (
              <pre className="mt-2 overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-xs text-slate-100">
                {q.codeSnippet}
              </pre>
            )}

            <div className="mt-3 space-y-2">
              {q.options.map((opt, optIdx) => {
                const isSelected = selected === optIdx;
                let borderCls = 'border-border hover:border-primary/60 bg-white';
                if (qRes) {
                  if (optIdx === qRes.correctIndex) {
                    borderCls = 'border-emerald-500 bg-emerald-50 text-emerald-900';
                  } else if (isSelected && !qRes.isCorrect) {
                    borderCls = 'border-red-400 bg-red-50 text-red-900';
                  }
                } else if (isSelected) {
                  borderCls = 'border-primary bg-primary/5 text-primary font-medium';
                }

                return (
                  <button
                    key={optIdx}
                    type="button"
                    disabled={Boolean(result)}
                    onClick={() => handleSelect(q.id, optIdx)}
                    className={`flex w-full items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-left text-sm transition-colors ${borderCls}`}
                  >
                    <span className="mt-0.5 font-mono text-xs font-bold">
                      {String.fromCharCode(65 + optIdx)}.
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>

            {qRes?.explanation && (
              <div className="mt-3 rounded-md bg-slate-50 p-3 text-xs text-slate-700">
                <strong>Giải thích:</strong> {qRes.explanation}
              </div>
            )}
          </Card>
        );
      })}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!result && (
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500">
            Đã chọn {answeredCount}/{questions.length} câu hỏi
          </span>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting || answeredCount < questions.length}
          >
            {isSubmitting ? 'Đang chấm điểm…' : 'Nộp bài trắc nghiệm'}
          </Button>
        </div>
      )}
    </div>
  );
}
