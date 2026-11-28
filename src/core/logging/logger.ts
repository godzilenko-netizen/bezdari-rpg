export type LogLevel = 'TRACE' | 'DEBUG' | 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

const LOG_PRIORITY: Record<LogLevel, number> = {
  TRACE: 0,
  DEBUG: 1,
  INFO: 2,
  WARN: 3,
  ERROR: 4,
  FATAL: 5,
};

export interface TechnicalLogEntry {
  timestamp: string;
  level: LogLevel;
  category: string;
  eventId: string;
  message: string;
  context?: Record<string, unknown>;
}

export type GameEventType =
  | 'SESSION_START'
  | 'SESSION_END'
  | 'STATE_TRANSITION'
  | 'WORLD_GENERATED'
  | 'SETTINGS_CHANGED'
  | 'EQUIPMENT_TOGGLED'
  | 'LIGHTING_PRESET_APPLIED'
  | 'SCENARIO_ERROR';

export interface GameEventEntry {
  timestamp: string;
  type: GameEventType;
  summary: string;
  payload?: Record<string, unknown>;
}

export type LogSink = (formattedLine: string, entry: TechnicalLogEntry) => void;

export class DiagnosticLogger {
  private minLevel: LogLevel;
  private readonly maxEntries: number;
  private readonly techLogs: TechnicalLogEntry[] = [];
  private readonly gameEvents: GameEventEntry[] = [];
  private readonly sinks = new Set<LogSink>();

  constructor(minLevel: LogLevel = 'INFO', maxEntries = 300) {
    this.minLevel = minLevel;
    this.maxEntries = maxEntries;
  }

  public setMinLevel(level: LogLevel): void {
    this.minLevel = level;
  }

  public getMinLevel(): LogLevel {
    return this.minLevel;
  }

  public addSink(sink: LogSink): () => void {
    this.sinks.add(sink);
    return () => this.sinks.delete(sink);
  }

  public log(
    level: LogLevel,
    category: string,
    eventId: string,
    message: string,
    context?: Record<string, unknown>
  ): TechnicalLogEntry | null {
    if (LOG_PRIORITY[level] < LOG_PRIORITY[this.minLevel]) {
      return null;
    }

    const entry: TechnicalLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category,
      eventId,
      message,
      context,
    };

    this.techLogs.push(entry);
    if (this.techLogs.length > this.maxEntries) {
      this.techLogs.shift();
    }

    const ctxStr = context ? ` | ${JSON.stringify(context)}` : '';
    const line = `[${entry.timestamp}] [${level}] [${category}:${eventId}] ${message}${ctxStr}`;

    for (const sink of this.sinks) {
      try {
        sink(line, entry);
      } catch {
        // Never allow external log sinks to break simulation flow
      }
    }

    return entry;
  }

  public trace(category: string, eventId: string, message: string, context?: Record<string, unknown>) {
    return this.log('TRACE', category, eventId, message, context);
  }

  public debug(category: string, eventId: string, message: string, context?: Record<string, unknown>) {
    return this.log('DEBUG', category, eventId, message, context);
  }

  public info(category: string, eventId: string, message: string, context?: Record<string, unknown>) {
    return this.log('INFO', category, eventId, message, context);
  }

  public warn(category: string, eventId: string, message: string, context?: Record<string, unknown>) {
    return this.log('WARN', category, eventId, message, context);
  }

  public error(category: string, eventId: string, message: string, context?: Record<string, unknown>) {
    return this.log('ERROR', category, eventId, message, context);
  }

  public fatal(category: string, eventId: string, message: string, context?: Record<string, unknown>) {
    return this.log('FATAL', category, eventId, message, context);
  }

  public recordGameEvent(
    type: GameEventType,
    summary: string,
    payload?: Record<string, unknown>
  ): GameEventEntry {
    const evt: GameEventEntry = {
      timestamp: new Date().toISOString(),
      type,
      summary,
      payload,
    };

    this.gameEvents.push(evt);
    if (this.gameEvents.length > this.maxEntries) {
      this.gameEvents.shift();
    }

    this.debug('GameplayEvent', type, summary, payload);
    return evt;
  }

  public getTechnicalLogs(): readonly TechnicalLogEntry[] {
    return this.techLogs;
  }

  public getGameEvents(): readonly GameEventEntry[] {
    return this.gameEvents;
  }

  public clear(): void {
    this.techLogs.length = 0;
    this.gameEvents.length = 0;
  }
}

export const globalLogger = new DiagnosticLogger('INFO', 400);
