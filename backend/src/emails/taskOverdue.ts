import { layout } from "./layout";

export interface TaskOverdueEmailParams {
	recipientName: string;
	taskTitle: string;
	projectName?: string | null;
	dueDateFormatted: string;
	overdueDays: number;
	taskUrl: string;
}

export function renderTaskOverdueEmail({
	recipientName,
	taskTitle,
	projectName,
	dueDateFormatted,
	overdueDays,
	taskUrl,
}: TaskOverdueEmailParams): string {
	const daysLabel = overdueDays === 1 ? "1 dzień" : `${overdueDays} dni`;

	const bodyHtml = `
		<p style="margin:0 0 14px 0;">
			Cześć <strong>${recipientName}</strong>,
		</p>
		<p style="margin:0 0 18px 0;">
			Termin wykonania poniższego zadania minął (przekroczenie o <strong>${daysLabel}</strong>). Zaktualizuj jego status lub daj znać zespołowi, jeśli potrzebujesz wsparcia.
		</p>
		<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;">
			<tr>
				<td style="padding-bottom:6px;font-size:13px;color:#6b7280;">Zadanie:</td>
				<td style="padding-bottom:6px;font-size:13px;font-weight:600;color:#111827;">${taskTitle}</td>
			</tr>
			${
				projectName
					? `<tr>
				<td style="padding-bottom:6px;font-size:13px;color:#6b7280;">Projekt:</td>
				<td style="padding-bottom:6px;font-size:13px;color:#111827;">${projectName}</td>
			</tr>`
					: ""
			}
			<tr>
				<td style="font-size:13px;color:#6b7280;">Pierwotny termin:</td>
				<td style="font-size:13px;font-weight:600;color:#991b1b;">${dueDateFormatted}</td>
			</tr>
		</table>
	`;

	return layout({
		title: "Przekroczono termin zadania",
		subtitle: `Zadanie „${taskTitle}” jest po terminie.`,
		preheader: `Przekroczono termin zadania: ${taskTitle} (${daysLabel} po terminie).`,
		bodyHtml,
		ctaText: "Otwórz zadanie",
		ctaUrl: taskUrl,
		footerNote:
			"Powiadomienie o przekroczonym terminie jest wysyłane dla nieukończonych zadań po upływie daty realizacji.",
	});
}
