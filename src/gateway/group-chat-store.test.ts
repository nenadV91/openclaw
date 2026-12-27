import { expect, it } from "vitest";
import { createCorePluginStateKeyedStore } from "../plugin-state/plugin-state-store.js";
import { closeOpenClawStateDatabaseAsync } from "../state/openclaw-state-db.js";
import { withOpenClawTestState } from "../test-utils/openclaw-test-state.js";
import type { Room } from "./group-chat-engine.js";
import { loadRooms, saveRoom } from "./group-chat-store.js";

it("retains whole room snapshots after reopen and rejects malformed replacements", async () => {
  await withOpenClawTestState({ label: "group-chat-store", applyEnv: true }, async () => {
    const room: Room = {
      id: "demo",
      name: "Demo",
      coordinator: "a",
      agents: ["a", "b"],
      messages: [
        { id: "q", author: "human", seq: 1, status: "published", text: "hello" },
        { id: "r", author: "a", seq: 2, status: "running", text: "", replyTo: "q" },
      ],
    };
    expect(await loadRooms()).toEqual([]);
    await saveRoom({ ...room, messages: [] });
    await saveRoom(room);
    await closeOpenClawStateDatabaseAsync();
    expect(await loadRooms()).toEqual([room]);
    await expect(saveRoom({ ...room, coordinator: "other" })).rejects.toThrow("membership");
    await expect(saveRoom({ ...room, messages: room.messages.toReversed() })).rejects.toThrow(
      "history",
    );
    await expect(saveRoom({ ...room, name: "a".repeat(1_048_576) })).rejects.toThrow();
    expect(await loadRooms()).toEqual([room]);
    const store = createCorePluginStateKeyedStore({
      ownerId: "core:group-chat",
      namespace: "rooms",
      retention: "retained",
    });
    await store.register("future", { version: 2, room: { ...room, id: "future" } });
    await expect(loadRooms()).rejects.toThrow("unsupported");
  });
});
