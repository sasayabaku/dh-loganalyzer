import type { EndReason, LogIssue, Session, Turn } from '../../types/session';
import type { RawRecord, RawSession, RawSessionEnd, RawTurn } from './rawTypes';
import { readClaudeFlag } from './claudeFlag';
import { readExpectedAnswer } from './expectedAnswer';
import { readResolvedFlag } from './resolvedFlag';
import { resolveUnanswered } from './unanswered';

export interface NormalizeResult {
  session: Session | null;
  issues: LogIssue[];
}

const SUPPORTED_SCHEMA_VERSION = 1;
const isKnownEndReason = (v: string): v is 'closed' | 'idle_timeout' => v === 'closed' || v === 'idle_timeout';

const toIso = (s: string): string => new Date(s).toISOString();
const stripExtension = (fileName: string): string => fileName.replace(/\.[^./\\]*$/, '');

/**
 * 1 ファイル分の RawRecord（parseJsonl で型検証済み）を Session 1 件に正規化する。
 * session レコードが無いファイルは session: null（一覧から除外）。
 * 既定値に倒す箇所は必ず対応する issue を出す。
 */
export function normalizeSession(fileName: string, records: RawRecord[]): NormalizeResult {
  const issues: LogIssue[] = [];
  const warn = (code: LogIssue['code'], turnIndex?: number): void => {
    issues.push({ file: fileName, ...(turnIndex !== undefined && { turnIndex }), severity: 'warn', code });
  };

  const sessions: RawSession[] = [];
  const rawTurns: RawTurn[] = [];
  const ends: RawSessionEnd[] = [];
  for (const r of records) {
    if (r.record_type === 'session') sessions.push(r);
    else if (r.record_type === 'turn') rawTurns.push(r);
    else ends.push(r);
  }

  const head = sessions[0];
  if (head === undefined) {
    return { session: null, issues: [{ file: fileName, severity: 'error', code: 'missing_session' }] };
  }
  if (sessions.length > 1) warn('duplicate_session');
  if (head.session_id !== stripExtension(fileName)) warn('session_id_mismatch');
  if (head.schema_version !== SUPPORTED_SCHEMA_VERSION) warn('unsupported_schema_version');

  // turn_index の重複は後勝ち
  const byIndex = new Map<number, RawTurn>();
  for (const t of rawTurns) {
    if (byIndex.has(t.turn_index)) warn('duplicate_turn_index', t.turn_index);
    byIndex.set(t.turn_index, t);
  }

  const turns: Turn[] = [...byIndex.values()]
    .sort((a, b) => a.turn_index - b.turn_index)
    .map((t) => {
      const r = resolveUnanswered(t);
      if (r.flagInvalid) warn('invalid_unanswered_flag', t.turn_index);
      const claude = readClaudeFlag(t);
      if (claude.kind === 'invalid') warn('invalid_claude_flag', t.turn_index);
      const expected = readExpectedAnswer(t);
      if (expected.kind === 'invalid') warn('invalid_expected_answer', t.turn_index);
      const resolved = readResolvedFlag(t);
      if (resolved.kind === 'invalid') warn('invalid_resolved_flag', t.turn_index);
      return {
        index: t.turn_index,
        createdAt: toIso(t.created_at),
        userText: t.user_text,
        answer: t.answer,
        unsafe: t.moderation.unsafe === true,
        unanswered: r.unanswered,
        unansweredSource: r.source,
        ...(claude.kind === 'value' && { claude: claude.value }),
        ...(expected.kind === 'value' && { expectedAnswer: expected.value }),
        ...(resolved.kind === 'value' && { resolved: resolved.value }),
      };
    });

  // session_end が複数ある場合は最後のもの（追記型ログで最新の終了記録）を採用し、警告を出す
  if (ends.length > 1) warn('duplicate_session_end');
  const end = ends.at(-1);
  if (end !== undefined && end.turn_count !== turns.length) warn('turn_count_mismatch');

  const startedMs = Date.parse(head.started_at);
  const lastTurn = turns.at(-1);
  // session_end が無い（進行中・異常終了）ときは最後の turn までの暫定値。turn も無ければ 0
  const endMs =
    end !== undefined
      ? Date.parse(end.ended_at)
      : lastTurn !== undefined
        ? Date.parse(lastTurn.createdAt)
        : startedMs;
  let durationSec = Math.round((endMs - startedMs) / 1000);
  if (durationSec < 0) {
    warn('negative_duration');
    durationSec = 0;
  }

  let endReason: EndReason;
  let endReasonRaw: string | undefined;
  if (end === undefined) endReason = 'in_progress';
  else if (isKnownEndReason(end.end_reason)) endReason = end.end_reason;
  else {
    endReason = 'unknown';
    endReasonRaw = end.end_reason;
  }

  const session: Session = {
    id: head.session_id,
    startedAt: toIso(head.started_at),
    durationSec,
    turnCount: turns.length,
    unansweredCount: turns.filter((t) => t.unanswered).length,
    unansweredEstimated: turns.some((t) => t.unansweredSource === 'inferred'),
    unsafeCount: turns.filter((t) => t.unsafe).length,
    endReason,
    mode: head.mode,
    model: head.gemini_model,
    turns,
    ...(end !== undefined && { endedAt: toIso(end.ended_at) }),
    ...(endReasonRaw !== undefined && { endReasonRaw }),
  };
  return { session, issues };
}
