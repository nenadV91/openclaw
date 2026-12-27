import { randomUUID } from "node:crypto";
import { runGroupThread } from "../auto-reply/group-thread.js";
import { isSilentReplyText } from "../auto-reply/tokens.js";
import { createSubsystemLogger } from "../logging/subsystem.js";

export type Post = {
  id: string;
  author: string;
  text: string;
  status: "published" | "running" | "failed" | "stopped" | "silent" | "interrupted";
  replyTo?: string;
  seq: number;
};

export type Room = {
  archived?: boolean;
  id: string;
  name: string;
  agents: string[];
  coordinator: string;
  messages: Post[];
};

type GroupChatEngineOptions = {
  load: (id: string) => Room | undefined;
  save: (room: Room) => void;
  run: (input: {
    room: Room;
    agentId: string;
    history: Post[];
    signal: AbortSignal;
  }) => Promise<string>;
};

const HUMAN_AUTHOR = "human";
const log = createSubsystemLogger("gateway/group-chat");

function nextSeq(room: Room): number {
  return room.messages.reduce((max, post) => Math.max(max, post.seq), 0) + 1;
}

function findPost(room: Room, messageId: string): Post | undefined {
  return room.messages.find((post) => post.id === messageId);
}

function requireReply(room: Room, messageId: string): Post {
  const post = findPost(room, messageId);
  if (!post || post.author === HUMAN_AUTHOR) {
    throw new Error("Agent reply not found in this room");
  }
  return post;
}

export class GroupChatEngine {
  private readonly active = new Map<string, AbortController>();

  constructor(private readonly options: GroupChatEngineOptions) {}

  send(roomId: string, text: string, agents: string[], requestId: string, replyTo?: string): Room {
    const room = this.recover(roomId);
    const selected = [...new Set(agents)];
    if (!requestId.trim() || !text.trim() || selected.length === 0) {
      throw new Error("A request ID, message text and at least one agent are required");
    }
    const existing = findPost(room, requestId);
    if (existing) {
      const recipients = room.messages
        .filter((post) => post.author !== HUMAN_AUTHOR && post.replyTo === requestId)
        .map((post) => post.author);
      if (
        existing.author !== HUMAN_AUTHOR ||
        existing.text !== text ||
        existing.replyTo !== replyTo ||
        recipients.length !== selected.length ||
        !recipients.every((agentId) => selected.includes(agentId))
      ) {
        throw new Error("Request ID was already used for a different message");
      }
      return room;
    }
    if (selected.some((agentId) => !room.agents.includes(agentId))) {
      throw new Error("Selected agent is not a member of this room");
    }
    if (room.messages.some((post) => post.status === "running")) {
      throw new Error("Wait for the current replies to finish or stop them");
    }
    if (replyTo !== undefined && findPost(room, replyTo)?.status !== "published") {
      throw new Error("Referenced message is not available");
    }
    const seq = nextSeq(room);
    const question: Post = {
      id: requestId,
      author: HUMAN_AUTHOR,
      text,
      status: "published",
      ...(replyTo === undefined ? {} : { replyTo }),
      seq,
    };
    const replies = selected.map((agentId, index): Post => ({
      id: randomUUID(),
      author: agentId,
      text: "",
      status: "running",
      replyTo: requestId,
      seq: seq + index + 1,
    }));
    room.messages.push(question, ...replies);
    this.options.save(structuredClone(room));
    this.start(room, question, replies);
    return room;
  }

  stop(roomId: string, messageId: string): Room {
    const room = this.recover(roomId);
    const post = requireReply(room, messageId);
    if (post.status !== "running") {
      return room;
    }
    post.status = "stopped";
    this.options.save(structuredClone(room));
    const key = this.key(roomId, messageId);
    const controller = this.active.get(key);
    this.active.delete(key);
    controller?.abort();
    return room;
  }

  retry(roomId: string, messageId: string): Room {
    const room = this.recover(roomId);
    const post = requireReply(room, messageId);
    if (post.status !== "failed" && post.status !== "stopped" && post.status !== "interrupted") {
      throw new Error("Only failed, stopped or interrupted replies can be retried");
    }
    if (!room.agents.includes(post.author)) {
      throw new Error("Agent is no longer a member of this room");
    }
    if (room.messages.some((other) => other.author === post.author && other.status === "running")) {
      throw new Error("This agent is already replying in this room");
    }
    const question = post.replyTo === undefined ? undefined : findPost(room, post.replyTo);
    if (!question || question.author !== HUMAN_AUTHOR) {
      throw new Error("Original message is not available");
    }
    post.seq = nextSeq(room);
    post.status = "running";
    post.text = "";
    room.messages.sort((a, b) => a.seq - b.seq);
    this.options.save(structuredClone(room));
    this.start(room, question, [post]);
    return room;
  }

  recover(roomId: string): Room {
    const stored = this.options.load(roomId);
    if (!stored) {
      throw new Error("Room not found");
    }
    const room = structuredClone(stored);
    let changed = false;
    for (const post of room.messages) {
      if (post.status === "running" && !this.active.has(this.key(roomId, post.id))) {
        post.status = "interrupted";
        changed = true;
      }
    }
    if (changed) {
      this.options.save(structuredClone(room));
    }
    return room;
  }

  private key(roomId: string, messageId: string): string {
    return JSON.stringify([roomId, messageId]);
  }

  private start(room: Room, question: Post, replies: Post[]): void {
    const snapshot = structuredClone(room);
    const history = snapshot.messages.filter(
      (post) => post.seq <= question.seq && post.status === "published",
    );
    const attempts = new Map(
      replies.map((post) => [post.author, { id: post.id, controller: new AbortController() }]),
    );
    for (const { id, controller } of attempts.values()) {
      this.active.set(this.key(room.id, id), controller);
    }
    const agents = [...attempts.keys()];
    const onError = (error: unknown) => {
      log.warn("Group chat reply could not be completed", {
        roomId: snapshot.id,
        error: String(error),
      });
    };
    void runGroupThread<void>({
      cfg: {},
      channel: "webchat",
      peerId: snapshot.id,
      messageId: randomUUID(),
      text: question.text,
      mentionedAgentIds: [],
      group: {
        agents,
        unknownAgentIds: [],
        qualified: true,
        configuredAgentCount: snapshot.agents.length,
        mentionGating: false,
        maxRounds: 1,
        maxTurns: agents.length,
        strategy: "parallel",
      },
      onError,
      runTurn: async ({ agentId }) => {
        const attempt = attempts.get(agentId);
        if (!attempt || attempt.controller.signal.aborted) {
          return;
        }
        let text = "";
        let status: Post["status"];
        try {
          text = await this.options.run({
            room: structuredClone(snapshot),
            agentId,
            history: structuredClone(history),
            signal: attempt.controller.signal,
          });
          status = !text.trim() || isSilentReplyText(text) ? "silent" : "published";
        } catch (error) {
          status = "failed";
          if (!attempt.controller.signal.aborted) {
            onError(error);
          }
        }
        this.settle(
          snapshot.id,
          attempt.id,
          attempt.controller,
          status,
          status === "published" ? text : "",
        );
      },
    }).catch(onError);
  }

  private settle(
    roomId: string,
    messageId: string,
    controller: AbortController,
    status: Post["status"],
    text: string,
  ): void {
    const key = this.key(roomId, messageId);
    if (this.active.get(key) !== controller) {
      return;
    }
    this.active.delete(key);
    const stored = this.options.load(roomId);
    if (!stored) {
      return;
    }
    const room = structuredClone(stored);
    const post = findPost(room, messageId);
    if (post?.status !== "running") {
      return;
    }
    post.status = status;
    post.text = text;
    this.options.save(room);
  }
}
