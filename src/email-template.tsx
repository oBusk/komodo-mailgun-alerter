import type { AlertStatus, AlertTime } from "./format.ts";

interface EmailTemplateProps {
  status?: AlertStatus;
  header: string;
  body: string;
  resourceType: string;
  times: AlertTime[];
  resourceUrl?: string;
}

export function EmailTemplate({
  status,
  header,
  body,
  resourceType,
  times,
  resourceUrl,
}: EmailTemplateProps): string {
  return (
    <html>
      <body
        style={{
          margin: 0,
          padding: 0,
          fontFamily: "system-ui,-apple-system,sans-serif",
        }}
      >
        {status ? (
          <div
            safe
            style={{
              background: status.color,
              color: "#fff",
              padding: "12px 16px",
              fontWeight: "bold",
              fontSize: "16px",
            }}
          >
            {status.label}
          </div>
        ) : (
          <></>
        )}
        <div style={{ padding: "16px" }}>
          <h2 safe style={{ margin: "0 0 12px 0", fontSize: "18px" }}>
            {header}
          </h2>
          <p safe style={{ margin: "0 0 16px 0", whiteSpace: "pre-line" }}>
            {body}
          </p>
          <table style={{ fontSize: "13px", color: "#666" }}>
            <tbody>
              <tr>
                <td style={{ paddingRight: "8px" }}>Resource</td>
                <td safe>{resourceType}</td>
              </tr>
              {times.map(({ label, time }) => (
                <tr>
                  <td safe style={{ paddingRight: "8px" }}>
                    {label}
                  </td>
                  <td safe>{time}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {resourceUrl ? (
            <p style={{ margin: "16px 0 0 0", fontSize: "13px" }}>
              <a href={resourceUrl} style={{ color: "#2563eb" }}>
                Open in Komodo
              </a>
            </p>
          ) : (
            <></>
          )}
        </div>
      </body>
    </html>
  ) as string;
}
