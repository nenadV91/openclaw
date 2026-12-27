import { createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { generateUUID } from "../lib/uuid.ts";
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

function recipients(text: string, members: { id: string; name: string }[], selection: string[]) {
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
      (m) => m.id.toLowerCase() === tag || m.name.toLowerCase() === tag,
    );
    if (matches.length !== 1 || !matches[0]) {
      return {
        ids: [],
        error: `${matches.length ? "Ambiguous" : "Unknown"} mention @${tag}. Use a unique agent ID.`,
      };
    }
    ids.add(matches[0].id);
  }
  return { ids: ids.size ? [...ids] : selection, error: "" };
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
  const [chosen, setChosen] = createSignal<string[] | null>(null);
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
  const selection = createMemo(() => chosen() ?? [props.room.coordinator]);
  const targets = createMemo(() => recipients(draft(), members(), selection()));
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
        setChosen(null);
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
    const other = members().find((m) => m.id !== post.author);
    setQuote(post.id);
    setChosen(other ? [other.id] : []);
    input?.focus();
  }
  return (
    <section class="group-chat" aria-label={props.room.name}>
      <header>
        <strong>{props.room.name}</strong>
        <button class="btn" type="button" onClick={() => props.onClose()}>
          Close
        </button>
      </header>
      <div class="group-chat-log" role="log" aria-label="Room messages" tabindex={0}>
        <For
          each={posts()}
          keyed={(p) => p.id}
          fallback={<p>Ask the coordinator or use @svi to ask everyone.</p>}
        >
          {(post) => (
            <article id={`group-post-${post().id}`} tabindex={-1} data-status={post().status}>
              <div class="group-chat-line">
                <strong>{name(post().author)}</strong>
                <small>
                  #{post().seq} · {statuses[post().status]}
                </small>
              </div>
              <Show when={byId().get(post().replyTo ?? "")}>
                {(parent) => (
                  <button
                    type="button"
                    class="group-chat-reference"
                    onClick={() => document.getElementById(`group-post-${parent().id}`)?.focus()}
                  >
                    ↳ #{parent().seq} {name(parent().author)}: {parent().text.slice(0, 90)}
                  </button>
                )}
              </Show>
              <Show when={post().text}>
                <p>{post().text}</p>
              </Show>
              <Show when={post().author !== "human"}>
                <Show when={post().status === "published"}>
                  <button
                    type="button"
                    class="btn"
                    disabled={pending().includes("send")}
                    onClick={() => cite(post())}
                  >
                    Ask another agent
                  </button>
                </Show>
                <Show when={post().status === "running"}>
                  <button
                    type="button"
                    class="btn"
                    aria-label={`Stop ${name(post().author)} #${post().seq}`}
                    disabled={pending().includes(post().id)}
                    onClick={() => void mutate("stop", { messageId: post().id }, post().id)}
                  >
                    Stop
                  </button>
                </Show>
                <Show when={["failed", "interrupted", "stopped"].includes(post().status)}>
                  <button
                    type="button"
                    class="btn"
                    aria-label={`Retry ${name(post().author)} #${post().seq}`}
                    disabled={
                      posts().some((p) => p.author === post().author && p.status === "running") ||
                      pending().includes(post().id)
                    }
                    onClick={() => void mutate("retry", { messageId: post().id }, post().id)}
                  >
                    Retry
                  </button>
                </Show>
              </Show>
            </article>
          )}
        </For>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Show when={quote()}>
          <div class="group-chat-line">
            <span>
              Reply to #{quoted()?.seq}: {quoted()?.text.slice(0, 80) ?? "Unavailable"}
            </span>
            <button
              type="button"
              class="btn"
              disabled={pending().includes("send")}
              onClick={() => {
                setQuote(undefined);
                setChosen(null);
              }}
            >
              Remove quote
            </button>
          </div>
        </Show>
        <fieldset disabled={pending().includes("send")}>
          <legend>Responders · visible to all room members</legend>
          <div class="group-chat-line">
            <For each={members()}>
              {(m) => (
                <button
                  class="btn"
                  type="button"
                  aria-pressed={targets().ids.includes(m.id) ? "true" : "false"}
                  title={`@${m.id}`}
                  onClick={() =>
                    setChosen(
                      selection().includes(m.id)
                        ? selection().filter((id) => id !== m.id)
                        : [...selection(), m.id],
                    )
                  }
                >
                  {m.name}
                  {m.id === props.room.coordinator ? " · coordinator" : ""} (@{m.id})
                </button>
              )}
            </For>
            <button class="btn" type="button" onClick={() => setChosen(props.room.agents)}>
              All (@svi)
            </button>
          </div>
        </fieldset>
        <small role="status">
          {targets().error ||
            (targets().ids.length
              ? `Model calls: ${targets().ids.length} · ${targets().ids.map(name).join(", ")}`
              : "Select a responder")}
          {running() ? " · Waiting for this round to finish" : ""}
        </small>
        <Show when={error()}>
          <div role="alert">{error()}</div>
        </Show>
        <div class="group-chat-compose">
          <textarea
            ref={(el) => {
              input = el;
            }}
            rows={2}
            aria-label="Message"
            placeholder="Message · @agent or @svi overrides selection"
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
          <button class="btn primary" type="submit" disabled={unavailable()}>
            Send
          </button>
        </div>
      </form>
    </section>
  );
}
