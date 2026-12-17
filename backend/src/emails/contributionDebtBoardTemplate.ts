export interface BoardDebtItem {
	userId: number | string;
	fullName: string;
	email?: string | null;
	debtAmount: number;
}

export function buildBoardContributionDebtEmail(params: {
	threshold: number;
	monthLabel: string;
	items: BoardDebtItem[];
}) {
	const { threshold, monthLabel, items } = params;

	const subject = `Zaległe składki (>= ${threshold} zł) — zestawienie na ${monthLabel}`;

	const rowsHtml = items
		.map(
			(item) => `
				<tr>
					<td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb;">${escapeHtml(item.fullName)}</td>
					<td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb;">${escapeHtml(item.email || "brak e-maila")}</td>
					<td style="padding: 8px 12px; border-bottom: 1px solid #e5e7eb; text-align: right; font-weight: 600;">${item.debtAmount.toFixed(2)} zł</td>
				</tr>
			`,
		)
		.join("");

	const html = `
		<div style="font-family: Arial, sans-serif; color: #111827; line-height: 1.5;">
			<h2 style="margin: 0 0 12px;">Zaległe składki członkowskie (>= ${threshold} zł)</h2>
			<p style="margin: 0 0 16px;">
				Poniżej znajduje się lista osób, których zaległość z tytułu składek wynosi co najmniej <strong>${threshold} zł</strong> (stan na <strong>${escapeHtml(monthLabel)}</strong>):
			</p>
			<table style="width: 100%; border-collapse: collapse; margin-bottom: 16px;">
				<thead>
					<tr style="background: #f3f4f6; text-align: left;">
						<th style="padding: 8px 12px; border-bottom: 1px solid #d1d5db;">Członek</th>
						<th style="padding: 8px 12px; border-bottom: 1px solid #d1d5db;">E-mail</th>
						<th style="padding: 8px 12px; border-bottom: 1px solid #d1d5db; text-align: right;">Zaległość</th>
					</tr>
				</thead>
				<tbody>
					${rowsHtml}
				</tbody>
			</table>
			<p style="margin: 0; color: #4b5563; font-size: 13px;">
				Wiadomość wygenerowana automatycznie przez system Siły Młodych.
			</p>
		</div>
	`;

	const text = [
		`Zaległe składki członkowskie (>= ${threshold} zł) — ${monthLabel}`,
		"",
		...items.map(
			(item, idx) =>
				`${idx + 1}. ${item.fullName} (${item.email || "brak e-maila"}) — ${item.debtAmount.toFixed(2)} zł`,
		),
	].join("\n");

	return { subject, html, text };
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}
