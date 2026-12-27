import { createSignal } from "solid-js";
import { gatewayPresentationScope } from "../app/gateway-presentation-scope.ts";
import type { ApplicationGateway } from "../app/gateway.ts";
import { formatUiError } from "../lib/format-error.ts";

export type Room = {
  archived?: boolean;
  id: string;
  name: string;
  agents: string[];
  coordinator: string;
  messages: {
    id: string;
    author: string;
    text: string;
    status: "published" | "running" | "failed" | "stopped" | "silent" | "interrupted";
    replyTo?: string;
    seq: number;
  }[];
};

function createTeamRooms(gateway: ApplicationGateway, scope: number) {
  const ownerClient = gateway.snapshot.client;
  const [rooms, setRooms] = createSignal<Room[]>([]);
  const [selected, select] = createSignal<string>();
  const [error, setError] = createSignal("");
  let generation = 0;
  function current() {
    return (
      gateway.snapshot.client === ownerClient &&
      gateway.snapshot.phase === "connected" &&
      gatewayPresentationScope(gateway).key === scope
    );
  }
  async function refresh() {
    const client = gateway.snapshot.client;
    if (!client || !current()) {
      return;
    }
    const ticket = ++generation;
    try {
      const result = await client.request<{ rooms: Room[] }>("groupChat.list", {});
      if (ticket !== generation || !current() || gateway.snapshot.client !== client) {
        return;
      }
      setRooms(result.rooms);
      setError("");
      if (!result.rooms.some((room) => room.id === selected() && !room.archived)) {
        select(undefined);
      }
    } catch (e) {
      if (ticket !== generation || !current() || gateway.snapshot.client !== client) {
        return;
      }
      setError(formatUiError(e));
      setRooms([]);
      select(undefined);
    }
  }
  async function request(method: string, params: Record<string, unknown>) {
    const client = gateway.snapshot.client;
    if (!client || !current()) {
      throw new Error("Not connected");
    }
    const result = await client.request<{ room: Room }>(method, params);
    if (!current() || gateway.snapshot.client !== client) {
      throw new Error("Connection changed");
    }
    generation++;
    setRooms((rows) => [result.room, ...rows.filter((r) => r.id !== result.room.id)]);
    if (result.room.archived && selected() === result.room.id) {
      select(undefined);
    }
    return result;
  }
  return { rooms, selected, select, request, refresh, error, scope, ownerClient };
}

const owners = new WeakMap<ApplicationGateway, ReturnType<typeof createTeamRooms>>();
export function teamRooms(gateway: ApplicationGateway) {
  const scope = gatewayPresentationScope(gateway).key;
  let store = owners.get(gateway);
  if (!store || store.scope !== scope || store.ownerClient !== gateway.snapshot.client) {
    store = createTeamRooms(gateway, scope);
    owners.set(gateway, store);
  }
  return store;
}
