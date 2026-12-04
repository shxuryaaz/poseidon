import { createFileRoute } from "@tanstack/react-router";
import { EnvironmentId, ProjectId } from "@poseidon/contracts";
import { ProjectMemoryPage } from "../projectMemory/ProjectMemoryPage";

export const Route = createFileRoute("/_chat/memory/$environmentId/$projectId")({
  component: MemoryRoute,
});

function MemoryRoute() {
  const { environmentId, projectId } = Route.useParams();
  return (
    <ProjectMemoryPage
      key={JSON.stringify([environmentId, projectId])}
      environmentId={EnvironmentId.make(environmentId)}
      projectId={ProjectId.make(projectId)}
    />
  );
}
