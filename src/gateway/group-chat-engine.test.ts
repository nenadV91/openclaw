import { expect, it, vi } from "vitest";
import { GroupChatEngine, type Post, type Room } from "./group-chat-engine.js";

type Call = {
  agentId: string;
  history: Post[];
  signal: AbortSignal;
  resolve: (text: string) => void;
  reject: (error: Error) => void;
};

function setup() {
  let stored = JSON.stringify({
    id: "room",
    name: "Room",
    agents: ["alice", "bob", "carol"],
    coordinator: "alice",
    messages: [],
  } satisfies Room);
  const calls: Call[] = [];
  const saves: Room[] = [];
  const read = () => JSON.parse(stored) as Room;
  const save = vi.fn((room: Room) => {
    stored = JSON.stringify(room);
    saves.push(read());
  });
  const createEngine = () =>
    new GroupChatEngine({
      load: (id) => (id === "room" ? read() : undefined),
      save,
      run: ({ agentId, history, signal }) =>
        new Promise((resolve, reject) => {
          calls.push({ agentId, history, signal, resolve, reject });
        }),
    });
  const status = (id: string) => read().messages.find((post) => post.id === id)?.status;
  return { engine: createEngine(), createEngine, calls, saves, save, read, status };
}

function replyId(room: Room, agentId: string, questionId: string): string {
  const post = room.messages.find(
    (entry) => entry.author === agentId && entry.replyTo === questionId,
  );
  if (!post) {
    throw new Error(`Missing reply from ${agentId}`);
  }
  return post.id;
}

it("persists placeholders, then runs only the selected agents once with one cutoff", async () => {
  const { engine, calls, saves, read } = setup();
  const room = engine.send("room", "@carol hello", ["alice", "bob", "alice"], "q1");

  expect(room.messages.map(({ author, status, seq }) => [author, status, seq])).toEqual([
    ["human", "published", 1],
    ["alice", "running", 2],
    ["bob", "running", 3],
  ]);
  expect(saves).toEqual([room]);
  expect(calls.map((call) => call.agentId)).toEqual(["alice", "bob"]);

  calls[0]?.resolve("@bob @carol continue");
  await vi.waitFor(() => expect(read().messages[1]?.status).toBe("published"));
  expect(read().messages[2]?.status).toBe("running");
  calls[1]?.resolve("NO_REPLY");
  await vi.waitFor(() => expect(read().messages[2]?.status).toBe("silent"));

  expect(read().messages[2]?.text).toBe("");
  expect(saves).toHaveLength(3);
  expect(calls).toHaveLength(2);
  for (const call of calls) {
    expect(call.history).toEqual([
      { id: "q1", author: "human", text: "@carol hello", status: "published", seq: 1 },
    ]);
  }
});

it("rejects invalid and overlapping sends without saving or running", () => {
  const { engine, calls, save } = setup();
  expect(() => engine.send("missing", "hi", ["alice"], "q")).toThrow("Room not found");
  expect(() => engine.send("room", "hi", [], "q")).toThrow("at least one agent");
  expect(() => engine.send("room", " ", ["alice"], "q")).toThrow("message text");
  expect(() => engine.send("room", "hi", ["alice", "mallory"], "q")).toThrow("not a member");
  expect(() => engine.send("room", "hi", ["alice"], "q", "gone")).toThrow("not available");
  expect(save).not.toHaveBeenCalled();

  engine.send("room", "first", ["alice"], "q1");
  expect(() => engine.send("room", "second", ["bob"], "q2")).toThrow("Wait for the current");
  expect(save).toHaveBeenCalledTimes(1);
  expect(calls).toHaveLength(1);
});

it("deduplicates a request across engine restarts and rejects changed payloads", async () => {
  const { engine, createEngine, calls, status } = setup();
  const room = engine.send("room", "hi", ["alice", "bob"], "q1");
  expect(engine.send("room", "hi", ["bob", "alice"], "q1")).toEqual(room);
  calls[0]?.resolve("A");
  calls[1]?.resolve("B");
  await vi.waitFor(() => expect(status(replyId(room, "bob", "q1"))).toBe("published"));

  const restarted = createEngine();
  expect(restarted.send("room", "hi", ["alice", "bob"], "q1").messages).toHaveLength(3);
  expect(() => restarted.send("room", "changed", ["alice", "bob"], "q1")).toThrow("already used");
  expect(() => restarted.send("room", "hi", ["alice"], "q1")).toThrow("already used");
  expect(calls).toHaveLength(2);
});

it("stops one agent and discards its late result even after a retry", async () => {
  const { engine, calls, read, status } = setup();
  const room = engine.send("room", "hi", ["alice", "bob"], "q1");
  const alice = replyId(room, "alice", "q1");
  const bob = replyId(room, "bob", "q1");

  engine.stop("room", alice);
  expect(calls.map((call) => call.signal.aborted)).toEqual([true, false]);
  expect([status(alice), status(bob)]).toEqual(["stopped", "running"]);

  engine.retry("room", alice);
  calls[0]?.resolve("late");
  calls[1]?.resolve("B");
  await vi.waitFor(() => expect(status(bob)).toBe("published"));
  expect(status(alice)).toBe("running");

  calls[2]?.resolve("fresh");
  await vi.waitFor(() => expect(status(alice)).toBe("published"));
  expect(read().messages.find((post) => post.id === alice)?.text).toBe("fresh");
  expect(engine.stop("room", alice)).toEqual(read());
});

it("retries a failure with its original cutoff without changing later snapshots", async () => {
  const { engine, calls, read, status } = setup();
  const first = engine.send("room", "one", ["alice", "bob"], "q1");
  const alice = replyId(first, "alice", "q1");
  calls[0]?.reject(new Error("model unavailable"));
  calls[1]?.resolve("B1");
  await vi.waitFor(() => expect(status(replyId(first, "bob", "q1"))).toBe("published"));
  expect(status(alice)).toBe("failed");

  const second = engine.send("room", "two", ["bob"], "q2");
  const bob = replyId(second, "bob", "q2");
  expect(calls[2]?.history.map((post) => post.text)).toEqual(["one", "B1", "two"]);
  calls[2]?.reject(new Error("model unavailable"));
  await vi.waitFor(() => expect(status(bob)).toBe("failed"));

  engine.retry("room", alice);
  expect(calls[3]?.history.map((post) => post.text)).toEqual(["one"]);
  expect(() => engine.send("room", "three", ["bob"], "q3")).toThrow("Wait for the current");
  calls[3]?.resolve("A1");
  await vi.waitFor(() => expect(status(alice)).toBe("published"));
  expect(() => engine.retry("room", alice)).toThrow("Only failed");

  engine.retry("room", bob);
  expect(calls[4]?.history.map((post) => post.text)).toEqual(["one", "B1", "two"]);
  const seqs = read().messages.map((post) => post.seq);
  expect(seqs).toEqual([...new Set(seqs)].toSorted((a, b) => a - b));
});

it("marks orphaned replies interrupted after restart without running them again", () => {
  const { engine, createEngine, calls, status } = setup();
  const alice = replyId(engine.send("room", "hi", ["alice"], "q1"), "alice", "q1");
  const restarted = createEngine();
  restarted.recover("room");
  expect(status(alice)).toBe("interrupted");
  expect(calls).toHaveLength(1);
  restarted.retry("room", alice);
  expect(status(alice)).toBe("running");
  expect(calls).toHaveLength(2);
});

it("does not run when the initial save fails and recovers when a final save fails", async () => {
  const { engine, calls, read, save, status } = setup();
  const failSave = () => {
    throw new Error("disk full");
  };
  save.mockImplementationOnce(failSave);
  expect(() => engine.send("room", "hi", ["alice"], "q1")).toThrow("disk full");
  expect(calls).toHaveLength(0);
  expect(read().messages).toEqual([]);

  const alice = replyId(engine.send("room", "hi", ["alice"], "q1"), "alice", "q1");
  save.mockImplementationOnce(failSave);
  calls[0]?.resolve("lost");
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(3));
  expect(status(alice)).toBe("running");
  engine.recover("room");
  expect(status(alice)).toBe("interrupted");
});
