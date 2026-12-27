import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import type { ApplicationContext } from "../app/context.ts";
import { listSelectableAgents, normalizeAgentLabel } from "../lib/agents/display.ts";
import { formatUiError } from "../lib/format-error.ts";
import { isGatewayMethodAdvertised } from "../lib/gateway-methods.ts";
import { projectGateway } from "../lib/reactive/application.ts";
import { t } from "../lib/reactive/i18n.ts";
import { projectOwner } from "../lib/reactive/projection.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { DialogHeader } from "./solid/dialog-header.tsx";
import { Icon } from "./solid/icon.tsx";
import { teamRooms } from "./team-room-state.ts";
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
        <For each={store().rooms()} keyed={(room) => room.id}>
          {(room) => (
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
          )}
        </For>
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
  const [coordinator, setCoordinator] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal("");
  const lead = () => (members().includes(coordinator()) ? coordinator() : members()[0]);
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
        coordinator: lead(),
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
          <label>
            {t("chat.sidebar.roomLead")}
            <select
              value={lead() ?? ""}
              onChange={(event) => setCoordinator(event.currentTarget.value)}
            >
              <For each={members()}>
                {(id) => (
                  <option value={id}>{props.agents.find((a) => a.id === id)?.name ?? id}</option>
                )}
              </For>
            </select>
          </label>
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
