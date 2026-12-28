const FONT_STACK =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, 'Fira Sans', 'Droid Sans', 'Helvetica Neue', Arial, sans-serif";

// shadcn neutral tokens (light theme) converted from oklch to hex for email clients.
const COLORS = {
  background: "#ffffff",
  muted: "#f5f5f5",
  foreground: "#0a0a0a",
  mutedForeground: "#737373",
  border: "#e5e5e5",
  primary: "#171717",
  primaryForeground: "#fafafa",
};

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function magicLinkEmail(url: string) {
  const escapedUrl = escapeHtml(url);

  return {
    subject: "Sign in to Revenue Calc",
    text: `Sign in to Revenue Calc (link expires in 5 minutes):\n\n${url}\n\nIf you didn't request this email, you can safely ignore it.`,
    html: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Sign in to Revenue Calc</title>
  </head>
  <body style="margin:0;padding:0;background-color:${COLORS.muted};">
    <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;color:#ffffff;">
      Your sign-in link for Revenue Calc
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.muted};">
      <tr>
        <td align="center" style="padding:32px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:${COLORS.background};border:1px solid ${COLORS.border};border-radius:0;">
            <tr>
              <td style="padding:32px;font-family:${FONT_STACK};">
                <div style="margin:0 0 28px;font-size:16px;line-height:1.2;font-weight:700;color:${COLORS.foreground};">
                  Revenue Calc
                </div>
                <h1 style="margin:0 0 24px;font-size:36px;line-height:42px;font-weight:700;color:${COLORS.foreground};letter-spacing:-0.6px;">
                  Sign in to Revenue Calc
                </h1>
                <p style="margin:0 0 30px;font-size:20px;line-height:28px;color:${COLORS.foreground};">
                  Click the button below to securely sign in. This link expires in 5 minutes and can only be used once.
                </p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 30px;">
                  <tr>
                    <td bgcolor="${COLORS.primary}" style="height:44px;line-height:44px;mso-line-height-rule:exactly;">
                      <a href="${escapedUrl}" target="_blank" style="display:inline-block;height:44px;line-height:44px;padding:0 20px;font-family:${FONT_STACK};font-size:15px;font-weight:500;color:${COLORS.primaryForeground};text-decoration:none;border:0;border-radius:0;mso-line-height-rule:exactly;">
                        Sign in
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;font-size:14px;line-height:22px;color:${COLORS.mutedForeground};">
                  Button not working? Copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 32px;font-size:14px;line-height:22px;color:${COLORS.mutedForeground};word-break:break-all;">
                  <a href="${escapedUrl}" target="_blank" style="color:${COLORS.mutedForeground};text-decoration:underline;">${escapedUrl}</a>
                </p>
                <div style="border-top:1px solid ${COLORS.border};padding-top:24px;">
                  <p style="margin:0;font-size:14px;line-height:24px;color:${COLORS.mutedForeground};">
                    If you didn't request this email, you can safely ignore it.
                  </p>
                </div>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;font-family:${FONT_STACK};font-size:12px;line-height:1.4;color:${COLORS.mutedForeground};">
            Revenue Calc
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}
