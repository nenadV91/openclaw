import { createMemo, createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { focusComposerInput, preserveComposerActionTarget } from "../lib/composer-input.ts";
import { detectTextDirection } from "../lib/text-direction.ts";
import { generateUUID } from "../lib/uuid.ts";
import { groupMessages } from "../pages/chat/chat-thread-grouping.ts";
import { MessageGroup } from "../pages/chat/components/chat-message-group-view.tsx";
import { Icon } from "./solid/icon.tsx";
import "../styles/chat.ts";
import "../styles/chat/composer.css";
import "../styles/chat/composer-surface.css";
import "./group-chat.css";

type Post = {
  id: string;
  author: string;
  text: string;
  status: "published" | "running" | "failed" | "stopped" | "silent" | "interrupted";
  replyTo?: string;
  seq: number;
};
type Room = { id: string; name: string; agents: string[]; coordinator: string; messages: Post[] };
type Props = {
  room: Room;
  agents: { id: string; name: string }[];
  request: (method: string, params: Record<string, unknown>) => Promise<unknown>;
  refresh: () => void;
  onClose: () => void;
};
const statuses = {
  published: "Published",
  running: "Responding…",
  failed: "Failed",
  stopped: "Stopped",
  silent: "No response",
  interrupted: "Interrupted",
};

function handle(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
function recipients(text: string, members: { id: string; name: string }[]) {
  const ids = new Set<string>();
  for (const match of text.matchAll(/(?:^|\s)@([\p{L}\p{N}_.-]+)/gu)) {
    const tag = (match[1] ?? "").replace(/\.+$/, "").toLowerCase();
    if (tag === "svi") {
      for (const member of members) {
        ids.add(member.id);
      }
      continue;
    }
    const matches = members.filter(
      (m) => m.id.toLowerCase() === tag || (handle(tag) !== "" && handle(m.name) === handle(tag)),
    );
    if (matches.length !== 1 || !matches[0]) {
      return {
        ids: [],
        error: `${matches.length ? "Ambiguous" : "Unknown"} mention @${tag}. Use a unique agent ID.`,
      };
    }
    ids.add(matches[0].id);
  }
  return { ids: ids.size ? [...ids] : members.map((member) => member.id), error: "" };
}

export function GroupChat(props: Props) {
  return (
    <Show when={props.room.id} keyed>
      {(id) => <RoomView {...props} roomId={id} />}
    </Show>
  );
}
function RoomView(props: Props & { roomId: string }) {
  const [draft, setDraft] = createSignal("");
  const [quote, setQuote] = createSignal<string>();
  const [error, setError] = createSignal("");
  const [pending, setPending] = createSignal<string[]>([]);
  const locks = new Set<string>();
  let previous: { key: string; id: string } | undefined;
  let active = true;
  let input: HTMLTextAreaElement | undefined;
  onCleanup(() => {
    active = false;
  });
  const members = createMemo(() =>
    props.room.agents.map((id) => ({
      id,
      name: props.agents.find((a) => a.id === id)?.name || id,
    })),
  );
  function name(id: string) {
    return id === "human" ? "You" : (members().find((m) => m.id === id)?.name ?? id);
  }
  const posts = createMemo(() =>
    [...new Map(props.room.messages.map((p) => [p.id, p])).values()].toSorted(
      (a, b) => a.seq - b.seq,
    ),
  );
  const byId = createMemo(() => new Map(posts().map((post) => [post.id, post])));
  const running = createMemo(() => posts().some((p) => p.status === "running"));
  const targets = createMemo(() => recipients(draft(), members()));
  const quoted = createMemo(() => posts().find((p) => p.id === quote()));
  const unavailable = () =>
    !draft().trim() ||
    !targets().ids.length ||
    running() ||
    pending().length > 0 ||
    Boolean(quote() && !quoted());
  async function mutate(
    method: "send" | "stop" | "retry",
    params: Record<string, unknown>,
    key: string,
  ) {
    if (locks.has(key)) {
      return;
    }
    locks.add(key);
    setPending([...locks]);
    setError("");
    try {
      await props.request(`groupChat.${method}`, { roomId: props.roomId, ...params });
      if (!active) {
        return;
      }
      if (method === "send") {
        previous = undefined;
        setDraft("");
        setQuote(undefined);
      }
    } catch (e) {
      if (active) {
        setError(
          e instanceof Error ? e.message : "Request failed. Check the connection and try again.",
        );
      }
    } finally {
      locks.delete(key);
      if (active) {
        setPending([...locks]);
        props.refresh();
      }
    }
  }
  function send() {
    if (unavailable() || locks.size) {
      return;
    }
    const payload = {
      text: draft().trim(),
      agents: targets().ids,
      ...(quote() ? { replyTo: quote() } : {}),
    };
    const key = JSON.stringify(payload);
    if (previous?.key !== key) {
      previous = { key, id: generateUUID() };
    }
    void mutate("send", { ...payload, requestId: previous.id }, "send");
  }
  function cite(post: Post) {
    setQuote(post.id);
    if (input) {
      focusComposerInput(input);
    }
  }
  let log: HTMLDivElement | undefined;
  let pinned = true;
  onSettled(() => {
    const last = posts().at(-1);
    if (log && (pinned || last?.author === "human")) {
      log.scrollTop = log.scrollHeight;
    }
  });
  return (
    <section class="group-chat" aria-label={props.room.name}>
      <header class="group-chat-header">
        <strong>{props.room.name}</strong>
        <button
          class="btn btn--icon"
          type="button"
          aria-label="Close"
          onClick={() => props.onClose()}
        >
          <Icon name="x" />
        </button>
      </header>
      <div
        class="group-chat-log"
        role="log"
        aria-label="Room messages"
        tabindex={0}
        ref={(el) => {
          log = el;
        }}
        onScroll={(event) => {
          const node = event.currentTarget;
          pinned = node.scrollHeight - node.scrollTop - node.clientHeight < 64;
        }}
      >
        <For
          each={posts().filter((post) => post.status !== "silent")}
          keyed={(p) => p.id}
          fallback={<p class="muted">Message everyone or mention an agent.</p>}
        >
          {(post) => {
            const human = () => post().author === "human";
            const parent = createMemo(() => byId().get(post().replyTo ?? ""));
            const group = createMemo(() => {
              const message = {
                role: human() ? "user" : "assistant",
                content: post().text,
                id: post().id,
              };
              const [entry] = groupMessages([{ kind: "message", key: post().id, message }]);
              return entry?.kind === "group" ? entry : undefined;
            });
            return (
              <article
                id={`group-post-${post().id}`}
                tabindex={-1}
                data-status={post().status}
                data-author={human() ? "human" : "agent"}
              >
                <Show when={!human() && post().status === "published"}>
                  <div class="group-chat-author">{name(post().author)}</div>
                </Show>
                <Show when={human() && parent()}>
                  {(source) => (
                    <button
                      type="button"
                      class="group-chat-reference"
                      onClick={() => document.getElementById(`group-post-${source().id}`)?.focus()}
                    >
                      ↳ {name(source().author)}: {source().text.slice(0, 90)}
                    </button>
                  )}
                </Show>
                <Show
                  when={post().status === "published"}
                  fallback={
                    <div class="group-chat-state">
                      <strong>{name(post().author)}</strong> <span>{statuses[post().status]}</span>
                      <Show when={post().status === "running"}>
                        <button
                          class="btn"
                          type="button"
                          aria-label={`Stop ${name(post().author)} #${post().seq}`}
                          disabled={pending().includes(post().id)}
                          onClick={() => void mutate("stop", { messageId: post().id }, post().id)}
                        >
                          Stop
                        </button>
                      </Show>
                      <Show when={["failed", "interrupted", "stopped"].includes(post().status)}>
                        <button
                          class="btn"
                          type="button"
                          aria-label={`Retry ${name(post().author)} #${post().seq}`}
                          disabled={
                            posts().some(
                              (p) => p.author === post().author && p.status === "running",
                            ) || pending().includes(post().id)
                          }
                          onClick={() => void mutate("retry", { messageId: post().id }, post().id)}
                        >
                          Retry
                        </button>
                      </Show>
                    </div>
                  }
                >
                  <Show when={group()}>
                    {(entry) => (
                      <MessageGroup
                        group={entry()}
                        options={{
                          showReasoning: false,
                          showToolCalls: false,
                          assistantName: name(post().author),
                          onReply: () => cite(post()),
                        }}
                      />
                    )}
                  </Show>
                </Show>
              </article>
            );
          }}
        </For>
      </div>
      <form
        class="agent-chat__composer-shell"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Show when={error()}>
          <div role="alert">{error()}</div>
        </Show>
        <Show when={targets().error}>
          <div role="alert">{targets().error}</div>
        </Show>
        <div class="agent-chat__input">
          <Show when={quote()}>
            <div class="group-chat-state">
              <span>↳ {quoted()?.text.slice(0, 80) ?? "Unavailable"}</span>
              <button
                type="button"
                class="btn btn--icon"
                aria-label="Remove quote"
                disabled={pending().includes("send")}
                onClick={() => setQuote(undefined)}
              >
                <Icon name="x" />
              </button>
            </div>
          </Show>
          <div class="agent-chat__composer-input-row">
            <div class="agent-chat__composer-combobox">
              <textarea
                ref={(el) => {
                  input = el;
                }}
                rows={2}
                aria-label="Message"
                dir={detectTextDirection(draft())}
                placeholder={`Message ${props.room.name}`}
                value={draft()}
                readonly={pending().includes("send")}
                onInput={(e) => setDraft(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
            </div>
          </div>
          <div class="agent-chat__composer-footer" onMouseDown={preserveComposerActionTarget}>
            <span role="status" class="group-chat-hint">
              {running()
                ? "Waiting for responses…"
                : targets().ids.length === members().length
                  ? `Everyone · ${members().length} agents`
                  : targets().ids.map(name).join(", ")}
            </span>
            <div class="agent-chat__composer-actions">
              <button
                class="chat-send-btn chat-send-btn--send"
                type="submit"
                aria-label="Send"
                disabled={unavailable()}
              >
                <Icon name="arrowUp" />
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  );
}
