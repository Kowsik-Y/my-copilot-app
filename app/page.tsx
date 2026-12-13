"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CopilotChatConfigurationProvider,
  CopilotChatInput,
  type CopilotChatInputProps,
  CopilotSidebar,
  CopilotThreadsDrawer,
  ToolCallStatus,
  useAgent,
  useAgentContext,
  useComponent,
  useConfigureSuggestions,
  useCopilotKit,
  useFrontendTool,
  useHumanInTheLoop,
} from "@copilotkit/react-core/v2";
import { z } from "zod";

type SprintTask = {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "done";
  priority: "low" | "medium" | "high";
  owner: string;
};

const INITIAL_TASKS: SprintTask[] = [
  {
    id: "TASK-101",
    title: "Wire CopilotKit Intelligence runtime",
    status: "done",
    priority: "high",
    owner: "Alex Rivera",
  },
  {
    id: "TASK-102",
    title: "Add persistent threads drawer",
    status: "in_progress",
    priority: "high",
    owner: "Samira Patel",
  },
  {
    id: "TASK-103",
    title: "Verify NVIDIA NIM tool calls and dark mode",
    status: "todo",
    priority: "medium",
    owner: "Jordan Lee",
  },
];

const taskCardPropsSchema = z.object({
  id: z.string().describe("Exact task ID from the shared sprint tasks context"),
  title: z
    .string()
    .describe("Exact task title from the shared sprint tasks context"),
  status: z
    .string()
    .describe("Exact task status from the shared sprint tasks context"),
  priority: z
    .string()
    .describe("Exact task priority from the shared sprint tasks context"),
  owner: z
    .string()
    .describe("Exact task owner from the shared sprint tasks context"),
});

const todoItemInputSchema = z.object({
  title: z.string().describe("Short, actionable todo item title"),
  priority: z
    .enum(["low", "medium", "high"])
    .default("medium")
    .describe("Priority level for the task"),
  owner: z.string().default("Unassigned").describe("Owner or assignee name"),
  status: z
    .enum(["todo", "in_progress", "done"])
    .default("todo")
    .describe("Initial status of the task"),
});

const sprintSummaryPropsSchema = z.object({
  total: z.number().describe("Total number of tasks"),
  done: z.number().describe("Number of tasks with status done"),
  inProgress: z.number().describe("Number of tasks with status in_progress"),
  todo: z.number().describe("Number of tasks with status todo"),
  highPriority: z.number().describe("Number of high priority tasks"),
});

function SprintSummaryCard({
  total,
  done,
  inProgress,
  todo,
  highPriority,
}: z.infer<typeof sprintSummaryPropsSchema>) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="my-2 rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between text-xs font-medium text-zinc-500 dark:text-zinc-400">
        <span>Sprint Progress</span>
        <span className="font-mono text-zinc-900 dark:text-zinc-100">
          {pct}% ({done}/{total})
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
        <div className="rounded-md bg-zinc-50 p-1.5 dark:bg-zinc-800/60">
          <div className="font-semibold text-zinc-900 dark:text-zinc-100">{todo}</div>
          <div className="text-[10px] text-zinc-500">Todo</div>
        </div>
        <div className="rounded-md bg-amber-50 p-1.5 dark:bg-amber-950/30">
          <div className="font-semibold text-amber-700 dark:text-amber-300">
            {inProgress}
          </div>
          <div className="text-[10px] text-amber-600/80 dark:text-amber-400/80">
            Active
          </div>
        </div>
        <div className="rounded-md bg-emerald-50 p-1.5 dark:bg-emerald-950/30">
          <div className="font-semibold text-emerald-700 dark:text-emerald-300">
            {done}
          </div>
          <div className="text-[10px] text-emerald-600/80 dark:text-emerald-400/80">
            Done
          </div>
        </div>
        <div className="rounded-md bg-rose-50 p-1.5 dark:bg-rose-950/30">
          <div className="font-semibold text-rose-700 dark:text-rose-300">
            {highPriority}
          </div>
          <div className="text-[10px] text-rose-600/80 dark:text-rose-400/80">
            High
          </div>
        </div>
      </div>
    </div>
  );
}

function TaskCard({
  id,
  title,
  status,
  priority,
  owner,
}: z.infer<typeof taskCardPropsSchema>) {
  return (
    <div className="my-2 rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-medium text-zinc-500 dark:text-zinc-400">
          {id}
        </span>
        <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          {priority}
        </span>
      </div>
      <h3 className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {title}
      </h3>
      <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
        <span>Status: {status}</span>
        <span>Owner: {owner}</span>
      </div>
    </div>
  );
}

function LiveTaskSync({
  itemsKey,
  items,
  active,
  onSync,
}: {
  itemsKey: string;
  items: Partial<SprintTask>[];
  active: boolean;
  onSync: (items: Partial<SprintTask>[]) => void;
}) {
  useEffect(() => {
    onSync(active ? items : []);
  }, [active, itemsKey, onSync]);

  useEffect(() => {
    return () => onSync([]);
  }, [onSync]);

  return null;
}

function SprintWorkspace({
  attachedText,
  onAttachText,
}: {
  attachedText: string | null;
  onAttachText: (text: string) => void;
}) {
  const [tasks, setTasks] = useState<SprintTask[]>(INITIAL_TASKS);
  const [streamingTasks, setStreamingTasks] = useState<Partial<SprintTask>[]>(
    [],
  );
  const [newlyAddedIds, setNewlyAddedIds] = useState<string[]>([]);
  const [todoPrompt, setTodoPrompt] = useState("");
  const [selectionBar, setSelectionBar] = useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const [isSending, setIsSending] = useState(false);

  const workspaceRef = useRef<HTMLElement>(null);
  const nextIdRef = useRef(104);

  const { copilotkit } = useCopilotKit();
  const { agent, isReady } = useAgent();

  useAgentContext({
    description: "Current sprint tasks",
    value: tasks,
  });

  useAgentContext({
    description: "User-selected text attached from the page",
    value: attachedText ?? "",
  });

  useComponent({
    name: "render_task_card",
    description:
      "Render a structured task card inline in the chat using the exact fields from the shared sprint tasks context.",
    parameters: taskCardPropsSchema,
    render: TaskCard,
  });

  useComponent({
    name: "render_sprint_summary",
    description:
      "Render a visual sprint progress and priority breakdown card in the chat using exact counts from the shared sprint tasks.",
    parameters: sprintSummaryPropsSchema,
    render: SprintSummaryCard,
  });

  useConfigureSuggestions({
    suggestions: [
      {
        title: "Generate Todo List",
        message: "Create a todo list for launching a Next.js AI app",
      },
      {
        title: "Sprint Summary",
        message: "Show a sprint summary breakdown of my current tasks",
      },
      {
        title: "Show Task Card",
        message: "Show me a task card for TASK-101",
      },
      {
        title: "Delete Task (HITL)",
        message: "Delete TASK-103 after asking my approval",
      },
    ],
  });

  useHumanInTheLoop({
    name: "approve_task_action",
    description:
      "Ask the user for explicit approval in the chat before deleting a task or clearing all tasks.",
    parameters: z.object({
      actionType: z
        .enum(["delete_task", "clear_all"])
        .describe("The destructive action requiring confirmation"),
      summary: z
        .string()
        .describe("Clear human-readable description of what will be changed"),
      targetTaskId: z
        .string()
        .optional()
        .describe("The task ID to delete when actionType is delete_task"),
    }),
    render: ({ args, status, respond, result }) => {
      if (status === ToolCallStatus.InProgress) {
        return (
          <div className="my-2 rounded-lg border border-amber-300/60 bg-amber-50/50 p-3 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
            Preparing approval request...
          </div>
        );
      }

      if (status === ToolCallStatus.Complete) {
        let approved = false;
        try {
          approved = Boolean(JSON.parse(result)?.approved);
        } catch {
          approved = result.includes("true");
        }
        return (
          <div className="my-2 rounded-lg border border-zinc-200 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <span
              className={`font-medium ${
                approved
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              {approved ? "✓ Action approved" : "✕ Action cancelled"}
            </span>
            {args.summary && (
              <p className="mt-1 text-zinc-600 dark:text-zinc-400">
                {args.summary}
              </p>
            )}
          </div>
        );
      }

      const handleApprove = async () => {
        if (args.actionType === "clear_all") {
          setTasks([]);
        } else if (args.actionType === "delete_task" && args.targetTaskId) {
          setTasks((prev) => prev.filter((t) => t.id !== args.targetTaskId));
        }
        await respond({
          approved: true,
          actionType: args.actionType,
          targetTaskId: args.targetTaskId ?? null,
        });
      };

      const handleReject = async () => {
        await respond({
          approved: false,
          reason: "User declined the action",
        });
      };

      return (
        <div className="my-2 space-y-2.5 rounded-lg border border-amber-300 bg-amber-50/70 p-3 text-xs shadow-xs dark:border-amber-700/70 dark:bg-amber-950/40">
          <div className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
            <span>Approval Required</span>
          </div>
          <p className="text-amber-800 dark:text-amber-100/90">
            {args.summary}
          </p>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleApprove}
              className="rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white transition-colors hover:bg-emerald-500"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={handleReject}
              className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
          </div>
        </div>
      );
    },
  });

  const markNewlyAdded = useCallback((ids: string[]) => {
    setNewlyAddedIds((prev) => [...new Set([...prev, ...ids])]);
    window.setTimeout(() => {
      setNewlyAddedIds((prev) => prev.filter((id) => !ids.includes(id)));
    }, 1200);
  }, []);

  useFrontendTool({
    name: "create_todo_list",
    description:
      "Create a todo list in the workspace from the user's prompt. Use mode 'replace' to start a fresh list or 'append' to add to existing tasks.",
    parameters: z.object({
      mode: z
        .enum(["replace", "append"])
        .default("replace")
        .describe("Whether to replace existing tasks or append to them"),
      items: z
        .array(todoItemInputSchema)
        .min(1)
        .describe("The list of todo items to create"),
    }),
    handler: async ({ mode, items }) => {
      const created: SprintTask[] = items.map((item) => {
        const id = `TASK-${nextIdRef.current++}`;
        return {
          id,
          title: item.title,
          priority: item.priority ?? "medium",
          owner: item.owner ?? "Unassigned",
          status: item.status ?? "todo",
        };
      });

      setTasks((prev) => (mode === "replace" ? created : [...prev, ...created]));
      setStreamingTasks([]);
      markNewlyAdded(created.map((t) => t.id));
      return {
        createdCount: created.length,
        mode,
        tasks: created,
      };
    },
    render: ({ status, args }) => {
      const streamingItems = Array.isArray(args?.items) ? args.items : [];
      const isDone = status === ToolCallStatus.Complete;
      const itemsKey = JSON.stringify(streamingItems);

      return (
        <>
          <LiveTaskSync
            itemsKey={itemsKey}
            items={streamingItems}
            active={!isDone}
            onSync={setStreamingTasks}
          />
          <div className="my-2 rounded-lg border border-zinc-200 bg-white p-3 text-xs shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
              <span
                className={`h-2 w-2 rounded-full ${
                  isDone ? "bg-emerald-500" : "animate-ping bg-blue-500"
                }`}
              />
              <span>
                {isDone
                  ? `Created ${streamingItems.length} todo item${streamingItems.length === 1 ? "" : "s"}`
                  : "Streaming todos into workspace..."}
              </span>
            </div>
          </div>
        </>
      );
    },
  });

  useFrontendTool({
    name: "add_todo_item",
    description: "Add a single todo item to the workspace list.",
    parameters: todoItemInputSchema,
    handler: async (item) => {
      const created: SprintTask = {
        id: `TASK-${nextIdRef.current++}`,
        title: item.title,
        priority: item.priority ?? "medium",
        owner: item.owner ?? "Unassigned",
        status: item.status ?? "todo",
      };
      setTasks((prev) => [...prev, created]);
      setStreamingTasks([]);
      markNewlyAdded([created.id]);
      return created;
    },
    render: ({ status, args }) => {
      const isDone = status === ToolCallStatus.Complete;
      const draftItem: Partial<SprintTask>[] = args?.title
        ? [
            {
              title: args.title,
              priority: args.priority,
              owner: args.owner,
              status: args.status,
            },
          ]
        : [];
      return (
        <>
          <LiveTaskSync
            itemsKey={JSON.stringify(draftItem)}
            items={draftItem}
            active={!isDone}
            onSync={setStreamingTasks}
          />
          <div className="my-1.5 flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
            <span
              className={`h-2 w-2 rounded-full ${
                isDone ? "bg-emerald-500" : "animate-pulse bg-blue-500"
              }`}
            />
            <span className="text-zinc-700 dark:text-zinc-200">
              {isDone ? "Added:" : "Adding:"} {args?.title ?? "task..."}
            </span>
          </div>
        </>
      );
    },
  });

  useFrontendTool({
    name: "update_todo_status",
    description: "Update the status of an existing task by its ID.",
    parameters: z.object({
      id: z.string().describe("Task ID such as TASK-101"),
      status: z.enum(["todo", "in_progress", "done"]).describe("New status"),
    }),
    handler: async ({ id, status }) => {
      let updated: SprintTask | undefined;
      setTasks((prev) =>
        prev.map((task) => {
          if (task.id !== id) return task;
          updated = { ...task, status };
          return updated;
        }),
      );
      return updated ?? { error: `Task ${id} not found` };
    },
  });

  const cycleStatus = (id: string) => {
    const order: SprintTask["status"][] = ["todo", "in_progress", "done"];
    setTasks((prev) =>
      prev.map((task) => {
        if (task.id !== id) return task;
        const next = order[(order.indexOf(task.status) + 1) % order.length];
        return { ...task, status: next };
      }),
    );
  };

  const sendToAgent = useCallback(
    async (content: string) => {
      if (!content.trim() || !isReady || isSending) return;
      setIsSending(true);
      try {
        agent.addMessage({
          id: crypto.randomUUID(),
          role: "user",
          content,
        });
        await copilotkit.runAgent({ agent });
      } finally {
        setIsSending(false);
      }
    },
    [agent, copilotkit, isReady, isSending],
  );

  const handleGenerateTodoList = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = todoPrompt.trim();
    if (!prompt) return;
    setTodoPrompt("");
    await sendToAgent(
      `Create a todo list for the following request using the create_todo_list tool: ${prompt}`,
    );
  };

  const handleSelectionCheck = useCallback(() => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    const container = workspaceRef.current;

    if (
      !text ||
      !selection ||
      selection.rangeCount === 0 ||
      !container ||
      !container.contains(selection.anchorNode)
    ) {
      setSelectionBar(null);
      return;
    }

    const rect = selection.getRangeAt(0).getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    setSelectionBar({
      text,
      top: Math.max(8, rect.bottom - containerRect.top + container.scrollTop + 8),
      left: Math.max(16, Math.min(rect.left - containerRect.left, containerRect.width - 240)),
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectionBar(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handleAttachSelection = () => {
    if (!selectionBar) return;
    onAttachText(selectionBar.text);
    setSelectionBar(null);
    window.getSelection()?.removeAllRanges();
  };

  return (
    <main
      ref={workspaceRef}
      onMouseUp={handleSelectionCheck}
      onKeyUp={handleSelectionCheck}
      className="relative flex-1 overflow-y-auto bg-zinc-50 p-8 dark:bg-zinc-950"
    >
      {selectionBar && (
        <div
          style={{ top: selectionBar.top, left: selectionBar.left }}
          className="absolute z-20 flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          <span className="max-w-[140px] truncate text-xs text-zinc-500 dark:text-zinc-400">
            “{selectionBar.text}”
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleAttachSelection}
            className="rounded-md bg-zinc-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            Attach to Chat
          </button>
        </div>
      )}

      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                Sprint &amp; Todo Workspace
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  agent.isRunning
                    ? "bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                    : isReady
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    agent.isRunning
                      ? "animate-ping bg-blue-500"
                      : isReady
                        ? "bg-emerald-500"
                        : "bg-zinc-400"
                  }`}
                />
                {agent.isRunning
                  ? "AG-UI Streaming"
                  : isReady
                    ? "AG-UI Ready"
                    : "Connecting"}
              </span>
            </div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Generate todos from a prompt, highlight text to attach to chat,
              or test Human-in-the-Loop approvals.
            </p>
          </div>
          <div className="flex gap-2">
            {tasks.length === 0 ? (
              <button
                type="button"
                onClick={() => setTasks(INITIAL_TASKS)}
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Restore sample tasks
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setTasks([])}
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Clear tasks
              </button>
            )}
          </div>
        </header>

        <form
          onSubmit={handleGenerateTodoList}
          className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-white p-3 shadow-xs sm:flex-row dark:border-zinc-800 dark:bg-zinc-900"
        >
          <input
            type="text"
            value={todoPrompt}
            onChange={(e) => setTodoPrompt(e.target.value)}
            placeholder="Describe a goal to generate a todo list (e.g. Launch a Next.js SaaS MVP)..."
            className="flex-1 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <button
            type="submit"
            disabled={!isReady || isSending || !todoPrompt.trim()}
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            {isSending ? "Generating..." : "Create Todo List"}
          </button>
        </form>

        {tasks.length === 0 && streamingTasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            No todo items on this page. Use the prompt bar above or ask the
            assistant in the sidebar to create a todo list.
          </div>
        ) : (
          <ul className="space-y-3">
            {tasks.map((task, idx) => {
              const isNew = newlyAddedIds.includes(task.id);
              const statusStyle =
                task.status === "done"
                  ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                  : task.status === "in_progress"
                    ? "bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60"
                    : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700";

              return (
                <li
                  key={task.id}
                  style={isNew ? { animationDelay: `${idx * 70}ms` } : undefined}
                  className={`flex items-center justify-between rounded-lg border bg-white p-4 shadow-xs transition-all duration-300 dark:bg-zinc-900 ${
                    isNew
                      ? "animate-todo-enter border-blue-400 ring-2 ring-blue-500/20 dark:border-blue-500/70"
                      : "border-zinc-200 dark:border-zinc-800"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                        {task.id}
                      </span>
                      <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {task.title}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      Owner: {task.owner} · Priority: {task.priority}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => cycleStatus(task.id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 active:scale-95 ${statusStyle}`}
                  >
                    {task.status}
                  </button>
                </li>
              );
            })}

            {streamingTasks.map((draft, idx) => (
              <li
                key={`streaming-${idx}`}
                className="animate-todo-enter flex items-center justify-between rounded-lg border border-blue-400/70 bg-white p-4 shadow-xs ring-2 ring-blue-500/15 dark:border-blue-500/60 dark:bg-zinc-900"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5 font-mono text-xs text-blue-600 dark:text-blue-400">
                      <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-500" />
                      DRAFT
                    </span>
                    <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {draft.title ?? "Creating task"}
                      <span className="ml-0.5 inline-block h-3.5 w-0.5 animate-pulse bg-blue-500 align-middle" />
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    Owner: {draft.owner ?? "..."} · Priority:{" "}
                    {draft.priority ?? "..."}
                  </p>
                </div>
                <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  {draft.status ?? "todo"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function SidebarInputWithAttachment({
  inputProps,
  attachedText,
  onClearAttachment,
}: {
  inputProps: CopilotChatInputProps;
  attachedText: string | null;
  onClearAttachment: () => void;
}) {
  const handleSubmit = async (message: string) => {
    if (attachedText) {
      const snippet = attachedText;
      onClearAttachment();
      await inputProps.onSubmitMessage?.(
        `Regarding this attached text:\n"${snippet}"\n\n${message}`,
      );
      return;
    }
    await inputProps.onSubmitMessage?.(message);
  };

  return (
    <div className="w-full">
      {attachedText && (
        <div className="mx-3 mb-2 flex items-start justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-2 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800/90 dark:text-zinc-200">
          <div className="min-w-0 flex-1">
            <div className="font-medium text-zinc-500 dark:text-zinc-400">
              Attached selection
            </div>
            <p className="mt-0.5 line-clamp-2 italic">“{attachedText}”</p>
          </div>
          <button
            type="button"
            onClick={onClearAttachment}
            aria-label="Remove attached selection"
            className="shrink-0 rounded px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
          >
            ✕
          </button>
        </div>
      )}
      <CopilotChatInput {...inputProps} onSubmitMessage={handleSubmit} />
    </div>
  );
}

export default function Home() {
  const [attachedText, setAttachedText] = useState<string | null>(null);

  return (
    <CopilotChatConfigurationProvider>
      <div className="flex h-dvh w-full overflow-hidden">
        <CopilotThreadsDrawer />
        <SprintWorkspace
          attachedText={attachedText}
          onAttachText={setAttachedText}
        />
        <CopilotSidebar
          defaultOpen={true}
          input={(inputProps) => (
            <SidebarInputWithAttachment
              inputProps={inputProps}
              attachedText={attachedText}
              onClearAttachment={() => setAttachedText(null)}
            />
          )}
        />
      </div>
    </CopilotChatConfigurationProvider>
  );
}
