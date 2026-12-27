import { expect, it } from "vitest";
import { runGroupThread } from "./group-thread.js";

type Post = Readonly<{ author: string; text: string; seq: number; replyTo?: number }>;

// Isolated spike: no gateway, persistence, model or tool access.
function createRoom() {
  const members = ["alice", "bob"];
  const history: Post[] = [];
  let active = false;
  async function send(
    text: string,
    selected: string[],
    respond: (agent: string, snapshot: readonly Post[]) => Promise<string>,
  ) {
    const agents = [...new Set(selected)];
    if (active || !agents.length || agents.some((id) => !members.includes(id))) {
      throw new Error("Invalid room turn");
    }
    active = true;
    try {
      const seq = history.length + 1;
      history.push(Object.freeze({ author: "human", text, seq }));
      const snapshot = Object.freeze(history.slice());
      return await runGroupThread({
        cfg: { agents: { entries: { alice: {}, bob: {} } } },
        channel: "webchat",
        peerId: "demo",
        messageId: String(seq),
        text,
        group: {
          agents,
          configuredAgentCount: members.length,
          unknownAgentIds: [],
          qualified: true,
          mentionGating: false,
          maxRounds: 1,
          maxTurns: agents.length,
          strategy: "parallel",
        },
        mentionedAgentIds: [],
        runTurn: async ({ agentId }) => {
          const answer = await respond(agentId, snapshot);
          history.push(
            Object.freeze({ author: agentId, text: answer, seq: history.length + 1, replyTo: seq }),
          );
          return answer;
        },
      });
    } finally {
      active = false;
    }
  }
  return { send, history };
}

it("shares one cutoff across two participants without triggering another round", async () => {
  const room = createRoom();
  const inputs: (readonly Post[])[] = [];
  const result = await room.send("start", ["alice", "bob", "alice"], async (id, posts) => {
    inputs.push(posts);
    return id === "alice" ? "@bob continue" : "@alice continue";
  });
  expect(result.turnsStarted).toBe(2);
  expect(inputs).toHaveLength(2);
  expect(inputs[0]).toBe(inputs[1]);
  expect(inputs[0]).toEqual([{ author: "human", text: "start", seq: 1 }]);
  expect(room.history.map((p) => p.author).toSorted()).toEqual(["alice", "bob", "human"]);
  expect(room.history.slice(1).map((p) => p.replyTo)).toEqual([1, 1]);
});

it("lets a later recipient quote the first reply without routing on text", async () => {
  const room = createRoom();
  await room.send("@bob in quoted text", ["alice"], async () => "ORBIT-42");
  const result = await room.send(
    "quote",
    ["bob"],
    async (id, posts) => id + ":" + posts.find((p) => p.author === "alice")?.text,
  );
  expect(result.results).toEqual(["bob:ORBIT-42"]);
  expect(room.history.map((p) => p.author)).toEqual(["human", "alice", "human", "bob"]);
});

it("rejects empty and non-member selections before appending", async () => {
  const room = createRoom();
  for (const selection of [[], ["alice", "unknown"]]) {
    await expect(room.send("test", selection, async () => "unexpected")).rejects.toThrow(
      "Invalid room turn",
    );
  }
  expect(room.history).toEqual([]);
});
