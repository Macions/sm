import { useEffect, useState } from "react";
import { attendanceApi } from "../../api/attendance.api";
import type { SummaryPillar } from "../../api/attendance.api";
import styles from "./Attendance.module.css";

function getBarClass(pct: number): string {
	if (pct >= 75) return styles.barGood;
	if (pct >= 50) return styles.barWarn;
	return styles.barBad;
}

export default function Reports() {
	const [months, setMonths] = useState(12);
	const [summary, setSummary] = useState<SummaryPillar[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const controller = new AbortController();
		setLoading(true);
		setError(null);

		attendanceApi
			.getSummary({ months })
			.then((d) => {
				if (!controller.signal.aborted) setSummary(d.summary || []);
			})
			.catch((err) => {
				if (controller.signal.aborted) return;
				const axiosErr = err as { response?: { data?: { error?: string } } };
				setError(
					axiosErr?.response?.data?.error || "Nie udało się pobrać raportu",
				);
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});

		return () => controller.abort();
	}, [months]);

	return (
		<div className={styles.reportSection}>
			<div className={styles.reportControls}>
				<label className={styles.reportLabel}>
					<span>Zakres:</span>
					<select
						className={styles.reportSelect}
						value={months}
						onChange={(e) => setMonths(Number.parseInt(e.target.value, 10))}
					>
						<option value={3}>Ostatnie 3 miesiące</option>
						<option value={6}>Ostatnie 6 miesięcy</option>
						<option value={12}>Ostatnie 12 miesięcy</option>
						<option value={24}>Ostatnie 24 miesiące</option>
					</select>
				</label>
			</div>

			{loading ? (
				<div className={`${styles.stateBox} ${styles.loading}`} role="status">
					Ładowanie raportu…
				</div>
			) : error ? (
				<div
					className={`${styles.stateBox} ${styles.stateError} ${styles.error}`}
					role="alert"
				>
					{error}
				</div>
			) : summary.length === 0 ? (
				<div className={`${styles.stateBox} ${styles.empty}`}>
					Brak danych w tym zakresie.
				</div>
			) : (
				<div className={styles.tableWrap}>
					<table className={styles.reportTable}>
						<thead>
							<tr>
								<th>Filar</th>
								<th>Frekwencja</th>
								<th>Spotkań</th>
								<th>Członków</th>
							</tr>
						</thead>
						<tbody>
							{summary.map((p) => {
								const pct = Math.min(
									Math.max(p.attendance_percentage ?? 0, 0),
									100,
								);
								return (
									<tr key={p.pillar_id}>
										<td className={styles.cellPillar}>{p.pillar_label}</td>
										<td>
											<div className={styles.barWrap}>
												<div className={styles.barTrack}>
													<div
														className={`${styles.bar} ${getBarClass(pct)}`}
														style={{ width: `${pct}%` }}
													/>
												</div>
												<span className={styles.barLabel}>
													{pct.toFixed(1)}%
												</span>
											</div>
										</td>
										<td className={styles.cellNumber}>{p.meetings_count}</td>
										<td className={styles.cellNumber}>{p.members_count}</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
