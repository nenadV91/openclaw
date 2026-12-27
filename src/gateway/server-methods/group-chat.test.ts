import { expect, it, vi } from "vitest";
import type { Room } from "../group-chat-engine.js";
import { createRoomService } from "./group-chat.js";
import type { GatewayRequestHandlerOptions } from "./types.js";
function fixture() {
  const data = new Map<string, Room>();
  const run = vi.fn(async ({ agentId }: { agentId: string }) => "hello " + agentId);
  const load = vi.fn(async () => Array.from(data.values()));
  const service = createRoomService({
    load,
    save: async (room) => {
      data.set(room.id, structuredClone(room));
    },
    run,
  });
  const call = async (
    method: string,
    params: Record<string, unknown>,
    profileId = "gateway-owner",
  ) => {
    const respond = vi.fn();
    await service({
      req: { method: "groupChat." + method },
      params,
      respond,
      client: {
        connect: { role: "operator", scopes: ["operator.admin"] },
        internal: { authenticatedOperator: true },
        authenticatedUserProfile: { profileId },
      },
      context: {
        getRuntimeConfig: () => ({ agents: { entries: { alice: {}, bob: {}, carol: {} } } }),
      },
    } as unknown as GatewayRequestHandlerOptions);
    const result = respond.mock.calls[0];
    if (!result) {
      throw new Error("No Gateway response");
    }
    return result;
  };
  return { data, run, load, call };
}
it("rejects a non-owner before loading any room", async () => {
  const f = fixture();
  expect((await f.call("list", {}, "visitor"))[0]).toBe(false);
  expect(f.load).not.toHaveBeenCalled();
});
it("keeps a single three-agent round through a reconnect and isolates room history", async () => {
  const f = fixture();
  const agents = ["alice", "bob", "carol"];
  const create = async (name: string) =>
    (await f.call("create", { name, agents, coordinator: "alice" }))[1].room.id;
  const roomId = await create("one");
  const other = await create("two");
  const params = { roomId, agents, text: "hello", requestId: "q" };
  expect((await f.call("send", params))[0]).toBe(true);
  await vi.waitFor(() =>
    expect(f.data.get(roomId)?.messages.filter((p) => p.status === "published")).toHaveLength(4),
  );
  expect((await f.call("send", params))[0]).toBe(true);
  expect(f.run).toHaveBeenCalledTimes(3);
  expect(f.data.get(other)?.messages).toEqual([]);
  expect((await f.call("list", {}))[1].rooms).toHaveLength(2);
});

it("preserves history through edits, broadcasts by default and blocks archived sends", async () => {
  const f = fixture();
  const roomId = (
    await f.call("create", { name: "First", agents: ["alice", "bob"], coordinator: "alice" })
  )[1].room.id;
  const send = (requestId: string) => f.call("send", { roomId, text: "Hello", requestId });
  await send("one");
  await vi.waitFor(() =>
    expect(f.data.get(roomId)?.messages.filter((p) => p.status === "published")).toHaveLength(3),
  );
  const previous = f.data.get(roomId)?.messages;
  expect((await f.call("update", { roomId, addAgent: "unknown" }))[0]).toBe(false);
  expect((await f.call("update", { roomId, archived: true }, "other"))[0]).toBe(false);
  await f.call("update", { roomId, name: "Second", addAgent: "carol" });
  await f.call("update", { roomId, archived: true });
  expect((await send("two"))[0]).toBe(false);
  await f.call("update", { roomId, archived: false });
  expect(f.data.get(roomId)).toMatchObject({
    name: "Second",
    agents: ["alice", "bob", "carol"],
    messages: previous,
    archived: false,
  });
  await send("three");
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledTimes(5));
});
