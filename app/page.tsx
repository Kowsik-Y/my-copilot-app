"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CopilotChatConfigurationProvider,
  CopilotChatInput,
  type CopilotChatInputProps,
  CopilotPopup,
  CopilotThreadsDrawer,
  ToolCallStatus,
  useAgent,
  useAgentContext,
  useComponent,
  useConfigureSuggestions,
  useCopilotChatConfiguration,
  useCopilotKit,
  useFrontendTool,
  useHumanInTheLoop,
} from "@copilotkit/react-core/v2";
import { z } from "zod";

type TaskStatus = "todo" | "in_progress" | "done";
type TaskPriority = "low" | "medium" | "high";
type ViewMode = "list" | "kanban";

type SprintTask = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  owner: string;
  dueDate?: string;
};

type WorkspaceFilters = {
  search: string;
  priority: "all" | TaskPriority;
  status: "all" | TaskStatus;
  owner: string;
};

const STORAGE_KEY = "sprint_workspace_state_v1";
const UNASSIGNED = "Unassigned";
const DEFAULT_PEOPLE = ["Alex Rivera", "Samira Patel", "Jordan Lee"];

const DEFAULT_FILTERS: WorkspaceFilters = {
  search: "",
  priority: "all",
  status: "all",
  owner: "all",
};

const INITIAL_TASKS: SprintTask[] = [
  {
    id: "TASK-101",
    title: "Wire CopilotKit Intelligence runtime",
    status: "done",
    priority: "high",
    owner: UNASSIGNED,
    dueDate: "2026-12-12",
  },
  {
    id: "TASK-102",
    title: "Add persistent threads drawer",
    status: "in_progress",
    priority: "high",
    owner: UNASSIGNED,
    dueDate: "2026-12-15",
  },
  {
    id: "TASK-103",
    title: "Verify NVIDIA NIM tool calls and dark mode",
    status: "todo",
    priority: "medium",
    owner: UNASSIGNED,
    dueDate: "2026-12-18",
  },
];

const KANBAN_COLUMNS: { key: TaskStatus; label: string; accent: string }[] = [
  {
    key: "todo",
    label: "Todo",
    accent: "bg-zinc-400 dark:bg-zinc-500",
  },
  {
    key: "in_progress",
    label: "In Progress",
    accent: "bg-amber-500",
  },
  {
    key: "done",
    label: "Done",
    accent: "bg-emerald-500",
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
  dueDate: z
    .string()
    .optional()
    .describe("Optional due date from the shared sprint tasks context"),
});

const todoItemInputSchema = z.object({
  title: z.string().describe("Short, actionable todo item title"),
  priority: z
    .enum(["low", "medium", "high"])
    .default("medium")
    .describe("Priority level for the task"),
  owner: z
    .string()
    .default(UNASSIGNED)
    .describe(
      "Assignee name. MUST default to 'Unassigned' unless the user explicitly specifies a person to assign.",
    ),
  status: z
    .enum(["todo", "in_progress", "done"])
    .default("todo")
    .describe("Initial status of the task"),
  dueDate: z
    .string()
    .optional()
    .describe("Optional due date (e.g. YYYY-MM-DD or short label)"),
});

const sprintSummaryPropsSchema = z.object({
  total: z.number().describe("Total number of tasks"),
  done: z.number().describe("Number of tasks with status done"),
  inProgress: z.number().describe("Number of tasks with status in_progress"),
  todo: z.number().describe("Number of tasks with status todo"),
  highPriority: z.number().describe("Number of high priority tasks"),
});

function priorityBadgeClass(priority: string) {
  if (priority === "high") {
    return "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300";
  }
  if (priority === "medium") {
    return "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300";
  }
  return "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
}

function statusBadgeClass(status: TaskStatus) {
  if (status === "done") {
    return "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60";
  }
  if (status === "in_progress") {
    return "bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60";
  }
  return "bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700";
}

function computeNextId(list: SprintTask[]): number {
  let maxNum = 103;
  for (const t of list) {
    const match = /^TASK-(\d+)$/i.exec(t.id);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  return maxNum + 1;
}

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
  dueDate,
}: z.infer<typeof taskCardPropsSchema>) {
  return (
    <div className="my-2 rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs font-medium text-zinc-500 dark:text-zinc-400">
          {id}
        </span>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${priorityBadgeClass(
            priority,
          )}`}
        >
          {priority}
        </span>
      </div>
      <h3 className="mt-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {title}
      </h3>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <span>Status: {status}</span>
        <span>Owner: {owner}</span>
        {dueDate && <span>Due: {dueDate}</span>}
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

const ADD_PERSON_VALUE = "__add_person__";

function TaskAssigneeSelect({
  value,
  people,
  onAssign,
  compact = false,
}: {
  value: string;
  people: string[];
  onAssign: (person: string) => void;
  compact?: boolean;
}) {
  const normalizedValue = value.trim() || UNASSIGNED;
  const isUnassigned = normalizedValue.toLowerCase() === "unassigned";
  const [isAddingCustom, setIsAddingCustom] = useState(false);
  const [customName, setCustomName] = useState("");

  const options = useMemo(() => {
    const set = new Set<string>(people);
    if (!isUnassigned) set.add(normalizedValue);
    return Array.from(set).sort();
  }, [people, isUnassigned, normalizedValue]);

  const commitCustomPerson = () => {
    const trimmed = customName.trim();
    if (trimmed) {
      onAssign(trimmed);
    }
    setCustomName("");
    setIsAddingCustom(false);
  };

  if (isAddingCustom) {
    return (
      <span
        className="inline-flex items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="text"
          autoFocus
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitCustomPerson();
            } else if (e.key === "Escape") {
              e.stopPropagation();
              setCustomName("");
              setIsAddingCustom(false);
            }
          }}
          placeholder="Person name..."
          className="w-28 rounded border border-blue-400 bg-white px-2 py-0.5 text-xs text-zinc-900 focus:outline-none dark:border-blue-500 dark:bg-zinc-950 dark:text-zinc-100"
        />
        <button
          type="button"
          onClick={commitCustomPerson}
          className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
        >
          OK
        </button>
        <button
          type="button"
          onClick={() => {
            setCustomName("");
            setIsAddingCustom(false);
          }}
          className="rounded px-1 py-0.5 text-[11px] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          ✕
        </button>
      </span>
    );
  }

  return (
    <select
      aria-label="Assign task to person"
      value={isUnassigned ? UNASSIGNED : normalizedValue}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => {
        const selected = e.target.value;
        if (selected === ADD_PERSON_VALUE) {
          setIsAddingCustom(true);
          return;
        }
        onAssign(selected);
      }}
      className={`cursor-pointer rounded-md border transition-colors focus:border-zinc-400 focus:outline-none ${
        compact ? "max-w-[135px] px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"
      } ${
        isUnassigned
          ? "border-dashed border-zinc-300 bg-zinc-50 text-zinc-500 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400"
          : "border-blue-200 bg-blue-50/70 font-medium text-blue-700 hover:bg-blue-100/70 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300"
      }`}
    >
      <option value={UNASSIGNED}>Unassigned</option>
      {options.map((person) => (
        <option key={person} value={person}>
          {person}
        </option>
      ))}
      <option value={ADD_PERSON_VALUE}>+ New person...</option>
    </select>
  );
}

function TaskEditForm({
  task,
  people,
  onSave,
  onCancel,
}: {
  task: SprintTask;
  people: string[];
  onSave: (updated: SprintTask) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [owner, setOwner] = useState(task.owner || UNASSIGNED);
  const [customOwner, setCustomOwner] = useState("");
  const [isCustomOwner, setIsCustomOwner] = useState(false);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [dueDate, setDueDate] = useState(task.dueDate ?? "");

  const peopleOptions = useMemo(() => {
    const set = new Set<string>(people);
    if (task.owner && task.owner !== UNASSIGNED) set.add(task.owner);
    return Array.from(set).sort();
  }, [people, task.owner]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const resolvedOwner = isCustomOwner
      ? customOwner.trim() || UNASSIGNED
      : owner.trim() || UNASSIGNED;
    onSave({
      ...task,
      title: title.trim(),
      owner: resolvedOwner,
      priority,
      status,
      dueDate: dueDate.trim() || undefined,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="w-full space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs font-medium text-zinc-500 dark:text-zinc-400">
          Editing {task.id}
        </span>
      </div>
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Task title"
        className="w-full rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-sm text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {isCustomOwner ? (
          <div className="flex items-center gap-1">
            <input
              type="text"
              autoFocus
              value={customOwner}
              onChange={(e) => setCustomOwner(e.target.value)}
              placeholder="New assignee..."
              className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
            <button
              type="button"
              onClick={() => {
                setIsCustomOwner(false);
                setCustomOwner("");
              }}
              className="rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              ✕
            </button>
          </div>
        ) : (
          <select
            value={owner}
            onChange={(e) => {
              if (e.target.value === ADD_PERSON_VALUE) {
                setIsCustomOwner(true);
              } else {
                setOwner(e.target.value);
              }
            }}
            className="rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            <option value={UNASSIGNED}>Assign: Unassigned</option>
            {peopleOptions.map((p) => (
              <option key={p} value={p}>
                Assign: {p}
              </option>
            ))}
            <option value={ADD_PERSON_VALUE}>+ New person...</option>
          </select>
        )}
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
          className="rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        >
          <option value="low">Priority: low</option>
          <option value="medium">Priority: medium</option>
          <option value="high">Priority: high</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as TaskStatus)}
          className="rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        >
          <option value="todo">Status: todo</option>
          <option value="in_progress">Status: in_progress</option>
          <option value="done">Status: done</option>
        </select>
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="rounded-md border border-zinc-300 bg-zinc-50 px-2 py-1.5 text-xs text-zinc-900 focus:border-zinc-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
        />
      </div>
      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-3 py-1 text-xs font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Save
        </button>
      </div>
    </form>
  );
}

function SprintWorkspace({
  attachedText,
  onAttachText,
  isHistoryOpen,
  onToggleHistory,
}: {
  attachedText: string | null;
  onAttachText: (text: string) => void;
  isHistoryOpen: boolean;
  onToggleHistory: () => void;
}) {
  const [tasks, setTasks] = useState<SprintTask[]>(INITIAL_TASKS);
  const [people, setPeople] = useState<string[]>(DEFAULT_PEOPLE);
  const [viewMode, setViewMode] = useState<ViewMode>("list");
  const [filters, setFilters] = useState<WorkspaceFilters>(DEFAULT_FILTERS);
  const [isHydrated, setIsHydrated] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskAssignee, setNewTaskAssignee] = useState<string>(UNASSIGNED);
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>("medium");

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

  const registerPerson = useCallback((name: string) => {
    const trimmed = name.trim();
    if (!trimmed || trimmed.toLowerCase() === "unassigned") return;
    setPeople((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
  }, []);

  // Hydrate persisted state from localStorage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          tasks?: SprintTask[];
          people?: string[];
          viewMode?: ViewMode;
          nextId?: number;
        };
        if (Array.isArray(parsed.tasks)) {
          const normalizedTasks = parsed.tasks.map((t) => ({
            ...t,
            owner: t.owner?.trim() || UNASSIGNED,
          }));
          setTasks(normalizedTasks);
          nextIdRef.current = Math.max(
            parsed.nextId ?? 104,
            computeNextId(normalizedTasks),
          );
        }
        if (Array.isArray(parsed.people) && parsed.people.length > 0) {
          setPeople(parsed.people);
        }
        if (parsed.viewMode === "list" || parsed.viewMode === "kanban") {
          setViewMode(parsed.viewMode);
        }
      }
    } catch {
      // Ignore corrupt storage entries and fall back to defaults
    } finally {
      setIsHydrated(true);
    }
  }, []);

  // Persist tasks, people, and viewMode whenever they change after hydration
  useEffect(() => {
    if (!isHydrated) return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          tasks,
          people,
          viewMode,
          nextId: nextIdRef.current,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [tasks, people, viewMode, isHydrated]);

  const { copilotkit } = useCopilotKit();
  const { agent, isReady } = useAgent();

  const distinctOwners = useMemo(() => {
    const owners = new Set<string>([UNASSIGNED, ...people]);
    for (const t of tasks) {
      if (t.owner.trim()) owners.add(t.owner.trim());
    }
    return Array.from(owners).sort((a, b) => {
      if (a === UNASSIGNED) return -1;
      if (b === UNASSIGNED) return 1;
      return a.localeCompare(b);
    });
  }, [tasks, people]);

  const filteredTasks = useMemo(() => {
    const query = filters.search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filters.priority !== "all" && task.priority !== filters.priority) {
        return false;
      }
      if (filters.status !== "all" && task.status !== filters.status) {
        return false;
      }
      if (filters.owner !== "all" && task.owner !== filters.owner) {
        return false;
      }
      if (query) {
        const haystack =
          `${task.id} ${task.title} ${task.owner} ${task.dueDate ?? ""}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [tasks, filters]);

  const hasActiveFilters =
    filters.search.trim() !== "" ||
    filters.priority !== "all" ||
    filters.status !== "all" ||
    filters.owner !== "all";

  useAgentContext({
    description: "Current sprint tasks persisted in the workspace",
    value: tasks,
  });

  useAgentContext({
    description: "Current workspace view mode (list or kanban) and active filters",
    value: {
      viewMode,
      filters,
      visibleTaskCount: filteredTasks.length,
      totalTaskCount: tasks.length,
    },
  });

  useAgentContext({
    description: "Available team members / people who can be assigned tasks",
    value: [UNASSIGNED, ...people],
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
        title: "Switch to Kanban",
        message: "Switch the workspace to Kanban board view",
      },
      {
        title: "Filter High Priority",
        message: "Filter the workspace to show only high priority tasks",
      },
      {
        title: "Sprint Summary",
        message: "Show a sprint summary breakdown of my current tasks",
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
        const resolvedOwner = item.owner?.trim() || UNASSIGNED;
        registerPerson(resolvedOwner);
        return {
          id,
          title: item.title,
          priority: item.priority ?? "medium",
          owner: resolvedOwner,
          status: item.status ?? "todo",
          dueDate: item.dueDate,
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
      const resolvedOwner = item.owner?.trim() || UNASSIGNED;
      registerPerson(resolvedOwner);
      const created: SprintTask = {
        id: `TASK-${nextIdRef.current++}`,
        title: item.title,
        priority: item.priority ?? "medium",
        owner: resolvedOwner,
        status: item.status ?? "todo",
        dueDate: item.dueDate,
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
              dueDate: args.dueDate,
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

  useFrontendTool({
    name: "assign_task",
    description:
      "Assign an existing task to a person by task ID, or set assignee to 'Unassigned' to unassign it.",
    parameters: z.object({
      id: z.string().describe("Exact task ID such as TASK-101"),
      assignee: z
        .string()
        .default(UNASSIGNED)
        .describe("Person name to assign, or 'Unassigned'"),
    }),
    handler: async ({ id, assignee }) => {
      const resolvedOwner = assignee?.trim() || UNASSIGNED;
      registerPerson(resolvedOwner);
      let updated: SprintTask | undefined;
      setTasks((prev) =>
        prev.map((task) => {
          if (task.id !== id) return task;
          updated = { ...task, owner: resolvedOwner };
          return updated;
        }),
      );
      if (updated) markNewlyAdded([id]);
      return updated ?? { error: `Task ${id} not found` };
    },
  });

  useFrontendTool({
    name: "update_task",
    description:
      "Edit one or more fields (title, status, priority, owner, dueDate) of an existing task by its ID.",
    parameters: z.object({
      id: z.string().describe("Exact task ID such as TASK-101"),
      title: z.string().optional().describe("Updated title"),
      status: z
        .enum(["todo", "in_progress", "done"])
        .optional()
        .describe("Updated status"),
      priority: z
        .enum(["low", "medium", "high"])
        .optional()
        .describe("Updated priority"),
      owner: z
        .string()
        .optional()
        .describe("Updated owner/assignee name, or 'Unassigned'"),
      dueDate: z
        .string()
        .optional()
        .describe("Updated due date (e.g. YYYY-MM-DD), or empty string to clear"),
    }),
    handler: async ({ id, title, status, priority, owner, dueDate }) => {
      const normalizedOwner =
        owner !== undefined ? owner.trim() || UNASSIGNED : undefined;
      if (normalizedOwner) registerPerson(normalizedOwner);
      let updated: SprintTask | undefined;
      setTasks((prev) =>
        prev.map((task) => {
          if (task.id !== id) return task;
          updated = {
            ...task,
            ...(title !== undefined ? { title } : {}),
            ...(status !== undefined ? { status } : {}),
            ...(priority !== undefined ? { priority } : {}),
            ...(normalizedOwner !== undefined ? { owner: normalizedOwner } : {}),
            ...(dueDate !== undefined
              ? { dueDate: dueDate.trim() || undefined }
              : {}),
          };
          return updated;
        }),
      );
      if (updated) markNewlyAdded([id]);
      return updated ?? { error: `Task ${id} not found` };
    },
  });

  useFrontendTool({
    name: "set_workspace_view",
    description:
      "Switch the workspace between 'list' and 'kanban' board views and/or apply search, priority, status, or owner filters. Pass resetFilters=true to clear all active filters.",
    parameters: z.object({
      viewMode: z
        .enum(["list", "kanban"])
        .optional()
        .describe("Workspace layout view mode"),
      search: z
        .string()
        .optional()
        .describe("Search text filter matching title, ID, or owner"),
      priority: z
        .enum(["all", "low", "medium", "high"])
        .optional()
        .describe("Filter by task priority, or 'all'"),
      status: z
        .enum(["all", "todo", "in_progress", "done"])
        .optional()
        .describe("Filter by task status, or 'all'"),
      owner: z
        .string()
        .optional()
        .describe("Filter by exact owner name, or 'all'"),
      resetFilters: z
        .boolean()
        .optional()
        .describe("Set true to clear all filters back to showing all tasks"),
    }),
    handler: async ({
      viewMode: nextView,
      search,
      priority,
      status,
      owner,
      resetFilters,
    }) => {
      if (nextView) setViewMode(nextView);
      if (resetFilters) {
        setFilters(DEFAULT_FILTERS);
      } else {
        setFilters((prev) => ({
          search: search !== undefined ? search : prev.search,
          priority: priority !== undefined ? priority : prev.priority,
          status: status !== undefined ? status : prev.status,
          owner: owner !== undefined ? owner : prev.owner,
        }));
      }
      return {
        applied: true,
        viewMode: nextView ?? viewMode,
        resetFilters: Boolean(resetFilters),
      };
    },
  });

  const cycleStatus = (id: string) => {
    const order: TaskStatus[] = ["todo", "in_progress", "done"];
    setTasks((prev) =>
      prev.map((task) => {
        if (task.id !== id) return task;
        const next = order[(order.indexOf(task.status) + 1) % order.length];
        return { ...task, status: next };
      }),
    );
  };

  const moveTaskToStatus = (id: string, status: TaskStatus) => {
    setTasks((prev) =>
      prev.map((task) => (task.id === id ? { ...task, status } : task)),
    );
  };

  const assignTaskToPerson = (id: string, person: string) => {
    const resolvedOwner = person.trim() || UNASSIGNED;
    registerPerson(resolvedOwner);
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id ? { ...task, owner: resolvedOwner } : task,
      ),
    );
  };

  const handleAddManualTask = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = newTaskTitle.trim();
    if (!trimmedTitle) return;
    const resolvedOwner = newTaskAssignee.trim() || UNASSIGNED;
    registerPerson(resolvedOwner);
    const created: SprintTask = {
      id: `TASK-${nextIdRef.current++}`,
      title: trimmedTitle,
      priority: newTaskPriority,
      owner: resolvedOwner,
      status: "todo",
    };
    setTasks((prev) => [...prev, created]);
    setNewTaskTitle("");
    setNewTaskAssignee(UNASSIGNED);
    setNewTaskPriority("medium");
    markNewlyAdded([created.id]);
  };

  const handleSaveEditedTask = (updated: SprintTask) => {
    registerPerson(updated.owner);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setEditingTaskId(null);
    markNewlyAdded([updated.id]);
  };

  const handleResetSampleTasks = () => {
    setTasks(INITIAL_TASKS);
    setFilters(DEFAULT_FILTERS);
    nextIdRef.current = 104;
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
      left: Math.max(
        16,
        Math.min(rect.left - containerRect.left, containerRect.width - 240),
      ),
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectionBar(null);
        setEditingTaskId(null);
      }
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
      className="relative flex-1 overflow-y-auto bg-zinc-50 p-6 sm:p-8 dark:bg-zinc-950"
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

      <div className="mb-4 flex items-center">
        <button
          type="button"
          onClick={onToggleHistory}
          aria-pressed={isHistoryOpen}
          className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium shadow-2xs transition-colors ${
            isHistoryOpen
              ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
              : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          }`}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-3.5 w-3.5"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z"
              clipRule="evenodd"
            />
          </svg>
          History
        </button>
      </div>

      <div
        className={`mx-auto space-y-5 transition-all ${
          viewMode === "kanban" ? "max-w-5xl" : "max-w-3xl"
        }`}
      >
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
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
              {isHydrated && (
                <span className="inline-flex items-center rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                  Saved locally
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Edit tasks inline, switch between List &amp; drag-and-drop Kanban
              views, filter tasks, or control everything from chat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  viewMode === "list"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("kanban")}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  viewMode === "kanban"
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                Kanban
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetSampleTasks}
              className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Reset sample
            </button>
            {tasks.length > 0 && (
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

        {/* Manual Quick-Add Task (defaults to Unassigned) */}
        <form
          onSubmit={handleAddManualTask}
          className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white p-3 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
        >
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="Quick add a task..."
            className="min-w-[180px] flex-1 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span>Assignee:</span>
            <TaskAssigneeSelect
              value={newTaskAssignee}
              people={people}
              onAssign={(person) => {
                registerPerson(person);
                setNewTaskAssignee(person);
              }}
            />
          </div>
          <select
            value={newTaskPriority}
            onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
          <button
            type="submit"
            disabled={!newTaskTitle.trim()}
            className="rounded-md border border-zinc-300 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            + Add Task
          </button>
        </form>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white p-3 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <input
            type="text"
            value={filters.search}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, search: e.target.value }))
            }
            placeholder="Search ID, title, or owner..."
            className="min-w-[180px] flex-1 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          />
          <select
            value={filters.priority}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                priority: e.target.value as WorkspaceFilters["priority"],
              }))
            }
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">All priorities</option>
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </select>
          <select
            value={filters.status}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                status: e.target.value as WorkspaceFilters["status"],
              }))
            }
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">All statuses</option>
            <option value="todo">Todo</option>
            <option value="in_progress">In Progress</option>
            <option value="done">Done</option>
          </select>
          <select
            value={filters.owner}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, owner: e.target.value }))
            }
            className="rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
          >
            <option value="all">All owners</option>
            {distinctOwners.map((owner) => (
              <option key={owner} value={owner}>
                {owner}
              </option>
            ))}
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
            >
              Clear filters
            </button>
          )}
          <span className="ml-auto text-xs text-zinc-500 dark:text-zinc-400">
            Showing {filteredTasks.length} of {tasks.length}
          </span>
        </div>

        {/* Empty State */}
        {tasks.length === 0 && streamingTasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            No todo items on this page. Use the prompt bar above or ask the
            assistant in the chat popup to create a todo list.
          </div>
        ) : filteredTasks.length === 0 && streamingTasks.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
            No tasks match your active filters.{" "}
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="font-medium text-blue-600 underline dark:text-blue-400"
            >
              Reset filters
            </button>
          </div>
        ) : viewMode === "list" ? (
          /* LIST VIEW */
          <ul className="space-y-3">
            {filteredTasks.map((task, idx) => {
              const isNew = newlyAddedIds.includes(task.id);
              const isEditing = editingTaskId === task.id;

              return (
                <li
                  key={task.id}
                  style={isNew ? { animationDelay: `${idx * 70}ms` } : undefined}
                  className={`rounded-lg border bg-white p-4 shadow-xs transition-all duration-300 dark:bg-zinc-900 ${
                    isNew
                      ? "animate-todo-enter border-blue-400 ring-2 ring-blue-500/20 dark:border-blue-500/70"
                      : "border-zinc-200 dark:border-zinc-800"
                  }`}
                >
                  {isEditing ? (
                    <TaskEditForm
                      task={task}
                      people={people}
                      onSave={handleSaveEditedTask}
                      onCancel={() => setEditingTaskId(null)}
                    />
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                            {task.id}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${priorityBadgeClass(
                              task.priority,
                            )}`}
                          >
                            {task.priority}
                          </span>
                          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {task.title}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                          <span>Assigned to:</span>
                          <TaskAssigneeSelect
                            value={task.owner}
                            people={people}
                            onAssign={(person) =>
                              assignTaskToPerson(task.id, person)
                            }
                          />
                          {task.dueDate && <span>· Due: {task.dueDate}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTaskId(task.id)}
                          className="rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => cycleStatus(task.id)}
                          className={`rounded-full px-3 py-1 text-xs font-medium transition-all duration-200 active:scale-95 ${statusBadgeClass(
                            task.status,
                          )}`}
                        >
                          {task.status}
                        </button>
                      </div>
                    </div>
                  )}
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
        ) : (
          /* KANBAN BOARD VIEW */
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {KANBAN_COLUMNS.map((col) => {
              const colTasks = filteredTasks.filter(
                (task) => task.status === col.key,
              );
              const colDrafts = streamingTasks.filter(
                (draft) => (draft.status ?? "todo") === col.key,
              );
              const isDropTarget = dragOverColumn === col.key;

              return (
                <section
                  key={col.key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverColumn !== col.key) setDragOverColumn(col.key);
                  }}
                  onDragLeave={() => {
                    if (dragOverColumn === col.key) setDragOverColumn(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const droppedId =
                      e.dataTransfer.getData("text/plain") || draggedTaskId;
                    if (droppedId) {
                      moveTaskToStatus(droppedId, col.key);
                    }
                    setDraggedTaskId(null);
                    setDragOverColumn(null);
                  }}
                  className={`flex min-h-[320px] flex-col rounded-xl border p-3 transition-colors ${
                    isDropTarget
                      ? "border-blue-400 bg-blue-50/50 dark:border-blue-500/70 dark:bg-blue-950/20"
                      : "border-zinc-200 bg-zinc-100/70 dark:border-zinc-800 dark:bg-zinc-900/50"
                  }`}
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <div className="flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${col.accent}`} />
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                        {col.label}
                      </h2>
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 font-mono text-xs font-medium text-zinc-600 shadow-2xs dark:bg-zinc-800 dark:text-zinc-300">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="flex-1 space-y-2.5">
                    {colTasks.map((task) => {
                      const isNew = newlyAddedIds.includes(task.id);
                      const isEditing = editingTaskId === task.id;

                      return (
                        <div
                          key={task.id}
                          draggable={!isEditing}
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", task.id);
                            setDraggedTaskId(task.id);
                          }}
                          onDragEnd={() => {
                            setDraggedTaskId(null);
                            setDragOverColumn(null);
                          }}
                          className={`rounded-lg border bg-white p-3.5 shadow-xs transition-all dark:bg-zinc-900 ${
                            !isEditing ? "cursor-grab active:cursor-grabbing" : ""
                          } ${
                            draggedTaskId === task.id ? "opacity-50" : ""
                          } ${
                            isNew
                              ? "animate-todo-enter border-blue-400 ring-2 ring-blue-500/20 dark:border-blue-500/70"
                              : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        >
                          {isEditing ? (
                            <TaskEditForm
                              task={task}
                              people={people}
                              onSave={handleSaveEditedTask}
                              onCancel={() => setEditingTaskId(null)}
                            />
                          ) : (
                            <>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {task.id}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${priorityBadgeClass(
                                    task.priority,
                                  )}`}
                                >
                                  {task.priority}
                                </span>
                              </div>
                              <p className="mt-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                {task.title}
                              </p>
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                <TaskAssigneeSelect
                                  value={task.owner}
                                  people={people}
                                  compact
                                  onAssign={(person) =>
                                    assignTaskToPerson(task.id, person)
                                  }
                                />
                                {task.dueDate && <span>Due {task.dueDate}</span>}
                              </div>
                              <div className="mt-2.5 flex items-center justify-between border-t border-zinc-100 pt-2 dark:border-zinc-800">
                                <button
                                  type="button"
                                  onClick={() => setEditingTaskId(task.id)}
                                  className="text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => cycleStatus(task.id)}
                                  className="text-xs font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400"
                                >
                                  Move →
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {colDrafts.map((draft, idx) => (
                      <div
                        key={`kanban-draft-${idx}`}
                        className="animate-todo-enter rounded-lg border border-blue-400/70 bg-white p-3.5 shadow-xs ring-2 ring-blue-500/15 dark:border-blue-500/60 dark:bg-zinc-900"
                      >
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-blue-600 dark:text-blue-400">
                          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-blue-500" />
                          DRAFT
                        </div>
                        <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {draft.title ?? "Creating task..."}
                        </p>
                      </div>
                    ))}

                    {colTasks.length === 0 && colDrafts.length === 0 && (
                      <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-zinc-300/80 text-xs text-zinc-400 dark:border-zinc-800 dark:text-zinc-500">
                        Drop tasks here
                      </div>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}

type PopupUiContextValue = {
  attachedText: string | null;
  clearAttachment: () => void;
  closePopup: () => void;
};

const PopupUiContext = createContext<PopupUiContextValue>({
  attachedText: null,
  clearAttachment: () => {},
  closePopup: () => {},
});

function StablePopupHeader() {
  const configuration = useCopilotChatConfiguration();
  const { closePopup } = useContext(PopupUiContext);

  const handleClose = () => {
    configuration?.setModalOpen?.(false);
    closePopup();
  };

  return (
    <header
      data-testid="copilot-modal-header"
      className="flex items-center justify-between border-b border-zinc-200 bg-white/95 px-4 py-3.5 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95"
    >
      <span aria-hidden="true" className="w-8" />
      <div className="text-center text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {configuration?.labels.modalHeaderTitle ?? "CopilotKit Chat"}
      </div>
      <button
        type="button"
        onClick={handleClose}
        aria-label="Close chat"
        data-testid="copilot-close-button"
        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
          aria-hidden="true"
        >
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>
    </header>
  );
}

function StablePopupInput(inputProps: CopilotChatInputProps) {
  const { attachedText, clearAttachment } = useContext(PopupUiContext);

  const handleSubmit = async (message: string) => {
    if (attachedText) {
      const snippet = attachedText;
      clearAttachment();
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
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              clearAttachment();
            }}
            aria-label="Remove attached selection"
            className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
          >
            ✕
          </button>
        </div>
      )}
      <CopilotChatInput {...inputProps} onSubmitMessage={handleSubmit} />
    </div>
  );
}

function HistoryDrawerPanel({
  isOpen,
  onClose,
  onOpenPopup,
}: {
  isOpen: boolean;
  onClose: () => void;
  onOpenPopup: () => void;
}) {
  const configuration = useCopilotChatConfiguration();

  const handleThreadSelect = useCallback(
    (threadId: string) => {
      configuration?.setActiveThreadId(threadId, { explicit: true });
      onOpenPopup();
    },
    [configuration, onOpenPopup],
  );

  const handleNewThread = useCallback(() => {
    configuration?.startNewThread();
    onOpenPopup();
  }, [configuration, onOpenPopup]);

  return (
    <aside
      aria-label="Conversation History"
      className={
        isOpen
          ? "flex h-full shrink-0 flex-col border-r border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
          : "hidden"
      }
    >
      <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
        <span>Conversation History</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close history"
          className="cursor-pointer rounded px-1.5 py-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <CopilotThreadsDrawer
          label="History"
          collapsible={false}
          onThreadSelect={handleThreadSelect}
          onNewThread={handleNewThread}
        />
      </div>
    </aside>
  );
}

export default function Home() {
  const [attachedText, setAttachedText] = useState<string | null>(null);
  const [isPopupOpen, setIsPopupOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);

  const handleAttachText = useCallback((text: string) => {
    setAttachedText(text);
    setIsPopupOpen(true);
  }, []);

  const clearAttachment = useCallback(() => {
    setAttachedText(null);
  }, []);

  const closePopup = useCallback(() => {
    setIsPopupOpen(false);
  }, []);

  const popupUiValue = useMemo(
    () => ({
      attachedText,
      clearAttachment,
      closePopup,
    }),
    [attachedText, clearAttachment, closePopup],
  );

  return (
    <CopilotChatConfigurationProvider isModalDefaultOpen={false}>
      <PopupUiContext.Provider value={popupUiValue}>
        <div className="flex h-dvh w-full overflow-hidden">
          <HistoryDrawerPanel
            isOpen={isHistoryOpen}
            onClose={() => setIsHistoryOpen(false)}
            onOpenPopup={() => setIsPopupOpen(true)}
          />
          <SprintWorkspace
            attachedText={attachedText}
            onAttachText={handleAttachText}
            isHistoryOpen={isHistoryOpen}
            onToggleHistory={() => setIsHistoryOpen((prev) => !prev)}
          />
          <CopilotPopup
            defaultOpen={false}
            open={isPopupOpen}
            onOpenChange={setIsPopupOpen}
            header={StablePopupHeader}
            input={StablePopupInput}
          />
        </div>
      </PopupUiContext.Provider>
    </CopilotChatConfigurationProvider>
  );
}
