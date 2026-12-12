export function mockProvider() {
  if (!__DEV__) throw Error("unavailable");
  return {
    name: "Demo",
    connect: async () => ["steps"],
    grants: async () => ["steps"],
    read: async (from, to) => [
      {
        id: "example",
        source: "Demo",
        type: "steps",
        value: 1234,
        unit: "count",
        start: to,
        end: to,
      },
    ],
  };
}
