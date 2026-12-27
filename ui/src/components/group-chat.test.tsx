/* @vitest-environment jsdom */
import { createSignal, flush } from "solid-js";
import { expect, it, vi } from "vitest";
import { mountSolid } from "../test-helpers/mount-solid.ts";
import { waitForSolid } from "../test-helpers/solid-settle.ts";
import { GroupChat } from "./group-chat.tsx";
type Room = Parameters<typeof GroupChat>[0]["room"];
function setup(messages: Room["messages"] = []) {
  const initial: Room = {
    id: "one",
    name: "Planning",
    agents: ["a", "b", "c"],
    coordinator: "a",
    messages,
  };
  const [room, setRoom] = createSignal(initial);
  const request = vi.fn(async (_method: string, _params: Record<string, unknown>) => ({
    room: initial,
  }));
  const refresh = vi.fn();
  const close = vi.fn();
  const ui = mountSolid(() => (
    <GroupChat
      room={room()}
      agents={[
        { id: "a", name: "Astra GPT" },
        { id: "b", name: "Scout" },
        { id: "c", name: "Scout" },
      ]}
      request={request}
      refresh={refresh}
      onClose={close}
    />
  ));
  flush();
  const input = () => ui.getByRole("textbox");
  function type(text: string) {
    const el = input();
    if (!(el instanceof HTMLTextAreaElement)) {
      throw new Error("Expected textarea");
    }
    el.value = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
  }
  function enter(shiftKey = false) {
    input().dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", shiftKey, bubbles: true, cancelable: true }),
    );
    flush();
  }
  const click = (name: string) => {
    ui.getByRole("button", { name }).click();
    flush();
  };
  return { ui, request, refresh, room, setRoom, type, enter, click, close };
}
it("resolves mentions once, blocks ambiguous tags, and defaults to everyone and permits compact names", async () => {
  const { ui, request, type, enter, refresh } = setup();
  for (const text of ["@Scout test", "@unknown test"]) {
    type(text);
    enter();
    expect(request).not.toHaveBeenCalled();
  }
  expect(ui.container.querySelector("fieldset")).toBeNull();
  type("@svi @b hi");
  expect(ui.getByRole("status").textContent).toContain("Everyone · 3");
  enter(true);
  expect(request).not.toHaveBeenCalled();
  enter();
  enter();
  await waitForSolid(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(request).toHaveBeenCalledExactlyOnceWith("groupChat.send", {
    roomId: "one",
    agents: ["a", "b", "c"],
    text: "@svi @b hi",
    requestId: expect.any(String),
  });
  type("Next");
  enter();
  expect(request).toHaveBeenLastCalledWith(
    "groupChat.send",
    expect.objectContaining({ agents: ["a", "b", "c"] }),
  );
  await waitForSolid(() => expect(refresh).toHaveBeenCalledTimes(2));
  type("@astraGPT test");
  enter();
  expect(request).toHaveBeenLastCalledWith(
    "groupChat.send",
    expect.objectContaining({ agents: ["a"] }),
  );
});
it("cites another agent and reuses the same request ID after uncertain delivery", async () => {
  const { ui, request, type, click, refresh } = setup([
    { id: "p", seq: 2, author: "a", text: "Token @svi", status: "published" },
  ]);
  request.mockRejectedValueOnce(new Error("Disconnected"));
  click("Reply to message");
  type("@b Check this");
  click("Send");
  await waitForSolid(() => expect(ui.getByRole("alert").textContent).toBe("Disconnected"));
  click("Send");
  await waitForSolid(() => expect(refresh).toHaveBeenCalledTimes(2));
  expect(request.mock.calls[1]).toEqual(request.mock.calls[0]);
  expect(request.mock.calls[0]?.[1]).toMatchObject({
    agents: ["b"],
    replyTo: "p",
    text: "@b Check this",
  });
});
it("keeps a draft during a round, deduplicates history and targets individual attempts", async () => {
  const active = { id: "r", seq: 3, author: "a", status: "running", text: "" } as const;
  const { ui, request, type, click, enter, setRoom, room, refresh } = setup([
    active,
    active,
    { id: "f", seq: 2, author: "b", status: "interrupted", text: "" },
  ]);
  type("@b hello");
  enter();
  expect(request).not.toHaveBeenCalled();
  click("Stop Astra GPT #3");
  await waitForSolid(() => expect(refresh).toHaveBeenCalledOnce());
  expect(request).toHaveBeenCalledWith("groupChat.stop", { roomId: "one", messageId: "r" });
  setRoom({
    ...room(),
    messages: [
      { ...active, status: "stopped" },
      { id: "f", seq: 2, author: "b", status: "interrupted", text: "" },
    ],
  });
  flush();
  click("Retry Scout #2");
  expect(request).toHaveBeenLastCalledWith("groupChat.retry", { roomId: "one", messageId: "f" });
  await waitForSolid(() => expect(refresh).toHaveBeenCalledTimes(2));
  enter();
  expect(request).toHaveBeenLastCalledWith(
    "groupChat.send",
    expect.objectContaining({ agents: ["b"] }),
  );
  expect(ui.getAllByRole("article")).toHaveLength(2);
});
it("does not carry a draft or a late failure into another room", async () => {
  const { ui, request, type, click, setRoom, room, close } = setup();
  let rejectRequest: ((error: Error) => void) | undefined;
  request.mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      rejectRequest = reject;
    }),
  );
  type("private to one");
  click("Send");
  setRoom({ ...room(), id: "two" });
  flush();
  if (!rejectRequest) {
    throw new Error("No pending request");
  }
  rejectRequest(new Error("late"));
  await Promise.resolve();
  flush();
  expect(ui.queryByRole("alert")).toBeNull();
  expect(ui.getByRole("textbox")).toHaveProperty("value", "");
  click("Close");
  expect(close).toHaveBeenCalledOnce();
});
it("uses native sender groups and omits repeated delivery labels", () => {
  const { ui } = setup([
    { id: "q", author: "human", seq: 1, text: "Hello", status: "published" },
    { id: "r", author: "a", seq: 2, text: "Welcome", status: "published", replyTo: "q" },
  ]);
  expect(ui.container.querySelector(".chat-group.user .chat-bubble")?.textContent).toContain(
    "Hello",
  );
  expect(ui.container.querySelector(".chat-group.assistant .chat-bubble")?.textContent).toContain(
    "Welcome",
  );
  expect(ui.container.querySelector(".agent-chat__input textarea")).toBe(ui.getByRole("textbox"));
  expect(ui.container.textContent).not.toContain("Published");
});
