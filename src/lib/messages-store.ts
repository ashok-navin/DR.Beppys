import fs from "fs";
import path from "path";
import { getDbPool } from "./db";
import { rethrowIfDatabaseRequired, jsonWritesAllowed } from "./data-mode";
import { log } from "./logger";

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  topic?: string;
  message: string;
  date: string;
  createdAt: number;
  status: "New" | "Read" | "Replied";
}

const MESSAGES_FILE = path.join(process.cwd(), "src", "data", "custom-messages.json");

export function mapDbRowToMessage(row: any): ContactMessage {
  let status: "New" | "Read" | "Replied" = "New";
  if (row.status === "Read") status = "Read";
  else if (row.status === "Replied") status = "Replied";
  else if (row.status === "Unread") status = "New";

  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    phone: row.phone || "",
    topic: row.topic || "General Inquiry",
    message: row.message,
    date: row.date_formatted || (row.created_at ? new Date(row.created_at).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }) : ""),
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    status,
  };
}

export async function getAllMessagesFromDb(): Promise<ContactMessage[]> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("SELECT * FROM contact_messages ORDER BY created_at DESC");
      return res.rows.map(mapDbRowToMessage);
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("messages-store", err.message, { message: "messages-store getAllMessagesFromDb error" });
  }
  return getAllMessages();
}

export async function addMessageToDb(data: {
  name: string;
  email: string;
  phone?: string;
  topic?: string;
  message: string;
}): Promise<{ success: boolean; message?: ContactMessage; error?: string }> {
  if (!data.name || !data.name.trim()) {
    return { success: false, error: "Name is required." };
  }
  if (!data.email || !data.email.trim()) {
    return { success: false, error: "Email is required." };
  }
  if (!data.message || !data.message.trim()) {
    return { success: false, error: "Message is required." };
  }

  const id = `msg-${Date.now()}`;
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query(
        `INSERT INTO contact_messages (id, name, email, phone, topic, message, date_formatted, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [id, data.name.trim(), data.email.trim(), data.phone?.trim() || null, data.topic?.trim() || "General Inquiry", data.message.trim(), dateStr, "New"]
      );

      return { success: true, message: mapDbRowToMessage(res.rows[0]) };
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("messages-store", err.message, { message: "messages-store addMessageToDb error" });
  }

  return addMessage(data);
}

export async function updateMessageStatusInDb(
  id: string,
  status: "New" | "Read" | "Replied"
): Promise<ContactMessage | null> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query(
        "UPDATE contact_messages SET status = $1 WHERE id = $2 RETURNING *",
        [status, id]
      );
      if (res.rows.length > 0) {
        return mapDbRowToMessage(res.rows[0]);
      }
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("messages-store", err.message, { message: "messages-store updateMessageStatusInDb error" });
  }

  return updateMessageStatus(id, status);
}

export async function deleteMessageFromDb(id: string): Promise<boolean> {
  try {
    const pool = getDbPool();
    if (pool) {
      const res = await pool.query("DELETE FROM contact_messages WHERE id = $1", [id]);
      return (res.rowCount || 0) > 0;
    }
  } catch (err: any) {
      rethrowIfDatabaseRequired(err);
    log.error("messages-store", err.message, { message: "messages-store deleteMessageFromDb error" });
  }

  return deleteMessage(id);
}

// ================= Legacy File Helpers (Fallback Only) =================
function ensureFile(): void {
  const dir = path.dirname(MESSAGES_FILE);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(MESSAGES_FILE)) {
    fs.writeFileSync(MESSAGES_FILE, "[]", "utf-8");
  }
}

export function getAllMessages(): ContactMessage[] {
  ensureFile();
  try {
    const raw = fs.readFileSync(MESSAGES_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveMessages(messages: ContactMessage[]): void {
  if (!jsonWritesAllowed()) return;
  ensureFile();
  fs.writeFileSync(MESSAGES_FILE, JSON.stringify(messages, null, 2), "utf-8");
}

export function addMessage(data: {
  name: string;
  email: string;
  phone?: string;
  topic?: string;
  message: string;
}): { success: boolean; message?: ContactMessage; error?: string } {
  if (!data.name || !data.name.trim()) {
    return { success: false, error: "Name is required." };
  }
  if (!data.email || !data.email.trim()) {
    return { success: false, error: "Email is required." };
  }
  if (!data.message || !data.message.trim()) {
    return { success: false, error: "Message is required." };
  }

  const messages = getAllMessages();
  const now = new Date();
  const dateStr = now.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const newMessage: ContactMessage = {
    id: `msg-${Date.now()}`,
    name: data.name.trim(),
    email: data.email.trim(),
    phone: data.phone?.trim() || "",
    topic: data.topic?.trim() || "General Inquiry",
    message: data.message.trim(),
    date: dateStr,
    createdAt: Date.now(),
    status: "New",
  };

  messages.unshift(newMessage);
  saveMessages(messages);
  return { success: true, message: newMessage };
}

export function updateMessageStatus(
  id: string,
  status: "New" | "Read" | "Replied"
): ContactMessage | null {
  const messages = getAllMessages();
  const index = messages.findIndex((m) => m.id === id);
  if (index === -1) return null;

  messages[index].status = status;
  saveMessages(messages);
  return messages[index];
}

export function deleteMessage(id: string): boolean {
  const messages = getAllMessages();
  const filtered = messages.filter((m) => m.id !== id);
  if (filtered.length === messages.length) return false;

  saveMessages(filtered);
  return true;
}
