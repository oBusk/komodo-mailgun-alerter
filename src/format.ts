import type { Types } from "komodo_client";
import { EmailTemplate } from "./email-template.tsx";

type Alert = Types.Alert;
type AlertData = Types.AlertData;

export interface FormattedAlert {
  subject: string;
  text: string;
  html: string;
}

export interface FormatOptions {
  komodoUrl?: string;
}

export function formatAlert(
  alert: Alert,
  options: FormatOptions = {},
): FormattedAlert {
  const subject = formatSubject(alert);
  const resourceType = alert.target.type;

  const resourceUrl = options.komodoUrl
    ? `${options.komodoUrl.replace(/\/+$/, "")}/${resourcePath(alert.target)}`
    : undefined;

  const status = alertStatus(alert);
  const resolved = isResolved(alert);
  const body = formatData(alert.data, resolved);
  const times = formatTimes(alert, resolved);

  const text = [
    ...(status ? [status.label, ""] : []),
    body,
    "",
    `Resource: ${resourceType} (${alert.target.id})`,
    ...times.map(({ label, time }) => `${label}: ${time}`),
    ...(resourceUrl ? ["", resourceUrl] : []),
  ].join("\n");

  const html =
    "<!DOCTYPE html>" +
    EmailTemplate({
      status,
      header: formatSubjectContent(alert),
      body,
      resourceType,
      times,
      resourceUrl,
    });

  return { subject, text, html };
}

function formatSubject(alert: Alert): string {
  const status = alertStatus(alert);
  const content = customSubject(alert.data) ?? formatSubjectContent(alert);
  return status ? `[${status.label}] ${content}` : content;
}

const maxCustomSubjectLength = 150;

/** The first line of a custom alert's message, shortened if it is very long. */
function customSubject(data: AlertData): string | undefined {
  if (data.type !== "Custom") return undefined;
  const line = data.data.message.trim().split("\n")[0]?.trim();
  if (!line) return undefined;
  if (line.length <= maxCustomSubjectLength) return line;
  return `${line.slice(0, maxCustomSubjectLength - 1)}…`;
}

const resolvableAlertTypes = new Set<AlertData["type"]>([
  "ServerCpu",
  "ServerMem",
  "ServerDisk",
  "SwarmUnhealthy",
  "ServerUnreachable",
  "ServerDockerUnavailable",
  "ServerVersionMismatch",
  "ContainerUnhealthy",
  "StackUnhealthy",
]);

// Komodo sends these as a warning whatever the states are, also when recovering
const stateChangeTypes = new Set<AlertData["type"]>([
  "ContainerStateChange",
  "StackStateChange",
]);

export interface AlertStatus {
  label: "RESOLVED" | "WARNING" | "CRITICAL";
  color: string;
}

/** Komodo also marks one-off alerts as resolved, which doesn't count here. */
function isResolved(alert: Alert): boolean {
  if (!alert.resolved) return false;
  if (alert.data.type in alertTypeLabels) {
    return resolvableAlertTypes.has(alert.data.type);
  }
  // A type that isn't supported yet. One-off alerts have two equal times.
  return !!alert.resolved_ts && alert.resolved_ts !== alert.ts;
}

function alertStatus(alert: Alert): AlertStatus | undefined {
  if (stateChangeTypes.has(alert.data.type)) return undefined;
  if (isResolved(alert)) {
    return { label: "RESOLVED", color: "#16a34a" };
  }
  if (alert.level === "CRITICAL") {
    return { label: "CRITICAL", color: "#dc2626" };
  }
  if (alert.level === "WARNING") {
    return { label: "WARNING", color: "#d97706" };
  }
  if (alert.level === "OK") {
    return undefined;
  }
  console.warn(`Unknown alert level: ${alert.level satisfies never}`);
  return undefined;
}

function formatSubjectContent(alert: Alert): string {
  // Komodo can add types before they are supported here
  const label = alertTypeLabels[alert.data.type] ?? alert.data.type;
  const name = extractName(alert.data);
  if (name) return `${label} - ${name}`;
  return label;
}

function extractName(data: AlertData): string | undefined {
  if (
    "data" in data &&
    data.data &&
    typeof data.data === "object" &&
    "name" in data.data
  ) {
    return data.data.name;
  }
  return undefined;
}

const alertTypeLabels: Record<AlertData["type"], string> = {
  ServerCpu: "CPU Usage",
  ServerMem: "Memory Usage",
  ServerDisk: "Disk Usage",
  ServerUnreachable: "Server Unreachable",
  ServerDockerUnavailable: "Docker Unavailable",
  ServerVersionMismatch: "Version Mismatch",
  SwarmUnhealthy: "Swarm Unhealthy",
  ContainerStateChange: "Container State Change",
  ContainerUnhealthy: "Container Unhealthy",
  StackStateChange: "Stack State Change",
  StackUnhealthy: "Stack Unhealthy",
  DeploymentImageUpdateAvailable: "Image Update Available",
  DeploymentAutoUpdated: "Deployment Auto-Updated",
  StackImageUpdateAvailable: "Image Update Available",
  StackAutoUpdated: "Stack Auto-Updated",
  BuildFailed: "Build Failed",
  RepoBuildFailed: "Repo Build Failed",
  ProcedureFailed: "Procedure Failed",
  ActionFailed: "Action Failed",
  AwsBuilderTerminationFailed: "AWS Termination Failed",
  ResourceSyncPendingUpdates: "Pending Updates",
  ScheduleRun: "Scheduled Run",
  Test: "Test Alert",
  Custom: "Alert",
  None: "Alert",
};

// Komodo ignores the server when a swarm is also set
function formatLocation(d: {
  server_name?: string;
  swarm_name?: string;
}): string {
  if (d.swarm_name) return ` on swarm ${d.swarm_name}`;
  if (d.server_name) return ` on ${d.server_name}`;
  return "";
}

function formatError(err?: Types._Serror): string {
  return err ? `\nError: ${[err.error, ...err.trace].join(": ")}` : "";
}

/**
 * When resolved, the data is still from when the alert opened. Only ServerCpu,
 * ServerMem and ServerDisk normally have the current usage instead.
 */
function formatData(data: AlertData, resolved: boolean): string {
  switch (data.type) {
    case "ServerCpu": {
      const d = data.data;
      const region = d.region ? ` (${d.region})` : "";
      return `CPU usage at ${d.percentage.toFixed(1)}% on ${d.name}${region}`;
    }
    case "ServerMem": {
      const d = data.data;
      const pct = ((d.used_gb / d.total_gb) * 100).toFixed(1);
      const region = d.region ? ` (${d.region})` : "";
      return `Memory: ${d.used_gb.toFixed(1)} GB / ${d.total_gb.toFixed(1)} GB (${pct}%) on ${d.name}${region}`;
    }
    case "ServerDisk": {
      const d = data.data;
      const pct = ((d.used_gb / d.total_gb) * 100).toFixed(1);
      const region = d.region ? ` (${d.region})` : "";
      return `Disk: ${d.used_gb.toFixed(1)} GB / ${d.total_gb.toFixed(1)} GB (${pct}%) on ${d.name}${region}\nMount: ${d.path}`;
    }
    case "ServerUnreachable": {
      const d = data.data;
      const region = d.region ? ` (${d.region})` : "";
      const err = formatError(d.err);
      if (resolved) return `Server ${d.name}${region} is reachable again`;
      return `Server ${d.name}${region} is unreachable${err}`;
    }
    case "ServerDockerUnavailable": {
      const d = data.data;
      const region = d.region ? ` (${d.region})` : "";
      const err = formatError(d.err);
      if (resolved)
        return `Docker is available again on server ${d.name}${region}`;
      return `Docker is unavailable on server ${d.name}${region}${err}`;
    }
    case "ServerVersionMismatch": {
      const d = data.data;
      if (resolved)
        return `Server ${d.name} now has the same version as Komodo Core`;
      return `Server ${d.name} version mismatch: server=${d.server_version}, core=${d.core_version}`;
    }
    case "SwarmUnhealthy": {
      const d = data.data;
      const err = formatError(d.err);
      if (resolved) return `Swarm ${d.name} is healthy again`;
      return `Swarm ${d.name} is unhealthy${err}`;
    }
    case "ContainerStateChange": {
      const d = data.data;
      const on = formatLocation(d);
      return `Container ${d.name} changed state: ${d.from} → ${d.to}${on}`;
    }
    case "StackStateChange": {
      const d = data.data;
      const on = formatLocation(d);
      return `Stack ${d.name} changed state: ${d.from} → ${d.to}${on}`;
    }
    case "ContainerUnhealthy": {
      const d = data.data;
      const on = formatLocation(d);
      if (resolved) return `Container ${d.name} is healthy again${on}`;
      return `Container ${d.name} is unhealthy${on}`;
    }
    case "StackUnhealthy": {
      const d = data.data;
      const on = formatLocation(d);
      if (resolved) return `Stack ${d.name} is healthy again${on}`;
      const services = d.services.length
        ? `\nUnhealthy services: ${d.services.join(", ")}`
        : "";
      return `Stack ${d.name} is unhealthy${on}${services}`;
    }
    case "DeploymentImageUpdateAvailable": {
      const d = data.data;
      const on = formatLocation(d);
      return `New image available for deployment ${d.name}${on}: ${d.image}`;
    }
    case "DeploymentAutoUpdated": {
      const d = data.data;
      const on = formatLocation(d);
      return `Deployment ${d.name}${on} auto-updated to: ${d.image}`;
    }
    case "StackImageUpdateAvailable": {
      const d = data.data;
      const on = formatLocation(d);
      return `New image available for stack ${d.name}${on}, service ${d.service}: ${d.image}`;
    }
    case "StackAutoUpdated": {
      const d = data.data;
      const on = formatLocation(d);
      return `Stack ${d.name}${on} auto-updated images:\n${d.images.join("\n")}`;
    }
    case "BuildFailed": {
      const d = data.data;
      return `Build ${d.name} failed (v${d.version.major}.${d.version.minor}.${d.version.patch})`;
    }
    case "RepoBuildFailed":
      return `Repo build failed: ${data.data.name}`;
    case "ProcedureFailed":
      return `Procedure failed: ${data.data.name}`;
    case "ActionFailed":
      return `Action failed: ${data.data.name}`;
    case "AwsBuilderTerminationFailed":
      return `AWS builder termination failed for instance ${data.data.instance_id}: ${data.data.message}`;
    case "ResourceSyncPendingUpdates":
      return `Resource sync ${data.data.name} has pending updates`;
    case "ScheduleRun":
      return `Scheduled ${data.data.resource_type} run: ${data.data.name}`;
    case "Test":
      return `Test alert from alerter: ${data.data.name}`;
    case "Custom":
      return data.data.details
        ? `${data.data.message}\n\n${data.data.details}`
        : data.data.message;
    case "None":
      return "No alert data";
    default:
      return (
        JSON.stringify((data satisfies never as AlertData).data, null, 2) ??
        "No alert data"
      );
  }
}

function resourcePath({ type, id }: Types.ResourceTarget): string {
  // Not a resource, so it has no page. Komodo links to the updates instead.
  if (type === "System") return "updates";
  if (type === "ResourceSync") return `resource-syncs/${id}`;
  return `${type.toLowerCase()}s/${id}`;
}

export interface AlertTime {
  label: "Time" | "Opened" | "Resolved";
  time: string;
}

function formatTimes(alert: Alert, resolved: boolean): AlertTime[] {
  if (!resolved) return [{ label: "Time", time: formatTimestamp(alert.ts) }];
  const times: AlertTime[] = [
    { label: "Opened", time: formatTimestamp(alert.ts) },
  ];
  if (alert.resolved_ts) {
    times.push({ label: "Resolved", time: formatTimestamp(alert.resolved_ts) });
  }
  return times;
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  const date = d.toISOString().slice(0, 10);
  const time = d.toISOString().slice(11, 16);
  return `${date} ${time} UTC`;
}
