import { createMemo, createSignal, For, onSettled, Show, untrack } from "solid-js";
import type { ApplicationContext } from "../app/context.ts";
import { listSelectableAgents, normalizeAgentLabel } from "../lib/agents/display.ts";
import { formatUiError } from "../lib/format-error.ts";
import { isGatewayMethodAdvertised } from "../lib/gateway-methods.ts";
import { projectGateway } from "../lib/reactive/application.ts";
import { t } from "../lib/reactive/i18n.ts";
import { projectOwner } from "../lib/reactive/projection.ts";
import { renderSidebarMenuAction as action } from "./app-sidebar-dropdown.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { DialogHeader } from "./solid/dialog-header.tsx";
import { Icon } from "./solid/icon.tsx";
import { Menu } from "./solid/menu.tsx";
import { type Room, teamRooms } from "./team-room-state.ts";
import "../styles/team-rooms.css";

type Context = Pick<ApplicationContext, "gateway" | "agents">;
type Store = ReturnType<typeof teamRooms>;

export function TeamRoomSidebar(props: { context: Context }) {
  const gateway = createMemo(() => projectGateway(props.context.gateway));
  const connection = createMemo(() => {
    const { snapshot } = gateway().read();
    return snapshot.phase === "connected" &&
      snapshot.client &&
      isGatewayMethodAdvertised(snapshot, "groupChat.list") === true
      ? teamRooms(props.context.gateway)
      : undefined;
  });
  return (
    <Show when={connection()} keyed>
      {(owner) => <ConnectedRooms context={props.context} store={owner} />}
    </Show>
  );
}

function ConnectedRooms(props: { context: Context; store: Store }) {
  const store = () => props.store;
  const [expanded, setExpanded] = createSignal(true);
  const [creating, setCreating] = createSignal(false);
  const [editing, setEditing] = createSignal<{ id: string; kind: "rename" | "add" }>();
  const [notice, setNotice] = createSignal("");
  const [saving, setSaving] = createSignal("");
  const active = createMemo(() =>
    store()
      .rooms()
      .filter((r) => !r.archived),
  );
  const archived = createMemo(() =>
    store()
      .rooms()
      .filter((r) => r.archived),
  );
  const editRoom = createMemo(() =>
    store()
      .rooms()
      .find((r) => r.id === editing()?.id && !r.archived),
  );
  const agents = createMemo(() =>
    projectOwner(props.context.agents, (owner) => owner.state.agentsList),
  );
  const choices = createMemo(() =>
    listSelectableAgents(agents().read()?.agents ?? []).map((a) => ({
      id: a.id,
      name: normalizeAgentLabel(a),
    })),
  );
  onSettled(() => {
    void store().refresh();
  });
  async function archive(room: Room) {
    if (saving()) {
      return;
    }
    setSaving(room.id);
    setNotice("");
    try {
      await store().request("groupChat.update", { roomId: room.id, archived: !room.archived });
    } catch (e) {
      setNotice(formatUiError(e));
    } finally {
      setSaving("");
    }
  }
  return (
    <section class="team-rooms" aria-label={t("chat.sidebar.groupChat")}>
      <div class="team-rooms__heading">
        <button
          type="button"
          aria-expanded={expanded() ? "true" : "false"}
          onClick={() => {
            setExpanded(!expanded());
            if (!expanded()) {
              void store().refresh();
            }
          }}
        >
          <Icon name={expanded() ? "chevronDown" : "chevronRight"} />
          {t("chat.sidebar.groupChat")}
        </button>
        <button
          type="button"
          class="oc-icon-button"
          aria-label={t("chat.sidebar.newGroupChat")}
          onClick={() => setCreating(true)}
        >
          <Icon name="plus" />
        </button>
      </div>
      <Show when={expanded()}>
        <Show when={store().error()}>
          <button type="button" onClick={() => void store().refresh()}>
            {store().error()} · {t("common.retry")}
          </button>
        </Show>
        <Show when={notice()}>
          <div role="alert">{notice()}</div>
        </Show>
        <For each={active()} keyed={(room) => room.id}>
          {(room) => (
            <div class="team-rooms__row">
              <button
                type="button"
                class="team-rooms__room"
                aria-current={store().selected() === room().id ? "page" : undefined}
                onClick={() => store().select(room().id)}
              >
                <Icon name="users" />
                <span>{room().name}</span>
                <small>{room().agents.length}</small>
              </button>
              <Menu
                id={"room-menu-" + room().id}
                label={t("chat.sidebar.roomActions", { name: room().name })}
                triggerClass="oc-icon-button"
                trigger={<Icon name="moreHorizontal" />}
                placement="bottom-end"
                lazy
                items={[
                  action("rename", t("chat.sidebar.roomRename"), "pencil"),
                  action("add", t("chat.sidebar.roomAdd"), "userPlus"),
                  action("archive", t("chat.sidebar.roomArchive"), "archive", {
                    disabled:
                      Boolean(saving()) || room().messages.some((p) => p.status === "running"),
                  }),
                ]}
                onSelect={(item) => {
                  setNotice("");
                  if (item.id === "archive") {
                    void archive(room());
                  } else if (item.id === "rename" || item.id === "add") {
                    setEditing({ id: room().id, kind: item.id });
                  }
                }}
              />
            </div>
          )}
        </For>
        <Show when={archived().length > 0}>
          <details class="team-rooms__archive">
            <summary>
              {t("chat.sidebar.roomArchived")} ({archived().length})
            </summary>
            <For each={archived()} keyed={(r) => r.id}>
              {(room) => (
                <div class="team-rooms__row">
                  <span>{room().name}</span>
                  <button
                    type="button"
                    class="btn"
                    disabled={Boolean(saving())}
                    onClick={() => void archive(room())}
                  >
                    {t("common.restore")}
                  </button>
                </div>
              )}
            </For>
          </details>
        </Show>
      </Show>
      <Show when={editRoom()}>
        {(room) => (
          <EditRoom
            room={room()}
            agents={choices()}
            adding={editing()?.kind === "add"}
            store={store()}
            close={() => setEditing(undefined)}
          />
        )}
      </Show>
      <Show when={creating()}>
        <CreateRoom store={store()} agents={choices()} close={() => setCreating(false)} />
      </Show>
    </section>
  );
}

function CreateRoom(props: {
  store: Store;
  agents: { id: string; name: string }[];
  close: () => void;
}) {
  const [name, setName] = createSignal("");
  const [members, setMembers] = createSignal<string[]>([]);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  let input!: HTMLInputElement;
  let disposed = false;
  onSettled(() => () => {
    disposed = true;
  });
  async function create() {
    if (busy() || !name().trim() || members().length < 2) {
      return;
    }
    setBusy(true);
    try {
      const result = await props.store.request("groupChat.create", {
        name: name().trim(),
        agents: members(),
        coordinator: members()[0],
      });
      if (!disposed) {
        props.store.select(result.room.id);
        props.close();
      }
    } catch (e) {
      if (!disposed) {
        setError(formatUiError(e));
      }
    } finally {
      if (!disposed) {
        setBusy(false);
      }
    }
  }
  return (
    <ModalDialog
      label={t("chat.sidebar.newGroupChat")}
      initialFocus={() => input}
      onModal-cancel={() => props.close()}
    >
      <form
        class="oc-dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void create();
        }}
      >
        <DialogHeader title={t("chat.sidebar.newGroupChat")} onClose={() => props.close()} />
        <div class="oc-dialog__body team-rooms__form">
          <label>
            {t("chat.sidebar.roomName")}
            <input
              ref={(element) => {
                input = element;
              }}
              required
              maxlength={80}
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
            />
          </label>
          <p>{t("chat.sidebar.roomMembers")}</p>
          <For each={props.agents}>
            {(agent) => (
              <label>
                <input
                  type="checkbox"
                  disabled={members().length >= 8 && !members().includes(agent.id)}
                  checked={members().includes(agent.id)}
                  onChange={(event) =>
                    setMembers(
                      event.currentTarget.checked
                        ? [...members(), agent.id]
                        : members().filter((id) => id !== agent.id),
                    )
                  }
                />{" "}
                {agent.name}
              </label>
            )}
          </For>
          <Show when={error()}>
            <div role="alert">{error()}</div>
          </Show>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <button class="btn" type="button" onClick={() => props.close()}>
            {t("common.cancel")}
          </button>
          <button
            class="btn primary"
            type="submit"
            disabled={busy() || !name().trim() || members().length < 2}
          >
            {t("common.create")}
          </button>
        </openclaw-modal-actions>
      </form>
    </ModalDialog>
  );
}

function EditRoom(props: {
  room: Room;
  agents: { id: string; name: string }[];
  adding: boolean;
  store: Store;
  close: () => void;
}) {
  const [name, setName] = createSignal(untrack(() => props.room.name));
  const [agent, setAgent] = createSignal("");
  const [consent, setConsent] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const choices = createMemo(() => props.agents.filter((a) => !props.room.agents.includes(a.id)));
  const title = () => t(props.adding ? "chat.sidebar.roomAdd" : "chat.sidebar.roomRename");
  const valid = () =>
    props.adding
      ? consent() && choices().some((a) => a.id === agent()) && props.room.agents.length < 8
      : Boolean(name().trim()) && name().trim() !== props.room.name;
  let disposed = false;
  onSettled(() => () => {
    disposed = true;
  });
  async function submit() {
    if (busy() || !valid()) {
      return;
    }
    setBusy(true);
    try {
      await props.store.request("groupChat.update", {
        roomId: props.room.id,
        ...(props.adding ? { addAgent: agent() } : { name: name().trim() }),
      });
      if (!disposed) {
        props.close();
      }
    } catch (e) {
      if (!disposed) {
        setError(formatUiError(e));
      }
    } finally {
      if (!disposed) {
        setBusy(false);
      }
    }
  }
  return (
    <ModalDialog label={title()} onModal-cancel={() => props.close()}>
      <form
        class="oc-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <DialogHeader title={title()} onClose={() => props.close()} />
        <div class="oc-dialog__body team-rooms__form">
          <Show
            when={props.adding}
            fallback={
              <label>
                {t("chat.sidebar.roomName")}
                <input
                  required
                  maxlength={80}
                  value={name()}
                  onInput={(e) => setName(e.currentTarget.value)}
                />
              </label>
            }
          >
            <strong>{props.room.name}</strong>
            <Show
              when={choices().length > 0 && props.room.agents.length < 8}
              fallback={
                <p>
                  {t(
                    props.room.agents.length >= 8
                      ? "chat.sidebar.roomMembersFull"
                      : "chat.sidebar.roomNoAgents",
                  )}
                </p>
              }
            >
              <label>
                {t("chat.sidebar.roomChoose")}
                <select
                  required
                  value={agent()}
                  onChange={(e) => {
                    setAgent(e.currentTarget.value);
                    setConsent(false);
                  }}
                >
                  <option value="">—</option>
                  <For each={choices()}>
                    {(a) => (
                      <option value={a.id}>
                        {a.name} (@{a.id})
                      </option>
                    )}
                  </For>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={consent()}
                  onChange={(e) => setConsent(e.currentTarget.checked)}
                />{" "}
                {t("chat.sidebar.roomConsent")}
              </label>
            </Show>
          </Show>
          <Show when={error()}>
            <div role="alert">{error()}</div>
          </Show>
        </div>
        <openclaw-modal-actions class="oc-dialog__footer">
          <button type="button" class="btn" onClick={() => props.close()}>
            {t("common.cancel")}
          </button>
          <button type="submit" class="btn primary" disabled={busy() || !valid()}>
            {props.adding ? t("chat.sidebar.roomAdd") : t("common.save")}
          </button>
        </openclaw-modal-actions>
      </form>
    </ModalDialog>
  );
}
