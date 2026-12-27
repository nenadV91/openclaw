import { createMemo, lazy, Loading, onSettled, Show } from "solid-js";
import type { ApplicationRouter } from "../app-routes.ts";
import type { ApplicationContext } from "../app/context.ts";
import { listSelectableAgents, normalizeAgentLabel } from "../lib/agents/display.ts";
import { createDocumentVisibility } from "../lib/reactive/platform.ts";
import { projectOwner } from "../lib/reactive/projection.ts";
import { createInterval } from "../lib/reactive/timers.ts";
import type { teamRooms } from "./team-room-state.ts";
const GroupChat = lazy(() => import("./group-chat.tsx"), { export: "GroupChat" });
export function TeamRoomView(props: {
  id: string;
  store: ReturnType<typeof teamRooms>;
  context: ApplicationContext;
  router: ApplicationRouter;
  closeDrawer: () => void;
}) {
  const room = createMemo(() => props.store.rooms().find((r) => r.id === props.id));
  const agents = createMemo(() =>
    projectOwner(props.context.agents, (owner) => owner.state.agentsList),
  );
  const choices = createMemo(() =>
    listSelectableAgents(agents().read()?.agents ?? [])
      .filter((a) => room()?.agents.includes(a.id))
      .map((a) => ({ id: a.id, name: normalizeAgentLabel(a) })),
  );
  const close = () => props.store.select(undefined);
  const visible = createDocumentVisibility();
  onSettled(() => {
    props.closeDrawer();
    void props.store.refresh();
    return props.router.subscribeSelector((state) => state.location, close);
  });
  createInterval(
    () => void props.store.refresh(),
    () =>
      !visible() ? undefined : room()?.messages.some((m) => m.status === "running") ? 1200 : 12000,
  );
  return (
    <div class="team-rooms__view">
      <Show when={room()}>
        {(current) => (
          <Loading>
            <GroupChat
              room={current()}
              agents={choices()}
              request={props.store.request}
              refresh={() => void props.store.refresh()}
              onClose={close}
            />
          </Loading>
        )}
      </Show>
    </div>
  );
}
