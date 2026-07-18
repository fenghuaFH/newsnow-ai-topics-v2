import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { SavedTopicRecord, SavedTopicRecordSummary, TopicGenerationRequest, TopicGenerationResponse } from "@shared/types"

export function useTopicsHistory() {
  return useQuery({
    queryKey: ["topics-history"],
    queryFn: async () => {
      const data = await myFetch<SavedTopicRecordSummary[]>("/topics")
      return Array.isArray(data) ? data : []
    },
    staleTime: 30 * 1000,
    refetchOnMount: true,
  })
}

export function useTopicDetail(id?: string) {
  return useQuery({
    queryKey: ["topic-detail", id],
    queryFn: async () => {
      if (!id) return null
      return await myFetch<SavedTopicRecord>(`/topics/${id}`)
    },
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  })
}

export function useGenerateTopics() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (req: TopicGenerationRequest) => {
      return await myFetch<TopicGenerationResponse>("/topics/generate", {
        method: "POST",
        body: req,
        timeout: 90_000,
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["topics-history"] })
    },
  })
}

export function useDeleteTopic() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      return await myFetch(`/topics/${id}`, { method: "DELETE" })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["topics-history"] })
    },
  })
}
