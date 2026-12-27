---
globs:
  - "src/**/*.ts"
paths:
  - "src/**/*.ts"
trigger: glob
---

# Live Updates

The page has one connection over which the server says what has changed: `LiveConnection` in `shared/live/`. Every feature listens on it to a topic of its own, a feature and an ID such as `journal:12`. A new feature changes nothing in `shared/live/`.

- **Don't open an `EventSource`, and don't write another timer that asks the server.**
- **To keep something current**, give a `LiveCheck` the topic and the request that loads it. It asks at once when the server says `changed`, every 10 seconds while the server can't say so, and never while the page is out of sight. `JournalLive` is the example.
- **If `changed` comes with data that the answer has too**, such as a version, compare them in `isKnown`. Without it, each new connection costs one more request.
- **For messages that are never loaded**, use `LiveConnection.listen`, and end it with the function it returns, also when the page goes. Look at `type`: the listener hears `changed` as well, first of all on every connection.
- **What arrives is only as good as the last connection.** After `lost`, show what was loaded. Whoever ends a listener clears what came over it, because then nobody says `lost`.
- **Text that somebody is typing always wins** over what arrives.
- A page can listen to ten topics at most. The others get nothing over the connection, and an error in the console says so.

```typescript
@Injectable()
export class WeatherLive {
  private readonly weather = inject(WeatherService);
  private readonly check = new LiveCheck<Weather>();
  readonly current = this.check.answer;

  start(placeId: number): void {
    this.check.start(`weather:${placeId}`, () => this.weather.get(placeId));
  }
}
```

In tests, `vi.stubGlobal('EventSource', FakeEventSource)` (`shared/testing/`) stands in for the server. Without it there is no connection, and a `LiveCheck` asks every 10 seconds.
