export type ModelChangeKind = 'CREATED' | 'UPDATED' | 'DELETED' | 'UNKNOWN';

export interface ModelChangeEvent {
  event: ModelChangeKind;
  id?: string;
  model?: string;
  node?: Record<string, unknown> | null;
  previousValues?: Record<string, unknown> | null;
}

export interface SubscriptionSocket {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((data: string) => void) | null;
  onclose: (() => void) | null;
  onerror: ((error: unknown) => void) | null;
}

export type ConnectSubscriptionSocket = (input: {
  url: string;
  protocols: string[];
}) => SubscriptionSocket;

export interface ApitoSubscriptionClientOptions {
  graphqlURL: string;
  headers?: () => Record<string, string>;
  issueTicket?: () => Promise<string>;
  connect?: ConnectSubscriptionSocket;
  fetchImpl?: typeof fetch;
}

interface LiveOp {
  document: string;
  variables: Record<string, unknown>;
  sent: boolean;
  push: (value: Record<string, unknown> | Error | null) => void;
}

export function modelChangeFromPayload(payload: unknown): ModelChangeEvent | null {
  if (!payload || typeof payload !== 'object') return null;
  const row = payload as Record<string, unknown>;
  const raw = String(row.event ?? '');
  const event: ModelChangeKind =
    raw === 'CREATED' || raw === 'UPDATED' || raw === 'DELETED' ? raw : 'UNKNOWN';
  return {
    event,
    id: row.id == null ? undefined : String(row.id),
    model: row.model == null ? undefined : String(row.model),
    node: asRecord(row.node),
    previousValues: asRecord(row.previousValues),
  };
}

function asRecord(value: unknown): Record<string, unknown> | null | undefined {
  if (value == null) return value as null | undefined;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

export function applyModelChange<T>(
  items: T[],
  event: ModelChangeEvent,
  idOf: (item: T) => string,
  parse: (event: ModelChangeEvent) => T | null
): T[] {
  const next = items.slice();
  if (event.event === 'DELETED' || event.node == null) {
    if (!event.id) return next;
    return next.filter((item) => idOf(item) !== event.id);
  }
  const parsed = parse(event);
  if (!parsed) return next;
  const index = next.findIndex((item) => idOf(item) === idOf(parsed));
  if (index >= 0) next[index] = parsed;
  else next.push(parsed);
  return next;
}

export class ApitoSubscriptionClient {
  private readonly options: ApitoSubscriptionClientOptions;
  private socket: SubscriptionSocket | null = null;
  private acked = false;
  private hadConnection = false;
  private closed = false;
  private connecting: Promise<void> | null = null;
  private nextId = 0;
  private readonly ops = new Map<string, LiveOp>();
  private readonly resyncListeners = new Set<() => void>();

  constructor(options: ApitoSubscriptionClientOptions) {
    this.options = options;
  }

  subscriptionURL(): string {
    const http = new URL(this.options.graphqlURL);
    http.protocol = http.protocol === 'https:' ? 'wss:' : 'ws:';
    const path = http.pathname.replace(/\/$/, '');
    http.pathname = path.endsWith('/subscription') ? path : `${path}/subscription`;
    http.search = '';
    http.hash = '';
    return http.toString();
  }

  onResync(listener: () => void): () => void {
    this.resyncListeners.add(listener);
    return () => this.resyncListeners.delete(listener);
  }

  subscribe(
    document: string,
    variables?: Record<string, unknown>
  ): AsyncIterable<Record<string, unknown>> & { close(): void } {
    const id = String(++this.nextId);
    const queue: Array<Record<string, unknown> | Error | null> = [];
    let pending: ((value: Record<string, unknown> | Error | null) => void) | null =
      null;
    let locallyClosed = false;
    const push = (value: Record<string, unknown> | Error | null) => {
      if (locallyClosed && value !== null) return;
      if (pending) {
        const resolve = pending;
        pending = null;
        resolve(value);
        return;
      }
      queue.push(value);
    };
    this.ops.set(id, {
      document,
      variables: variables ?? {},
      sent: false,
      push,
    });
    void this.ensureConnected().catch((error: unknown) => {
      const op = this.ops.get(id);
      if (!op) return;
      this.ops.delete(id);
      op.push(error instanceof Error ? error : new Error("subscription failed"));
    });
    const iterable = {
      close: () => {
        if (locallyClosed) return;
        locallyClosed = true;
        this.ops.delete(id);
        if (this.acked) {
          this.send({ id, type: 'complete' });
        }
        push(null);
      },
      [Symbol.asyncIterator](): AsyncIterator<Record<string, unknown>> {
        return {
          next: async () => {
            const value = queue.length
              ? queue.shift()!
              : await new Promise<Record<string, unknown> | Error | null>((resolve) => {
                  pending = resolve;
                });
            if (value instanceof Error) throw value;
            if (value == null) return { done: true, value: undefined };
            return { done: false, value };
          },
          return: async () => {
            iterable.close();
            return { done: true, value: undefined };
          },
        };
      },
    };
    return iterable;
  }

  close(): void {
    this.closed = true;
    for (const op of this.ops.values()) op.push(null);
    this.ops.clear();
    this.socket?.close();
    this.socket = null;
    this.acked = false;
  }

  private async ensureConnected(): Promise<void> {
    if (this.closed) return;
    if (this.acked && this.socket) {
      this.flush();
      return;
    }
    this.connecting ??= this.open().finally(() => {
      this.connecting = null;
    });
    await this.connecting;
  }

  private async open(): Promise<void> {
    const ticket = await this.issueTicket();
    const protocols = ['graphql-transport-ws', `apito-ticket.${ticket}`];
    const connect = this.options.connect ?? defaultConnect;
    const socket = connect({ url: this.subscriptionURL(), protocols });
    this.socket = socket;
    this.acked = false;
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = (error) => reject(error instanceof Error ? error : new Error('socket error'));
      socket.onclose = () => {
        this.socket = null;
        this.acked = false;
        if (!this.closed) this.emitResync();
      };
    });
    if (this.closed) {
      socket.close();
      return;
    }
    socket.onmessage = (data) => this.onFrame(data);
    this.send({ type: 'connection_init', payload: {} });
  }

  private async issueTicket(): Promise<string> {
    if (this.options.issueTicket) return this.options.issueTicket();
    const headers = {
      ...(this.options.headers?.() ?? {}),
      'Content-Type': 'application/json',
    };
    const ws = new URL(this.subscriptionURL());
    ws.protocol = ws.protocol === 'wss:' ? 'https:' : 'http:';
    ws.pathname = ws.pathname.replace(/\/subscription$/, '/subscription-ticket');
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const response = await fetchImpl(ws.toString(), { method: 'POST', headers });
    if (!response.ok) {
      throw new Error(`subscription ticket HTTP ${response.status}`);
    }
    const json = (await response.json()) as { ticket?: string };
    if (!json.ticket) throw new Error('subscription ticket response was empty');
    return json.ticket;
  }

  private onFrame(raw: string): void {
    let frame: Record<string, unknown>;
    try {
      frame = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    const type = String(frame.type ?? '');
    if (type === 'connection_ack') {
      const again = this.hadConnection;
      this.acked = true;
      this.hadConnection = true;
      if (again) this.emitResync();
      this.flush();
      return;
    }
    if (type === 'ping') {
      this.send({ type: 'pong' });
      return;
    }
    if (type === 'next') {
      const id = String(frame.id ?? '');
      const op = this.ops.get(id);
      const payload = frame.payload;
      if (!op || !payload || typeof payload !== 'object') return;
      const data = (payload as { data?: unknown }).data;
      if (data && typeof data === 'object') {
        op.push(data as Record<string, unknown>);
      }
      return;
    }
    if (type === 'error' || type === 'complete') {
      const id = String(frame.id ?? '');
      const op = this.ops.get(id);
      if (!op) return;
      this.ops.delete(id);
      if (type === 'error') {
        op.push(new Error('subscription error'));
        this.emitResync();
      }
      op.push(null);
    }
  }

  private flush(): void {
    if (!this.acked) return;
    for (const [id, op] of this.ops) {
      if (op.sent) continue;
      op.sent = true;
      this.send({
        id,
        type: 'subscribe',
        payload: { query: op.document, variables: op.variables },
      });
    }
  }

  private send(frame: Record<string, unknown>): void {
    this.socket?.send(JSON.stringify(frame));
  }

  private emitResync(): void {
    for (const listener of this.resyncListeners) listener();
  }
}

function defaultConnect(input: { url: string; protocols: string[] }): SubscriptionSocket {
  const Socket = globalThis.WebSocket;
  if (!Socket) throw new Error('WebSocket is not available');
  const ws = new Socket(input.url, input.protocols);
  const socket: SubscriptionSocket = {
    send: (data) => ws.send(data),
    close: () => ws.close(),
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  ws.onopen = () => socket.onopen?.();
  ws.onmessage = (event) => socket.onmessage?.(String(event.data));
  ws.onclose = () => socket.onclose?.();
  ws.onerror = () => socket.onerror?.(new Error('socket error'));
  return socket;
}

export function startRefetchOnChange<T>(options: {
  load: () => Promise<T>;
  triggers: AsyncIterable<unknown>;
  debounceMs?: number;
  onValue: (value: T) => void;
  onError?: (error: unknown) => void;
}): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let epoch = 0;
  const debounceMs = options.debounceMs ?? 300;
  const run = () => {
    const token = ++epoch;
    options
      .load()
      .then((value) => {
        if (!stopped && token === epoch) options.onValue(value);
      })
      .catch((error) => {
        if (!stopped && token === epoch) options.onError?.(error);
      });
  };
  run();
  void (async () => {
    try {
      for await (const _event of options.triggers) {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(run, debounceMs);
      }
    } catch (error) {
      if (!stopped) options.onError?.(error);
    }
  })();
  return () => {
    stopped = true;
    epoch += 1;
    if (timer) clearTimeout(timer);
  };
}

export function startWatchList<T>(options: {
  snapshot: () => Promise<T[]>;
  changes: AsyncIterable<ModelChangeEvent>;
  resync?: AsyncIterable<void>;
  idOf: (item: T) => string;
  parse: (event: ModelChangeEvent) => T | null;
  onList: (items: T[]) => void;
  onError?: (error: unknown) => void;
}): () => void {
  let stopped = false;
  let items: T[] = [];
  const load = () => {
    options
      .snapshot()
      .then((next) => {
        if (stopped) return;
        items = next.slice();
        options.onList(items.slice());
      })
      .catch((error) => {
        if (!stopped) options.onError?.(error);
      });
  };
  load();
  void (async () => {
    try {
      for await (const event of options.changes) {
        if (stopped) return;
        items = applyModelChange(items, event, options.idOf, options.parse);
        options.onList(items.slice());
      }
    } catch (error) {
      if (!stopped) options.onError?.(error);
    }
  })();
  if (options.resync) {
    void (async () => {
      try {
        for await (const _event of options.resync!) {
          if (stopped) return;
          load();
        }
      } catch (error) {
        if (!stopped) options.onError?.(error);
      }
    })();
  }
  return () => {
    stopped = true;
  };
}
