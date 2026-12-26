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

  test("resolved non-threshold alert has no prefix", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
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

  test("renders no banner for resolved non-threshold alert", () => {
    const result = formatAlert(
      makeAlert({
        level: "OK" as Types.SeverityLevel,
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
        level: "OK" as Types.SeverityLevel,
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
