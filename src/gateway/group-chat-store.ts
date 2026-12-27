import { z } from "zod";
import { createCorePluginStateKeyedStore } from "../plugin-state/plugin-state-store.js";
import type { Room } from "./group-chat-engine.js";

const identifier = z
  .string()
  .min(1)
  .refine((value) => value.trim() === value);
const storedRoom = z.strictObject({
  version: z.literal(1),
  room: z.strictObject({
    archived: z.boolean().optional(),
    id: identifier,
    name: z.string().refine((name) => name.trim().length > 0),
    agents: z.array(identifier).min(2),
    coordinator: identifier,
    messages: z.array(
      z.strictObject({
        id: identifier,
        author: identifier,
        text: z.string(),
        status: z.enum(["published", "running", "failed", "stopped", "silent", "interrupted"]),
        replyTo: identifier.optional(),
        seq: z.number().int().positive(),
      }),
    ),
  }),
});

function validate(key: string, value: unknown) {
  const parsed = storedRoom.safeParse(value);
  if (!parsed.success) {
    throw new Error("Invalid or unsupported group chat record");
  }
  const { room } = parsed.data;
  const members = new Set(room.agents);
  if (
    key !== room.id ||
    members.size !== room.agents.length ||
    members.has("human") ||
    !members.has(room.coordinator)
  ) {
    throw new Error("Invalid group chat identity or membership");
  }
  const seen = new Map<string, string>();
  let last = 0;
  for (const post of room.messages) {
    if (
      seen.has(post.id) ||
      post.seq <= last ||
      (post.replyTo !== undefined && !seen.has(post.replyTo)) ||
      (post.author === "human"
        ? post.status !== "published"
        : !members.has(post.author) || !post.replyTo || seen.get(post.replyTo) !== "human")
    ) {
      throw new Error("Invalid group chat history");
    }
    seen.set(post.id, post.author);
    last = post.seq;
  }
  return parsed.data;
}

// Owner-only, one atomic retained snapshot per room. Never evict or truncate history.
function rooms() {
  return createCorePluginStateKeyedStore<unknown>({
    ownerId: "core:group-chat",
    namespace: "rooms",
    retention: "retained",
  });
}

export async function loadRooms(): Promise<Room[]> {
  const entries = await rooms().entries();
  return entries.map(({ key, value }) => validate(key, value).room);
}

export async function saveRoom(room: Room): Promise<void> {
  const snapshot = validate(room.id, { version: 1, room });
  await rooms().register(room.id, snapshot);
}
