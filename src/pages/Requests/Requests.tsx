import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarOff, Receipt, Users } from "lucide-react";
import Leave from "../Leave/Leave";
import PillarChangeTab from "./tabs/PillarChangeTab";
import ContributionExemptionTab from "./tabs/ContributionExemptionTab";
import styles from "./Requests.module.css";

type Tab = "leave" | "pillar-change" | "contribution-exemption";

function parseTab(value: string | null): Tab {
	if (value === "pillar-change") return "pillar-change";
	if (value === "contribution-exemption") return "contribution-exemption";
	return "leave";
}

export default function Requests() {
	const [params, setParams] = useSearchParams();
	const urlTab = parseTab(params.get("tab"));
	const [tab, setTab] = useState<Tab>(urlTab);

	useEffect(() => {
		setTab(urlTab);
	}, [urlTab]);

	const switchTab = useCallback(
		(nextTab: Tab) => {
			setTab(nextTab);
			const nextParams = new URLSearchParams(params);
			nextParams.set("tab", nextTab);
			setParams(nextParams, { replace: true });
		},
		[params, setParams],
	);

	return (
		<div className={styles.page}>
			<header className={styles.header}>
				<div className={styles.titleBlock}>
					<h1 className={styles.title}>Wnioski</h1>
					<p className={styles.subtitle}>
						Urlopy, zmiany filaru oraz zwolnienia ze składek w jednym miejscu.
					</p>
				</div>
			</header>

			<div className={styles.tabs} role="tablist" aria-label="Rodzaj wniosku">
				<button
					type="button"
					role="tab"
					aria-selected={tab === "leave"}
					className={`${styles.tab} ${tab === "leave" ? styles.tabActive : ""}`}
					onClick={() => switchTab("leave")}
				>
					<CalendarOff size={15} />
					Urlop
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "pillar-change"}
					className={`${styles.tab} ${
						tab === "pillar-change" ? styles.tabActive : ""
					}`}
					onClick={() => switchTab("pillar-change")}
				>
					<Users size={15} />
					Zmiana filaru
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={tab === "contribution-exemption"}
					className={`${styles.tab} ${
						tab === "contribution-exemption" ? styles.tabActive : ""
					}`}
					onClick={() => switchTab("contribution-exemption")}
				>
					<Receipt size={15} />
					Zwolnienie ze składek
				</button>
			</div>

			<div className={styles.tabContent} role="tabpanel">
				{tab === "leave" && <Leave />}
				{tab === "pillar-change" && <PillarChangeTab />}
				{tab === "contribution-exemption" && <ContributionExemptionTab />}
			</div>
		</div>
	);
}
