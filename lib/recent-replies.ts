import { createHash } from "node:crypto";
import { setTimeout, clearTimeout } from "node:timers";

/** 同じ操作でも、送信元・写真・形式が違えば別の採点。写真そのものは控えに残さない。 */
export function replyKey(sender: string, operation: string | null, type: string, photo: string) {
  if (!operation || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(operation)) return null;
  return createHash("sha256").update(JSON.stringify([sender, operation, type])).update(photo).digest("hex");
}

type Entry<T> = { reply: Promise<T>; expires: number; timer: NodeJS.Timeout };

/** 同一プロセス内の短時間の再送だけを対象にする。採点中なら元の処理の完了を待つ。 */
export function recentReplies<T>(capacity = 128, lifetime = 60_000) {
  const entries = new Map<string, Entry<T>>();

  function forget(key: string) {
    const entry = entries.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    entries.delete(key);
  }

  function get(key: string | null) {
    if (!key) return;
    const entry = entries.get(key);
    if (entry && entry.expires > Date.now()) return entry.reply;
    forget(key);
  }

  function remember(key: string | null, reply: Promise<T>) {
    if (!key) return;
    forget(key);
    if (entries.size >= capacity) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) forget(oldest);
    }
    const timer = setTimeout(() => forget(key), lifetime);
    timer.unref();
    entries.set(key, { reply, expires: Date.now() + lifetime, timer });
    // 通常のエラーは整形した応答になる。例外で終わった処理は再利用しない。
    void reply.catch(() => { if (entries.get(key)?.reply === reply) forget(key); });
  }

  return { get, remember };
}
