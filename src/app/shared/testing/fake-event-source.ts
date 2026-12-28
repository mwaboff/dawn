/** Does what a browser's `EventSource` does, as far as the live connection depends on it. */
export class FakeEventSource extends EventTarget {
  static readonly CLOSED = 2;
  /** All that were opened, the newest last. Empty it before each test. */
  static opened: FakeEventSource[] = [];

  readyState = 1;

  constructor(readonly url: string) {
    super();
    FakeEventSource.opened.push(this);
  }

  close(): void {
    this.readyState = 2;
  }

  send(message: { topic?: string; type: string; data?: unknown }): void {
    if (this.readyState !== 2) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  }

  /** The connection broke. The browser connects again by itself. */
  interrupt(): void {
    this.readyState = 0;
    this.dispatchEvent(new Event('error'));
  }

  /** Any answer but a stream: 204, 400, 401, 502. The browser gives up. */
  refuse(): void {
    this.readyState = 2;
    this.dispatchEvent(new Event('error'));
  }
}
