import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import type {
  GenerateLearningPathRequest,
  LearningPath,
  EvaluateMilestoneRequest,
  EvaluateMilestoneResponse,
} from '@devstudy/shared';

export function useMyLearningPaths(enabled: boolean, userId?: string | null) {
  return useQuery({
    queryKey: ['learning-paths', userId ?? 'anon'],
    queryFn: () => apiClient<LearningPath[]>('/learning-paths'),
    enabled: enabled && Boolean(userId),
    retry: false,
  });
}

export function useCourseLearningPath(courseId: string, userId?: string | null) {
  return useQuery({
    queryKey: ['learning-path', courseId, userId ?? 'anon'],
    queryFn: () => apiClient<LearningPath | null>(`/courses/${courseId}/learning-path`),
    enabled: !!courseId && Boolean(userId),
  });
}

export function useGenerateLearningPath(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: GenerateLearningPathRequest) =>
      apiClient<LearningPath>(`/courses/${courseId}/generate-path`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: (newPath) => {
      qc.setQueryData(['learning-path', courseId, newPath.userId ?? 'anon'], newPath);
      qc.invalidateQueries({ queryKey: ['learning-path', courseId] });
      qc.invalidateQueries({ queryKey: ['learning-paths'] });
    },
  });
}

export function useEvaluateMilestone(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ milestoneId, answers }: { milestoneId: string; answers: Record<string, number> }) =>
      apiClient<EvaluateMilestoneResponse>(`/milestones/${milestoneId}/evaluate`, {
        method: 'POST',
        body: JSON.stringify({ answers } as EvaluateMilestoneRequest),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['learning-path', courseId] });
    },
  });
}

export function useCompleteRemediation(courseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (remediationId: string) =>
      apiClient<{ message: string }>(`/remediations/${remediationId}/complete`, {
        method: 'POST',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['learning-path', courseId] });
    },
  });
}
