// src/emails/newsletterTemplate.ts

export function newsletterTemplate({
	content,
	unsubscribeUrl,
	appUrl = "https://silamlodych.pl",
}: {
	content: string;
	unsubscribeUrl: string;
	appUrl?: string;
}) {
	return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Newsletter Siła Młodych</title>
</head>
<body style="margin:0; padding:0; background-color:#f4f4f7; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f7; padding:20px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px; width:100%; background-color:#ffffff; border-radius:8px; overflow:hidden;">
          <!-- HEADER -->
          <tr>
            <td style="background-color:#1a1a2e; padding:24px; text-align:center;">
              <a href="${appUrl}" style="color:#ffffff; text-decoration:none; font-size:22px; font-weight:bold; letter-spacing:1px;">
                SIŁA MŁODYCH
              </a>
            </td>
          </tr>
          <!-- CONTENT -->
          <tr>
            <td style="padding:32px 28px; color:#222222; font-size:15px; line-height:1.6;">
              ${content}
            </td>
          </tr>
          <!-- FOOTER -->
          <tr>
            <td style="background-color:#f9f9fb; padding:24px 28px; text-align:center; color:#888888; font-size:12px; line-height:1.6;">
              <p style="margin:0 0 8px 0;">Siła Młodych · <a href="${appUrl}" style="color:#1a1a2e; text-decoration:none;">${appUrl.replace(/^https?:\/\//, "")}</a></p>
              <p style="margin:0;">
                <a href="${unsubscribeUrl}" style="color:#888888; text-decoration:underline;">Wypisz się z newslettera</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
