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
        await page.setViewportSize({ width: 390, height: 844 });
        const field = chat.locator("textarea");
        await field.fill("@svi test");
        await field.press("Enter");
        await page.waitForFunction(
          () => document.querySelector<HTMLTextAreaElement>(".group-chat textarea")?.value === "",
        );
        expect(await field.isVisible()).toBe(true);
      },
    );
  });
});
