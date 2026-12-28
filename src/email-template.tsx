import type { AlertStatus, AlertTime } from "./format.ts";

// Without these, an inbox fills the space after the preheader with the text that
// follows it. They have no visible shape, and aren't collapsed like spaces.
const preheaderPadding = "\u034F\u200C\u00A0".repeat(150);

// A string, because mso-hide (for Outlook) isn't a property the style object knows
const preheaderStyle = "display:none;max-height:0;overflow:hidden;mso-hide:all";

interface EmailTemplateProps {
  preheader: string;
  status?: AlertStatus;
  header: string;
  body: string;
  resourceType: string;
  times: AlertTime[];
  resourceUrl?: string;
}

export function EmailTemplate({
  preheader,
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
        <div safe style={preheaderStyle}>
          {preheader + preheaderPadding}
        </div>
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
