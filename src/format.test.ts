import { test, expect, describe } from "bun:test";
import type { Types } from "komodo_client";
type Alert = Types.Alert;
import { formatAlert } from "./format.ts";

function makeAlert(overrides: Partial<Alert> & { data: Alert["data"] }): Alert {
  return {
    ts: 1725494400000,
    resolved: false,
    level: "WARNING" as Types.SeverityLevel,
    target: { type: "Server", id: "srv-1" },
    ...overrides,
  };
}

describe("subject", () => {
  test("includes severity level", () => {
    const result = formatAlert(
      makeAlert({
        level: "CRITICAL" as Types.SeverityLevel,
        data: {
          type: "ServerCpu",
          data: { id: "1", name: "web-01", percentage: 95 },
        },
      }),
    );
    expect(result.subject).toBe("[CRITICAL] CPU Usage - web-01");
  });

  test("resolved threshold alert uses [RESOLVED]", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        resolved: true,
        data: {
          type: "ServerCpu",
          data: { id: "1", name: "web-01", percentage: 95 },
        },
      }),
    );
    expect(result.subject).toBe("[RESOLVED] CPU Usage - web-01");
  });

  test("state change has no prefix, although Komodo sends it as a warning", () => {
    const result = formatAlert(
      makeAlert({
        level: "WARNING" as Types.SeverityLevel,
        resolved: true,
        data: {
          type: "StackStateChange",
          data: {
            id: "1",
            name: "cross-seed",
            from: "restarting" as never,
            to: "running" as never,
          },
        },
      }),
    );
    expect(result.subject).toBe("Stack State Change - cross-seed");
  });

  test("OK level has no prefix", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        data: { type: "Test", data: { id: "1", name: "my-alerter" } },
      }),
    );
    expect(result.subject).toBe("Test Alert - my-alerter");
  });
});

describe("ServerCpu", () => {
  test("formats percentage and name", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ServerCpu",
          data: { id: "1", name: "prod-01", percentage: 87.187 },
        },
      }),
    );
    expect(result.text).toContain("87.2%");
    expect(result.text).toContain("prod-01");
  });

  test("includes region when present", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ServerCpu",
          data: {
            id: "1",
            name: "prod-01",
            region: "us-east-1",
            percentage: 90,
          },
        },
      }),
    );
    expect(result.text).toContain("us-east-1");
  });
});

describe("ServerMem", () => {
  test("formats used/total and percentage", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ServerMem",
          data: { id: "1", name: "db-01", used_gb: 14, total_gb: 16 },
        },
      }),
    );
    expect(result.text).toContain("14.0 GB / 16.0 GB");
    expect(result.text).toContain("87.5%");
    expect(result.text).toContain("db-01");
  });
});

describe("ServerDisk", () => {
  test("formats disk info with path", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ServerDisk",
          data: {
            id: "1",
            name: "srv-1",
            path: "/data",
            used_gb: 80,
            total_gb: 100,
          },
        },
      }),
    );
    expect(result.text).toContain("80.0 GB / 100.0 GB");
    expect(result.text).toContain("/data");
  });
});

describe("ContainerStateChange", () => {
  test("shows from/to states and server", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ContainerStateChange",
          data: {
            id: "1",
            name: "nginx",
            server_name: "web-01",
            from: "running" as never,
            to: "exited" as never,
          },
        },
      }),
    );
    expect(result.text).toContain("nginx");
    expect(result.text).toContain("running");
    expect(result.text).toContain("exited");
    expect(result.text).toContain("web-01");
  });
});

describe("StackStateChange", () => {
  test("shows from/to states", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "StackStateChange",
          data: {
            id: "1",
            name: "monitoring",
            from: "running" as never,
            to: "down" as never,
          },
        },
      }),
    );
    expect(result.text).toContain("monitoring");
    expect(result.text).toContain("running");
    expect(result.text).toContain("down");
  });
});

describe("ServerDockerUnavailable", () => {
  test("shows server, region and error", () => {
    const result = formatAlert(
      makeAlert({
        level: "CRITICAL" as Types.SeverityLevel,
        data: {
          type: "ServerDockerUnavailable",
          data: {
            id: "1",
            name: "web-01",
            region: "eu-north-1",
            err: { error: "daemon not running", trace: [] },
          },
        },
      }),
    );
    expect(result.subject).toBe("[CRITICAL] Docker Unavailable - web-01");
    expect(result.text).toContain(
      "Docker is unavailable on server web-01 (eu-north-1)\nError: daemon not running",
    );
  });
});

describe("ContainerUnhealthy", () => {
  test("shows container and server", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ContainerUnhealthy",
          data: { id: "1", name: "nginx", server_name: "web-01" },
        },
      }),
    );
    expect(result.subject).toBe("[WARNING] Container Unhealthy - nginx");
    expect(result.text).toContain("Container nginx is unhealthy on web-01");
  });

  test("uses [RESOLVED] when resolved", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        resolved: true,
        data: { type: "ContainerUnhealthy", data: { id: "1", name: "nginx" } },
      }),
    );
    expect(result.subject).toBe("[RESOLVED] Container Unhealthy - nginx");
  });
});

describe("StackUnhealthy", () => {
  test("lists unhealthy services", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "StackUnhealthy",
          data: {
            id: "1",
            name: "monitoring",
            swarm_name: "prod",
            services: ["grafana", "loki"],
          },
        },
      }),
    );
    expect(result.subject).toBe("[WARNING] Stack Unhealthy - monitoring");
    expect(result.text).toContain(
      "Stack monitoring is unhealthy on swarm prod\nUnhealthy services: grafana, loki",
    );
  });

  test("omits services line when empty", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        resolved: true,
        data: {
          type: "StackUnhealthy",
          data: { id: "1", name: "monitoring", services: [] },
        },
      }),
    );
    expect(result.subject).toBe("[RESOLVED] Stack Unhealthy - monitoring");
    expect(result.text).not.toContain("Unhealthy services");
  });
});

describe("alert location", () => {
  const base = { id: "1", name: "app" };
  const state = { from: "running" as never, to: "exited" as never };
  const cases: ((where: {
    server_name?: string;
    swarm_name?: string;
  }) => Alert["data"])[] = [
    (w) => ({
      type: "ContainerStateChange",
      data: { ...base, ...state, ...w },
    }),
    (w) => ({ type: "StackStateChange", data: { ...base, ...state, ...w } }),
    (w) => ({ type: "ContainerUnhealthy", data: { ...base, ...w } }),
    (w) => ({ type: "StackUnhealthy", data: { ...base, services: [], ...w } }),
    (w) => ({
      type: "DeploymentImageUpdateAvailable",
      data: { ...base, image: "nginx", ...w },
    }),
    (w) => ({
      type: "DeploymentAutoUpdated",
      data: { ...base, image: "nginx", ...w },
    }),
    (w) => ({
      type: "StackImageUpdateAvailable",
      data: { ...base, service: "web", image: "nginx", ...w },
    }),
    (w) => ({
      type: "StackAutoUpdated",
      data: { ...base, images: ["nginx"], ...w },
    }),
  ];

  for (const data of cases) {
    const { type } = data({});

    test(`${type} names the swarm over the server`, () => {
      const { text } = formatAlert(
        makeAlert({
          data: data({ server_name: "old-host", swarm_name: "prod" }),
        }),
      );
      expect(text).toContain(" on swarm prod");
      expect(text).not.toContain("old-host");
    });

    test(`${type} names the server without a swarm`, () => {
      const { text } = formatAlert(
        makeAlert({ data: data({ server_name: "web-01" }) }),
      );
      expect(text).toContain(" on web-01");
    });

    test(`${type} omits the location when unknown`, () => {
      const { text } = formatAlert(makeAlert({ data: data({}) }));
      expect(text).not.toContain(" on ");
    });
  }
});

describe("BuildFailed", () => {
  test("includes name and version", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "BuildFailed",
          data: {
            id: "1",
            name: "api-server",
            version: { major: 2, minor: 1, patch: 0 },
          },
        },
      }),
    );
    expect(result.text).toContain("api-server");
    expect(result.text).toContain("v2.1.0");
  });
});

describe("Custom", () => {
  test("uses message field", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "Custom",
          data: { message: "Deployment timed out" },
        },
      }),
    );
    expect(result.text).toContain("Deployment timed out");
  });

  test("includes details when present", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "Custom",
          data: { message: "Alert", details: "Extra info here" },
        },
      }),
    );
    expect(result.text).toContain("Extra info here");
  });
});

describe("Custom subject", () => {
  function subject(message: string) {
    return formatAlert(
      makeAlert({ data: { type: "Custom", data: { message } } }),
    ).subject;
  }

  test("is the message", () => {
    expect(subject("Backup failed on db-01")).toBe(
      "[WARNING] Backup failed on db-01",
    );
  });

  test("is only the first line of a longer message", () => {
    expect(subject("\nBackup failed\nDisk is full")).toBe(
      "[WARNING] Backup failed",
    );
  });

  test("is shortened when the message is very long", () => {
    const result = subject("x".repeat(2000));
    expect(result).toBe(`[WARNING] ${"x".repeat(149)}…`);
  });

  test("falls back to a label without a message", () => {
    expect(subject("  ")).toBe("[WARNING] Alert");
  });
});

describe("alert type that isn't supported yet", () => {
  test("is named as Komodo names it, with its data", () => {
    const { subject, text, html } = formatAlert(
      makeAlert({
        level: "CRITICAL" as Types.SeverityLevel,
        data: {
          type: "ServerGpu",
          data: { id: "1", name: "web-01", percentage: 99 },
        } as never,
      }),
    );
    expect(subject).toBe("[CRITICAL] ServerGpu - web-01");
    expect(text).toContain('"percentage": 99');
    expect(html).not.toContain("undefined");
  });

  test("is sent when its data isn't an object", () => {
    const { subject, text } = formatAlert(
      makeAlert({ data: { type: "SomethingNew", data: "details" } as never }),
    );
    expect(subject).toBe("[WARNING] SomethingNew");
    expect(text).toContain("details");
  });

  test("is sent without data too", () => {
    const { subject, text } = formatAlert(
      makeAlert({ data: { type: "SomethingNew" } as never }),
    );
    expect(subject).toBe("[WARNING] SomethingNew");
    expect(text).toContain("No alert data");
  });
});

describe("Test alert", () => {
  test("formats test alert", () => {
    const result = formatAlert(
      makeAlert({
        data: { type: "Test", data: { id: "1", name: "my-alerter" } },
      }),
    );
    expect(result.text).toContain("Test alert");
    expect(result.text).toContain("my-alerter");
  });
});

describe("None", () => {
  test("handles None type", () => {
    const result = formatAlert(
      makeAlert({
        data: { type: "None", data: {} },
      }),
    );
    expect(result.subject).toBe("[WARNING] Alert");
    expect(result.text).toContain("No alert data");
  });
});

describe("HTML output", () => {
  test("contains severity color for CRITICAL", () => {
    const result = formatAlert(
      makeAlert({
        level: "CRITICAL" as Types.SeverityLevel,
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
    );
    expect(result.html).toContain("#dc2626");
  });

  test("uses green and RESOLVED label for resolved threshold alert", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        resolved: true,
        data: {
          type: "ServerCpu",
          data: { id: "1", name: "web-01", percentage: 12 },
        },
      }),
    );
    expect(result.html).toContain("#16a34a");
    expect(result.html).toContain("RESOLVED");
  });

  test("renders no banner for a state change", () => {
    const result = formatAlert(
      makeAlert({
        level: "WARNING" as Types.SeverityLevel,
        resolved: true,
        data: {
          type: "StackStateChange",
          data: {
            id: "1",
            name: "cross-seed",
            from: "restarting" as never,
            to: "running" as never,
          },
        },
      }),
    );
    expect(result.html).not.toContain("#16a34a");
    expect(result.html).not.toContain("RESOLVED");
    expect(result.html).not.toContain("WARNING");
  });

  test("renders no banner for OK level alert", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        data: { type: "Test", data: { id: "1", name: "my-alerter" } },
      }),
    );
    expect(result.html).not.toContain("#16a34a");
  });

  test("escapes HTML in content", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "Custom",
          data: { message: '<script>alert("xss")</script>' },
        },
      }),
    );
    expect(result.html).not.toContain("<script>");
    expect(result.html).toContain("&lt;script&gt;");
  });
});

describe("komodoUrl", () => {
  test("builds resource link in HTML when set", () => {
    const result = formatAlert(
      makeAlert({
        target: { type: "Server", id: "srv-123" },
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
      { komodoUrl: "https://komodo.example.com" },
    );
    expect(result.html).toContain("https://komodo.example.com/servers/srv-123");
    expect(result.html).toContain("Open in Komodo");
  });

  test("builds resource link in text when set", () => {
    const result = formatAlert(
      makeAlert({
        target: { type: "Stack", id: "stk-1" },
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
      { komodoUrl: "https://komodo.example.com" },
    );
    expect(result.text).toContain("https://komodo.example.com/stacks/stk-1");
  });

  test("strips trailing slash from komodoUrl", () => {
    const result = formatAlert(
      makeAlert({
        target: { type: "Server", id: "srv-1" },
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
      { komodoUrl: "https://komodo.example.com/" },
    );
    expect(result.html).toContain("https://komodo.example.com/servers/srv-1");
    expect(result.html).not.toContain("komodo.example.com//");
  });

  test("handles ResourceSync path", () => {
    const result = formatAlert(
      makeAlert({
        target: { type: "ResourceSync", id: "rs-1" },
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
      { komodoUrl: "https://komodo.example.com" },
    );
    expect(result.text).toContain(
      "https://komodo.example.com/resource-syncs/rs-1",
    );
  });

  test("links to the updates page without a resource", () => {
    const { text } = formatAlert(
      makeAlert({
        target: { type: "System", id: "" },
        data: { type: "Custom", data: { message: "Hello" } },
      }),
      { komodoUrl: "https://komodo.example.com" },
    );
    expect(text).toEndWith("\nhttps://komodo.example.com/updates");
  });

  test("omits link when komodoUrl not set", () => {
    const result = formatAlert(
      makeAlert({
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
    );
    expect(result.html).not.toContain("Open in Komodo");
    expect(result.html).not.toContain("<a ");
  });
});

describe("text output", () => {
  test("contains no HTML tags", () => {
    const result = formatAlert(
      makeAlert({
        data: {
          type: "ServerCpu",
          data: { id: "1", name: "web-01", percentage: 80 },
        },
      }),
    );
    expect(result.text).not.toMatch(/<[a-z][^>]*>/i);
  });

  test("contains timestamp", () => {
    const result = formatAlert(
      makeAlert({
        ts: 1725494400000,
        data: { type: "Test", data: { id: "1", name: "test" } },
      }),
    );
    expect(result.text).toContain("2024-09-05");
  });
});

describe("text body status line", () => {
  test("starts with the status when there is one", () => {
    const result = formatAlert(
      makeAlert({
        level: "CRITICAL" as Types.SeverityLevel,
        data: {
          type: "ServerCpu",
          data: { id: "1", name: "web-01", percentage: 95 },
        },
      }),
    );
    expect(result.text.split("\n")[0]).toBe("CRITICAL");
  });

  test("starts with the body when there is no status", () => {
    const result = formatAlert(
      makeAlert({
        level: "WARNING" as Types.SeverityLevel,
        resolved: true,
        data: {
          type: "StackStateChange",
          data: {
            id: "1",
            name: "cross-seed",
            from: "restarting" as never,
            to: "running" as never,
          },
        },
      }),
    );
    expect(result.text.split("\n")[0]).toBe(
      "Stack cross-seed changed state: restarting → running",
    );
  });
});

describe("resolved alert", () => {
  const server = { id: "1", name: "web-01" };
  const err = { error: "Failed to connect", trace: ["connection refused"] };

  // Komodo sends the data from when the alert opened, with level OK
  function resolved(data: Alert["data"]) {
    return formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        resolved: true,
        ts: Date.UTC(2026, 11, 26, 3, 0),
        resolved_ts: Date.UTC(2026, 11, 26, 9, 30),
        data,
      }),
    );
  }

  test.each<[string, Alert["data"], string]>([
    [
      "a server",
      { type: "ServerUnreachable", data: { ...server, region: "eu", err } },
      "Server web-01 (eu) is reachable again",
    ],
    [
      "Docker",
      { type: "ServerDockerUnavailable", data: { ...server, err } },
      "Docker is available again on server web-01",
    ],
    [
      "a version mismatch",
      {
        type: "ServerVersionMismatch",
        data: { ...server, server_version: "2.3.0", core_version: "2.4.0" },
      },
      "Server web-01 now has the same version as Komodo Core",
    ],
    [
      "a swarm",
      { type: "SwarmUnhealthy", data: { id: "1", name: "prod", err } },
      "Swarm prod is healthy again",
    ],
    [
      "a container",
      {
        type: "ContainerUnhealthy",
        data: { id: "1", name: "nginx", server_name: "web-01" },
      },
      "Container nginx is healthy again on web-01",
    ],
    [
      "a stack",
      {
        type: "StackUnhealthy",
        data: {
          id: "1",
          name: "monitoring",
          server_name: "web-01",
          services: ["grafana"],
        },
      },
      "Stack monitoring is healthy again on web-01",
    ],
  ])("says that %s has recovered", (_, data, body) => {
    const { subject, text } = resolved(data);
    expect(subject).toStartWith("[RESOLVED] ");
    expect(text).toStartWith(`RESOLVED\n\n${body}\n\nResource:`);
  });

  test("shows when it opened and when it was resolved", () => {
    const { text, html } = resolved({
      type: "ServerUnreachable",
      data: server,
    });
    expect(text).toContain(
      "Opened: 2026-12-26 03:00 UTC\nResolved: 2026-12-26 09:30 UTC",
    );
    expect(text).not.toContain("Time:");
    expect(html).toContain("2026-12-26 03:00 UTC");
    expect(html).toContain("2026-12-26 09:30 UTC");
  });
});

describe("alert type that isn't supported yet", () => {
  const ts = Date.UTC(2026, 11, 26, 3, 0);
  function format(resolved_ts: number) {
    return formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
        resolved: true,
        ts,
        resolved_ts,
        data: { type: "ServerGpu", data: { name: "web-01" } } as never,
      }),
    );
  }

  test("is resolved when that happened after it opened", () => {
    const { subject, text } = format(Date.UTC(2026, 11, 26, 9, 30));
    expect(subject).toStartWith("[RESOLVED] ");
    expect(text).toContain("Resolved: 2026-12-26 09:30 UTC");
  });

  // Komodo sends one-off alerts as resolved from the start
  test("isn't resolved when both times are the same", () => {
    const { subject, text } = format(ts);
    expect(subject).not.toContain("RESOLVED");
    expect(text).toContain("Time: 2026-12-26 03:00 UTC");
  });
});

describe("alert that isn't resolved", () => {
  test("shows one time", () => {
    const { text } = formatAlert(
      makeAlert({
        data: { type: "ServerUnreachable", data: { id: "1", name: "web-01" } },
      }),
    );
    expect(text).toContain("Time: 2024-09-05 00:00 UTC");
    expect(text).not.toContain("Opened:");
  });

  test("shows the error with its causes", () => {
    const { text } = formatAlert(
      makeAlert({
        data: {
          type: "ServerUnreachable",
          data: {
            id: "1",
            name: "web-01",
            err: {
              error: "Failed to connect",
              trace: ["tcp connect error", "connection refused"],
            },
          },
        },
      }),
    );
    expect(text).toContain(
      "Error: Failed to connect: tcp connect error: connection refused",
    );
  });
});

describe("preheader", () => {
  const server = { id: "1", name: "nas" };

  test("is the first text in the email, and hidden", () => {
    const { preheader, html } = formatAlert(
      makeAlert({
        data: { type: "ServerCpu", data: { ...server, percentage: 92.4 } },
      }),
    );
    expect(preheader).toBe("CPU usage at 92.4% on nas");
    expect(html).toMatch(
      /<body[^>]*><div style="display:none[^>]*>CPU usage at 92\.4% on nas/,
    );
  });

  test("is followed by invisible characters, so no other text is shown", () => {
    const { html } = formatAlert(
      makeAlert({
        data: { type: "ServerCpu", data: { ...server, percentage: 92.4 } },
      }),
    );
    expect(html).toMatch(/on nas[\u034F\u200C\u00A0]{300,}<\/div>/);
  });

  test("is one line of at most 150 characters", () => {
    const { preheader } = formatAlert(
      makeAlert({
        data: {
          type: "ActionFailed",
          data: { id: "1", name: `a\n  b ${"x".repeat(500)}` },
        },
      }),
    );
    expect(preheader).toStartWith("Action failed: a b xxx");
    expect(preheader).toEndWith("x…");
    expect(preheader).toHaveLength(150);
  });

  test("escapes HTML", () => {
    const { html } = formatAlert(
      makeAlert({
        data: { type: "ActionFailed", data: { id: "1", name: "<b>x</b>" } },
      }),
    );
    expect(html).not.toContain("<b>");
  });

  const stack = { id: "1", name: "media", server_name: "nas" };
  const err = { error: "Failed to connect", trace: ["connection refused"] };

  function preheaderOf(data: Alert["data"], overrides: Partial<Alert> = {}) {
    return formatAlert(makeAlert({ ...overrides, data })).preheader;
  }

  test.each<[string, Alert["data"]]>([
    [
      "95.0% of /data used on nas (950.0 GB / 1000.0 GB)",
      {
        type: "ServerDisk",
        data: { ...server, path: "/data", used_gb: 950, total_gb: 1000 },
      },
    ],
    [
      "Connection failed: Failed to connect: connection refused",
      { type: "ServerUnreachable", data: { ...server, err } },
    ],
    ["Server nas is unreachable", { type: "ServerUnreachable", data: server }],
    [
      "Docker error: Failed to connect: connection refused",
      { type: "ServerDockerUnavailable", data: { ...server, err } },
    ],
    [
      "Swarm error: Failed to connect: connection refused",
      { type: "SwarmUnhealthy", data: { ...server, err } },
    ],
    [
      "Server has 2.3.0, Komodo Core has 2.4.0",
      {
        type: "ServerVersionMismatch",
        data: { ...server, server_version: "2.3.0", core_version: "2.4.0" },
      },
    ],
    [
      "Went from running to stopped on nas",
      {
        type: "StackStateChange",
        data: { ...stack, from: "running" as never, to: "stopped" as never },
      },
    ],
    [
      "Went from running to exited on nas",
      {
        type: "ContainerStateChange",
        data: { ...stack, from: "running" as never, to: "exited" as never },
      },
    ],
    [
      "sonarr is unhealthy on nas",
      { type: "StackUnhealthy", data: { ...stack, services: ["sonarr"] } },
    ],
    [
      "sonarr, radarr and bazarr are unhealthy on nas",
      {
        type: "StackUnhealthy",
        data: { ...stack, services: ["sonarr", "radarr", "bazarr"] },
      },
    ],
    [
      "Stack media is unhealthy on nas",
      { type: "StackUnhealthy", data: { ...stack, services: [] } },
    ],
    [
      "New image on nas: nginx:1.29",
      {
        type: "DeploymentImageUpdateAvailable",
        data: { ...stack, image: "nginx:1.29" },
      },
    ],
    [
      "Updated to nginx:1.29 on nas",
      {
        type: "DeploymentAutoUpdated",
        data: { ...stack, image: "nginx:1.29" },
      },
    ],
    [
      "New image for sonarr on nas: linuxserver/sonarr:latest",
      {
        type: "StackImageUpdateAvailable",
        data: {
          ...stack,
          service: "sonarr",
          image: "lscr.io/linuxserver/sonarr:latest",
        },
      },
    ],
    [
      "Updated linuxserver/sonarr:latest and linuxserver/radarr:latest on nas",
      {
        type: "StackAutoUpdated",
        data: {
          ...stack,
          images: [
            "lscr.io/linuxserver/sonarr:latest",
            "lscr.io/linuxserver/radarr:latest",
          ],
        },
      },
    ],
  ])("starts with the detail: %s", (expected, data) => {
    expect(preheaderOf(data)).toBe(expected);
  });

  test.each([
    ["nginx:1.29", "nginx:1.29"],
    ["linuxserver/sonarr:latest", "linuxserver/sonarr:latest"],
    ["ghcr.io/a/server:latest", "a/server:latest"],
    ["registry.example.com/group/team/app:1.2", "team/app:1.2"],
    ["registry.example.com/app:1.2", "app:1.2"],
    ["localhost:5000/app:1.2", "app:1.2"],
    ["localhost/app:1.2", "app:1.2"],
    ["ghcr.io/a/server:1.2@sha256:0123abcd", "a/server:1.2"],
  ])("shortens the image %s to %s", (image, expected) => {
    expect(
      preheaderOf({ type: "DeploymentAutoUpdated", data: { ...stack, image } }),
    ).toBe(`Updated to ${expected} on nas`);
  });

  test("names an image once when services share it", () => {
    const image = "ghcr.io/a/server:latest";
    expect(
      preheaderOf({
        type: "StackAutoUpdated",
        data: { ...stack, images: [image, image, "ghcr.io/b/server:latest"] },
      }),
    ).toBe("Updated a/server:latest and b/server:latest on nas");
  });

  test.each(["😀", "👩‍👩‍👧"])("doesn't cut %s in half", (emoji) => {
    const message = `${"x".repeat(148)}${emoji}${"x".repeat(50)}`;
    const { subject, preheader } = formatAlert(
      makeAlert({ data: { type: "Custom", data: { message } } }),
    );
    expect(subject).toBe(`[WARNING] ${"x".repeat(148)}…`);
    expect(preheader).toBe(`${"x".repeat(148)}…`);
  });

  test("says that a resolved alert has recovered", () => {
    expect(
      preheaderOf(
        { type: "StackUnhealthy", data: { ...stack, services: ["sonarr"] } },
        { resolved: true, level: "OK" as Types.SeverityLevel },
      ),
    ).toBe("Stack media is healthy again on nas");
  });

  test("has the current usage when a disk alert is resolved", () => {
    expect(
      preheaderOf(
        {
          type: "ServerDisk",
          data: { ...server, path: "/data", used_gb: 500, total_gb: 1000 },
        },
        { resolved: true, level: "OK" as Types.SeverityLevel },
      ),
    ).toBe("50.0% of /data used on nas (500.0 GB / 1000.0 GB)");
  });

  test.each<[string, string, string | undefined, string]>([
    ["the details", "Backup failed", "Disk is full", "Disk is full"],
    [
      "the rest of the message and the details",
      "\nBackup failed\n\nDisk is full",
      "Free: 0 GB",
      "Disk is full Free: 0 GB",
    ],
    ["the message without more", "Backup failed", undefined, "Backup failed"],
    ["the details without a message", " ", "Disk is full", "Disk is full"],
  ])("of a custom alert is %s", (_, message, details, expected) => {
    expect(preheaderOf({ type: "Custom", data: { message, details } })).toBe(
      expected,
    );
  });
});
