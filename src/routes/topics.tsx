import { createFileRoute } from "@tanstack/react-router"
import { useTitle } from "react-use"
import { TopicsPage } from "~/components/topics"

export const Route = createFileRoute("/topics")({
  component: TopicsRoute,
})

function TopicsRoute() {
  useTitle("NewsNow | AI 选题")
  return <TopicsPage />
}
