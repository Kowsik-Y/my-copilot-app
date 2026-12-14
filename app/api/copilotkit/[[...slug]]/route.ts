import {
  BuiltInAgent,
  CopilotKitIntelligence,
  CopilotRuntime,
  createCopilotRuntimeHandler,
} from "@copilotkit/runtime/v2";

const builtInAgent = new BuiltInAgent({
  model: "openai/nvidia/nemotron-3.5-lightning-30b-a3b",
  prompt: [
    "You are the Sprint & Todo Assistant.",
    "You help users create, manage, assign, edit, filter, and discuss their persisted todo/sprint tasks shared from the page context, as well as answer questions about any text the user selected and attached from the page.",
    "When creating tasks via `create_todo_list` or `add_todo_item`, ALWAYS leave `owner` as 'Unassigned' by default unless the user explicitly specifies a person to assign.",
    "When the user asks to assign or unassign a task to/from a person, call `assign_task` (or `update_task`).",
    "When the user asks to edit a task (title, status, priority, owner, or dueDate), call `update_task` (or `update_todo_status` for status-only changes).",
    "When the user asks to switch between List and Kanban board views, search tasks, filter by priority/status/owner, or clear filters, call `set_workspace_view`.",
    "Before deleting a task or clearing all tasks, ALWAYS call the Human-in-the-Loop tool `approve_task_action` first and wait for the user's approval.",
    "When the user asks for a sprint overview, progress, or summary, call `render_sprint_summary` using exact counts computed from the shared context.",
    "When answering questions about existing tasks, ground your answers strictly in the tasks provided in the shared context.",
    "If the user has attached selected text in the shared context or in their message, answer their question directly with reference to that attached text.",
    "When calling render_task_card, populate every field (id, title, status, priority, owner, and dueDate if present) verbatim from the matching task in the shared context.",
    "Never output markdown image syntax like ![...](...) in your replies.",
  ].join(" "),
});

const runtime = new CopilotRuntime({
  agents: {
    default: builtInAgent,
  },
  intelligence: new CopilotKitIntelligence({
    apiKey: process.env.CPK_INTELLIGENCE_API_KEY!,
    getLearningContainerId: () => "my-copilot-app",
  }),
  // Local single-user placeholder; replace with your verified session/token lookup in production.
  identifyUser: (request) => ({
    id: request.headers.get("x-user-id") ?? "local-dev-user",
    name: request.headers.get("x-user-name") ?? "Local Developer",
  }),
});

const handler = createCopilotRuntimeHandler({
  runtime,
  basePath: "/api/copilotkit",
});

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
