import { describe, expect, it } from "vite-plus/test";
import { EnvironmentId, MessageId, ThreadId } from "@poseidon/contracts";
import {
  collectAssistantCitations,
  formatAssistantCitationHref,
  parseAssistantCitationHref,
} from "./assistantCitations.ts";
import { parseComposerContextHref } from "./composerContextReferences.ts";
import { parseThreadLinkHref, replaceThreadLinks } from "./threadLinks.ts";
import { previousEdition } from "./previousEdition.ts";

describe("links in existing conversations", () => {
  it("renders a link from a previous project chat without editing the message", () => {
    const link = previousEdition.threadProtocol + "://v2/home/reading";
    expect(replaceThreadLinks("[Earlier chat](" + link + ")", (_ref, title) => title)).toBe(
      "Earlier chat",
    );
    expect(parseThreadLinkHref(link)).toEqual({ environmentId: "home", threadId: "reading" });
  });
  it("resolves existing quotes and attachments while emitting current links", () => {
    const quote = {
      version: 1,
      environmentId: EnvironmentId.make("home"),
      threadId: ThreadId.make("reading"),
      messageId: MessageId.make("msg"),
      text: "keep the UI quiet",
      start: 0,
      end: 17,
      prefix: "",
      suffix: "",
    } as const;
    const current = formatAssistantCitationHref(quote);
    expect(current).toMatch(/^poseidon-citation:/);
    const previous = current.replace("poseidon-citation:", previousEdition.citationProtocol + ":");
    expect(parseAssistantCitationHref(previous)).toEqual(quote);
    expect(collectAssistantCitations("[Assistant quote](" + previous + ")")).toHaveLength(1);
    expect(parseComposerContextHref(previousEdition.contextProtocol + "://v1/file/abc")).toEqual({
      kind: "file",
      contextId: "abc",
    });
  });
});
