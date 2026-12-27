import { expect, it } from "vitest";
import { installMockGateway, waitForControlUiRoute } from "../test-helpers/control-ui-e2e.ts";
import { createControlUiE2eSuite } from "./control-ui-e2e-suite.test-support.ts";
const suite = createControlUiE2eSuite({ name: "Shared group chat" });
suite.define(() => {
  it("opens a team room, renders three authors and supports keyboard input at mobile width", async () => {
    await suite.withPage(
      { viewport: { width: 1280, height: 900 }, locale: "en-US" },
      async ({ page }) => {
        const agents = ["main", "design", "research"];
        const room = {
          id: "workshop",
          name: "Workshop",
          agents,
          coordinator: "main",
          messages: ["human", ...agents].map((author, i) => ({
            id: String(i),
            seq: i + 1,
            author,
            status: "published",
            text: "Post from " + author,
            replyTo: i ? "0" : undefined,
          })),
        };
        await installMockGateway(page, {
          featureMethods: ["groupChat.list", "groupChat.send", "groupChat.create"],
          methodResponses: {
            "agents.list": {
              defaultId: "main",
              mainKey: "main",
              scope: "per-sender",
              agents: agents.map((id) => ({ id, name: id })),
            },
            "groupChat.list": { rooms: [room] },
            "groupChat.send": { room },
          },
        });
        await page.goto(suite.server.baseUrl + "chat");
        await waitForControlUiRoute(page, { routeId: "chat" });
        await page
          .locator(".team-rooms")
          .getByText("Workshop", { exact: true })
          .click({ timeout: 10000 });
        const chat = page.locator(".group-chat");
        await chat.getByText("Post from research", { exact: true }).waitFor({ timeout: 8000 });
        expect(await chat.locator(".group-chat-author").allTextContents()).toEqual(agents);
        await page.setViewportSize({ width: 390, height: 844 });
        const field = chat.locator("textarea");
        await field.fill("test");

        await field.press("Enter");
        await page.waitForFunction(
          () => document.querySelector<HTMLTextAreaElement>(".group-chat textarea")?.value === "",
        );
        expect(await field.isVisible()).toBe(true);
      },
    );
  });
  it("moves an existing session to Multi-agent without creating a room", async () => {
    await suite.withPage(
      { viewport: { width: 1280, height: 900 }, locale: "en-US" },
      async ({ page }) => {
        const row = {
          key: "agent:main:launch",
          kind: "direct" as const,
          displayName: "Launch handoff",
          updatedAt: 1,
        };
        const gateway = await installMockGateway(page, {
          sessions: [row],
          featureMethods: ["groupChat.list", "sessions.list"],
          methodResponses: {
            "agents.list": {
              defaultId: "main",
              mainKey: "main",
              scope: "per-sender",
              agents: [
                { id: "main", name: "Harbor" },
                { id: "research", name: "Research" },
              ],
            },
            "groupChat.list": {
              rooms: [
                {
                  id: "existing",
                  name: "Workshop",
                  agents: ["main", "research"],
                  coordinator: "main",
                  messages: [],
                },
              ],
            },
          },
        });
        await page.goto(suite.server.baseUrl + "chat");
        await waitForControlUiRoute(page, { routeId: "chat" });
        const sidebar = page.locator("openclaw-app-sidebar");
        await sidebar.locator(".sidebar-agent-card__main").click();
        await page.getByRole("menuitem", { name: "Show all", exact: true }).click();
        await sidebar
          .locator('[data-agent-group="main"]')
          .getByRole("link", { name: /Launch handoff/ })
          .waitFor({ timeout: 8000 });
        await gateway.setSessionsListResponse({
          sessions: [
            {
              ...row,
              updatedAt: 2,
              participants: [
                { identity: { type: "agent", id: "main" } },
                { identity: { type: "agent", id: "research" } },
              ],
            },
          ],
        });
        await gateway.emitGatewayEvent("sessions.changed", {
          reason: "updated",
          sessionKey: row.key,
        });
        await sidebar
          .locator('[data-session-section="agent:multi"]')
          .getByRole("link", { name: /Launch handoff/ })
          .waitFor({ timeout: 8000 });
        expect(await sidebar.getByRole("link", { name: /Launch handoff/ }).count()).toBe(1);
        expect(await sidebar.locator(".team-rooms__room span").allTextContents()).toEqual([
          "Workshop",
        ]);
      },
    );
  });
});
