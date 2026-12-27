import { randomUUID } from "node:crypto";
import {
  ErrorCodes,
  errorShape,
} from "../../../packages/gateway-protocol/src/schema/error-codes.js";
import { GATEWAY_OWNER_PROFILE_ID } from "../../../packages/gateway-protocol/src/schema/user-profile-constants.js";
import { listAgentIds } from "../../agents/agent-scope.js";
import { GroupChatEngine, type Room } from "../group-chat-engine.js";
import { recoverRoom } from "../group-chat-recovery.js";
import { runRoomTurn } from "../group-chat-runner.js";
import { loadRooms, saveRoom } from "../group-chat-store.js";
import { resolveAuthenticatedGatewayOperatorProfileId } from "./gateway-personal-caller.js";
import { readGatewayRequestMutationAuthority } from "./session-mutation-guards.js";
import type { GatewayRequestHandlerOptions, GatewayRequestHandlers } from "./types.js";

function field(value: unknown, max = 128) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error("Invalid field");
  }
  return value;
}
function recipients(value: unknown, allowed: string[]) {
  if (!Array.isArray(value) || value.length > 8 || !value.length) {
    throw new Error("Invalid selection");
  }
  return [...new Set(value.map((v) => field(v)))].map((id) => {
    if (id === "human" || !allowed.includes(id)) {
      throw new Error("Unknown member");
    }
    return id;
  });
}

export function createRoomService(deps: {
  load: typeof loadRooms;
  save: typeof saveRoom;
  run: typeof runRoomTurn;
}) {
  const rooms = new Map<string, Room>();
  let ready = false;
  let pending = Promise.resolve();
  let failed = false;
  let queue = Promise.resolve();
  function write(room: Room) {
    const copy = structuredClone(room);
    rooms.set(room.id, copy);
    pending = pending
      .then(() => deps.save(copy))
      .catch(() => {
        failed = true;
      });
  }
  async function flush() {
    await pending;
    if (failed) {
      throw new Error("Storage unavailable");
    }
  }
  const engine = new GroupChatEngine({
    load: (id) => rooms.get(id),
    save: write,
    run: async (input) => {
      const check = checks.get(input.room.id);
      if (!check) {
        throw new Error("Missing room authority");
      }
      await flush();
      const config = check();
      const answer = await deps.run({
        ...input,
        config,
        assertCurrent: () => {
          check();
        },
      });
      if (Buffer.byteLength(JSON.stringify(answer)) > 32000) {
        throw new Error("Room reply too large");
      }
      return answer;
    },
  });
  const checks = new Map<
    string,
    () => ReturnType<GatewayRequestHandlerOptions["context"]["getRuntimeConfig"]>
  >();
  async function handle(options: GatewayRequestHandlerOptions) {
    const { client, context, params, req, respond } = options;
    const current = () =>
      resolveAuthenticatedGatewayOperatorProfileId(client) === GATEWAY_OWNER_PROFILE_ID &&
      client?.connect.scopes?.includes("operator.admin");
    if (!current()) {
      respond(
        false,
        undefined,
        errorShape(ErrorCodes.FORBIDDEN, "Group chat requires the gateway owner."),
      );
      return;
    }
    const authority = readGatewayRequestMutationAuthority(options);
    if (!ready) {
      for (const original of await deps.load()) {
        const room = recoverRoom(original);
        if (room !== original) {
          authority.assertCurrent();
          await deps.save(room);
        }
        rooms.set(room.id, room);
      }
      ready = true;
    }
    await flush();
    const check = () => {
      if (!current()) {
        throw new Error("Owner unavailable");
      }
      return context.getRuntimeConfig();
    };
    const allowed = listAgentIds(check());
    const visible = (room: Room) => room.agents.every((id) => allowed.includes(id));
    if (req.method === "groupChat.list") {
      respond(true, { rooms: [...rooms.values()].filter(visible) }, undefined);
      return;
    }
    let room: Room;
    if (req.method === "groupChat.create") {
      const agents = recipients(params.agents, allowed);
      const coordinator = field(params.coordinator);
      if (rooms.size >= 40 || agents.length < 2 || !agents.includes(coordinator)) {
        throw new Error("Invalid room");
      }
      room = {
        id: randomUUID(),
        name: field(params.name, 80).trim(),
        agents,
        coordinator,
        messages: [],
      };
      authority.assertCurrent();
      write(room);
    } else {
      const id = field(params.roomId);
      const saved = rooms.get(id);
      if (!saved || !visible(saved)) {
        throw new Error("Unknown room");
      }
      if (req.method === "groupChat.update") {
        if (
          saved.messages.some((p) => p.status === "running") ||
          Object.keys(params).some(
            (k) => !["roomId", "name", "addAgent", "archived"].includes(k),
          ) ||
          Object.keys(params).length < 2
        ) {
          throw new Error("Invalid room edit");
        }
        room = structuredClone(saved);
        if (params.name !== undefined) {
          room.name = field(params.name, 80).trim();
        }
        if (params.archived !== undefined) {
          if (typeof params.archived !== "boolean") {
            throw new Error("Invalid archive state");
          }
          room.archived = params.archived;
        }
        if (params.addAgent !== undefined) {
          const agent = field(params.addAgent);
          if (!room.agents.includes(agent)) {
            room.agents = recipients([...room.agents, agent], allowed);
          }
        }
        authority.assertCurrent();
        write(room);
        await flush();
        respond(true, { room }, undefined);
        return;
      }
      if (saved.archived) {
        throw new Error("Restore room before sending");
      }
      authority.assertCurrent();
      checks.set(id, () => {
        const cfg = check();
        if (!saved.agents.every((agent) => listAgentIds(cfg).includes(agent))) {
          throw new Error("Member unavailable");
        }
        return cfg;
      });
      if (req.method === "groupChat.stop") {
        room = engine.stop(id, field(params.messageId));
      } else if (req.method === "groupChat.retry") {
        room = engine.retry(id, field(params.messageId));
      } else if (req.method === "groupChat.send") {
        const agents = recipients(params.agents ?? saved.agents, saved.agents);
        if (
          Buffer.byteLength(JSON.stringify(saved)) +
            saved.messages.filter((p) => p.status !== "published").length * 33000 +
            agents.length * 33000 >
          850000
        ) {
          throw new Error("Room limit");
        }
        room = engine.send(
          id,
          field(params.text, 6000),
          agents,
          field(params.requestId).trim(),
          params.replyTo === undefined ? undefined : field(params.replyTo),
        );
      } else {
        throw new Error("Invalid operation");
      }
    }
    await flush();
    respond(true, { room }, undefined);
  }
  return (options: GatewayRequestHandlerOptions) => {
    const next = queue
      .then(() => handle(options))
      .catch(() => {
        options.respond(
          false,
          undefined,
          errorShape(
            failed ? ErrorCodes.UNAVAILABLE : ErrorCodes.INVALID_REQUEST,
            failed ? "Room storage unavailable" : "Group chat request rejected",
          ),
        );
      });
    queue = next;
    return next;
  };
}
const handleRoom = createRoomService({ load: loadRooms, save: saveRoom, run: runRoomTurn });
export const groupChatHandlers: GatewayRequestHandlers = {
  "groupChat.list": handleRoom,
  "groupChat.create": handleRoom,
  "groupChat.update": handleRoom,
  "groupChat.send": handleRoom,
  "groupChat.stop": handleRoom,
  "groupChat.retry": handleRoom,
};
