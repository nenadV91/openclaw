import type { Room } from "./group-chat-engine.js";

// Only on cold load, never while a room has a live engine.
export function recoverRoom(room: Room): Room {
  if (!room.messages.some((post) => post.status === "running")) {
    return room;
  }
  return {
    ...room,
    messages: room.messages.map((post) =>
      post.status === "running" ? { ...post, status: "interrupted", text: "" } : post,
    ),
  };
}
