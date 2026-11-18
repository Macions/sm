// src/emails/newsletterConfirmTemplate.ts
export function newsletterConfirmTemplate(params: {
	confirmUrl: string;
	appUrl: string;
}) {
	const { confirmUrl, appUrl } = params;
	return `
<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <title>Potwierdź zapis do newslettera Siły Młodych</title>
</head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:Arial,sans-serif;color:#222;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f5;padding:24px 0;">
    <tr>
      <td align="center">
        <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;padding:32px;">
          <tr>
            <td>
              <h1 style="margin:0 0 16px;font-size:22px;color:#111;">Potwierdź zapis do newslettera</h1>
              <p style="margin:0 0 16px;line-height:1.5;">
                Dziękujemy za zapis do newslettera <strong>Siły Młodych</strong>.
                Kliknij poniższy przycisk, żeby potwierdzić adres e-mail.
              </p>
              <p style="margin:24px 0;">
                <a href="${confirmUrl}"
                   style="display:inline-block;background:#0a7cff;color:#fff;text-decoration:none;
                          padding:12px 24px;border-radius:6px;font-weight:bold;">
                  Potwierdź zapis
                </a>
              </p>
              <p style="margin:0 0 8px;font-size:13px;color:#666;">
                Jeśli przycisk nie działa, skopiuj link do przeglądarki:
              </p>
              <p style="margin:0 0 24px;font-size:13px;word-break:break-all;color:#0a7cff;">
                ${confirmUrl}
              </p>
              <p style="margin:0;font-size:12px;color:#999;line-height:1.5;">
                Jeśli to nie Ty zapisałeś się do newslettera, zignoruj tę wiadomość —
                adres nie zostanie aktywowany.
              </p>
              <p style="margin:24px 0 0;font-size:12px;color:#999;">
                Siła Młodych · <a href="${appUrl}" style="color:#999;">${appUrl}</a>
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
