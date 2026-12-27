import { expect, it } from "vitest";
import type { Room } from "./group-chat-engine.js";
import { recoverRoom } from "./group-chat-recovery.js";

it("keeps published history and interrupts pending attempts only once", () => {
  const saved: Room = {
    id: "test",
    name: "Test",
    agents: ["a", "b"],
    coordinator: "a",
    messages: [
      { id: "q", seq: 1, author: "human", text: "question", status: "published" },
      { id: "a", seq: 2, author: "a", text: "answer", status: "published", replyTo: "q" },
      { id: "b", seq: 3, author: "b", text: "", status: "running", replyTo: "q" },
    ],
  };
  const loaded = recoverRoom(saved);
  expect(loaded.messages.slice(0, 2)).toEqual(saved.messages.slice(0, 2));
  expect(loaded.messages[2]).toEqual({ ...saved.messages[2], status: "interrupted" });
  expect(recoverRoom(loaded)).toBe(loaded);
});
