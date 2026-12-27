/* @vitest-environment jsdom */
import { flush } from "solid-js";
import { expect, it } from "vitest";
import { makeBootRoster } from "../app/bootstrap.test-support.ts";
import {
  createContext,
  createGatewayHarness,
  createSessions,
} from "../test-helpers/app-sidebar.ts";
import { createTestGatewayClient } from "../test-helpers/gateway-client.ts";
import { mountSolid } from "../test-helpers/mount-solid.ts";
import { waitForSolid } from "../test-helpers/solid-settle.ts";
import { TeamRoomSidebar } from "./team-room-sidebar.tsx";
import { teamRooms } from "./team-room-state.ts";

it("keeps group rooms separate and retires pending reads on a client switch", async () => {
  const room = {
    id: "first",
    name: "Workshop",
    coordinator: "main",
    agents: ["main", "other"],
    messages: [],
  };
  const pending = Promise.withResolvers<unknown>();
  let reads = 0;
  const harness = createGatewayHarness(
    createTestGatewayClient(async (method) => {
      if (method !== "groupChat.list") {
        return {};
      }
      reads++;
      return reads === 1 ? { rooms: [room] } : pending.promise;
    }),
  );
  const context = createContext(
    harness.gateway,
    createSessions("main", ["agent:main:main"]),
    makeBootRoster({
      agents: [
        { id: "main", name: "Harbor" },
        { id: "other", name: "Other" },
      ],
    }),
  );
  const ui = mountSolid(() => <TeamRoomSidebar context={context} />);
  flush();
  expect(reads).toBe(0);
  const hello = harness.gateway.snapshot.hello!;
  harness.publish({
    hello: {
      ...hello,
      features: { ...hello.features, methods: ["groupChat.list", "groupChat.create"] },
    },
  });
  await waitForSolid(() => expect(ui.getByText("Workshop")).toBeDefined());
  ui.getByText("Workshop").click();
  flush();
  const old = teamRooms(harness.gateway);
  expect(old.selected()).toBe("first");
  const task = old.refresh();
  harness.publish({
    client: createTestGatewayClient(async () => ({
      rooms: [{ ...room, id: "second", name: "New workspace" }],
    })),
  });
  await waitForSolid(() => expect(ui.getByText("New workspace")).toBeDefined());
  pending.resolve({ rooms: [room] });
  await task;
  flush();
  expect(ui.queryByText("Workshop")).toBeNull();
  expect(teamRooms(harness.gateway).selected()).toBeUndefined();
});
