import { createClerkClient } from "@clerk/backend";
import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha2";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Base64Url from "effect/encoding/Base64Url";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import { RelayPoseidonChatLink } from "@poseidon/contracts/relay";

import * as RelayConfiguration from "../Config.ts";

const LINK_TOKEN_TTL_SECONDS = 10 * 60;
const POSEIDONCHAT_REQUEST_TIMEOUT = "5 seconds";

const decodeLinkResponse = Schema.decodeUnknownEffect(
  Schema.Struct({ link: Schema.NullOr(RelayPoseidonChatLink) }),
);

export class PoseidonChatNotConfigured extends Schema.TaggedError<PoseidonChatNotConfigured>()(
  "PoseidonChatNotConfigured",
  {},
) {
  override get message(): string {
    return "Poseidon Chat linking is not configured on this relay";
  }
}

export class ClerkUserLookupFailed extends Schema.TaggedError<ClerkUserLookupFailed>()(
  "ClerkUserLookupFailed",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not read the Clerk user's primary email";
  }
}

export class PoseidonChatRequestFailed extends Schema.TaggedError<PoseidonChatRequestFailed>()(
  "PoseidonChatRequestFailed",
  {
    operation: Schema.Literals(["get-link", "unlink"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Poseidon Chat '${this.operation}' request failed`;
  }
}

/**
 * Bridge to Poseidon Chat. Poseidon Chat owns the account link; the relay
 * signs link requests and asks Poseidon Chat for the linked account's plan.
 */
export class PoseidonChatAccounts extends Context.Service<
  PoseidonChatAccounts,
  {
    readonly available: boolean;
    readonly createLinkUrl: (input: {
      readonly userId: string;
    }) => Effect.Effect<string, PoseidonChatNotConfigured | ClerkUserLookupFailed>;
    readonly getLink: (input: {
      readonly userId: string;
    }) => Effect.Effect<
      RelayPoseidonChatLink | null,
      PoseidonChatNotConfigured | PoseidonChatRequestFailed
    >;
    readonly unlink: (input: {
      readonly userId: string;
    }) => Effect.Effect<void, PoseidonChatNotConfigured | PoseidonChatRequestFailed>;
  }
>()("poseidon-relay/poseidonchat/PoseidonChatAccounts") {}

/** Token format shared with Poseidon Chat: `<base64url JSON payload>.<base64url HMAC-SHA256>`. */
export const signLinkToken = (
  secret: string,
  payload: { readonly sub: string; readonly email: string; readonly exp: number },
) => {
  const encoded = Base64Url.encode(JSON.stringify({ v: 1, ...payload }));
  const signature = hmac(
    sha256,
    new TextEncoder().encode(secret),
    new TextEncoder().encode(encoded),
  );
  return `${encoded}.${Base64Url.encode(signature)}`;
};

export const make = Effect.gen(function* () {
  const config = yield* RelayConfiguration.RelayConfiguration;
  const client = yield* HttpClient.HttpClient;
  const settings = config.poseidonChat;

  const requireSettings = settings
    ? Effect.succeed(settings)
    : Effect.fail(new PoseidonChatNotConfigured());

  // The timeout covers the body read so a stalled response still fails fast.
  const post = Effect.fn("relay.poseidonchat.post")(function* (
    operation: PoseidonChatRequestFailed["operation"],
    path: string,
    userId: string,
  ) {
    const { baseUrl, linkSecret } = yield* requireSettings;
    return yield* HttpClientRequest.post(new URL(path, baseUrl).toString()).pipe(
      HttpClientRequest.bearerToken(Redacted.value(linkSecret)),
      HttpClientRequest.bodyJsonUnsafe({ clerkUserId: userId }),
      client.execute,
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.flatMap((response) => response.json),
      Effect.timeout(POSEIDONCHAT_REQUEST_TIMEOUT),
      Effect.mapError((cause) => new PoseidonChatRequestFailed({ operation, cause })),
    );
  });

  const lookupClerkPrimaryEmail = Effect.fn("relay.poseidonchat.lookup_clerk_primary_email")(
    function* (userId: string) {
      return yield* Effect.tryPromise({
        try: async () => {
          const user = await createClerkClient({
            secretKey: Redacted.value(config.clerkSecretKey),
            publishableKey: config.clerkPublishableKey,
          }).users.getUser(userId);
          const email = user.primaryEmailAddress?.emailAddress;
          if (!email) throw new Error("Clerk user has no primary email address.");
          return email;
        },
        catch: (cause) => new ClerkUserLookupFailed({ cause }),
      }).pipe(
        Effect.timeoutOrElse({
          duration: POSEIDONCHAT_REQUEST_TIMEOUT,
          orElse: () => Effect.fail(new ClerkUserLookupFailed({ cause: "timed out" })),
        }),
      );
    },
  );

  return PoseidonChatAccounts.of({
    available: settings !== undefined,
    createLinkUrl: Effect.fn("relay.poseidonchat.create_link_url")(function* (input) {
      const { baseUrl, linkSecret } = yield* requireSettings;
      const email = yield* lookupClerkPrimaryEmail(input.userId);
      const now = yield* DateTime.now;
      const token = signLinkToken(Redacted.value(linkSecret), {
        sub: input.userId,
        email,
        exp: Math.floor(now.epochMilliseconds / 1_000) + LINK_TOKEN_TTL_SECONDS,
      });
      const url = new URL("/link/poseidon", baseUrl);
      url.searchParams.set("token", token);
      return url.toString();
    }),
    getLink: Effect.fn("relay.poseidonchat.get_link")(function* (input) {
      const body = yield* post("get-link", "/api/poseidon/link", input.userId);
      const decoded = yield* decodeLinkResponse(body).pipe(
        Effect.mapError((cause) => new PoseidonChatRequestFailed({ operation: "get-link", cause })),
      );
      return decoded.link;
    }),
    unlink: Effect.fn("relay.poseidonchat.unlink")(function* (input) {
      yield* post("unlink", "/api/poseidon/unlink", input.userId);
    }),
  });
});

export const layer = Layer.effect(PoseidonChatAccounts, make);
