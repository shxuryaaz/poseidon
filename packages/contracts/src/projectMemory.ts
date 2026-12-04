import * as Schema from "effect/Schema";
import { ThreadId } from "./baseSchemas.ts";

export const ProjectMemorySource = Schema.Struct({
  threadId: ThreadId,
  parentThreadId: Schema.optional(ThreadId),
  messageId: Schema.optional(Schema.String),
  excerpt: Schema.optional(Schema.String),
  label: Schema.String,
});
export type ProjectMemorySource = typeof ProjectMemorySource.Type;

export const ProjectMemoryNode = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literals(["project", "chat", "note", "decision", "file", "topic"]),
  label: Schema.String,
  detail: Schema.String,
  sources: Schema.Array(ProjectMemorySource),
});
export type ProjectMemoryNode = typeof ProjectMemoryNode.Type;

export const ProjectMemoryGraph = Schema.Struct({
  nodes: Schema.Array(ProjectMemoryNode),
  edges: Schema.Array(
    Schema.Struct({
      source: Schema.String,
      target: Schema.String,
      relation: Schema.optional(Schema.Literal("replaced_by")),
    }),
  ),
});
export type ProjectMemoryGraph = typeof ProjectMemoryGraph.Type;
