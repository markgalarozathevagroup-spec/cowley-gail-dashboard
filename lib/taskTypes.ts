export const TASK_STATUSES = ["To Do", "In Progress", "Completed", "Closed"] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ["High", "Normal", "Low"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Header row of the "December Tasks" tab, in column order. */
export const TASK_HEADERS = ["Task ID", "Date Added", "Task", "Details", "Owner", "Priority", "Due Date", "Status", "Notes", "Last Updated", "Completed On"] as const;

export interface Task {
  row: number; // 1-based sheet row
  id: string; // T-001, T-002, ...
  added: string; // YYYY-MM-DD
  task: string;
  details: string;
  owner: string;
  priority: TaskPriority;
  due: string; // YYYY-MM-DD or ""
  status: TaskStatus;
  notes: string;
  updated: string; // ISO timestamp
  completedOn: string; // YYYY-MM-DD or ""
}

/** Fields a person can change. */
export type TaskFields = Partial<Pick<Task, "task" | "details" | "owner" | "priority" | "due" | "status" | "notes">>;

export const isOpenStatus = (s: TaskStatus) => s === "To Do" || s === "In Progress";
